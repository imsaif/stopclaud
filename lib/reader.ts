import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { costUSD, type Usage } from "./pricing";

export type AssistantEvent = {
  ts: number; // epoch ms
  date: string; // YYYY-MM-DD (local)
  model: string;
  cwd: string;
  project: string; // basename of cwd
  sessionId: string;
  usage: Usage;
  cost: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

const PROJECTS_DIR = path.join(os.homedir(), ".claude", "projects");

async function listJsonl(): Promise<string[]> {
  const files: string[] = [];
  let dirs: string[];
  try {
    dirs = await fs.readdir(PROJECTS_DIR);
  } catch {
    return files;
  }
  for (const d of dirs) {
    const full = path.join(PROJECTS_DIR, d);
    let stat;
    try {
      stat = await fs.stat(full);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    const entries = await fs.readdir(full);
    for (const e of entries) {
      if (e.endsWith(".jsonl")) files.push(path.join(full, e));
    }
  }
  return files;
}

function localDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function projectFromCwd(cwd: string): string {
  if (!cwd) return "(unknown)";
  const base = path.basename(cwd);
  return base || cwd;
}

async function parseFile(file: string): Promise<AssistantEvent[]> {
  const events: AssistantEvent[] = [];
  let raw: string;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch {
    return events;
  }
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let d: Record<string, unknown>;
    try {
      d = JSON.parse(line);
    } catch {
      continue;
    }
    if (d.type !== "assistant") continue;
    const msg = d.message as
      | { model?: string; usage?: Usage }
      | undefined;
    if (!msg?.usage) continue;
    const tsRaw = d.timestamp as string | undefined;
    if (!tsRaw) continue;
    const ts = Date.parse(tsRaw);
    if (Number.isNaN(ts)) continue;
    const model = msg.model ?? "unknown";
    const cwd = (d.cwd as string) ?? "";
    const sessionId = (d.sessionId as string) ?? "";
    const u = msg.usage;
    const cost = costUSD(model, u);
    const ephSum =
      (u.cache_creation?.ephemeral_5m_input_tokens ?? 0) +
      (u.cache_creation?.ephemeral_1h_input_tokens ?? 0);
    const cacheWriteTokens =
      ephSum > 0 ? ephSum : u.cache_creation_input_tokens ?? 0;
    events.push({
      ts,
      date: localDate(ts),
      model,
      cwd,
      project: projectFromCwd(cwd),
      sessionId,
      usage: u,
      cost,
      inputTokens: u.input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0,
      cacheReadTokens: u.cache_read_input_tokens ?? 0,
      cacheWriteTokens,
    });
  }
  return events;
}

export async function readAllEvents(): Promise<AssistantEvent[]> {
  const files = await listJsonl();
  const all = await Promise.all(files.map(parseFile));
  return all.flat().sort((a, b) => a.ts - b.ts);
}
