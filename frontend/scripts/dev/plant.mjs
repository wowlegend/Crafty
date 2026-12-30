// WOULD A TEST NOTICE? Plants small bugs in the files you name, one at a time (a step dropped, a condition turned round, a
// number halved), runs the tests that import those files and reach each bug, and lists the bugs nobody noticed.
//   npm run plant -- src/game/crates.ts [more files] [--bugs 30] [--seed 1] [--tests <a test file>]
// A second or two a bug. A bug nobody notices is a line to look at, not a test to write: ask first whether a player would.
import { parseArgs } from 'node:util';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { parseAst } from 'rolldown/parseAst';
import { createVitest } from 'vitest/node';

const FLIP = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '===': '!==', '!==': '===', '+': '-', '-': '+', '*': '/', '/': '*' };
const TS_VALUE = ['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression'];

/** Every place in `code` that can be made wrong: { start, end, wrong, line, kind }. */
function placesIn(file, code) {
  const out = [];
  const src = (n) => code.slice(n.start, n.end);
  const add = (n, kind, wrong) => /import\.meta/.test(src(n)) || out.push({ file, start: n.start, end: n.end, kind, wrong, line: code.slice(0, n.start).split('\n').length, was: src(n).replace(/\s+/g, ' ').slice(0, 80) });
  const words = (n) => n.type === 'TemplateLiteral' || (n.type === 'Literal' && typeof n.value === 'string');
  const walk = (n, parent, key) => {
    if (!n || typeof n.type !== 'string') return;
    if ((n.type.startsWith('TS') && !TS_VALUE.includes(n.type)) || n.type === 'ImportDeclaration') return;
    if (n.type === 'BinaryExpression' && FLIP[n.operator] && !words(n.left) && !words(n.right)) add(n, `${n.operator} is ${FLIP[n.operator]}`, `(${src(n.left)}) ${FLIP[n.operator]} (${src(n.right)})`);
    if (n.type === 'LogicalExpression' && n.operator !== '??') add(n, `${n.operator} is ${n.operator === '&&' ? '||' : '&&'}`, `(${src(n.left)}) ${n.operator === '&&' ? '||' : '&&'} (${src(n.right)})`);
    if (n.type === 'IfStatement' || n.type === 'ConditionalExpression') add(n.test, 'the other way', `!(${src(n.test)})`);
    if (n.type === 'Literal' && !['JSXAttribute', 'MemberExpression', 'TSLiteralType'].includes(parent?.type) && !(parent?.type === 'Property' && key === 'key')) {
      if (typeof n.value === 'number') add(n, 'another number', n.value === 0 ? '1' : n.value === 1 ? '2' : `${n.raw}*0.5`);
      if (typeof n.value === 'boolean') add(n, 'the opposite', String(!n.value));
    }
    if (n.type === 'ExpressionStatement' && ['CallExpression', 'AssignmentExpression', 'UpdateExpression'].includes(n.expression.type) && n.expression.callee?.type !== 'Super') add(n.expression, 'left out', 'void 0');
    if (n.type === 'ReturnStatement' && n.argument) add(n.argument, 'returns nothing', 'undefined');
    for (const k in n) {
      const v = n[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, n, k)); else if (v && typeof v === 'object') walk(v, n, k);
    }
  };
  walk(parseAst(code, { lang: file.endsWith('.ts') ? 'ts' : file.endsWith('.tsx') ? 'tsx' : 'jsx' }, file), null, null);
  return out;
}

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { bugs: { type: 'string', default: '30' }, seed: { type: 'string', default: '1' }, tests: { type: 'string', multiple: true } } });
if (!positionals.length) { console.log('npm run plant -- src/<file> [more files] [--bugs 30] [--seed 1] [--tests <a test file>]'); process.exit(2); }
const files = positionals.map((f) => relative('.', resolve(f)));

let x = Number(opt.seed) || 1;
const random = () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 2 ** 32;
const bugs = [];
for (const place of files.flatMap((f) => placesIn(f, readFileSync(f, 'utf8'))).map((p) => [random(), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p)) {
  if (bugs.length >= Number(opt.bugs)) break;
  if (!bugs.some((b) => b.file === place.file && b.start < place.end && place.start < b.end)) bugs.push({ id: bugs.length, ...place });
}

// The tests that import one of the files themselves. What reaches it only through the whole store or the whole App notices
// little, and there are hundreds.
const bare = (f) => f.replace(/\.[jt]sx?$/, '');
const importers = (list) => list.filter((t) => [...readFileSync(t, 'utf8').matchAll(/(?:from|import\(|mock\()\s*['"](\.[^'"]+)['"]/g)]
  .some(([, to]) => files.some((f) => bare(f) === bare(relative('.', resolve(dirname(t), to))))));
const tests = opt.tests ?? importers(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src/**/*.test.*', 'tests/**/*.test.*'], { encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(f)));
if (!tests.length) { console.log(`no test imports ${files.map((f) => basename(f)).join(' or ')}: name one with --tests`); process.exit(1); }

const dir = mkdtempSync(join(tmpdir(), 'crafty-plant-'));
process.env.PLANT_DIR = dir;
const say = (state) => writeFileSync(join(dir, 'now.json'), JSON.stringify(state));
say({ record: true });
const planted = (id) => bugs.filter((b) => id.split('?')[0] === resolve(b.file)).sort((a, b) => b.start - a.start);
const vitest = await createVitest('test', { watch: false, reporters: [{}], setupFiles: [resolve('tests/_support/zhStrings.setup.js'), resolve('scripts/dev/_plantSetup.mjs')] }, {
  plugins: [{
    name: 'plant', enforce: 'pre',
    // Vitest keeps what it transformed on disk and knows a plugin by its name alone: kept, a file would answer the next run
    // with this run's bugs under that run's names.
    configureVitest: ({ defineCacheKeyGenerator }) => defineCacheKeyGenerator(({ id }) => (planted(id).length ? false : null)),
    transform(code, id) {
      const mine = planted(id);
      if (!mine.length || /\?(raw|url|worker)/.test(id)) return null;
      // Into the file's own text: another plugin has been over what comes here, and where it wrote `import.meta.env` anew every place after that has moved.
      return { map: null, code: mine.reduce((s, b) => `${s.slice(0, b.start)}(globalThis.__planted?.(${b.id}) ? (${b.wrong}) : (${s.slice(b.start, b.end)}))${s.slice(b.end)}`, readFileSync(resolve(mine[0].file), 'utf8')) };
    },
  }],
});
try {
  const specs = await vitest.getRelevantTestSpecifications(tests);
  const run = async (list) => {
    const r = await vitest.runTestSpecifications(list, true);
    return { red: r.testModules.filter((m) => list.some((s) => s.moduleId === m.moduleId) && m.state() === 'failed').map((m) => m.moduleId), broke: r.unhandledErrors.length > 0 };
  };
  const cost = new Map();
  const before = await run(specs);
  for (const m of vitest.state.getTestModules()) cost.set(m.moduleId, m.diagnostic().duration + m.diagnostic().collectDuration);
  const reached = new Map(bugs.map((b) => [b.id, []]));
  for (const line of readFileSync(join(dir, 'reached.jsonl'), 'utf8').trim().split('\n').filter(Boolean)) {
    const { test, ids } = JSON.parse(line);
    for (const id of ids) if (!before.red.includes(test)) reached.get(id)?.push(test);
  }
  const missed = [], never = [];
  for (const b of bugs) {
    const near = reached.get(b.id).sort((p, q) => cost.get(p) - cost.get(q));
    if (!near.length) { never.push(b); continue; }
    say({ active: b.id });
    let seen = false;
    for (let i = 0; i < near.length && !seen; i += 4) {
      const r = await run(specs.filter((s) => near.slice(i, i + 4).includes(s.moduleId)));
      seen = r.red.length > 0 || r.broke;
    }
    if (!seen) missed.push(b);
  }
  const line = (b) => `  ${b.file}:${b.line}  ${b.kind}: ${b.was}`;
  console.log(`${bugs.length} bugs planted, ${specs.length} test files that import these: ${bugs.length - missed.length - never.length} noticed, ${missed.length} not, ${never.length} where no test goes`);
  if (missed.length) console.log(`run and not noticed:\n${missed.map(line).join('\n')}`);
  if (never.length) console.log(`no test goes there:\n${never.map(line).join('\n')}`);
} finally {
  await vitest.close();
  rmSync(dir, { recursive: true, force: true });
}
