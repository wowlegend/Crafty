import { describe, it, expect, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * oxlint.config.ts, driven: each selector fires on the mistake it is for and leaves the right form alone. A selector that
 * stops matching fails nothing by itself, and an override added later drops the options of an earlier one for its files.
 * Every fixture is a file in a scratch tree, and the linter runs once over them all.
 */
const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TREE = mkdtempSync(join(tmpdir(), 'crafty-lint-'));
afterAll(() => rmSync(TREE, { recursive: true, force: true }));
writeFileSync(join(TREE, 'oxlint.config.ts'), `export { default } from '${join(APP, 'oxlint.config.ts')}';\n`);

const written = [];
/** Put `code` where the overrides will take it for a file like `rel`, and return the way to read what was said of it. */
function fixture(code, rel) {
  const file = rel.replace(/x(\.|-)/, `x${written.length}$1`);
  written.push(file);
  mkdirSync(join(TREE, dirname(file)), { recursive: true });
  writeFileSync(join(TREE, file), code);
  return file;
}
let said;
function messages(file) {
  if (!said) {
    let out;
    try { out = execFileSync(process.execPath, [join(APP, 'node_modules/oxlint/bin/oxlint'), '--format=json', '.'], { cwd: TREE, encoding: 'utf8' }); } catch (e) { out = e.stdout; }
    said = JSON.parse(out).diagnostics;
  }
  const mine = said.filter((d) => d.filename === file);
  expect(mine.filter((d) => !d.code), 'the fixture did not parse').toEqual([]);
  return mine;
}
const ours = (file) => messages(file).filter((d) => /^crafty\(/.test(d.code));
const stubs = (file) => ours(file).filter((d) => /no-op stub/.test(d.message)).length;
const PROBE = 'scripts/visual/x-probe.mjs';
const SPEC = 'tests/e2e/x.spec.js';

const BANNED = [
  'document.exitPointerLock = () => {};',
  'document.exitPointerLock = function () {};',
  'navigator.vibrate = () => undefined;',
  'navigator.vibrate = () => null;',
  'navigator.vibrate = () => void 0;',
  'AudioContext.prototype.resume = () => Promise.resolve();',
  'HTMLMediaElement.prototype.play = function () { return; };',
  'HTMLMediaElement.prototype.play = function () { return null; };',
  'HTMLMediaElement.prototype.play = () => { return Promise.resolve(); };',
  "Object.defineProperty(document, 'pointerLockElement', { get: () => null });",
  "Object.defineProperty(document, 'exitPointerLock', { value: () => {} });",
].map((code) => [code, fixture(code, PROBE), fixture(code, SPEC)]);

const ALLOWED = [
  ['a deletion, the way to remove an API the target lacks', 'delete Document.prototype.exitPointerLock;'],
  ['a seeded replacement that returns a value', 'Math.random = () => 0.999;'],
  ['an observer that calls through', 'const orig = HTMLMediaElement.prototype.play;\nconst log = [];\n'
    + 'HTMLMediaElement.prototype.play = function (...a) { log.push(1); return orig.apply(this, a); };'],
  ['a getter that answers with a real value', "Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });"],
  ['an empty callback passed, not put in place of a member', "window.addEventListener('blur', () => {});"],
].map(([label, code]) => [label, fixture(code, PROBE), fixture(code, SPEC)]);

const inJsdom = fixture('document.exitPointerLock = () => {};', 'tests/gates/x-gates.test.js');
const waits = ['await vi.waitFor(() => x());', "await screen.findByRole('button');", "await screen.findAllByTestId('a');", 'await waitFor(() => x());'].map((code, i) => fixture(code, i ? 'tests/gates/x-gates.test.js' : 'tests/_support/x.js'));
const waitsNot = fixture("await whenLoaded(() => screen.queryByRole('button'));\n[1].find((n) => n);", 'src/x.test.js');
const rawGit = fixture("import { execFileSync } from 'node:child_process';\nexecFileSync('git', ['status']);\n", SPEC);

describe('a no-op stub is banned in a harness that drives a real browser', () => {
  it.each(BANNED)('%s', (_code, probe, spec) => {
    expect(stubs(probe), 'scripts/visual').toBe(1);
    expect(stubs(spec), 'tests/e2e').toBe(1);
  });

  it.each(ALLOWED)('allowed: %s', (_label, probe, spec) => {
    expect(stubs(probe), 'scripts/visual').toBe(0);
    expect(stubs(spec), 'tests/e2e').toBe(0);
  });

  it('outside those harnesses the ban does not apply: a jsdom gate models what jsdom lacks', () => {
    expect(stubs(inJsdom)).toBe(0);
  });

  it('a logic test does not wait on the wall\'s clock, and a wait for the import itself is let be', () => {
    for (const file of waits) expect(ours(file).filter((d) => /busy machine/.test(d.message)), file).toHaveLength(1);
    expect(ours(waitsNot)).toEqual([]);
  });

  it('the e2e override still forbids raw git, which its own options would otherwise drop', () => {
    expect(ours(rawGit).filter((d) => /raw git/.test(d.message))).toHaveLength(1);
  });
});

const GAME = [
  ['a bare exitPointerLock', 'document.exitPointerLock();', 'releasePointerLock();'],
  ['a lock on the body', 'document.body.requestPointerLock();', 'requestGameLock(useGameStore.getState());'],
  ['a raw frame delta', 'useFrame((_, dt) => { x += dt; });', 'useFrame((_, dt) => { x += worldDelta(dt); });'],
  ['a raw frame delta handed on', 'useFrame((_, d) => { move(d); });', 'useFrame((_, d) => { stepMob(d); });'],
  ["a call that eats the next frame's delta", 'const t = state.clock.getElapsedTime();', 'const t = state.clock.elapsedTime;'],
  ['the same on a clock taken from the frame', 'const dt = clock.getDelta();', 'const t = own.current.getElapsedTime();'],
  ['a bare kinematic move', 'body.setNextKinematicTranslation(p);', 'moveKinematic(body, p);'],
  ["Rapier's own ground flag", 'if (kcc.computedGrounded()) jump();', 'if (supportedGround(kcc)) jump();'],
  ['a fragmentNode set', 'm.fragmentNode = n;', 'm.colorNode = n;'],
  ['a fragmentNode passed', 'new M({ fragmentNode: n });', 'new M({ colorNode: n });'],
  ['a lost lift heard in its own way', "window.addEventListener('blur', drop);", 'onFingerLost(drop);'],
  ['a theme colour in rgba()', "const glow = 'rgba(var(--ui-accent), 0.5)';", "const glow = 'rgb(var(--ui-accent) / 0.5)';"],
  ['a theme colour with no rgb()', "const shadow = '3px 3px 0 var(--ui-ink)';", "const shadow = '3px 3px 0 rgb(var(--ui-ink))';"],
  ['a file asked for by a name that never changes', "loader.load('/ground/colour.avif');", 'loader.load(colourSheet);'],
  ['the same with its name made up', 'fetch(`${at}${name}.avif`);', "fetch('/api/hero');"],
  ['a word on screen', 'export const X = () => <b>\n  Locked\n</b>;', "export const X = () => <b>{t('talent.locked')}</b>;"],
  ['a word around a number', 'export const X = ({ n }) => <b>Rank {n}</b>;', "export const X = ({ n }) => <b>{t('talent.rank', { n })} / {n}</b>;"],
  ['a word in one arm', "export const X = ({ on }) => <b>{on ? 'Ready' : null}</b>;", "export const X = ({ on }) => <b>{on === 'Ready' ? t('a') : 5}</b>;"],
  ['a word in a template', 'export const X = ({ n }) => <b>{`${n} left`}</b>;', 'export const X = ({ n }) => <b className={`w-${n} grid`}>{`${n}%`}</b>;'],
  ['a spoken label', 'export const X = () => <Modal label="Settings" />;', "export const X = () => <Modal label={t('ui.settings')} testId=\"settings\" />;"],
  ['a name, which is the same in both languages', 'export const X = () => <b>Crafty</b>;', "export const X = () => <b>{'Crafty'}</b>;"],
].map(([label, wrong, right]) => [label, ...['src/world/x.jsx', 'src/world/x.tsx'].flatMap((f) => [fixture(wrong, f), fixture(right, f)])]);
const unknown = fixture('export const X = () => <Missing size={gone} />;', 'src/ui/x.jsx');

describe('how the game code is written', () => {
  // Four crashes shipped from a name left behind by a file split, one of them a component. In TypeScript the types say it.
  it('a component or a value nobody imported is an error', () => {
    expect(messages(unknown).filter((d) => d.code === 'eslint(no-undef)').map((d) => d.message)).toEqual(["'Missing' is not defined.", "'gone' is not defined."]);
  });
  it.each(GAME)('%s is an error, and the right form is not', (_label, wrongJs, rightJs, wrongTs, rightTs) => {
    expect(ours(wrongJs)).toHaveLength(1);
    expect(ours(rightJs)).toHaveLength(0);
    expect(ours(wrongTs)).toHaveLength(1);
    expect(ours(rightTs)).toHaveLength(0);
  });
});
