import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { applyMobLook, mobLook, DANGER } from '../../src/render/feedbackGrammar.js';
import { rimUniforms, OUTLINE, REAL_RIM, RIM } from '../../src/render/characterStyle.js';
import { sampleMood, skyFrameRef } from '../../src/render/mood.js';
import { linearLuminance } from '../../src/render/hdrGain.js';
import { WINDUP_MS } from '../../src/game/attackTelegraph.js';
import { neutralToneMap, toneMappedSrgb } from './_toneMap.js';

// DANGER READS AT THE EDGE (feedback-grammar plan M1; W3-A PR A F1). A windup used to flood the whole body's emissive
// toward red-orange (MobModel's traverse), so the toon bands vanished exactly when the player most needed to read the
// mob. Now the windup heats the ink outline and the rim's COLOUR toward DANGER over the ramp squared (the coil's own
// ease), and the body keeps its two bands. mobLook is the pure per-frame decision MobModel writes into its materials;
// that the component writes it, and writes no emissive, is the e2e's (tests/e2e/feedback-grammar.spec.js reads the live
// materials and the pixels), because a flood put back in the component is invisible here.
//
// Mutation-Proof: via scripts/dev/mutate.sh against these 8 tests, each observed RED, an identity mutant SURVIVED:
//   K1a the outline not lerped (held at ink) -> "a windup raises the edge"
//   K1b plausible-wrong: the ramp not squared -> "a windup raises the edge" (0.8, not 0.64)
//   K1c the entity's own windup length ignored (WINDUP_MS) -> "uses the entity windup length"
//   K1d a staggered mob keeps its telegraph -> "stagger clears the telegraph"
//   K1e the hit flash does not win -> "flash beats telegraph"
//   K1f plausible-wrong: DANGER a salmon '#ff8a60' -> "the danger edge renders danger red"
//   K1g the rim colour not lerped -> "a windup raises the edge"
//   K1h the twin's desaturation mix dropped -> "the tone-map twin mirrors three r172"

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

describe('DANGER through the display chain', () => {
  it('the tone-map twin mirrors three r172: identity under the knee, compressed and desaturated above it', () => {
    neutralToneMap([0.5, 0.3, 0.2]).forEach((v, i) => expect(v).toBeCloseTo([0.46, 0.26, 0.16][i], 5)); // offset 0.04 only
    const [r, g] = neutralToneMap([3.35, 0.142, 0]); // #ff3a00 lifted 3.35x
    expect(g / r, 'pulled toward white: the desaturation mix ran').toBeGreaterThan(0.2);
  });

  it('the danger edge renders danger red, not salmon (the outline is unlit, so this is its pixel)', () => {
    const c = new THREE.Color(DANGER);
    const [r, g, b] = toneMappedSrgb([c.r, c.g, c.b]);
    expect(r).toBeGreaterThan(0.6);
    expect(g).toBeLessThan(0.35);
    expect(b).toBeLessThan(0.3);
  });

  it('the rest outline stays ink: dark through the same chain', () => {
    const c = new THREE.Color(OUTLINE.color);
    expect(Math.max(...toneMappedSrgb([c.r, c.g, c.b]))).toBeLessThan(0.1);
  });
});
