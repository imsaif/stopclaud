#!/usr/bin/env bash
set -euo pipefail

PLUGIN_DIR="$HOME/.claude/stopclaud-plugin"
STATE_DIR="$HOME/.claude/stopclaud"
SKILLS_DIR="$HOME/.claude/skills"
PURGE="${1:-}"

echo "stopclaud uninstall"
echo "───────────────────"

# 1. Remove the skill symlink (only if it points at our plugin).
if [ -L "$SKILLS_DIR/stopclaud" ]; then
  rm -f "$SKILLS_DIR/stopclaud"
  echo "✓ Removed skill symlink"
elif [ -e "$SKILLS_DIR/stopclaud" ]; then
  echo "! $SKILLS_DIR/stopclaud is not a symlink — leaving it alone"
fi

# 2. Strip stopclaud hook entries from settings.json.
node "$PLUGIN_DIR/bin/install-hooks.mjs" uninstall

# 3. Optionally purge state.
if [ "$PURGE" = "--purge" ]; then
  rm -rf "$STATE_DIR"
  echo "✓ Purged state at $STATE_DIR"
else
  echo "ℹ State preserved at $STATE_DIR (re-run with --purge to delete it)"
fi

echo ""
echo "To remove the plugin code itself: rm -rf $PLUGIN_DIR"
