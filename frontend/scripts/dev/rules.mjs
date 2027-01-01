#!/usr/bin/env node
/**
 * The pages a session reads before it works (CLAUDE.md, .claude/, docs/HANDOVER.md) name only what is there, and stay short. Between 23 December
 * 2026 and 1 January 2027 the rules doubled, line by line, each of them worth having; a file they sent people to had moved, and some twenty
 * other lines had stopped being true. Part of `npm run lint`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The most each may hold, in bytes: as it was on 1 January 2027 and a tenth more. To add a line, cut one. */
export const ROOM = { 'CLAUDE.md': 8_200, '.claude/rules/': 27_500, 'docs/HANDOVER.md': 20_000 };

/** PURE. What a page names between backticks: { files, words }. Places with a <blank> to fill in, and addresses from the root of a machine, are left out. */
export function named(text) {
  const files = new Set(), words = new Set();
  for (const [, span] of text.matchAll(/`([^`\n]+)`/g)) {
    const parts = span.split(/\s+/);
    for (const part of parts) {
      const file = part.replace(/^\.\//, '').replace(/[,:;]$/, '');
      if (/^[\w.@-][\w./@-]*\.(?:[cm]?[jt]sx?|md|ya?ml|json|jsonl|css|sh|py|glsl)$/.test(file) && (parts.length === 1 || file.includes('/'))) files.add(file);
    }
    const word = span.match(/^(\w+)(?:\(.*\))?$/)?.[1];
    if (word && word.length > 3 && /[a-z][A-Z]|_/.test(word)) words.add(word);
  }
  return { files: [...files], words: [...words] };
}

/** PURE. What is wrong with `pages` ([path, text]), where `paths` are the repository's files and `has` says whether its code knows a word. */
export function wrongs(pages, paths, has, room = ROOM) {
  const out = [];
  const there = (f) => paths.some((p) => p === f || p.endsWith(`/${f}`));
  for (const [page, text] of pages) {
    const { files, words } = named(text);
    for (const f of files) if (!there(f)) out.push(`${page} names ${f}, which is not there: give its new name, or cut the line`);
    for (const w of words) if (!has(w)) out.push(`${page} names ${w}, which no code has: give its new name, or cut the line`);
  }
  for (const [at, most] of Object.entries(room)) {
    const size = pages.filter(([page]) => page.startsWith(at)).reduce((n, [, text]) => n + Buffer.byteLength(text), 0);
    if (size > most) out.push(`${at} holds ${size} bytes, and every session reads it: cut it to ${most}. What a header, a type or lint says already goes first`);
  }
  return out;
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '../../..');
  const list = (...args) => execFileSync('git', ['-C', root, 'ls-files', '-z', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
  const paths = [...new Set(list('--cached', '--others', '--exclude-standard'))].filter((p) => existsSync(join(root, p)));
  const read = (p) => readFileSync(join(root, p), 'utf8');
  const isPage = (p) => p === 'CLAUDE.md' || p === 'docs/HANDOVER.md' || (p.startsWith('.claude/') && p.endsWith('.md'));
  const code = paths.filter((p) => /\.(?:[cm]?[jt]sx?|ya?ml|jsonc?|py|css)$/.test(p) && !p.endsWith('package-lock.json')).map(read).join('\n');
  const all = wrongs(paths.filter(isPage).map((p) => [p, read(p)]), paths, (w) => code.includes(w));
  for (const w of all) console.error(w);
  if (all.length) process.exit(1);
}
