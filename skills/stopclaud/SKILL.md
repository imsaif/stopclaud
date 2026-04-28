---
name: stopclaud
description: Show stopclaud usage status, override the limit for the current session, reset the daily counter, or recalibrate thresholds from transcript history. Use when the user types /stopclaud, /stopclaud status, /stopclaud override, /stopclaud reset, /stopclaud calibrate — or asks how much Claude Code time/tokens they've used today, why a tool call was blocked by stopclaud, or wants to unlock a blocked session.
user-invocable: true
---

# stopclaud

stopclaud governs Claude Code usage to protect the developer's wallet and sanity. It tracks per-session wall-clock time, concurrent terminal count, and aggregate daily tokens; warns at soft thresholds; and hard-blocks tool calls at the limit via a `PreToolUse` hook.

The script lives at `~/.claude/stopclaud-plugin/bin/stopclaud.mjs` (plugin code). User-tunable state — config, daily counter, sessions, overrides — lives at `~/.claude/stopclaud/`.

## Subcommands

When invoked, parse the user's argument (defaults to `status` if none given) and run the matching shell command. Always show the script's stdout/stderr to the user verbatim.

### `status` (default)
```
node ~/.claude/stopclaud-plugin/bin/stopclaud.mjs status
```
Print the output. Offer a brief one-line interpretation (e.g. "you're at 40% of the daily token limit").

### `override`
Unlock the current session so tool calls bypass stopclaud limits for the rest of today. Pass the session id explicitly:
```
node ~/.claude/stopclaud-plugin/bin/stopclaud.mjs override <SESSION_ID>
```
If you don't know the session id, run `status` first and pick the most recent session, or ask the user.

### `reset`
Zero the daily token counter and clear all overrides. Use only when explicitly asked:
```
node ~/.claude/stopclaud-plugin/bin/stopclaud.mjs reset
```

### `calibrate`
Analyze transcript history under `~/.claude/projects/` and suggest data-driven thresholds (warn = user's p75, block = user's p95):
```
node ~/.claude/stopclaud-plugin/bin/stopclaud.mjs calibrate
```
Append `--apply` to write the suggested thresholds into `~/.claude/stopclaud/config.json`. Note: session-duration percentiles are unreliable because Claude Code session files span resume gaps — surface that caveat and recommend keeping the daily-tokens suggestion only.

## Config
Thresholds live in `~/.claude/stopclaud/config.json`. To change them, read that file, edit the relevant fields, and confirm.

## Uninstall
Run `~/.claude/stopclaud-plugin/uninstall.sh` (add `--purge` to also delete state).
