import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { sampleMood, makeSkyFrame } from '../../src/render/mood.js';
import { bloodRamp, installBloodSky } from '../../src/render/bloodSky.ts';
import { linearLuminance } from '../../src/render/hdrGain.js';
import { RIM } from '../../src/render/characterStyle.js';
import { displayed, oklch, stoneFaceUnder } from './_lightModel.js';

// THE BLOOD MOON'S NIGHT IS RED WHERE THE MOON REACHES, AND NO DARKER WHERE IT DOES NOT. Colours are the DISPLAYED ones
// (tests/gates/_lightModel.js), so the bounds are on what a player sees: the red is the lit faces' and the sky's, the
// shade goes to violet and wine and stays at least as bright as an ordinary night's, and the woods give up their gold to
// the Hearth.

const VISIBLE_STEP = 0.02; // one just-visible difference in OKLab
const NIGHT = [0.53, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.94];
const GROUND = { stone: '#8C8C8C', grass: '#4a7a2e', dirt: '#7a5a3c', snow: '#e8eef4', skin: '#7fa070' };
installBloodSky();
type Frame = ReturnType<typeof makeSkyFrame>;
// A frame each, so two nights can be held side by side.
const held = (f: number, blood: number, mood = 0): Frame => sampleMood(mood, f, makeSkyFrame(), blood);
const toward = (d: number[]) => { const l = Math.hypot(d[0], d[2]); return [d[0] / l, 0, d[2] / l]; };
const seen = (m: Frame, albedo: string, normal: number[], lit: boolean) => oklch(displayed(stoneFaceUnder(m, { normal, keyDir: lit ? m.keyDir : null, albedo }), m));
const sky = (m: Frame, c: THREE.Color) => oklch(displayed([c.r, c.g, c.b], m));

describe('the light of a blood moon', () => {
  it('a face in shade is never darker than on an ordinary night, by a step an eye could see, and is violet or wine, never the red of a lit one', () => {
    for (const f of NIGHT) for (const [name, albedo] of Object.entries(GROUND)) for (const n of [[0, 1, 0], toward(held(f, 1).keyDir)]) {
      const plain = seen(held(f, 0), albedo, n, false), red = seen(held(f, 1), albedo, n, false);
      expect(red.L, `${name} in shade at ${f}`).toBeGreaterThan(plain.L - 2 * VISIBLE_STEP);
      if (name === 'stone' || name === 'snow') { expect(red.h, `${name} in shade at ${f}`).toBeGreaterThan(230); expect(red.h, `${name} in shade at ${f}: more blue than red`).toBeLessThan(325); }
    }
  });

  it('a face the moon reaches is crimson, and as bright as an ordinary moonlit one', () => {
    for (const f of NIGHT.slice(1)) for (const name of ['stone', 'snow', 'skin', 'dirt']) {
      const n = toward(held(f, 1).keyDir);
      const plain = seen(held(f, 0), GROUND[name], toward(held(f, 0).keyDir), true), red = seen(held(f, 1), GROUND[name], n, true);
      expect(red.L, `${name} lit at ${f}`).toBeGreaterThan(plain.L - 4 * VISIBLE_STEP); // the pale moon draws the whole land of an ordinary night, and red light as strong is darker to the eye
      expect(Math.min(red.h, 360 - red.h), `${name} lit at ${f}: hue ${red.h.toFixed(0)}`).toBeLessThan(60);
      expect(red.C, `${name} lit at ${f}`).toBeGreaterThan(0.07);
    }
  });

  it('the sky runs from near black overhead to ember at the horizon', () => {
    for (const f of [0.6, 0.75, 0.9]) {
      const m = held(f, 1), top = sky(m, m.skyTop), low = sky(m, m.skyHorizon);
      expect(top.L).toBeLessThan(0.2);
      expect(low.L).toBeGreaterThan(top.L + 0.08);
      expect(low.h < 45 || low.h > 350, `the horizon's hue at ${f}: ${low.h.toFixed(0)}`).toBe(true);
    }
  });

  it('the huge moon hangs low all night, its light a little higher, and both rise and set with the pale one', () => {
    for (const f of NIGHT) {
      const m = held(f, 1), plain = held(f, 0);
      expect(m.moonDir[1], `the disc at ${f}`).toBeGreaterThan(0);
      expect(m.moonDir[1]).toBeLessThan(plain.moonDir[1]);
      expect(m.keyDir[1]).toBeGreaterThan(m.moonDir[1]);
    }
    const noon = (Math.asin(held(0.75, 1).moonDir[1]) * 180) / Math.PI;
    expect(noon, 'inside a level gaze: half the 75 degree view').toBeLessThan(25);
    expect(noon, 'clear of the trees').toBeGreaterThan(12);
  });

  it('every number the sky frame carries eases from the ordinary night to the red one', () => {
    let prev: Frame | null = null;
    for (let i = 0; i <= 2400; i++) {
      const f = (0.44 + (i / 2400) * 0.6) % 1, m = held(f, bloodRamp(f));
      if (prev) for (const k of ['ambient', 'hemiSky', 'fog', 'skyTop', 'skyMid', 'skyHorizon', 'rim', 'leaf'] as const) for (const c of ['r', 'g', 'b'] as const) {
        expect(Math.abs(m[k][c] - prev[k][c]), `${k}.${c} at ${f.toFixed(4)}`).toBeLessThan(0.025);
      }
      if (prev) expect(Math.abs(m.moonDir[1] - prev.moonDir[1])).toBeLessThan(0.01);
      prev = m;
    }
  });

  it('an ordinary night is the script\'s own: the pale rim, green woods, no red moon', () => {
    const m = held(0.75, 0);
    expect(m.rim.getHexString()).toBe(new THREE.Color(RIM.color).getHexString());
    expect([m.leaf.r, m.leaf.b]).toEqual([m.leaf.g, m.leaf.g]); // darker by night (mood.ts LEAF_BY_NIGHT), and of no other colour
    expect([m.blood, m.bloodMoon]).toEqual([0, 0]);
  });

  it('a storm veils the red moon and never hides it; the boss\'s sky has none', () => {
    expect(held(0.75, 1, 1).bloodMoon).toBeGreaterThan(0.5);
    expect(held(0.75, 1, 1).bloodMoon).toBeLessThan(1);
    expect(held(0.75, 1, 2).bloodMoon).toBe(0);
  });
});

describe('the rim under a red moon', () => {
  it('is redder than the pale one and at least as bright', () => {
    const red = held(0.75, 1).rim, pale = held(0.75, 0).rim;
    expect(red.r).toBeGreaterThan(5 * Math.max(red.g, red.b));
    expect(red.r).toBeGreaterThan(Math.max(pale.r, pale.g, pale.b));
    expect(linearLuminance(red)).toBeGreaterThan(0.2);
  });
});
