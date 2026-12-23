#!/usr/bin/env node
/**
 * Publishes docs/releases/<version>.md as Crafty's release, and sets what GitHub shows beside the README: the description and the topics.
 *
 * Run it where `gh` is signed in as the repository's owner; the cloud sessions may not do this. It reads main on GitHub, so it needs no copy of
 * the repo and works from any folder:
 *
 *   gh api repos/wowlegend/Crafty/contents/frontend/scripts/dev/release.mjs -H "Accept: application/vnd.github.raw" | node --input-type=module -
 *
 * `--dry-run` after the last dash says what it would do. Safe to run again: what is there already stays as it is. The pictures in the notes come from
 * docs/media on main, so a new film shows there with nobody touching the release.
 */
import { spawnSync } from 'node:child_process';

const REPO = 'repos/wowlegend/Crafty';
const VERSION = '1.0.0';
const DESCRIPTION = 'An action RPG in your browser. Mend a broken land in gold, win over its creatures, hold the night, and climb the giant asleep under its last island. Free, nothing to install, friends by link.';
const TOPICS = ['action-rpg', 'browser-game', 'multiplayer', 'open-world', 'threejs', 'webgpu'];

const dry = process.argv.includes('--dry-run');
const say = (line) => console.log(line);
const stop = (line) => { console.error(line); process.exit(1); };

/** `gh api`, with its answer as text; null where GitHub has no such thing. */
function gh(path, { method, body, raw } = {}) {
  const args = ['api', `${REPO}${path}`, ...(method ? ['-X', method] : []), ...(body ? ['--input', '-'] : []), ...(raw ? ['-H', 'Accept: application/vnd.github.raw'] : [])];
  const r = spawnSync('gh', args, { encoding: 'utf8', input: body ? JSON.stringify(body) : '' });
  if (r.error) stop('gh is not on this computer: https://cli.github.com');
  if (r.status === 0) return r.stdout;
  if (!method && r.stderr.includes('HTTP 404')) return null;
  return stop(`GitHub said no to ${method ?? 'GET'} ${path || 'the repository'}: ${r.stderr.trim()}`);
}
const json = (path) => JSON.parse(gh(path) ?? 'null');

if (process.env.CI) stop('This publishes in the owner\'s name, so it never runs in CI.');
const repo = json('');
if (!repo?.permissions?.admin) stop('gh is signed in as someone who cannot change this repository. `gh auth status` says who.');

const tag = `v${VERSION}`;
const published = json(`/releases/tags/${tag}`);
if (published) say(`Release ${tag} is up already: ${published.html_url}`);
else {
  const { sha } = json('/commits/main');
  const notes = gh(`/contents/docs/releases/${VERSION}.md?ref=${sha}`, { raw: true }) ?? stop(`docs/releases/${VERSION}.md is not on main.`);
  const [, name, body] = /^# (.+)\n+([\s\S]+)$/.exec(notes) ?? stop('The notes do not start with a title.');
  if (dry) say(`Would publish "${name}" as ${tag}, on main at ${sha.slice(0, 10)}, with these notes:\n\n${body}`);
  else {
    const made = JSON.parse(gh('/releases', { method: 'POST', body: { tag_name: tag, target_commitish: sha, name, body, make_latest: 'true' } }));
    say(`Published "${name}": ${made.html_url}`);
  }
}

if (repo.description === DESCRIPTION) say('The description is right already.');
else {
  if (!dry) gh('', { method: 'PATCH', body: { description: DESCRIPTION } });
  say(`${dry ? 'Would set' : 'Set'} the description to: ${DESCRIPTION}`);
}

if ([...repo.topics].sort().join() === TOPICS.join()) say('The topics are right already.');
else {
  if (!dry) gh('/topics', { method: 'PUT', body: { names: TOPICS } });
  say(`${dry ? 'Would set' : 'Set'} the topics to: ${TOPICS.join(', ')} (they were: ${repo.topics.join(', ')})`);
}
if (dry) say('\nNothing was changed.');
