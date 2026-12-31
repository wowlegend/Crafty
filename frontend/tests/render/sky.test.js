import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { moodTarget, sampleMood, makeSkyFrame, liveCycle, NOON_SUNS } from '../../src/render/mood.ts';
import { sampleScript } from '../../src/render/colourScript.ts';
import { sunArcDirection } from '../../src/render/sunArc.ts';
import { HORIZON_FADE, moonArcDirection } from '../../src/render/keyLight.ts';
import { WEATHER } from '../../src/game/weather.js';
import { PALETTE } from '../../src/theme/tokens.js';
import { displayed, oklch, stoneFaceUnder } from '../gates/_lightModel.js';

const STEPS = 3600;
const height = (f) => Math.sin(2 * Math.PI * f);
const light = (c, k) => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * k;
const fill = (m) => light(m.hemiSky, m.hemiIntensity) + light(m.ambient, m.ambientIntensity);
const at = (f, mood = 0) => sampleMood(mood, f, makeSkyFrame());

/** Every number a frame of the script holds, by its place. */
const numbers = (o, path = '') => Object.entries(o).flatMap(([k, v]) => (v?.isColor ? [[`${path}${k}.r`, v.r], [`${path}${k}.g`, v.g], [`${path}${k}.b`, v.b]]
  : typeof v === 'object' ? numbers(v, `${path}${k}.`) : typeof v === 'number' && k !== 'f' ? [[path + k, v]] : []));

it('nothing in the light jumps at any moment of the day, noon, midnight and dawn included', () => {
  let was = new Map(numbers(sampleScript(0)));
  for (let i = 1; i <= STEPS; i++) {
    const now = new Map(numbers(sampleScript(i / STEPS)));
    for (const [k, v] of now) if (Math.abs(v - was.get(k)) > 0.03) throw new Error(`${k} jumps by ${Math.abs(v - was.get(k))} at ${i / STEPS}`);
    was = now;
  }
  expect(was.size).toBeGreaterThan(40);
});

it('the picture does not jump as the sun hands the light to the moon, or takes it back: sky, haze and land, as the screen shows them', () => {
  const shown = (f) => {
    const m = at(f), seen = { horizon: m.skyHorizon.toArray(), 'mid sky': m.skyMid.toArray(), haze: m.fog.toArray(), stone: stoneFaceUnder(m), grass: stoneFaceUnder(m, { albedo: '#4a7a2e' }) };
    return Object.entries(seen).map(([name, c]) => [name, oklch(displayed(c, m))]);
  };
  for (const f of [0.5, 0]) {
    const after = Object.fromEntries(shown(f + 1e-4));
    for (const [name, a] of shown((f + 1 - 1e-4) % 1)) expect(Math.hypot(a.L - after[name].L, a.a - after[name].a, a.b - after[name].b), `${name} at ${f ? 'sunset' : 'sunrise'}`).toBeLessThan(0.01);
  }
});

it('the sun rises at dawn, stands where its noon puts it, sets on the other side and is under the land all night', () => {
  const [noon] = NOON_SUNS, dawn = sunArcDirection(noon, 0), dusk = sunArcDirection(noon, 0.5), up = new THREE.Vector3(...noon).normalize();
  expect([dawn[1], dusk[1]]).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
  expect(dawn[0] * dusk[0] + dawn[2] * dusk[2]).toBeLessThan(-0.5);
  expect(sunArcDirection(noon, 0.25)).toEqual(up.toArray().map((v) => expect.closeTo(v, 9)));
  for (let f = 0.02; f < 1; f += 0.02) if (Math.abs(f - 0.5) > 0.01) expect(Math.sign(sunArcDirection(noon, f)[1]), `f ${f}`).toBe(f < 0.5 ? 1 : -1);
});

describe('the one directional light', () => {
  it('is the sun by day and the moon by night, always from above, dark only at the horizon, and swaps while it is dark', () => {
    let swaps = 0, was = at(0);
    for (let i = 1; i <= STEPS; i++) {
      const f = i / STEPS, m = at(f), sun = sunArcDirection(NOON_SUNS[0], f);
      const body = m.keyIsMoon ? m.moonDir : m.sunDir;
      if (m.keyIntensity > 1e-3) {
        expect(m.keyDir[1], `it rakes lower than eleven degrees at ${f}`).toBeGreaterThan(0.19);
        expect(m.keyDir[1], `lower than the body that throws it at ${f}`).toBeGreaterThanOrEqual(body[1] - 1e-9);
        expect(Math.sin(Math.atan2(m.keyDir[0], m.keyDir[2]) - Math.atan2(body[0], body[2])), `from another side than its body at ${f}`).toBeCloseTo(0, 6);
        if (body[1] > 0.4) expect(m.keyDir[1], `lifted at ${f}`).toBeCloseTo(body[1], 9);
      }
      if (Math.abs(height(f)) >= 0.1) expect(m.keyIntensity, `no light at ${f}`).toBeGreaterThanOrEqual(0.05);
      if (m.keyIsMoon !== was.keyIsMoon) { swaps++; expect(Math.max(m.keyIntensity, was.keyIntensity), `a swap in the light at ${f}`).toBeLessThan(1e-2); }
      const [a, b] = [m, was].map((x) => x.keyColor.clone().multiplyScalar(x.keyIntensity)), bright = Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
      expect(bright, `the light jumps at ${f}`).toBeLessThan(Math.abs(height(f)) < HORIZON_FADE * 1.1 ? 0.5 : 0.1);
      expect(m.sunDir[1], `the sun is somewhere else at ${f}`).toBeCloseTo(sun[1], 9);
      was = m;
    }
    expect(swaps).toBe(2);
    expect([at(0.75).keyIsMoon, at(0.25).keyIsMoon]).toEqual([true, false]);
    expect([moonArcDirection(0.6)[1] > 0, moonArcDirection(0.4)[1] > 0]).toEqual([true, false]);
  });

  it('a clock that is no number is noon, never the lightless dawn', () => {
    for (const t of [NaN, Infinity, undefined, null, 'x']) expect(liveCycle(t), String(t)).toBe(0.25);
    expect([liveCycle(0), liveCycle(300)]).toEqual([0, 0.25]);
  });
});

it('in calm weather the sky and the sun are the hour\'s own, though it is the moon that gives the light', () => {
  for (const f of [0.25, 0.52, 0.9]) {
    const m = at(f), { sky, sun } = sampleScript(f), share = m.skyTop.b / sky.top.b;
    for (const [own, script] of [[m.skyTop, sky.top], [m.skyMid, sky.mid], [m.skyHorizon, sky.horizon]]) for (const k of 'rgb') expect(own[k], `${k} at ${f}`).toBeCloseTo(script[k] * share, 5);
    expect(m.sunColor.getHex()).toBe(sun.color.getHex());
  }
  expect(at(0.52).keyIsMoon).toBe(true);
});

describe('the balance of light', () => {
  it('by day the sun is warm and several times the blue of the sky; the moon is silver, well under the sun and over the night\'s own fill', () => {
    const day = at(0.25), night = at(0.75), sun = light(day.keyColor, day.keyIntensity), moon = light(night.keyColor, night.keyIntensity);
    expect(sun / fill(day)).toBeGreaterThan(2.5);
    expect(sun / fill(day)).toBeLessThan(7);
    expect([day.keyColor.r > day.keyColor.b, day.hemiSky.b > day.hemiSky.r, night.keyColor.b > night.keyColor.r]).toEqual([true, true, true]);
    expect(moon / sun).toBeLessThan(0.7); // it was held under a half, and the open land by night was one flat blue green: the moon draws what stands there
    expect(moon).toBeGreaterThan(fill(night));
  });

  it('shade is never black, at any hour or under any storm', () => {
    const night = at(0.75), least = light(night.keyColor, night.keyIntensity) / 6;
    for (let i = 0; i < 360; i++) for (const mood of [0, 1]) expect(fill(at(i / 360, mood)), `f ${i / 360}`).toBeGreaterThanOrEqual(least);
  });

  it('the night is blue: the sky and the fog are never maroon once the sun is down', () => {
    for (let f = 0.56; f < 0.95; f += 0.01) for (const k of ['fog', 'skyTop', 'skyMid', 'skyHorizon']) { const c = at(f)[k]; expect(c.b, `${k} at ${f.toFixed(2)}`).toBeGreaterThan(c.r); }
  });
});

describe('the danger over it', () => {
  it('is the larger of a storm and a foe, and night is none', () => {
    expect([moodTarget({}), moodTarget({ weatherBoost: 0.6 }), moodTarget({ dangerLevel: 1, weatherBoost: 0.6 }), moodTarget({ dangerLevel: 5 })]).toEqual([0, 0.6, 1, 2]);
  });

  it('a storm dims the key and greys the sky without darkening it, by day and by night', () => {
    const colour = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    for (const f of [0.25, 0.75]) {
      const calm = at(f), storm = at(f, WEATHER.storm.storm);
      expect(storm.keyIntensity / calm.keyIntensity).toBeLessThan(0.75);
      expect(storm.keyIntensity / calm.keyIntensity).toBeGreaterThan(0.5);
      for (const k of ['skyMid', 'skyTop']) {
        expect(colour(storm[k]) / colour(calm[k]), k).toBeLessThan(0.8);
        expect(light(storm[k], 1) / light(calm[k], 1), k).toBeCloseTo(1, 2);
      }
      expect(at(f, 1).stars).toBe(0);
    }
  });

  it('the dragon has one light of its own at any hour, violet above and ember below, with a key that still draws it', () => {
    const [noon, midnight] = [at(0.25, 2), at(0.75, 2)];
    for (const k of ['ambient', 'fog', 'skyTop', 'skyHorizon', 'hemiSky', 'hemiGround', 'keyColor']) expect(midnight[k].getHexString(), k).toBe(noon[k].getHexString());
    expect(noon.fog.getHexString()).toBe(new THREE.Color(PALETTE.obsidian.fog).getHexString());
    expect([midnight.hemiSky.b > midnight.hemiSky.g * 1.5, midnight.hemiGround.r > midnight.hemiGround.b * 2, midnight.keyIntensity > 1.5]).toEqual([true, true, true]);
  });

  it('a frame somebody holds is theirs: another sample leaves it alone', () => {
    const night = at(0.75), held = structuredClone(numbers(night));
    sampleMood(1.5, 0.25);
    expect(numbers(night)).toEqual(held);
  });
});
