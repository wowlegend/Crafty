import { beforeEach, describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { me } from '../../src/net/players.ts';
import {
  hitSequence, squashAmp, mobLook, applyMobLook, FLASH_MS, MIN_SQUASH_FRAMES, SQUASH_MS, CONTACT, FLASH_SHARE } from '../../src/render/feedbackGrammar.js';
import { mayLight } from '../../src/game/flashes.ts';
import { rimUniforms, OUTLINE } from '../../src/render/characterStyle.js';

// CONTACT (feedback-grammar plan M2; W3-A PR A F2). A blow that lands used to white out the whole mob for 300 ms
// (colour and emissive), hiding its shape exactly when the player looks at it. Now the side facing the key light goes
// white for about 70 ms, its ink outline goes white, and it squashes for about 50 ms; reduced motion keeps the outline
// only. The phases run on the wall clock AND on rendered frames, so a 5 fps device still renders one flash frame and a
// 120 Hz display does not halve the squash. The flash itself is the bodies' shader's (render/mobNodeMaterials.ts).

beforeEach(() => { mayLight('great', -1e9); }); // long ago: each case begins with nothing lit

const run = (dt, until = 1300) => {
  const seq = {}; const trace = [];
  for (let t = 1000; t < until; t += dt) trace.push([t, hitSequence(seq, t, 1000)]);
  return trace;
};

describe('hitSequence: FLASH, then SQUASH, then rest, on the wall clock and on rendered frames', () => {
  it('FLASH lasts FLASH_MS of wall clock at 60 fps, then SQUASH for 3 frames (50 ms)', () => {
    const phases = run(16.7, 1200).map(([, p]) => p);
    expect(phases.filter((p) => p === 'flash')).toHaveLength(5); // 0 .. 66.8 ms < 70
    expect(phases.slice(5, 8)).toEqual(['squash', 'squash', 'squash']);
    expect(phases[8]).toBe('rest');
    expect(FLASH_MS).toBe(70);
  });

  it('SQUASH lasts SQUASH_MS, not a frame count, at 120 and 30 fps', () => {
    for (const [dt, frames] of [[8.33, 7], [33.3, 2]]) { // 120 Hz: squash frames at 0 .. 49.98 ms; 30 fps: the two it must draw
      const squash = run(dt).filter(([, p]) => p === 'squash');
      expect(squash, `at ${dt} ms frames`).toHaveLength(frames);
      expect(squash.length).toBeGreaterThanOrEqual(MIN_SQUASH_FRAMES);
      expect(squash.at(-1)[0] - squash[0][0]).toBeLessThan(SQUASH_MS + dt);
    }
  });

  it('holds FLASH for one rendered frame when the frame interval exceeds FLASH_MS', () => {
    const seq = {};
    expect(hitSequence(seq, 1200, 1000)).toBe('flash'); // the first frame after the hit is 200 ms late
    expect(hitSequence(seq, 1400, 1000)).toBe('squash');
    expect(hitSequence(seq, 1600, 1000)).toBe('squash'); // the second of MIN_SQUASH_FRAMES
    expect(hitSequence(seq, 1800, 1000)).toBe('rest');
  });

  it('a second stamp during SQUASH bends the body again with no light, and one half a second on flashes; no stamp is rest', () => {
    const seq = {};
    for (let t = 1000; t < 1080; t += 16) hitSequence(seq, t, 1000);
    expect(hitSequence(seq, 1085, 1000)).toBe('squash');
    for (const t of [1090, 1130]) expect(hitSequence(seq, t, 1088)).toBe('squash');
    expect(hitSequence(seq, 1500, 1499)).toBe('flash');
    expect(hitSequence({}, 5000, 0)).toBe('rest');
  });

  it('the squash curve runs 1, 0.6, 0.25 across its window and ends at 0', () => {
    const seq = { squashStart: 1000 };
    expect(squashAmp(seq, 1000)).toBeCloseTo(1, 5);
    expect(squashAmp(seq, 1000 + SQUASH_MS / 3)).toBeCloseTo(0.6, 5);
    expect(squashAmp(seq, 1000 + (2 * SQUASH_MS) / 3)).toBeCloseTo(0.25, 5);
    expect(squashAmp(seq, 1000 + SQUASH_MS / 6)).toBeCloseTo(0.8, 5);
    expect(squashAmp(seq, 1000 + SQUASH_MS)).toBe(0);
  });
});

const look = () => ({ telegraph: 0, flash: 0, squash: 0, outline: new THREE.Color(), rim: new THREE.Color() });

it('a crowd struck out of step whitens no more than three times a second', () => {
  const crowd = Array.from({ length: 20 }, () => ({ seq: {}, at: 0 })), white = [];
  for (let t = 1000; t < 5000; t += 16) {
    crowd.forEach((m, i) => { if ((t + i * 37) % 208 < 16) m.at = t; });
    if (crowd.some((m) => m.at && hitSequence(m.seq, t, m.at) === 'flash') && !(t - white.at(-1) < 150)) white.push(t);
  }
  expect(white.length).toBeGreaterThan(4);
  expect(white.length / 4).toBeLessThan(3);
});

it('one struck far off whitens and takes no light from the player\'s own blows', () => {
  mayLight('great', -1e9);
  const { x, z } = me(), far = { x: x + 80, y: 0, z }, seq = {};
  for (let t = 9000; t < 12_000; t += 500) { expect(hitSequence(seq, t, t, far)).toBe('flash'); hitSequence(seq, t + 100, t, far); expect(mayLight('blow', t + 100)).toBe(true); }
});

describe('mobLook: contact is the lit band and a white edge', () => {
  it('a fresh hit flashes the body by juice, whitens the outline, and wins over a windup', () => {
    const o = mobLook({ lastHit: 1000, windupUntil: 99999 }, 1010, 50000, 1, {}, look());
    expect(o.phase).toBe('flash');
    expect(o.flash).toBe(FLASH_SHARE);
    expect(o.telegraph).toBe(0);
    expect(o.outline.getHexString()).toBe(new THREE.Color(CONTACT).getHexString());
  });

  it('reduced motion keeps the white outline and drops the body flash and the squash', () => {
    const seq = {};
    const o = mobLook({ lastHit: 1000 }, 1010, 0, 0, seq, look());
    expect(o.flash).toBe(0);
    expect(o.outline.getHexString()).toBe('ffffff');
    const s = mobLook({ lastHit: 1000 }, 1075, 0, 0, seq, look());
    expect(s.phase).toBe('squash');
    expect(s.squash).toBe(0);
    const full = mobLook({ lastHit: 1000 }, 1065, 0, 1, {}, look()); // the same moment at full juice squashes
    expect(full.phase).toBe('flash'); // a fresh sequence starts in FLASH
  });
});

describe('applyMobLook: what a frame writes into a mob\'s materials', () => {
  it('the flash never writes material.color or emissive; the rim takes uFlash, the hull the edge colour', () => {
    const toon = new THREE.MeshToonMaterial({ color: '#228b22' });
    toon.userData.rim = rimUniforms();
    toon.emissive.set('#331100'); // an authored emissive (an elite's crest) must survive
    const hull = { uniforms: { thickness: { value: 5 }, color: { value: new THREE.Color(OUTLINE.color) } } };
    const eye = new THREE.MeshBasicMaterial({ color: '#ff0000' });
    const writes = { color: 0 };
    const real = toon.color;
    Object.defineProperty(toon, 'color', { get: () => real, set: () => { writes.color += 1; } });
    const seq = {};
    let frames = 0;
    for (let t = 1000; t < 1150; t += 16.7, frames++) {
      const o = mobLook({ lastHit: 1000 }, t, 0, 1, seq, look());
      for (const m of [toon, hull, eye]) applyMobLook(m, o);
      if (t === 1000) {
        expect(toon.userData.rim.uFlash.value).toBe(FLASH_SHARE);
        expect(hull.uniforms.color.value.getHexString()).toBe('ffffff');
      }
    }
    expect(frames, 'the denominator: one flash cycle of 9 frames').toBe(9);
    expect(writes.color).toBe(0);
    expect(real.getHexString()).toBe('228b22');
    expect(toon.emissive.getHexString()).toBe('331100');
    expect(eye.color.getHexString()).toBe('ff0000');
    expect(toon.userData.rim.uFlash.value, 'rest again').toBe(0);
    expect(hull.uniforms.color.value.getHexString()).toBe(new THREE.Color(OUTLINE.color).getHexString());
  });

});
