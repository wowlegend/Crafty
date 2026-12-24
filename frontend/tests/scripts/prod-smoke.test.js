import { describe, it, expect } from 'vitest';
import { cardVerdict, isFatalMessage, offlineVerdict } from '../../scripts/ci/prod-smoke.mjs';

// prod-smoke is the only check that loads the bundle players get, so what is worth a test is that none of its verdicts
// says yes to a broken one, or to a reading it never took. The readings themselves are taken in the browser, in CI.
describe('prod-smoke refuses a broken bundle', () => {
  it('a real error is fatal, and the noise of a headless page is not', () => {
    for (const t of ['Uncaught TypeError: t.foo is not a function', 'Failed to load module script', 'cannot read favicon of undefined', 'Pointer Lock failed: the card was lost']) {
      expect(isFatalMessage(t), t).toBe(true);
    }
    for (const t of ['Failed to load resource: favicon.ico 404', 'NotAllowedError: A user gesture is required to request Pointer Lock.', '', null]) {
      expect(isFatalMessage(t), String(t)).toBe(false);
    }
  });

  it('a shader the card refused, or never finished, or a page that built none', () => {
    const good = { asked: 40, built: 40, refused: [] };
    expect(cardVerdict(good)).toMatchObject({ ok: true });
    expect(cardVerdict({ ...good, built: 39, refused: ['the sea: no such texture'] }).line).toMatch(/refused 1.*the sea/);
    expect(cardVerdict({ ...good, refused: ['a buffer too small'] }).ok, 'a fault nobody asked about').toBe(false);
    expect(cardVerdict({ ...good, built: 38 }).line).toMatch(/2 of 40 were never finished/);
    for (const unseen of [null, { asked: 0, built: 0, refused: [] }]) expect(cardVerdict(unseen)).toMatchObject({ ok: false, control: true });
  });

  it('each way the offline copy can be missing', () => {
    const good = { active: true, precached: ['/', '/a.js'], expected: ['/', '/a.js'], booted: true, fromWorker: true };
    expect(offlineVerdict(good).ok).toBe(true);
    for (const broken of [{ active: false }, { precached: ['/'] }, { booted: false }, { fromWorker: false }, { expected: [] }]) {
      expect(offlineVerdict({ ...good, ...broken }).ok, JSON.stringify(broken)).toBe(false);
    }
  });
});
