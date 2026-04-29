import { readAllEvents } from "@/lib/reader";
import {
  aggregate,
  type DayBucket,
  type GroupBucket,
  type SessionBucket,
  type WeekBucket,
} from "@/lib/aggregate";
import { PLAN } from "@/lib/plan";

const WEEKLY_SUBSCRIPTION = (PLAN.monthlyUSD * 12) / 52;

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

const compact = (n: number) =>
  n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });

function shortModel(m: string) {
  return m.replace(/^claude-/, "").replace(/-\d{8}$/, "");
}

function relTime(ts: number) {
  const diff = Date.now() - ts;
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

export default async function Home() {
  const events = await readAllEvents();
  const stats = aggregate(events);

  const maxDay = Math.max(...stats.last7.map((d) => d.cost), 0.0001);

  return (
    <main className="min-h-screen bg-zinc-50 p-6 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">stopclaud dashboard</h1>
            <p className="text-sm text-zinc-500">
              List-price token value from <code className="text-xs">~/.claude/projects/</code>. You
              pay {usd(PLAN.monthlyUSD)}/mo on {PLAN.name} — these dollars are what the same usage
              would cost at API rates.
            </p>
          </div>
          <a
            href="/"
            className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            Refresh
          </a>
        </header>

        <PlanROI mtd={stats.monthToDateCost} />


        <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat label="Today" value={usd(stats.today?.cost ?? 0)} sub={`${stats.today?.messages ?? 0} msgs`} />
          <Stat
            label="Last 7 days"
            value={usd(stats.last7.reduce((a, d) => a + d.cost, 0))}
            sub={`${stats.last7.reduce((a, d) => a + d.messages, 0)} msgs`}
          />
          <Stat label="Last 30 days" value={usd(stats.last30Total)} />
          <Stat label="All-time" value={usd(stats.totalCost)} sub={`${stats.totalMessages} msgs`} />
        </section>

        <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-medium text-zinc-500">Last 7 days</h2>
          <div className="flex items-stretch gap-2">
            {stats.last7.map((d) => (
              <DayBar key={d.date} d={d} max={maxDay} />
            ))}
          </div>
        </section>

        <WeeklyTrend weeks={stats.byWeek} />


        <section className="grid gap-6 md:grid-cols-2">
          <Table title="By project" rows={stats.byProject.slice(0, 8)} />
          <Table title="By model" rows={stats.byModel} keyTransform={shortModel} />
        </section>

        <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-medium text-zinc-500">Recent sessions</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-zinc-400">
                <tr>
                  <th className="py-2 pr-4 font-medium">Project</th>
                  <th className="py-2 pr-4 font-medium">Ended</th>
                  <th className="py-2 pr-4 font-medium">Duration</th>
                  <th className="py-2 pr-4 font-medium">Msgs</th>
                  <th className="py-2 pr-4 font-medium text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {stats.recentSessions.map((s) => (
                  <SessionRow key={s.sessionId} s={s} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

function WeeklyTrend({ weeks }: { weeks: WeekBucket[] }) {
  const max = Math.max(...weeks.map((w) => w.cost), 0.0001);
  const closed = weeks.filter((w) => !w.isCurrent);
  const last = closed[closed.length - 1];
  const prev = closed[closed.length - 2];
  const wow = prev && prev.cost > 0 ? ((last.cost - prev.cost) / prev.cost) * 100 : null;
  const avgClosed =
    closed.length > 0 ? closed.reduce((a, w) => a + w.cost, 0) / closed.length : 0;

  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium text-zinc-500">Weekly trend (last 8 weeks)</h2>
        <div className="flex items-baseline gap-4 text-xs text-zinc-500">
          <span>
            Avg/wk: <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{usd(avgClosed)}</span>
          </span>
          {wow !== null && (
            <span
              className={
                wow >= 0
                  ? "rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                  : "rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
              }
            >
              {wow >= 0 ? "▲" : "▼"} {Math.abs(wow).toFixed(0)}% WoW
            </span>
          )}
        </div>
      </div>
      <div className="flex items-stretch gap-2">
        {weeks.map((w) => (
          <WeekBar key={w.weekStart} w={w} max={max} />
        ))}
      </div>
    </section>
  );
}

function WeekBar({ w, max }: { w: WeekBucket; max: number }) {
  const h = w.cost > 0 ? Math.max(4, Math.round((w.cost / max) * 100)) : 0;
  const multiplier = w.cost / WEEKLY_SUBSCRIPTION;
  const barColor = w.isCurrent
    ? "bg-emerald-300 dark:bg-emerald-500/60"
    : "bg-emerald-500/80 dark:bg-emerald-400/70";
  return (
    <div className="flex flex-1 flex-col items-center gap-1">
      <div className="text-[10px] tabular-nums text-zinc-500">{usd(w.cost)}</div>
      <div className="text-[9px] tabular-nums text-emerald-700 dark:text-emerald-400">
        {w.cost > 0 ? `${multiplier.toFixed(1)}×` : ""}
      </div>
      <div className="flex h-32 w-full items-end">
        <div className={`w-full rounded-t ${barColor}`} style={{ height: `${h}%` }} />
      </div>
      <div className="text-[10px] text-zinc-500">{w.label}</div>
      {w.isCurrent && <div className="text-[9px] uppercase tracking-wide text-zinc-400">in progress</div>}
    </div>
  );
}

function PlanROI({ mtd }: { mtd: number }) {
  const multiplier = mtd / PLAN.monthlyUSD;
  const savings = mtd - PLAN.monthlyUSD;
  const now = new Date();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const projected = (mtd / Math.max(dayOfMonth, 1)) * daysInMonth;
  return (
    <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
            {PLAN.name} ROI · month-to-date
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="text-3xl font-semibold tabular-nums text-emerald-900 dark:text-emerald-100">
              {multiplier.toFixed(1)}×
            </span>
            <span className="text-sm text-emerald-800/80 dark:text-emerald-200/80">
              value extracted vs subscription cost
            </span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-6 text-sm">
          <MiniStat label="Used (list price)" value={usd(mtd)} />
          <MiniStat label="Projected (mo end)" value={usd(projected)} />
          <MiniStat
            label={savings >= 0 ? "Saved vs API" : "Headroom"}
            value={usd(Math.abs(savings))}
            tone={savings >= 0 ? "positive" : "neutral"}
          />
        </div>
      </div>
    </section>
  );
}

function MiniStat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "positive" | "neutral";
}) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-emerald-700/80 dark:text-emerald-300/80">
        {label}
      </div>
      <div
        className={`mt-0.5 text-lg font-semibold tabular-nums ${
          tone === "positive"
            ? "text-emerald-700 dark:text-emerald-300"
            : "text-emerald-900 dark:text-emerald-100"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-zinc-500">{sub}</div>}
    </div>
  );
}

function DayBar({ d, max }: { d: DayBucket; max: number }) {
  const h = d.cost > 0 ? Math.max(4, Math.round((d.cost / max) * 100)) : 0;
  const label = d.date.slice(5);
  return (
    <div className="flex flex-1 flex-col items-center gap-1">
      <div className="text-[10px] tabular-nums text-zinc-500">{usd(d.cost)}</div>
      <div className="flex h-32 w-full items-end">
        <div
          className="w-full rounded-t bg-emerald-500/80 dark:bg-emerald-400/70"
          style={{ height: `${h}%` }}
        />
      </div>
      <div className="text-[10px] text-zinc-500">{label}</div>
    </div>
  );
}

function Table({
  title,
  rows,
  keyTransform,
}: {
  title: string;
  rows: GroupBucket[];
  keyTransform?: (s: string) => string;
}) {
  const total = rows.reduce((a, r) => a + r.cost, 0) || 1;
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-3 text-sm font-medium text-zinc-500">{title}</h2>
      <ul className="space-y-2">
        {rows.map((r) => {
          const pct = (r.cost / total) * 100;
          return (
            <li key={r.key} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">
                  {keyTransform ? keyTransform(r.key) : r.key}
                </span>
                <span className="shrink-0 tabular-nums text-zinc-500">
                  {usd(r.cost)} · {compact(r.messages)} msgs
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full bg-zinc-900 dark:bg-zinc-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </li>
          );
        })}
        {rows.length === 0 && <li className="text-sm text-zinc-500">No data yet.</li>}
      </ul>
    </div>
  );
}

function SessionRow({ s }: { s: SessionBucket }) {
  return (
    <tr>
      <td className="py-2 pr-4 font-medium">{s.project}</td>
      <td className="py-2 pr-4 text-zinc-500">{relTime(s.endTs)}</td>
      <td className="py-2 pr-4 tabular-nums text-zinc-500">{s.durationMin}m</td>
      <td className="py-2 pr-4 tabular-nums text-zinc-500">{s.messages}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{usd(s.cost)}</td>
    </tr>
  );
}
