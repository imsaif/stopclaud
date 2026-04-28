#!/usr/bin/env bash
set -euo pipefail

PLUGIN_DIR="$HOME/.claude/stopclaud-plugin"
STATE_DIR="$HOME/.claude/stopclaud"
SKILLS_DIR="$HOME/.claude/skills"

echo "stopclaud install"
echo "─────────────────"

# 1. Seed state dir.
mkdir -p "$STATE_DIR/sessions"
if [ ! -f "$STATE_DIR/config.json" ]; then
  cp "$PLUGIN_DIR/config/default-config.json" "$STATE_DIR/config.json"
  echo "✓ Seeded $STATE_DIR/config.json from defaults"
else
  echo "✓ Existing config preserved at $STATE_DIR/config.json"
fi

# 2. Symlink skill into the harness's skill dir (replace any existing entry).
mkdir -p "$SKILLS_DIR"
rm -rf "$SKILLS_DIR/stopclaud"
ln -s "$PLUGIN_DIR/skills/stopclaud" "$SKILLS_DIR/stopclaud"
echo "✓ Linked skill: $SKILLS_DIR/stopclaud → $PLUGIN_DIR/skills/stopclaud"

# 3. Patch settings.json hooks (idempotent).
node "$PLUGIN_DIR/bin/install-hooks.mjs" install

echo ""
echo "Done. Restart any running Claude Code sessions for hooks to take effect."
echo "Try: /stopclaud status"
