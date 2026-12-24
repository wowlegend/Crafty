#!/usr/bin/env node
/**
 * flood-rules.mjs: two rules for Cloudflare's firewall that keep a flood of empty requests from costing anything. Cloudflare bills each request that starts the
 * game's server (wrangler.jsonc), before a line of cloud/ can refuse it; what its firewall stops first is free. Both fit its free plan.
 *   node scripts/cloud/flood-rules.mjs            the two, as Cloudflare's API takes them
 *   node scripts/cloud/flood-rules.mjs --check build   whether they let all of a build through
 * They are SET only when Kevin says so. Until then this is a plan, and tests/cloud/flood.test.js keeps it true: whoever adds a file at the top of public/ is told to put
 * it into a folder, for a rule outside the repository does not hear of it.
 */
import { readdirSync } from 'node:fs';

export const HOST = 'crafty.neondrop.gg';
/** What starts the server. */
export const DOORS = ['/api/coop', '/api/relay', '/api/world', '/api/hero', '/api/agent'], MUSIC = '/music/';
/** Folders of files. For what is not in them wrangler.jsonc has Cloudflare answer, which costs nothing, but for the KEPT ones: their files are kept by a browser for a
 * month or a year (public/_headers), and so would that answer be, by a player whose page was new a second before its files were. There the server says no. */
export const FOLDERS = ['agents', 'assets', 'brand', 'ending', 'foliage', 'fonts', 'ground', 'range', 'rift', 'sfx', 'surfaces'], KEPT = ['assets', 'fonts'];
/** Single files at the top. A page is asked for without its .html too. */
export const FILES = ['', 'index.html', 'privacy.html', 'privacy', 'agents.md', 'home.json', 'manifest.webmanifest', 'sw.js', 'first-programs.bin', 'next-programs.bin', 'favicon.svg', 'og-image.jpg', 'apple-touch-icon.jpg', 'face-16.png', 'face-32.png', 'face-96.png', 'warden-192.webp', 'warden-512.webp', 'warden-round-512.webp'];
/** One address asks this much of the doors and the music in ten seconds, and waits ten when it was more. A player's first minute is six or so, so fifty
 *  may come in at once from one school; one address that never stops asks 2.6 million a day at most, which is less than a dollar. */
export const MOST = 300, PERIOD_S = 10;

const list = (all) => `{${all.map((p) => JSON.stringify(p)).join(' ')}}`, path = 'http.request.uri.path';
export const RULES = {
  /** The free plan has one rule of this kind, which may name paths and no host: so it names only paths that are the game's own. */
  http_ratelimit: { description: 'Crafty: one address asks the server so much and no more', action: 'block', expression: `(${path} in ${list(DOORS)}) or starts_with(${path}, "${MUSIC}")`, ratelimit: { characteristics: ['ip.src', 'cf.colo.id'], period: PERIOD_S, requests_per_period: MOST, mitigation_timeout: PERIOD_S } },
  http_request_firewall_custom: { description: 'Crafty: what does not exist does not start the server', action: 'block', expression: `(http.host eq "${HOST}") and not (${path} in ${list([...DOORS, ...FILES.map((f) => `/${f}`)])}) and not (${[...FOLDERS.map((f) => `/${f}/`), MUSIC, '/cdn-cgi/'].map((f) => `starts_with(${path}, "${f}")`).join(' or ')})` },
};
/** What stands at the top of `dir` and would be stopped. */
export const stopped = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== '_headers' && !(e.isDirectory() ? [...FOLDERS, 'music'] : FILES).includes(e.name)).map((e) => e.name);

if (process.argv[1]?.endsWith('flood-rules.mjs')) {
  const at = process.argv.indexOf('--check');
  if (at < 0) console.log(JSON.stringify(RULES, null, 2));
  else { const no = stopped(process.argv[at + 1]); console.log(no.length ? `stopped: ${no.join(', ')}` : 'all of it comes through'); process.exitCode = no.length ? 1 : 0; }
}
