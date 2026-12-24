#!/usr/bin/env node
/**
 * WHAT NOBODY HAS READ YET. Every change to the game is read by someone who did not write it, after it has landed, in batches,
 * so that no landing waits for it (.claude/skills/read-landings/SKILL.md says how). Each batch leaves one file in memory/reads/:
 * up to which commit the code was read, what was found, and what was left out.
 *
 *   npm run read                    how much of the game's code landed since the last read, by area
 *   npm run read -- --out <dir>     the same, with each reader's list of files in <dir>/<area>.txt
 *   npm run read -- --done <file>   a batch is over: writes memory/reads/<day>-<commit>.json from <file>'s words
 *                                   ({ to, readers, minutes, found, real, fixed, left: [...], notRead: [...] }), `to` the commit
 *                                   of main that they read: what landed while they did is not read
 *   node scripts/dev/read.mjs --json   the numbers alone, for `npm run orient`
 *
 * A file that only moved counts for nothing: a line counts when it was added or changed. Read-only but for --out and --done.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tryGit, wholeHistory } from '../ci/_gh.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const READS = join(ROOT, 'memory/reads');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();

// What one reader takes in at a sitting with care: about this many new lines, and the files they stand in, whole.
const MOST = 4500, LEAST = 700;
/** Folders that are read together, because what goes wrong in one shows in the other. The first that fits a path has it. */
const AREAS = [
  ['saves-and-start', /^src\/(store|pwa|utils|workers|data|types|ui\/title|ui\/menu\/WorldManager)|^src\/game\/(save|autosave|world|new|starting|settings|boss|clock|context|day)|^src\/[^/]+$|^(vite\.config|index\.html|public(?!\/agents))/],
  ['friends', /^(src\/(net|open)|api|cloud|scripts\/cloud|public\/agents)\b|^(wrangler\.jsonc|vercel\.json)$/],
  ['player-and-input', /^src\/(player|input|travel|fishing|ui\/touch|ui\/Touch)/],
  ['fight', /^src\/(fight|combat|arms)\//],
  ['powers', /^src\/(powers|ui\/powers)\//],
  ['missions', /^src\/(missions|quests|ui\/ending)\//],
  ['monsters-and-nights', /^src\/(night|systems|ecs|pets|creatures|drops|game)\//],
  ['picture', /^src\/(motion|render)\//],
  ['land', /^src\/(world|scatter|sea)\//],
  ['ship-and-sound', /^src\/(ship|audio|speedTest)\//],
  ['screens', /^src\//],
  ['landing', /./],
];
/** All that a player, a stranger's agent or the bill can feel, and how it gets there: also who may come in and what may be spent (wrangler.jsonc). */
const COUNTS = ['src', 'api', 'cloud', 'public', 'index.html', 'package.json', 'vercel.json', 'vite.config.js', 'tailwind.config.cjs', 'postcss.config.cjs', 'scripts/assets', 'scripts/ci', 'scripts/cloud', 'scripts/dev'].map((f) => `frontend/${f}`).concat('wrangler.jsonc', '.github/workflows', '.githooks');
const CODE = /\.(tsx?|jsx?|mjs|cjs|css|html|ya?ml|sh|jsonc?|webmanifest)$|^\.githooks\/|^frontend\/public\/(_headers|agents\.md)$/;

/** PURE. git's `--numstat` as [{ added, path, was }], tests and pictures left out. */
export function changed(numstat) {
  return String(numstat).split('\n').flatMap((l) => {
    const [added, , names] = l.split('\t');
    if (!names || added === '-' || !Number(added)) return [];
    const side = (n) => names.replace(/\{(.*?) => (.*?)\}/, (_, a, b) => (n ? b : a)).split(' => ').at(n ? -1 : 0).replace('//', '/');
    const path = side(1), was = side(0);
    return CODE.test(path) && !/\.test\.\w+$/.test(path) ? [{ added: Number(added), path, was: was === path ? '' : was }] : [];
  });
}

/** PURE. Who reads what: an area too long for one reader is cut, one too short goes on with the next. */
export function readers(files) {
  const lines = (list) => list.reduce((n, f) => n + f.added, 0);
  const areas = AREAS.map(([name]) => ({ name, files: [] }));
  for (const f of files) areas[AREAS.findIndex(([, is]) => is.test(f.path.replace(/^frontend\//, '')))].files.push(f);
  const out = [];
  for (const { name, files: list } of areas.filter((a) => a.files.length)) {
    const last = out.at(-1), n = lines(list);
    // How landings are made is another kind of reading than the game.
    const alone = name === 'landing' || name === 'screens' && n >= LEAST;
    if (last && !alone && (lines(last.files) < LEAST || name === 'screens') && n + lines(last.files) <= MOST) {
      last.name += `+${name}`;
      last.files.push(...list);
      continue;
    }
    const parts = Math.ceil(n / MOST), sorted = [...list].sort((a, b) => (a.path < b.path ? -1 : 1));
    let from = 0;
    for (let p = 1; p <= parts; p++) {
      const part = [];
      while (from < sorted.length && (p === parts || lines(part) < n / parts)) part.push(sorted[from++]);
      if (part.length) out.push({ name: parts > 1 ? `${name}-${p}` : name, files: part });
    }
  }
  return out.map((r) => ({ ...r, lines: lines(r.files), files: r.files.sort((a, b) => b.added - a.added) }));
}

/** The newest commit everything before which was read, and when. */
export function lastRead() {
  const reads = readdirSync(READS).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(READS, f), 'utf8')));
  return reads.sort((a, b) => (a.at < b.at ? 1 : -1))[0];
}

const onMain = (sha) => tryGit('merge-base', '--is-ancestor', sha, 'origin/main') !== null;
/** Where main stood at the last read. Should main's commits get new ids one day, it is the newest that holds the same files. */
function readTo() {
  const { to, tree } = lastRead();
  const find = () => (onMain(to) ? to : git('log', '--format=%T %H', 'origin/main').split('\n').find((l) => l.startsWith(tree))?.split(' ')[1]);
  let sha = find();
  if (!sha) {
    wholeHistory('main');
    sha = find();
  }
  if (!sha) throw new Error(`main holds neither the commit of the last read, ${to}, nor its files`);
  return sha;
}

/** What landed since: { from, to, landings, lines, readers }. */
function unread() {
  const from = readTo(), to = 'origin/main';
  const files = changed(git('-c', 'diff.renameLimit=8000', 'diff', '-M40%', '--numstat', '--diff-filter=ACMR', from, to, '--', ...COUNTS));
  const landings = new Set(git('log', '--format=%s', `${from}..${to}`).split('\n').map((s) => /^Land (#\d+)/.exec(s)?.[1]).filter(Boolean));
  return { from, to: git('rev-parse', to), landings: landings.size, lines: files.reduce((n, f) => n + f.added, 0), readers: readers(files) };
}

if (import.meta.main) {
  const [flag, arg] = process.argv.slice(2);
  process.on('uncaughtException', (e) => { console.error(`read: ${String(e.stderr || e.message).trim()}`); process.exit(1); }); // orient shows its first line
  git('fetch', '--quiet', 'origin', 'main');
  const now = unread();
  if (flag === '--done') {
    const said = JSON.parse(readFileSync(resolve(arg), 'utf8')), at = new Date().toISOString();
    if (!said.to || !onMain(said.to)) {
      console.error(`${arg} needs "to", the commit of main that was read: ${said.to ? `${said.to} is not on main` : 'what landed since is not read'}`);
      process.exit(1);
    }
    const to = git('rev-parse', `${said.to}^{commit}`), tree = git('rev-parse', `${to}^{tree}`);
    const file = join(READS, `${at.slice(0, 10)}-${to.slice(0, 8)}.json`);
    writeFileSync(file, `${JSON.stringify({ ...said, from: now.from, to, tree, at }, null, 2)}\n`);
    console.log(`wrote ${file.slice(ROOT.length + 1)}: commit it with the fixes`);
  } else if (flag === '--json') console.log(JSON.stringify({ from: now.from, landings: now.landings, lines: now.lines }));
  else {
    console.log(`not read yet: ${now.lines} new lines of ${now.landings} landings, ${now.from.slice(0, 10)}..${now.to.slice(0, 10)}`);
    if (now.lines < LEAST) console.log(`under ${LEAST} lines is not worth a round: let more land first`);
    for (const r of now.readers) console.log(`${String(r.lines).padStart(6)}  ${r.name} (${r.files.length} files)`);
    if (flag === '--out') {
      mkdirSync(resolve(arg), { recursive: true });
      for (const r of now.readers) {
        const rows = r.files.map((f) => `${f.added}\t${f.path}${f.was ? `\t(was ${f.was})` : ''}`);
        writeFileSync(join(resolve(arg), `${r.name}.txt`), `# lines added since ${now.from}, and the file; up to ${now.to}\n${rows.join('\n')}\n`);
      }
    }
  }
}
