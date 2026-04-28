#!/usr/bin/env node
// Idempotent merge of hooks/hooks.json into ~/.claude/settings.json.
// Adds missing entries; removes any prior stopclaud entries first so reinstall is clean.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PLUGIN_DIR = path.join(os.homedir(), '.claude', 'stopclaud-plugin');
const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const FRAGMENT = path.join(PLUGIN_DIR, 'hooks', 'hooks.json');

const mode = process.argv[2] || 'install'; // install | uninstall

function isStopclaudCmd(s) {
  return typeof s === 'string' && s.includes('stopclaud') && s.includes('.mjs');
}

function pruneStopclaud(hooksObj) {
  for (const eventKey of Object.keys(hooksObj)) {
    const arr = hooksObj[eventKey];
    if (!Array.isArray(arr)) continue;
    const filtered = arr
      .map(group => {
        if (!group || !Array.isArray(group.hooks)) return group;
        const inner = group.hooks.filter(h => !isStopclaudCmd(h?.command));
        return inner.length ? { ...group, hooks: inner } : null;
      })
      .filter(Boolean);
    if (filtered.length) hooksObj[eventKey] = filtered;
    else delete hooksObj[eventKey];
  }
  return hooksObj;
}

function main() {
  let settings;
  try { settings = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); }
  catch (e) {
    console.error(`Could not read ${SETTINGS}: ${e.message}`);
    process.exit(1);
  }

  settings.hooks = settings.hooks || {};
  pruneStopclaud(settings.hooks);

  if (mode === 'install') {
    const fragment = JSON.parse(fs.readFileSync(FRAGMENT, 'utf8'));
    for (const [event, groups] of Object.entries(fragment)) {
      settings.hooks[event] = (settings.hooks[event] || []).concat(groups);
    }
  }

  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');
  console.log(`${mode === 'install' ? 'Installed' : 'Removed'} stopclaud hooks in ${SETTINGS}`);
}

main();
