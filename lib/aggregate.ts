import type { AssistantEvent } from "./reader";

export type DayBucket = {
  date: string;
  cost: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  messages: number;
};

export type GroupBucket = {
  key: string;
  cost: number;
  messages: number;
  inputTokens: number;
  outputTokens: number;
  cacheTokens: number;
};

export type WeekBucket = {
  weekStart: string; // YYYY-MM-DD (Monday, local)
  label: string; // e.g. "Apr 23 – Apr 29"
  cost: number;
  messages: number;
  isCurrent: boolean;
};

export type SessionBucket = {
  sessionId: string;
  project: string;
  startTs: number;
  endTs: number;
  durationMin: number;
  messages: number;
  cost: number;
};

export type Stats = {
  totalCost: number;
  totalMessages: number;
  today: DayBucket | null;
  last7: DayBucket[];
  last30Total: number;
  monthToDateCost: number;
  byProject: GroupBucket[];
  byModel: GroupBucket[];
  byWeek: WeekBucket[];
  recentSessions: SessionBucket[];
};

function emptyDay(date: string): DayBucket {
  return {
    date,
    cost: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    messages: 0,
  };
}

function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Returns the Monday (local) of the week containing `d`.
function weekStartMonday(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = out.getDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  out.setDate(out.getDate() + offset);
  return out;
}

function weekStartFromYmd(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return ymd(weekStartMonday(new Date(y, m - 1, d)));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function weekLabel(weekStartYmd: string): string {
  const [y, m, d] = weekStartYmd.split("-").map(Number);
  const start = new Date(y, m - 1, d);
  const end = new Date(y, m - 1, d + 6);
  const sameMonth = start.getMonth() === end.getMonth();
  return sameMonth
    ? `${MONTHS[start.getMonth()]} ${start.getDate()}–${end.getDate()}`
    : `${MONTHS[start.getMonth()]} ${start.getDate()} – ${MONTHS[end.getMonth()]} ${end.getDate()}`;
}

function lastNWeeks(n: number): string[] {
  const out: string[] = [];
  const thisWeek = weekStartMonday(new Date());
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(thisWeek);
    d.setDate(thisWeek.getDate() - i * 7);
    out.push(ymd(d));
  }
  return out;
}

function lastNDates(n: number): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    out.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    );
  }
  return out;
}

export function aggregate(events: AssistantEvent[]): Stats {
  const dayMap = new Map<string, DayBucket>();
  const projectMap = new Map<string, GroupBucket>();
  const modelMap = new Map<string, GroupBucket>();
  const sessionMap = new Map<string, SessionBucket>();

  let totalCost = 0;

  for (const e of events) {
    totalCost += e.cost;
    let day = dayMap.get(e.date);
    if (!day) {
      day = emptyDay(e.date);
      dayMap.set(e.date, day);
    }
    day.cost += e.cost;
    day.messages += 1;
    day.inputTokens += e.inputTokens;
    day.outputTokens += e.outputTokens;
    day.cacheReadTokens += e.cacheReadTokens;
    day.cacheWriteTokens += e.cacheWriteTokens;

    const projKey = e.project;
    let proj = projectMap.get(projKey);
    if (!proj)
      projectMap.set(
        projKey,
        (proj = {
          key: projKey,
          cost: 0,
          messages: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheTokens: 0,
        }),
      );
    proj.cost += e.cost;
    proj.messages += 1;
    proj.inputTokens += e.inputTokens;
    proj.outputTokens += e.outputTokens;
    proj.cacheTokens += e.cacheReadTokens + e.cacheWriteTokens;

    let mod = modelMap.get(e.model);
    if (!mod)
      modelMap.set(
        e.model,
        (mod = {
          key: e.model,
          cost: 0,
          messages: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheTokens: 0,
        }),
      );
    mod.cost += e.cost;
    mod.messages += 1;
    mod.inputTokens += e.inputTokens;
    mod.outputTokens += e.outputTokens;
    mod.cacheTokens += e.cacheReadTokens + e.cacheWriteTokens;

    let s = sessionMap.get(e.sessionId);
    if (!s) {
      s = {
        sessionId: e.sessionId,
        project: e.project,
        startTs: e.ts,
        endTs: e.ts,
        durationMin: 0,
        messages: 0,
        cost: 0,
      };
      sessionMap.set(e.sessionId, s);
    }
    s.startTs = Math.min(s.startTs, e.ts);
    s.endTs = Math.max(s.endTs, e.ts);
    s.cost += e.cost;
    s.messages += 1;
  }

  for (const s of sessionMap.values()) {
    s.durationMin = Math.round((s.endTs - s.startTs) / 60000);
  }

  const todayKey = todayLocal();
  const today = dayMap.get(todayKey) ?? null;
  const last7 = lastNDates(7).map((d) => dayMap.get(d) ?? emptyDay(d));
  const last30 = lastNDates(30);
  const last30Total = last30.reduce(
    (acc, d) => acc + (dayMap.get(d)?.cost ?? 0),
    0,
  );
  const ymPrefix = todayKey.slice(0, 7);
  let monthToDateCost = 0;
  for (const [date, d] of dayMap) {
    if (date.startsWith(ymPrefix)) monthToDateCost += d.cost;
  }

  const byProject = [...projectMap.values()].sort((a, b) => b.cost - a.cost);
  const byModel = [...modelMap.values()].sort((a, b) => b.cost - a.cost);

  const weekAgg = new Map<string, { cost: number; messages: number }>();
  for (const [date, db] of dayMap) {
    const wk = weekStartFromYmd(date);
    const cur = weekAgg.get(wk) ?? { cost: 0, messages: 0 };
    cur.cost += db.cost;
    cur.messages += db.messages;
    weekAgg.set(wk, cur);
  }
  const currentWeek = ymd(weekStartMonday(new Date()));
  const byWeek: WeekBucket[] = lastNWeeks(8).map((ws) => {
    const v = weekAgg.get(ws) ?? { cost: 0, messages: 0 };
    return {
      weekStart: ws,
      label: weekLabel(ws),
      cost: v.cost,
      messages: v.messages,
      isCurrent: ws === currentWeek,
    };
  });

  const recentSessions = [...sessionMap.values()]
    .sort((a, b) => b.endTs - a.endTs)
    .slice(0, 25);

  return {
    totalCost,
    totalMessages: events.length,
    today,
    last7,
    last30Total,
    monthToDateCost,
    byProject,
    byModel,
    byWeek,
    recentSessions,
  };
}
