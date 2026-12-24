import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  moodTarget, sampleMood, makeSkyFrame, liveCycle, MOOD_SCALARS, MOOD_GRADE,
} from '../../src/render/mood.js';
import { sampleScript, makeScriptFrame } from '../../src/render/colourScript.js';
import { resolveKeyLight, makeKeyLight, moonArcDirection, MOON_NOON } from '../../src/render/keyLight.js';
import { sunArcDirection } from '../../src/render/sunArc.js';
import { WEATHER } from '../../src/game/weather.js';

import { PALETTE } from '../../src/theme/tokens.js';
import { oklch, displayed, stoneFaceUnder } from './_lightModel.js';

/**
 * ONE SKY FRAME.
 *
 * sampleMood(mood, cycle) is the colour script at the clock's fraction, under the danger overlays: mood 0..1 is the
 * storm (fog thickens, sky greys, key dims, stars hide), mood 1..2 blends to the obsidian boss state, which replaces
 * the colours at any hour. Night is the CLOCK's, not a danger level. Atmosphere resolves it once per frame
 * into skyFrameRef, which every other reader reads.
 *
 * The expected values here are built INDEPENDENTLY of mood.js: the script and the key light are sampled directly and
 * the exposure applied as decision 6 states (the rig's intensities and the dome's colours), and the obsidian state is
 * read from the palette tokens. A sampleMood that drifted from the script would disagree with them.
 *
 * DENOMINATORS: five fractions for the script case (each compares 36 colour channels and 14 scalars); six junk
 * gameTimes.
 *
 * BLIND SPOT: nothing here wires. Whether Atmosphere publishes the frame, and whether the readers read it, is the
 * sky-readers gate's and the e2e's.
 */
const COLOURS = ['ambient', 'fog', 'skyTop', 'skyMid', 'skyHorizon', 'hemiSky', 'hemiGround', 'keyColor', 'sunColor', 'glowColor',
  'aoFloor'];
const SCALARS = ['ambientIntensity', 'hemiIntensity', 'keyIntensity', 'fogDensity', 'stars', 'motes', 'daylight',
  'glowStrength', 'exposure'];
const colours = (m, names = COLOURS) => Object.fromEntries(names.flatMap((n) => [[`${n}.r`, m[n].r], [`${n}.g`, m[n].g], [`${n}.b`, m[n].b]]));
const scalars = (m) => ({ ...Object.fromEntries(SCALARS.map((n) => [n, m[n]])), sat: m.grade.saturation, bright: m.grade.brightness, contrast: m.grade.contrast, keyIsMoon: m.keyIsMoon ? 1 : 0 });
const close = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, expect.closeTo(v, 6)]));
const UP = [0, 1, 0];

// What mood 0 must be, built from the script and the key light directly (decision 6: exposure on the rig and the dome).
function scriptFrame(f) {
  const sc = sampleScript(f, makeScriptFrame()), k = resolveKeyLight(MOOD_SCALARS.explore.sunPos, f, sc, makeKeyLight()), e = sc.exposure;
  const dome = (c) => c.clone().multiplyScalar(e);
  return {
    ambient: sc.ambient.color, fog: sc.fog.color, skyTop: dome(sc.sky.top), skyMid: dome(sc.sky.mid), skyHorizon: dome(sc.sky.horizon),
    hemiSky: sc.hemi.sky, hemiGround: sc.hemi.ground, keyColor: k.keyColor, sunColor: sc.sun.color, glowColor: sc.glow.color,
    aoFloor: sc.aoFloor,
    ambientIntensity: sc.ambient.intensity * e, hemiIntensity: sc.hemi.intensity * e, keyIntensity: k.keyIntensity * e,
    fogDensity: sc.fog.density, stars: sc.stars, motes: sc.motes, daylight: sc.daylight, glowStrength: sc.glow.strength,
    exposure: e, grade: sc.grade, keyIsMoon: k.keyIsMoon,
  };
}
describe('the sky frame: the script under the danger overlays', () => {
  it('night is no longer danger', () => {
    expect(moodTarget({ isDay: false })).toBe(0);
    expect(moodTarget({ isDay: false, dangerLevel: 0, weatherBoost: 0 })).toBe(0);
    expect(moodTarget({ dangerLevel: 2 })).toBe(2);
    expect(moodTarget({ weatherBoost: 0.6 })).toBeCloseTo(0.6);
    expect(moodTarget({ dangerLevel: 1, weatherBoost: 0.6 })).toBe(1); // the larger wins, as before
  });

  it('mood 0 is the script', () => {
    let n = 0;
    for (const f of [0.02, 0.25, 0.48, 0.55, 0.75]) {
      const m = sampleMood(0, f), want = scriptFrame(f);
      expect(colours(m), `colours at f ${f}`).toEqual(close(colours(want)));
      expect(scalars(m), `scalars at f ${f}`).toEqual(close(scalars(want)));
      n++;
    }
    expect(n).toBe(5);
  });

  it('boss-any-hour: mood 2 is one light, the lair own, at noon and at midnight', () => {
    const noon = colours(sampleMood(2, 0.25));
    expect(colours(sampleMood(2, 0.75))).toEqual(close(noon));
    expect(noon['fog.r']).toBeCloseTo(new THREE.Color(PALETTE.obsidian.fog).r, 6);
    // Dread is contrast and colour, not murk: violet from above, ember from below, and a key that still draws the dragon.
    const m = sampleMood(2, 0.75);
    expect(m.hemiSky.b).toBeGreaterThan(m.hemiSky.g * 1.5);
    expect(m.hemiGround.r).toBeGreaterThan(m.hemiGround.b * 2);
    expect(m.keyIntensity).toBeGreaterThan(1.5);
    const g = sampleMood(2, 0.75).grade, og = MOOD_GRADE.obsidian;
    expect({ s: g.saturation, b: g.brightness, c: g.contrast }).toEqual(close({ s: og.saturation, b: og.brightness, c: og.contrast }));
  });

  it('storm-at-midnight stays readable, as displayed', () => {
    const calm = sampleMood(0, 0.75).fogDensity; // read before the stormy sample: sampleMood returns one shared scratch
    const m = sampleMood(1, 0.75);
    const lit = oklch(displayed(stoneFaceUnder(m, { normal: UP, keyDir: m.keyDir }), m, 1));
    expect(lit.L, `stone under the storm at midnight: L ${lit.L.toFixed(3)}`).toBeGreaterThanOrEqual(0.25);
    expect(m.fogDensity).toBeLessThanOrEqual(0.02);
    expect(m.fogDensity).toBeGreaterThan(calm); // and the storm did thicken it
    expect(m.stars).toBe(0);
  });

  it('the picture does not jump as the sun hands the light to the moon, or takes it back: sky, haze and land, as displayed', () => {
    const shown = (f) => {
      const m = sampleMood(0, f, makeSkyFrame());
      const seen = { horizon: m.skyHorizon.toArray(), 'mid sky': m.skyMid.toArray(), haze: m.fog.toArray(), stone: stoneFaceUnder(m), grass: stoneFaceUnder(m, { albedo: '#4a7a2e' }) };
      return Object.entries(seen).map(([name, c]) => [name, oklch(displayed(c, m))]);
    };
    for (const f of [0.5, 0]) {
      const after = Object.fromEntries(shown(f + 1e-4));
      for (const [name, a] of shown((f + 1 - 1e-4) % 1)) {
        const b = after[name], d = Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b);
        expect(d, `${name} at ${f ? 'sunset' : 'sunrise'}: ${d.toFixed(3)} in OKLab between two frames`).toBeLessThan(0.01);
      }
    }
  });

  it('liveCycle: a corrupt gameTime is noon with a lit key, never the key-less dawn', () => {
    for (const t of [NaN, Infinity, -Infinity, undefined, null, 'x']) {
      expect(liveCycle(t), String(t)).toBe(0.25);
      expect(sampleMood(0, liveCycle(t)).keyIntensity, String(t)).toBeGreaterThan(1);
    }
    expect(liveCycle(0)).toBe(0);              // finite time passes through: 0 is dawn
    expect(liveCycle(300)).toBeCloseTo(0.25);  // a quarter of the 1200-unit cycle is noon
  });

  it('the key and the sun are different fields: at 0.52 (s about -0.13, moon up) sunColor is still the sun', () => {
    const m = sampleMood(0, 0.52);
    expect(m.keyIsMoon).toBe(true);
    expect('sun' in m).toBe(false);
    expect('sunIntensity' in m).toBe(false);
    expect(m.sunColor.getHex()).not.toBe(m.keyColor.getHex());
    expect(m.sunColor.getHex()).toBe(sampleScript(0.52).sun.color.getHex());
  });

  it('the frame every reader holds is its own: another sample, at another hour, leaves it alone', () => {
    const night = sampleMood(0, 0.75, makeSkyFrame());
    const held = structuredClone({ ...colours(night), ...scalars(night), key: night.keyDir, sun: night.sunDir, moon: night.moonDir });
    sampleMood(1.5, 0.25);
    expect({ ...colours(night), ...scalars(night), key: night.keyDir, sun: night.sunDir, moon: night.moonDir }).toEqual(held);
  });

  // THE FRAME'S THREE DIRECTIONS: a frame that copies the wrong body's direction still renders a plausible sky, so each
  // is checked against the pure arc it must come from, built here independently of mood.js: the sun's arc on the
  // mood's noon vector, the moon's arc (keyLight.js moonArcDirection), and the key = whichever body is up. At 0.62 the
  // moon is up and far from its own noon (MOON_NOON, which is also the dome's initial uniform), so a moonDir never
  // copied (left at the scratch's [0, -1, 0]) or a frozen one both fail.
  it('sunDir, moonDir and keyDir are the arcs they name, at a moonlit hour and a sunlit one', () => {
    let n = 0;
    for (const f of [0.62, 0.3]) {
      const m = sampleMood(0, f);
      const sun = sunArcDirection(MOOD_SCALARS.explore.sunPos, f), moon = moonArcDirection(f);
      for (let c = 0; c < 3; c++) {
        expect(m.sunDir[c], `f ${f}: sunDir[${c}] is not the sun's arc`).toBeCloseTo(sun[c], 9);
        expect(m.moonDir[c], `f ${f}: moonDir[${c}] is not the moon's arc`).toBeCloseTo(moon[c], 9);
      }
      // The light comes from the bearing of the body that is up, and never from lower than it stands.
      const up = m.keyIsMoon ? moon : sun, bearing = (d) => Math.atan2(d[0], d[2]);
      expect(bearing(m.keyDir), `f ${f}: the key is not on the bearing of the body that is up`).toBeCloseTo(bearing(up), 9);
      expect(m.keyDir[1]).toBeGreaterThanOrEqual(up[1] - 1e-9);
      expect(m.keyDir[1] - up[1]).toBeLessThan(0.05);
      n++;
    }
    expect(n).toBe(2);
    expect(sampleMood(0, 0.62).keyIsMoon).toBe(true); // the night case really is the moon's
    const at62 = moonArcDirection(0.62), nn = Math.hypot(...MOON_NOON);
    const cos = (at62[0] * MOON_NOON[0] + at62[1] * MOON_NOON[1] + at62[2] * MOON_NOON[2]) / nn;
    expect(cos, 'the case cannot tell the moon\'s arc from its noon').toBeLessThan(Math.cos((10 * Math.PI) / 180));
  });

  // THE STORM OVERLAY'S TWO OTHER TERMS, against design anchors rather than the constants (a check that reads the
  // constant passes whatever it is set to): at the live storm boost (game/weather.js) a storm takes between a quarter and a half
  // off the key light, and washes the sky toward grey (OKLab chroma down by 20-50%) without darkening it (the grey is
  // the colour's own luminance, Rec. 709, so the luminance holds within 1%). Noon and midnight, so both keys are seen.
  it('a storm dims the key and greys the sky toward its own luminance, at noon and at midnight', () => {
    const lum709 = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    let n = 0;
    for (const f of [0.25, 0.75]) {
      const calm = sampleMood(0, f);
      const key0 = calm.keyIntensity, sky0 = calm.skyMid.clone(), top0 = calm.skyTop.clone();
      const storm = sampleMood(WEATHER.storm.storm, f);
      const keyRatio = storm.keyIntensity / key0;
      expect(keyRatio, `f ${f}: the storm left the key at ${(keyRatio * 100).toFixed(0)}%`).toBeLessThanOrEqual(0.75);
      expect(keyRatio, `f ${f}: the storm took the key to ${(keyRatio * 100).toFixed(0)}%`).toBeGreaterThanOrEqual(0.5);
      for (const [name, c0, c1] of [['skyMid', sky0, storm.skyMid], ['skyTop', top0, storm.skyTop]]) {
        const chroma = oklch([c1.r, c1.g, c1.b]).C / oklch([c0.r, c0.g, c0.b]).C;
        expect(chroma, `f ${f}: ${name} kept ${(chroma * 100).toFixed(0)}% of its chroma under the storm`).toBeLessThanOrEqual(0.8);
        expect(chroma, `f ${f}: ${name} lost too much chroma`).toBeGreaterThanOrEqual(0.5);
        expect(lum709(c1) / lum709(c0), `f ${f}: the storm darkened ${name} instead of greying it`).toBeCloseTo(1, 2);
      }
      n++;
    }
    expect(n).toBe(2);
  });
});
