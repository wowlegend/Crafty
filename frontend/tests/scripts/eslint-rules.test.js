import { describe, it, expect } from 'vitest';
import { ESLint } from 'eslint';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * eslint.config.js, driven: each selector fires on the mistake it is for and leaves the right form alone. A selector that
 * stops matching fails nothing by itself, and a block added later drops the options of an earlier one for its files.
 */
const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const eslint = new ESLint({ cwd: APP });
const STUB = /no-op stub/;
async function lint(code, rel) {
  const [r] = await eslint.lintText(code, { filePath: join(APP, rel) });
  const fatal = r.messages.filter((m) => m.fatal);
  expect(fatal, `the fixture did not parse: ${fatal.map((m) => m.message)}`).toEqual([]);
  return r.messages.filter((m) => /^(no-restricted-syntax|crafty\/)/.test(m.ruleId));
}
const stubs = async (code, rel = 'scripts/visual/x-probe.mjs') => (await lint(code, rel)).filter((m) => STUB.test(m.message)).length;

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
];

const ALLOWED = [
  ['a deletion, the way to remove an API the target lacks', 'delete Document.prototype.exitPointerLock;'],
  ['a seeded replacement that returns a value', 'Math.random = () => 0.999;'],
  ['an observer that calls through', 'const orig = HTMLMediaElement.prototype.play;\nconst log = [];\n'
    + 'HTMLMediaElement.prototype.play = function (...a) { log.push(1); return orig.apply(this, a); };'],
  ['a getter that answers with a real value', "Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });"],
  ['an empty callback passed, not put in place of a member', "window.addEventListener('blur', () => {});"],
];

describe('ESLint bans a no-op stub in a harness that drives a real browser', () => {
  it.each(BANNED)('in scripts/visual: %s is an error', async (code) => {
    expect(await stubs(code)).toBe(1);
  });

  it.each(BANNED)('in tests/e2e: %s is an error', async (code) => {
    expect(await stubs(code, 'tests/e2e/x.spec.js')).toBe(1);
  });

  it.each(ALLOWED)('allowed: %s', async (_label, code) => {
    expect(await stubs(code)).toBe(0);
    expect(await stubs(code, 'tests/e2e/x.spec.js')).toBe(0);
  });

  it('outside those harnesses the ban does not apply: a jsdom gate models what jsdom lacks', async () => {
    expect(await stubs('document.exitPointerLock = () => {};', 'tests/gates/x-gates.test.js')).toBe(0);
  });

  it('the e2e block still forbids raw git, which its own rule options would otherwise drop', async () => {
    const msgs = await lint("import { execFileSync } from 'node:child_process';\nexecFileSync('git', ['status']);\n", 'tests/e2e/x.spec.js');
    expect(msgs.filter((m) => /raw git/.test(m.message)).length).toBe(1);
  });
});

const GAME = [
  ['a bare exitPointerLock', 'document.exitPointerLock();', 'releasePointerLock();'],
  ['a lock on the body', 'document.body.requestPointerLock();', 'requestGameLock(useGameStore.getState());'],
  ['a raw frame delta', 'useFrame((_, dt) => { x += dt; });', 'useFrame((_, dt) => { x += worldDelta(dt); });'],
  ['a raw frame delta handed on', 'useFrame((_, d) => { move(d); });', 'useFrame((_, d) => { stepMob(d); });'],
  ['a bare kinematic move', 'body.setNextKinematicTranslation(p);', 'moveKinematic(body, p);'],
  ["Rapier's own ground flag", 'if (kcc.computedGrounded()) jump();', 'if (supportedGround(kcc)) jump();'],
  ['capture read at module scope', 'const still = isCaptureMode();', 'const still = () => isCaptureMode();'],
  ['a fragmentNode set', 'm.fragmentNode = n;', 'm.colorNode = n;'],
  ['a fragmentNode passed', 'new M({ fragmentNode: n });', 'new M({ colorNode: n });'],
];
describe('ESLint holds how the game code is written', () => {
  // Four crashes shipped from a name left behind by a file split, one of them a component.
  it('a component or a value nobody imported is an error', async () => {
    const [r] = await eslint.lintText('export const X = () => <Missing size={gone} />;', { filePath: join(APP, 'src/ui/x.jsx') });
    expect(r.messages.map((m) => m.message)).toEqual(["'Missing' is not defined.", "'gone' is not defined."]);
  });
  it.each(GAME)('%s is an error, and the right form is not', async (_label, wrong, right) => {
    expect(await lint(wrong, 'src/world/x.jsx')).toHaveLength(1);
    expect(await lint(right, 'src/world/x.jsx')).toHaveLength(0);
  });
});
