# stopclaud

A Claude Code usage governor. Tracks per-session wall-clock time, concurrent terminal count, and aggregate daily token usage. Warns at soft thresholds. Hard-blocks tool calls (`PreToolUse` exit code 2) at the hard limit. Cooperative — does not kill processes.

## Layout

```
stopclaud-plugin/                  ← plugin code (this directory, portable)
├── .claude-plugin/plugin.json
├── skills/stopclaud/SKILL.md      ← /stopclaud slash command
├── bin/
│   ├── stopclaud.mjs              ← main script (Node, no deps)
│   └── install-hooks.mjs          ← settings.json patcher
├── config/default-config.json     ← seed for first install
├── hooks/hooks.json               ← merged into ~/.claude/settings.json
├── install.sh
└── uninstall.sh

~/.claude/stopclaud/                ← user state (separate, preserved across upgrades)
├── config.json                     ← user-tunable thresholds
├── daily.json
├── sessions/
└── overrides.json
```

## Install

```
~/.claude/stopclaud-plugin/install.sh
```

What it does (idempotent — safe to re-run):
1. Seeds `~/.claude/stopclaud/config.json` from defaults if missing (existing config is preserved).
2. Symlinks `~/.claude/skills/stopclaud` → the bundled skill.
3. Adds three entries to `~/.claude/settings.json` under `hooks` (`SessionStart`, `PreToolUse`, `PostToolUse`).

Restart any running Claude Code sessions for hooks to take effect.

## Uninstall

```
~/.claude/stopclaud-plugin/uninstall.sh           # leaves state intact
~/.claude/stopclaud-plugin/uninstall.sh --purge   # also deletes ~/.claude/stopclaud/
```

Removes the symlink and the three hook entries from `settings.json`. To remove the plugin code itself: `rm -rf ~/.claude/stopclaud-plugin`.

## Default thresholds

| Limit             | Warn      | Block     |
|-------------------|-----------|-----------|
| Session wall-time | 60 min    | 120 min   |
| Concurrent claude | 3         | 5         |
| Daily tokens      | 2,000,000 | 5,000,000 |

These are placeholders, not research-backed. Run `/stopclaud calibrate` once you have at least a week of usage to recompute them from your own p75/p95.

## Slash commands

- `/stopclaud status` — show today's usage, concurrent count, known sessions, and thresholds.
- `/stopclaud override` — unlock the current session so tool calls bypass limits until midnight.
- `/stopclaud reset` — zero the daily counter and clear overrides.
- `/stopclaud calibrate [--apply]` — suggest thresholds based on `~/.claude/projects/` transcript history.

## How it works

- Token tally: `PostToolUse` hook tails the session's JSONL transcript, sums `input_tokens + output_tokens + cache_creation_input_tokens` from the latest assistant turn's `usage` block (cache reads excluded — already discounted), increments `daily.json` and `sessions/<id>.json`.
- Hard block: `PreToolUse` hook checks limits, exits 2 with a stderr cooldown message. The harness reports the tool call as blocked.
- Concurrency: `pgrep -x claude | wc -l`.
- State path can be overridden with `STOPCLAUD_STATE=/path/to/dir`.

## Notes

- Hooks must live at the root of `~/.claude/settings.json` — Claude Code's plugin format does not support declaring hooks inside `plugin.json`. The install script patches settings.json on your behalf.
- "Plugin" here means the directory layout matches the format used by official Claude Code plugins (`.claude-plugin/plugin.json`, bundled `skills/`). The plugin is not yet published to a marketplace.
