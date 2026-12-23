import { describe, it, expect } from 'vitest';
import { glVerdict, isFatalMessage, mipVerdict, offlineVerdict, programVerdict } from '../../scripts/ci/prod-smoke.mjs';
import { createProceduralVoxelTextures } from '../../src/world/proceduralTextures.js';

// prod-smoke is the only check that loads the bundle players get, so what is worth a test is that none of its verdicts
// says yes to a broken one, or to a reading it never took. The readings themselves are taken in the browser, in CI.
describe('prod-smoke refuses a broken bundle', () => {
  it('a real error is fatal, and the noise of a headless page is not', () => {
    for (const t of ['Uncaught TypeError: t.foo is not a function', 'Failed to load module script', 'cannot read favicon of undefined', 'Pointer Lock failed: WebGL context lost']) {
      expect(isFatalMessage(t), t).toBe(true);
    }
    for (const t of ['Failed to load resource: favicon.ico 404', 'NotAllowedError: A user gesture is required to request Pointer Lock.', '', null]) {
      expect(isFatalMessage(t), String(t)).toBe(false);
    }
  });

  it('GL errors over the ceiling fail, and so does a poll that saw no frame', () => {
    expect(glVerdict(0, 8, { count: 0 }).ok).toBe(true);
    expect(glVerdict(1, 8, { count: 0 }).ok).toBe(false);
    expect(glVerdict(0, 0, { count: 0 })).toMatchObject({ ok: false, control: true });
  });

  it('ground textures that lost a mip level on the way to the GPU', () => {
    const t = createProceduralVoxelTextures();
    const expected = { size: t.image.width, layers: t.image.depth, chain: t.mipmaps };
    const reading = (levels) => ({ found: 1, immutableLevels: levels.length, minFilter: 0x2703, unreadable: [], levels });
    const chain = t.mipmaps.map((m) => Array.from(m.data));
    expect(mipVerdict(reading(chain), expected)).toMatchObject({ ok: true });
    expect(mipVerdict(reading(chain.map((l, i) => (i === 1 ? l.map(() => 0) : l))), expected).line).toMatch(/level 1 is EMPTY/);
    expect(mipVerdict(reading(chain.slice(0, 1)), expected).ok).toBe(false);
    expect(mipVerdict({ found: 0 }, expected)).toMatchObject({ ok: false, control: true });
  });

  it('a shader that does not link, a sea that is never drawn, or one drawn unlit', () => {
    const sea = [{ name: 'ocean', mark: 'x', uniforms: { uKeyLight: 'nonzero', roughness: 0.2 } }];
    const drawn = { hits: ['ocean'], used: true, deleted: false, retired: false, linked: true, uniforms: { uKeyLight: [1, 1, 1], roughness: [0.2] } };
    const other = { hits: [], used: true, deleted: false, retired: false, linked: true };
    expect(programVerdict([drawn, other], sea)).toMatchObject({ ok: true });
    expect(programVerdict([drawn, { ...other, linked: false, log: 'ERROR: 0:7' }], sea).line).toMatch(/1 of 2 FAILED to link.*0:7/);
    expect(programVerdict([{ ...drawn, uniforms: { uKeyLight: [0, 0, 0], roughness: [0.2] } }], sea).line).toMatch(/uKeyLight/);
    for (const unseen of [[], [other], [{ ...drawn, used: false }, other], [drawn, { ...other, linked: null }]]) {
      expect(programVerdict(unseen, sea), JSON.stringify(unseen)).toMatchObject({ ok: false, control: true });
    }
  });

  it('each way the offline copy can be missing', () => {
    const good = { active: true, precached: ['/', '/a.js'], expected: ['/', '/a.js'], booted: true, fromWorker: true };
    expect(offlineVerdict(good).ok).toBe(true);
    for (const broken of [{ active: false }, { precached: ['/'] }, { booted: false }, { fromWorker: false }, { expected: [] }]) {
      expect(offlineVerdict({ ...good, ...broken }).ok, JSON.stringify(broken)).toBe(false);
    }
  });
});
