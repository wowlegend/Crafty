// What a mob's edge and body say each frame (render/feedbackGrammar.ts): a blow coming, a blow landed, ice, a blood monster; and what tells a threat from
// a neighbour at rest (render/mobTones.ts).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import * as THREE from 'three';
import { mayLight } from '../../src/game/flashes.ts';
import { me } from '../../src/net/players.ts';
import { hitSequence, squashAmp, mobLook, applyMobLook, DANGER, FLASH_MS, MIN_SQUASH_FRAMES, SQUASH_MS, CONTACT, FLASH_SHARE } from '../../src/render/feedbackGrammar.ts';
import { rimUniforms, OUTLINE, REAL_RIM, RIM } from '../../src/render/characterStyle.ts';
import { BLOOM_THRESHOLD, hdrGain, linearLuminance } from '../../src/render/hdrGain.ts';
import { mobTones, HOSTILE_EYE } from '../../src/render/mobTones.ts';
import { sampleMood, skyFrameRef } from '../../src/render/mood.ts';
import { WINDUP_MS } from '../../src/game/attackTelegraph.ts';
import { MOB_TYPES } from '../../src/game/mobTypes.ts';

beforeEach(() => { mayLight('great', -1e9); }); // long ago: each case begins with nothing lit

const fresh = () => ({ telegraph: -1, flash: 0, squash: 0, outline: new THREE.Color(), rim: new THREE.Color() });
const at = (entity, wnow, now = 0) => mobLook(entity, now, wnow, 1, {}, fresh());

describe('mobLook: the windup heats the edge, never the body', () => {
  it('a windup raises the edge toward DANGER over the ramp squared; rest is ink and the mood rim', () => {
    const e = { windupUntil: 1000, lastHit: 0 };
    const o = at(e, 1000 - 0.2 * WINDUP_MS); // 0.8 of the ramp
    expect(o.telegraph).toBeCloseTo(0.64, 5);
    const ink = new THREE.Color(OUTLINE.color), hot = new THREE.Color(DANGER);
    expect(o.outline.r).toBeCloseTo(ink.r + (hot.r - ink.r) * 0.64, 5);
    expect(o.outline.g).toBeCloseTo(ink.g + (hot.g - ink.g) * 0.64, 5);
    expect(o.outline.r, 'toward danger red').toBeGreaterThan(o.outline.g * 3);
    const rim = new THREE.Color(RIM.color);
    expect(o.rim.b).toBeCloseTo(rim.b + (hot.b - rim.b) * 0.64, 5);
    expect(o.rim.r).toBeGreaterThan(o.rim.b);
    const rest = at({ windupUntil: 0 }, 1000);
    expect(rest.telegraph).toBe(0);
    expect(rest.outline.getHexString()).toBe(ink.getHexString());
    expect(rest.rim.getHexString()).toBe(rim.getHexString());
  });

  it('the strike itself: a windup that has come due holds no telegraph (the worker owns what follows)', () => {
    expect(at({ windupUntil: 1000 }, 1000).telegraph).toBe(0);
    expect(at({ windupUntil: 1000 }, 999.9).telegraph).toBeGreaterThan(0.99);
  });

  it('uses the entity windup length when the archetype provides one', () => {
    expect(at({ windupUntil: 1000, windupMs: 620 }, 1000 - 310).telegraph).toBeCloseTo(0.25, 5); // half of 620 ms
  });

  it('stagger clears the telegraph the same frame', () => {
    expect(at({ windupUntil: 1000, staggerUntil: 2000 }, 1000 - 0.2 * WINDUP_MS).telegraph).toBe(0);
    expect(at({ windupUntil: 1000, staggerUntil: 500 }, 1000 - 0.2 * WINDUP_MS).telegraph, 'a stagger that ended').toBeGreaterThan(0);
  });

  it('ice shows at the edge while it holds, the more the slower it has made it', () => {
    const cold = (e) => { const o = at(e, 1000); return [o.chill, o.rim.b - o.rim.r]; };
    const [none, slow, slower, still, over] = [{}, { spellSlowMult: 0.4, spellSlowUntil: 2000 }, { spellSlowMult: 0.3, spellSlowUntil: 2000 }, { spellSlowMult: 0, spellSlowUntil: 2000 }, { spellSlowMult: 0, spellSlowUntil: 900 }].map(cold);
    expect(none[0]).toBe(0);
    expect(over).toEqual(none);
    expect(still[0]).toBe(1);
    expect(slow[1]).toBeGreaterThan(none[1] * 1.5);
    expect(slower[1]).toBeGreaterThan(slow[1]);
    expect(at({ spellSlowMult: 0.3, spellSlowUntil: 2000, windupUntil: 1001 }, 1000).rim.r, 'a blow coming still reads').toBeGreaterThan(0.9);
  });

  it('flash beats telegraph: a mob just hit shows no danger edge', () => {
    expect(at({ windupUntil: 1000, lastHit: 5000 }, 1000 - 0.2 * WINDUP_MS, 5010).telegraph).toBe(0);
    expect(at({ windupUntil: 1000, lastHit: 5000 }, 1000 - 0.2 * WINDUP_MS, 9000).telegraph, 'a hit long past').toBeGreaterThan(0);
  });
});

describe('a windup under a red moon, where every edge is already red', () => {
  const redNight = () => sampleMood(0, 0.75, skyFrameRef.current, 1);
  afterEach(() => { sampleMood(0, undefined, skyFrameRef.current); });
  // What the edge gives the picture on each kind of body: the sculpted one, which has no hull, and the painted one.
  const BODIES = { sculpted: REAL_RIM, painted: RIM };
  const worn = (look, body) => {
    const m = new THREE.MeshStandardMaterial();
    const { strength, told } = BODIES[body];
    m.userData = { rim: rimUniforms(BODIES[body]), ...(told ? { told: [strength, told] } : {}) };
    applyMobLook(m, look);
    const { uRimColor, uRimStrength, uRimPower } = m.userData.rim;
    return { light: uRimColor.value.clone().multiplyScalar(uRimStrength.value), power: uRimPower.value };
  };
  const windup = (elite) => at({ windupUntil: 1000, elite }, 1000 - 0.1 * WINDUP_MS);
  const rest = (elite) => at({ windupUntil: 0, elite }, 1000);

  it('ice is seen on either kind of body, and a blow coming through it still burns', () => {
    const iced = { spellSlowMult: 0.3, spellSlowUntil: 2000 };
    for (const night of [() => {}, redNight]) {
      night();
      for (const body of Object.keys(BODIES)) {
        const plain = worn(at({}, 1000), body).light, cold = worn(at(iced, 1000), body).light, hot = worn(at({ ...iced, windupUntil: 1001 }, 1000), body).light;
        expect(cold.b, body).toBeGreaterThan(1.5 * plain.b);
        expect(cold.b, body).toBeGreaterThan(2 * cold.r);
        expect(hot.r, body).toBeGreaterThan(4 * hot.b);
      }
    }
  });

  it('at rest a mob wears the moon\'s red edge, and a blood monster its own, brighter one', () => {
    redNight();
    const plain = rest(null), blood = rest('blood');
    for (const o of [plain, blood]) expect(o.rim.r, 'a crimson edge').toBeGreaterThan(4 * Math.max(o.rim.g, o.rim.b));
    expect(blood.rim.r).toBeGreaterThan(plain.rim.r * 1.2);
    expect(rest('bloodlord').rim.toArray()).toEqual(blood.rim.toArray());
    for (const body of Object.keys(BODIES)) {
      expect(worn(blood, body).light.r, `${body}: bright enough to outline it against the dark`).toBeGreaterThan(0.6);
      expect(worn(blood, body).light.r).toBeGreaterThan(2 * worn(plain, body).light.r * (body === 'sculpted' ? 1 : 0.6));
    }
  });

  it('a windup is far the hottest thing on the body: brighter than its resting edge, further from red, and wider', () => {
    redNight();
    for (const elite of [null, 'blood', 'bloodlord']) {
      for (const body of Object.keys(BODIES)) {
        const cold = worn(rest(elite), body), hot = worn(windup(elite), body), who = `${elite} ${body}`;
        expect(linearLuminance(hot.light), `${who}: the edge's light`).toBeGreaterThan(3 * linearLuminance(cold.light));
        expect(hot.light.g / hot.light.r, `${who}: toward gold`).toBeGreaterThan(cold.light.g / cold.light.r + 0.15);
        expect(hot.power, `${who}: it spreads inward`).toBeLessThan(cold.power - 0.5);
      }
      expect(linearLuminance(windup(elite).outline)).toBeGreaterThan(linearLuminance(rest(elite).outline) + 0.2);
    }
  });

  it('a blood monster keeps its red edge past the dawn, when the sky\'s is pale again', () => {
    expect(rest('blood').rim.r).toBeGreaterThan(4 * rest('blood').rim.b);
    expect(rest(null).rim.b).toBeGreaterThan(rest(null).rim.r);
  });
});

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
    const o = mobLook({ lastHit: 1000, windupUntil: 99999 }, 1010, 50000, 1, {}, fresh());
    expect(o.phase).toBe('flash');
    expect(o.flash).toBe(FLASH_SHARE);
    expect(o.telegraph).toBe(0);
    expect(o.outline.getHexString()).toBe(new THREE.Color(CONTACT).getHexString());
  });

  it('reduced motion keeps the white outline and drops the body flash and the squash', () => {
    const seq = {};
    const o = mobLook({ lastHit: 1000 }, 1010, 0, 0, seq, fresh());
    expect(o.flash).toBe(0);
    expect(o.outline.getHexString()).toBe('ffffff');
    const s = mobLook({ lastHit: 1000 }, 1075, 0, 0, seq, fresh());
    expect(s.phase).toBe('squash');
    expect(s.squash).toBe(0);
    const full = mobLook({ lastHit: 1000 }, 1065, 0, 1, {}, fresh()); // the same moment at full juice squashes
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
      const o = mobLook({ lastHit: 1000 }, t, 0, 1, seq, fresh());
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

describe('at rest', () => {
  it('a hostile\'s eyes glow and a settler\'s do not', () => {
    expect(linearLuminance(HOSTILE_EYE)).toBeGreaterThan(BLOOM_THRESHOLD);
    expect(HOSTILE_EYE.r).toBeGreaterThan(5 * Math.max(HOSTILE_EYE.g, HOSTILE_EYE.b));
    expect(linearLuminance(new THREE.Color('#00aa44'))).toBeLessThan(BLOOM_THRESHOLD);
    expect(linearLuminance(new THREE.Color('#0000ff').multiplyScalar(hdrGain('#0000ff', 1.05, 1.25)))).toBeCloseTo(1.05 * 1.25, 5);
  });

  it('every kind has a lighter head and darker legs', () => {
    const light = (h) => linearLuminance(new THREE.Color(h));
    for (const [type, { color, passive }] of Object.entries(MOB_TYPES)) {
      if (passive) continue;
      expect(light(mobTones(color).head), `${type}'s head`).toBeGreaterThan(light(color));
      expect(light(mobTones(color).leg), `${type}'s legs`).toBeLessThan(light(color));
    }
  });
});
