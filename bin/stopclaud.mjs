#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execSync } from 'node:child_process';

const STATE = process.env.STOPCLAUD_STATE || path.join(os.homedir(), '.claude', 'stopclaud');
const SESS_DIR = path.join(STATE, 'sessions');
const CONFIG_PATH = path.join(STATE, 'config.json');
const DAILY_PATH = path.join(STATE, 'daily.json');
const OVERRIDES_PATH = path.join(STATE, 'overrides.json');

const DEFAULT_CONFIG = {
  session: { warnMinutes: 60, blockMinutes: 120 },
  concurrent: { warn: 3, block: 5 },
  dailyTokens: { warn: 2_000_000, block: 5_000_000 },
};

function readJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
function writeJSON(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
function loadConfig() {
  const c = readJSON(CONFIG_PATH, null);
  return c || DEFAULT_CONFIG;
}
function loadDaily() {
  const d = readJSON(DAILY_PATH, null);
  if (!d || d.date !== today()) {
    const fresh = { date: today(), total_tokens: 0 };
    writeJSON(DAILY_PATH, fresh);
    return fresh;
  }
  return d;
}
function saveDaily(d) { writeJSON(DAILY_PATH, d); }
function loadOverrides() { return readJSON(OVERRIDES_PATH, { date: today(), sessions: [] }); }
function saveOverrides(o) { writeJSON(OVERRIDES_PATH, o); }
function sessionPath(id) { return path.join(SESS_DIR, `${id}.json`); }
function loadSession(id) { return readJSON(sessionPath(id), null); }
function saveSession(id, s) { writeJSON(sessionPath(id), s); }

function concurrentCount() {
  try {
    const out = execSync('pgrep -x claude 2>/dev/null | wc -l', { encoding: 'utf8' }).trim();
    return parseInt(out, 10) || 0;
  } catch { return 0; }
}

function readStdin() {
  try {
    const buf = fs.readFileSync(0, 'utf8');
    return buf ? JSON.parse(buf) : {};
  } catch { return {}; }
}

// Tail last ~32KB of a JSONL file and return parsed lines.
function tailJsonl(p, bytes = 32768) {
  try {
    const fd = fs.openSync(p, 'r');
    const stat = fs.fstatSync(fd);
    const start = Math.max(0, stat.size - bytes);
    const buf = Buffer.alloc(stat.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    const lines = buf.toString('utf8').split('\n').filter(Boolean);
    const parsed = [];
    for (const line of lines) {
      try { parsed.push(JSON.parse(line)); } catch {}
    }
    return parsed;
  } catch { return []; }
}

function latestUsageTokens(transcriptPath) {
  if (!transcriptPath) return 0;
  const entries = tailJsonl(transcriptPath);
  for (let i = entries.length - 1; i >= 0; i--) {
    const u = entries[i]?.message?.usage;
    if (u) {
      return (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);
    }
  }
  return 0;
}

function isOverridden(sessionId) {
  const o = loadOverrides();
  if (o.date !== today()) return false;
  return o.sessions.includes(sessionId);
}

function fmtNum(n) { return n.toLocaleString('en-US'); }

// ---------- subcommands ----------

function cmdSessionStart() {
  const input = readStdin();
  const id = input.session_id || input.sessionId || process.env.CLAUDE_SESSION_ID || 'unknown';
  saveSession(id, { startedAt: Date.now(), lastTickAt: Date.now(), tokens: 0 });
  // Roll daily counter if needed.
  loadDaily();
  // Prune session files older than 24h.
  try {
    for (const f of fs.readdirSync(SESS_DIR)) {
      const fp = path.join(SESS_DIR, f);
      const st = fs.statSync(fp);
      if (Date.now() - st.mtimeMs > 24 * 3600 * 1000) fs.unlinkSync(fp);
    }
  } catch {}
  // Roll overrides if stale.
  const o = loadOverrides();
  if (o.date !== today()) saveOverrides({ date: today(), sessions: [] });
  process.exit(0);
}

function cmdPreTool() {
  const input = readStdin();
  const id = input.session_id || input.sessionId || 'unknown';
  const cfg = loadConfig();

  if (isOverridden(id)) process.exit(0);

  const sess = loadSession(id) || { startedAt: Date.now(), lastTickAt: Date.now(), tokens: 0 };
  const ageMin = (Date.now() - sess.startedAt) / 60000;
  const concurrent = concurrentCount();
  const daily = loadDaily();

  const reasons = [];
  let block = false, warn = false;

  if (ageMin >= cfg.session.blockMinutes) { block = true; reasons.push(`session ${ageMin.toFixed(0)}m ≥ ${cfg.session.blockMinutes}m`); }
  else if (ageMin >= cfg.session.warnMinutes) { warn = true; reasons.push(`session ${ageMin.toFixed(0)}m ≥ ${cfg.session.warnMinutes}m`); }

  if (concurrent >= cfg.concurrent.block) { block = true; reasons.push(`${concurrent} concurrent ≥ ${cfg.concurrent.block}`); }
  else if (concurrent >= cfg.concurrent.warn) { warn = true; reasons.push(`${concurrent} concurrent ≥ ${cfg.concurrent.warn}`); }

  if (daily.total_tokens >= cfg.dailyTokens.block) { block = true; reasons.push(`${fmtNum(daily.total_tokens)} tokens ≥ ${fmtNum(cfg.dailyTokens.block)}`); }
  else if (daily.total_tokens >= cfg.dailyTokens.warn) { warn = true; reasons.push(`${fmtNum(daily.total_tokens)} tokens ≥ ${fmtNum(cfg.dailyTokens.warn)}`); }

  if (block) {
    process.stderr.write(`🛑 stopclaud blocked tool call: ${reasons.join('; ')}. Run /stopclaud override to unlock this session, or /stopclaud reset to zero the daily counter.\n`);
    process.exit(2);
  }
  if (warn) {
    process.stderr.write(`⚠️  stopclaud warning: ${reasons.join('; ')}\n`);
  }
  process.exit(0);
}

function cmdPostTool() {
  const input = readStdin();
  const id = input.session_id || input.sessionId || 'unknown';
  const transcript = input.transcript_path || input.transcriptPath;
  const tokens = latestUsageTokens(transcript);
  if (tokens > 0) {
    const sess = loadSession(id) || { startedAt: Date.now(), lastTickAt: Date.now(), tokens: 0 };
    sess.tokens += tokens;
    sess.lastTickAt = Date.now();
    saveSession(id, sess);
    const daily = loadDaily();
    daily.total_tokens += tokens;
    saveDaily(daily);
  }
  process.exit(0);
}

function cmdStatus() {
  const cfg = loadConfig();
  const daily = loadDaily();
  const concurrent = concurrentCount();
  let sessions = [];
  try {
    for (const f of fs.readdirSync(SESS_DIR)) {
      const s = readJSON(path.join(SESS_DIR, f), null);
      if (s) sessions.push({ id: f.replace(/\.json$/, ''), ...s });
    }
  } catch {}
  const lines = [];
  lines.push('stopclaud status');
  lines.push('────────────────');
  lines.push(`Date:           ${daily.date}`);
  lines.push(`Daily tokens:   ${fmtNum(daily.total_tokens)} / warn ${fmtNum(cfg.dailyTokens.warn)} / block ${fmtNum(cfg.dailyTokens.block)}`);
  lines.push(`Concurrent:     ${concurrent} / warn ${cfg.concurrent.warn} / block ${cfg.concurrent.block}`);
  lines.push(`Sessions known: ${sessions.length}`);
  for (const s of sessions) {
    const ageMin = ((Date.now() - s.startedAt) / 60000).toFixed(0);
    lines.push(`  • ${s.id.slice(0, 8)}…  age ${ageMin}m  tokens ${fmtNum(s.tokens || 0)}`);
  }
  lines.push(`Per-session:    warn ${cfg.session.warnMinutes}m / block ${cfg.session.blockMinutes}m`);
  const o = loadOverrides();
  if (o.sessions.length) lines.push(`Overrides:      ${o.sessions.length} session(s) unlocked today`);
  process.stdout.write(lines.join('\n') + '\n');
}

function cmdOverride(sessionIdArg) {
  const id = sessionIdArg || process.env.CLAUDE_SESSION_ID;
  if (!id) {
    process.stderr.write('Usage: stopclaud override <sessionId>\nPass the current session id (visible in /stopclaud status).\n');
    process.exit(1);
  }
  const o = loadOverrides();
  if (o.date !== today()) { o.date = today(); o.sessions = []; }
  if (!o.sessions.includes(id)) o.sessions.push(id);
  saveOverrides(o);
  process.stdout.write(`Override set for session ${id}. Tool calls will bypass stopclaud limits until midnight or /stopclaud reset.\n`);
}

function cmdReset() {
  saveDaily({ date: today(), total_tokens: 0 });
  saveOverrides({ date: today(), sessions: [] });
  process.stdout.write('stopclaud: daily counter and overrides reset.\n');
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[idx];
}

function roundTokens(n) {
  if (n >= 1_000_000) return Math.round(n / 100_000) * 100_000;
  if (n >= 100_000) return Math.round(n / 10_000) * 10_000;
  return Math.round(n / 1_000) * 1_000;
}

function cmdCalibrate(args) {
  const apply = args.includes('--apply');
  const projectsDir = path.join(os.homedir(), '.claude', 'projects');
  const sessions = []; // { date, durationMin, tokens }

  let dirs = [];
  try { dirs = fs.readdirSync(projectsDir); } catch {
    process.stderr.write(`No transcripts found at ${projectsDir}.\n`);
    process.exit(1);
  }

  for (const d of dirs) {
    const dp = path.join(projectsDir, d);
    let files = [];
    try {
      const st = fs.statSync(dp);
      if (!st.isDirectory()) continue;
      files = fs.readdirSync(dp).filter(f => f.endsWith('.jsonl'));
    } catch { continue; }

    for (const f of files) {
      const fp = path.join(dp, f);
      let text;
      try { text = fs.readFileSync(fp, 'utf8'); } catch { continue; }
      let firstTs = null, lastTs = null, tokens = 0;
      for (const line of text.split('\n')) {
        if (!line) continue;
        let obj;
        try { obj = JSON.parse(line); } catch { continue; }
        const ts = obj.timestamp ? Date.parse(obj.timestamp) : null;
        if (ts) {
          if (firstTs === null || ts < firstTs) firstTs = ts;
          if (lastTs === null || ts > lastTs) lastTs = ts;
        }
        const u = obj?.message?.usage;
        if (u) {
          tokens += (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);
        }
      }
      if (firstTs === null || tokens < 1000) continue;
      const durationMin = (lastTs - firstTs) / 60000;
      const date = new Date(firstTs).toISOString().slice(0, 10);
      sessions.push({ date, durationMin, tokens });
    }
  }

  if (sessions.length < 5) {
    process.stdout.write(`Only ${sessions.length} usable session(s) found in transcripts. Need at least 5 for meaningful calibration. Come back after a few more days of usage.\n`);
    process.exit(0);
  }

  const byDate = new Map();
  for (const s of sessions) {
    byDate.set(s.date, (byDate.get(s.date) || 0) + s.tokens);
  }
  const dailyTotals = [...byDate.values()].sort((a, b) => a - b);
  const durations = sessions.map(s => s.durationMin).sort((a, b) => a - b);
  const sessionTokens = sessions.map(s => s.tokens).sort((a, b) => a - b);

  const fmtN = n => n.toLocaleString('en-US');
  const fmtM = n => `${n.toFixed(0)}m`;

  const lines = [];
  lines.push('stopclaud calibrate — based on your transcript history');
  lines.push('─────────────────────────────────────────────────────');
  lines.push(`Sessions analyzed:   ${sessions.length}`);
  lines.push(`Days with activity:  ${byDate.size}`);
  lines.push(`Date range:          ${[...byDate.keys()].sort()[0]} → ${[...byDate.keys()].sort().slice(-1)[0]}`);
  lines.push('');
  lines.push('Daily tokens:');
  lines.push(`  p50 ${fmtN(percentile(dailyTotals, 0.5))}   p75 ${fmtN(percentile(dailyTotals, 0.75))}   p95 ${fmtN(percentile(dailyTotals, 0.95))}   max ${fmtN(dailyTotals[dailyTotals.length - 1])}`);
  lines.push('Session duration:');
  lines.push(`  p50 ${fmtM(percentile(durations, 0.5))}   p75 ${fmtM(percentile(durations, 0.75))}   p95 ${fmtM(percentile(durations, 0.95))}   max ${fmtM(durations[durations.length - 1])}`);
  lines.push('Session tokens:');
  lines.push(`  p50 ${fmtN(percentile(sessionTokens, 0.5))}   p75 ${fmtN(percentile(sessionTokens, 0.75))}   p95 ${fmtN(percentile(sessionTokens, 0.95))}   max ${fmtN(sessionTokens[sessionTokens.length - 1])}`);
  lines.push('');

  const suggested = {
    session: {
      warnMinutes: Math.max(15, Math.round(percentile(durations, 0.75) / 5) * 5),
      blockMinutes: Math.max(30, Math.round(percentile(durations, 0.95) / 5) * 5),
    },
    concurrent: loadConfig().concurrent,
    dailyTokens: {
      warn: Math.max(100_000, roundTokens(percentile(dailyTotals, 0.75))),
      block: Math.max(200_000, roundTokens(percentile(dailyTotals, 0.95))),
    },
  };

  lines.push('Suggested thresholds (warn = your p75, block = your p95):');
  lines.push(`  session.warnMinutes:   ${suggested.session.warnMinutes}`);
  lines.push(`  session.blockMinutes:  ${suggested.session.blockMinutes}`);
  lines.push(`  dailyTokens.warn:      ${fmtN(suggested.dailyTokens.warn)}`);
  lines.push(`  dailyTokens.block:     ${fmtN(suggested.dailyTokens.block)}`);
  lines.push('  concurrent:            unchanged (no historical data — process counts were never recorded)');
  lines.push('');
  if (apply) {
    writeJSON(CONFIG_PATH, suggested);
    lines.push(`✓ Applied to ${CONFIG_PATH}`);
  } else {
    lines.push('Run with --apply to write these to config.json, or edit ~/.claude/stopclaud/config.json by hand.');
  }
  process.stdout.write(lines.join('\n') + '\n');
}

const [, , sub, ...rest] = process.argv;
switch (sub) {
  case 'sessionstart': cmdSessionStart(); break;
  case 'pretool':      cmdPreTool(); break;
  case 'posttool':     cmdPostTool(); break;
  case 'status':       cmdStatus(); break;
  case 'override':     cmdOverride(rest[0]); break;
  case 'reset':        cmdReset(); break;
  case 'calibrate':    cmdCalibrate(rest); break;
  default:
    process.stderr.write(`Usage: stopclaud <sessionstart|pretool|posttool|status|override|reset|calibrate>\n`);
    process.exit(1);
}
