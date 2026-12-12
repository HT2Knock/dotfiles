#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const READER = new URL('./read-teams-idb.js', import.meta.url);
const BROWSE = process.env.TEAMS_BROWSE || 'browse';
const DEBUG = process.env.TEAMS_DEBUG === '1';

function usage() {
  console.error(`usage:
  teams chats [--limit N] [--query TEXT] [--table]
  teams messages <id|name> [--limit N] [--since ISO] [--table]
  teams search <text> [--chat NAME] [--limit N] [--table]
  teams unread [--limit N] [--table]
  teams mentions [--all] [--limit N] [--table]
  teams threads [--limit N] [--table]
  teams doctor

env:
  TEAMS_TAB     page URL substring to select (default teams.cloud.microsoft)
  TEAMS_BROWSE  browse binary (default browse)`);
  process.exit(2);
}

function argValue(args, name) {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
}
const hasFlag = (args, name) => args.includes(name);

function browse(args, opts = {}) {
  if (DEBUG) console.error('[teams] browse', args.slice(0, 2).join(' '));
  return execFileSync(BROWSE, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

function findTab() {
  const data = JSON.parse(browse(['tabs', 'list']));
  const needle = process.env.TEAMS_TAB || 'teams.cloud.microsoft';
  const tab = (data.tabs || []).find((t) => (t.url || '').includes(needle));
  if (!tab) throw new Error(`No tab with "${needle}". Open Teams in Helium.`);
  return tab.tab;
}

function evaluate(expression) {
  const tab = findTab();
  const out = browse(['eval', String(tab), expression, '--world', 'main', '--timeout', '90000']);
  try { return JSON.parse(out); } catch { return out.trim(); }
}

function table(mode, data) {
  const pad = (s, n) => String(s ?? '').slice(0, n).padEnd(n);
  if (mode === 'messages' && data.messages) {
    console.log(`${data.title}  (${data.total} messages)`);
    for (const m of data.messages) console.log(`${m.at.slice(0, 16).replace('T', ' ')}  ${pad(m.from, 20)}  ${m.text}`);
    return;
  }
  const rows = data.chats || data.mentions || data.results || [];
  if (!rows.length) { console.log('no rows'); return; }
  if (mode === 'mentions') {
    for (const r of rows) console.log(`${r.at.slice(0, 16).replace('T', ' ')}  ${pad(r.chat, 28)}  ${pad(r.from, 18)}  ${r.text}`);
    return;
  }
  for (const r of rows) {
    const unread = r.unread ? ` (${r.unread} unread)` : '';
    console.log(`${(r.lastAt || r.at || '').slice(0, 16).replace('T', ' ')}  ${pad(r.title || r.chat, 44)}${unread}  ${r.preview || r.text || ''}`);
  }
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd || cmd === '-h' || cmd === '--help') usage();

const limit = Number(argValue(args, '--limit') || 20);
const since = argValue(args, '--since');
const asTable = hasFlag(args, '--table');
const positional = args.filter((a, i) => !a.startsWith('--') && !['--limit', '--since', '--chat', '--query'].includes(args[i - 1]));

let config;
if (cmd === 'chats') config = { mode: 'chats', limit, query: argValue(args, '--query') };
else if (cmd === 'messages') { if (!positional[0]) usage(); config = { mode: 'messages', chat: positional[0], limit, since }; }
else if (cmd === 'search') { if (!positional[0]) usage(); config = { mode: 'search', query: positional[0], chat: argValue(args, '--chat'), limit }; }
else if (cmd === 'unread') config = { mode: 'unread', limit };
else if (cmd === 'mentions') config = { mode: 'mentions', limit, all: hasFlag(args, '--all') };
else if (cmd === 'threads') config = { mode: 'threads', limit };
else if (cmd === 'raw') config = JSON.parse(positional[0] || '{}');
else if (cmd === 'doctor') config = { mode: 'chats', limit: 1 };
else usage();

const source = readFileSync(READER, 'utf8');
const expression = source.replace('__CONFIG__', JSON.stringify(config));
const data = evaluate(expression);

if (cmd === 'doctor') {
  const ok = data && !data.error;
  console.log(JSON.stringify({ ok, transport: 'browse', chats: data?.chatCount, chains: data?.chainCount, error: data?.error }, null, 2));
  process.exit(ok ? 0 : 1);
}
if (data && data.error) {
  console.error('error:', data.error);
  process.exit(1);
}
if (asTable) table(cmd === 'raw' ? config.mode : cmd, data);
else console.log(JSON.stringify(data, null, 2));

process.exit(0);
