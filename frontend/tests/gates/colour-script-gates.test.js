import { describe, it, expect } from 'vitest';
import { KEY_S, KEY_NAMES, SCRIPT_KEYS, solarPhase, scriptKeysAt, sampleScript, makeScriptFrame } from '../../src/render/colourScript.js';
import { rgb, oklch, displayed, stoneFaceUnder, hazed, bytes } from './_lightModel.js';

/**
 * THE COLOUR SCRIPT: six keys on the sun's elevation `s`, continuous round the clock, with no maroon after sunset, and a
 * light balance in which shade is open. The unit the colour bounds are stated in is VISIBLE_STEP, 0.02 in OKLab: about one
 * just-visible difference. Nothing here renders: the look is judged on real frames.
 */

// The scalar fields a frame carries, flattened. `rising` and `f` are left out on purpose: `rising` flips at noon and
// midnight by definition (the branches meet there), and `f` wraps from 1 to 0.
const FIELD_COUNT = 47;
const COLOURS = ['sun.color', 'moon.color', 'ambient.color', 'hemi.sky', 'hemi.ground', 'fog.color', 'sky.top', 'sky.mid',
  'sky.horizon', 'glow.color', 'aoFloor'];
const SCALARS = ['sun.intensity', 'moon.intensity', 'ambient.intensity', 'hemi.intensity', 'fog.density', 'glow.strength',
  'grade.saturation', 'grade.brightness', 'grade.contrast', 'stars', 'motes', 'exposure', 'daylight', 's'];
const get = (o, path) => path.split('.').reduce((v, k) => v[k], o);
function snap(frame, colours = COLOURS, scalars = SCALARS) {
  const out = {};
  for (const p of colours) { const c = get(frame, p); out[`${p}.r`] = c.r; out[`${p}.g`] = c.g; out[`${p}.b`] = c.b; }
  for (const p of scalars) out[p] = get(frame, p);
  return out;
}
// The fields a KEY carries (the frame's derived fields — s, daylight, aoFloor — are not authored).
const KEY_COLOURS = COLOURS.filter((p) => p !== 'aoFloor');
const KEY_SCALARS = SCALARS.filter((p) => p !== 'daylight' && p !== 's');
const snapKey = (x) => snap(x, KEY_COLOURS, KEY_SCALARS);
const close = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, expect.closeTo(v, 6)]));
const STEP = (k) => (/\.(r|g|b)$/.test(k) ? 0.02 : k === 'fog.density' ? 0.0002 : 0.03);

// Where each key sits, as a cycle fraction on its own branch.
const TAU = 2 * Math.PI;
const ANCHOR_F = {
  night: 1 - Math.asin(-KEY_S.night) / TAU, // rising branch, below the horizon
  preDawn: 1 - Math.asin(-KEY_S.twilight) / TAU,
  sunrise: Math.asin(KEY_S.golden) / TAU,
  day: Math.asin(KEY_S.day) / TAU,
  sunset: 0.5 - Math.asin(KEY_S.golden) / TAU,
  dusk: 0.5 + Math.asin(-KEY_S.twilight) / TAU,
};

const UP = [0, 1, 0];
// The dome's colours reach the screen multiplied by the frame's exposure (decision 6, applied in sampleMood); so do
// the terrain's haze target and the scene background, which are the same `skyHorizon`. The fog colour is not scaled.
const dome = (fr, c) => rgb(c).map((v) => v * fr.exposure);
// Every B-gate reads the DISPLAYED colour.
const D = (fr, c) => oklch(displayed(c, fr.grade));
const say = (fr, c) => { const d = D(fr, c); return `L ${d.L.toFixed(3)} C ${d.C.toFixed(3)} h ${d.h.toFixed(0)} bytes ${bytes(displayed(c, fr.grade))}`; };
// One just-visible difference in OKLab.
const VISIBLE_STEP = 0.02;
// MAROON, as displayed: a red-to-magenta hue with a colour to it, below mid lightness. A pink that displays light is not
// maroon, and a grey at any hue is not either.
const isMaroon = ({ L, C, h }) => C >= 0.04 && L < 0.5 && (h >= 330 || h < 30);

describe('the script: six keys, continuous, keyed on the sun', () => {
  it('six keys, every field', () => {
    expect(KEY_NAMES).toEqual(['night', 'preDawn', 'sunrise', 'day', 'sunset', 'dusk']);
    expect(Object.keys(SCRIPT_KEYS)).toEqual(KEY_NAMES);
    let n = 0;
    for (const k of KEY_NAMES) { const v = snapKey(SCRIPT_KEYS[k]); for (const [f, x] of Object.entries(v)) { expect(Number.isFinite(x), `${k} ${f}`).toBe(true); n++; } }
    expect(n).toBe(6 * (FIELD_COUNT - 5)); // a key carries every field but aoFloor (3), daylight and s
  });

  it('continuous: 3600 steps around the clock, wrap included', () => {
    let checked = 0;
    for (let i = 0; i <= 3600; i++) {
      const a = snap(sampleScript(i / 3600)), b = snap(sampleScript((i + 1) / 3600));
      for (const [k, v] of Object.entries(a)) { expect(Math.abs(v - b[k]), `${k} at ${i}`).toBeLessThanOrEqual(STEP(k)); checked++; }
    }
    console.log(`  colour script: continuity ${checked} field-steps checked`);
    expect(checked).toBe(3601 * FIELD_COUNT);
  });

  it('the branches meet: noon and midnight read the same from both sides', () => {
    expect(solarPhase(0.25 - 1e-9).rising).toBe(true);
    expect(solarPhase(0.75 - 1e-9).rising).toBe(false);
    expect(snap(sampleScript(0.25 - 1e-9))).toEqual(close(snap(sampleScript(0.25 + 1e-9))));
    expect(snap(sampleScript(0.75 - 1e-9))).toEqual(close(snap(sampleScript(0.75 + 1e-9))));
  });

  it('keys land where they are declared: each key, at its own anchor, IS that key', () => {
    expect(scriptKeysAt(0.02)).toMatchObject({ from: 'sunrise', to: 'day' }); // morning is the RISING branch
    expect(scriptKeysAt(0.48)).toMatchObject({ from: 'sunset', to: 'day' });  // the lookbook's golden frame
    expect(scriptKeysAt(0.55)).toMatchObject({ from: 'night', to: 'dusk' });  // blue hour, after sunset
    expect(scriptKeysAt(0.99)).toMatchObject({ from: 'preDawn', to: 'sunrise' }); // just before dawn
    let n = 0;
    for (const k of KEY_NAMES) { expect(snapKey(sampleScript(ANCHOR_F[k])), k).toEqual(close(snapKey(SCRIPT_KEYS[k]))); n++; }
    expect(n).toBe(6);
  });

  it('junk-cycle: NaN, Infinity, undefined, null, a string -> the day key at noon, every value finite', () => {
    for (const f of [NaN, Infinity, -Infinity, undefined, null, 'x']) {
      const fr = sampleScript(f);
      expect(fr.s, String(f)).toBeCloseTo(1, 9);
      expect(snapKey(fr), String(f)).toEqual(close(snapKey(SCRIPT_KEYS.day)));
      for (const [k, v] of Object.entries(snap(fr))) expect(Number.isFinite(v), `${String(f)} ${k}`).toBe(true);
    }
  });
});

describe('the look, as DISPLAYED', () => {
  it('B2b no maroon after sunset: sky, fog AND the hazed land, f 0.53..0.97', () => {
    // The land takes the horizon colour through the aerial haze (55% at full distance), so a pink horizon that passes on
    // its own (L >= 0.5) still turns dark land maroon. The shadowed face is the worst case: the haze dominates it.
    let n = 0;
    for (let i = 0; i <= 88; i++) {
      const f = 0.53 + i * 0.005, fr = sampleScript(f);
      const land = hazed(stoneFaceUnder(fr, { normal: UP, keyDir: null }), dome(fr, fr.sky.horizon));
      const samples = [['fog', rgb(fr.fog.color)], ['sky top', dome(fr, fr.sky.top)], ['sky mid', dome(fr, fr.sky.mid)],
        ['horizon', dome(fr, fr.sky.horizon)], ['hazed land', land]];
      for (const [name, c] of samples) {
        expect(isMaroon(D(fr, c)), `${name} at f ${f.toFixed(3)}: ${say(fr, c)}`).toBe(false);
        n++;
      }
    }
    expect(n).toBe(89 * 5);
  });

  it('B2c the dusk horizon is violet, not pink (plan Task 1 Step 3: displayed hue 320 or less at the dusk key)', () => {
    // B2b alone cannot hold this: under the derived dusk light a pink horizon such as the draft #C88A90 displays LIGHT
    // (L 0.78), which is not maroon by B2b's rule (L < 0.5), so B2b correctly passes it. The violet is its own claim.
    for (const k of ['dusk', 'preDawn']) {
      const fr = sampleScript(ANCHOR_F[k]), c = dome(fr, fr.sky.horizon), { h, C } = D(fr, c);
      expect(C, `${k} horizon ${say(fr, c)}`).toBeGreaterThanOrEqual(0.02); // a hue to judge, not a grey
      expect(h, `${k} horizon ${say(fr, c)}`).toBeGreaterThanOrEqual(240);
      expect(h, `${k} horizon ${say(fr, c)}`).toBeLessThanOrEqual(320);
    }
  });

});

// THE BALANCE. The sun and the sky's fill, in the irradiance each puts on a surface that faces it: shade is open because the
// sky is a real share of the light, and form reads because the sun is several times it. What the frame looks like is judged on
// the frame (render/toneCurve.ts shows a dark colour as it was lit, so nothing here needs a model of a crushing toe).
const lum = (c, k) => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * k;
describe('the light balance', () => {
  const fill = (fr) => lum(fr.hemi.sky, fr.hemi.intensity) + lum(fr.ambient.color, fr.ambient.intensity);
  it('by day the sun is two and a half to seven times the sky, warm on blue', () => {
    const day = sampleScript(0.25);
    const ratio = lum(day.sun.color, day.sun.intensity) / fill(day);
    expect(ratio).toBeGreaterThanOrEqual(2.5); // the finish's own contrast (render/toneCurve.ts) deepens the shade from there
    expect(ratio).toBeLessThanOrEqual(7);
    expect(day.sun.color.r).toBeGreaterThan(day.sun.color.b);
    expect(day.hemi.sky.b).toBeGreaterThan(day.hemi.sky.r);
  });
  it('shade is never black: at every hour the sky alone puts a third of midnight\'s moonlight or more on the ground', () => {
    const night = sampleScript(0.75, makeScriptFrame());
    const least = lum(night.moon.color, night.moon.intensity) / 3 * night.exposure;
    for (let i = 0; i < 360; i++) { const fr = sampleScript(i / 360); expect(fill(fr) * fr.exposure, `f ${i / 360}`).toBeGreaterThanOrEqual(least * 0.5); }
  });
  it('the moon is a light, silver-blue, well under the sun', () => {
    const night = sampleScript(0.75, makeScriptFrame()), day = sampleScript(0.25, makeScriptFrame());
    const moon = lum(night.moon.color, night.moon.intensity) * night.exposure;
    expect(moon / lum(day.sun.color, day.sun.intensity)).toBeLessThan(0.5);
    expect(moon).toBeGreaterThan(fill(night) * night.exposure);
    expect(night.moon.color.b).toBeGreaterThan(night.moon.color.r);
  });
});

// The reference for a blend between two keys: the straight line between them in OKLab, which is perceptually even. A
// blend that falls DARKER than that line, or loses chroma against it, reads muddy at the midpoint. Both are bounded by
// one VISIBLE_STEP, because the claim is about how the blend looks; a tighter bound on either would gate how it is
// computed. The script blends in linear RGB (three's lerpColors in the working space): never darker than the line, at
// most 0.015 short in chroma (sunset to dusk fog). An sRGB-byte lerp would run up to 0.006 darker, also under a step;
// linear is kept because it is never darker and costs no conversion.
const lab = (c) => { const o = oklch(c); return [o.L, o.a, o.b]; };
const chroma = (v) => Math.hypot(v[1], v[2]);
const mixv = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const BLEND_COLOURS = ['sky.top', 'sky.mid', 'sky.horizon', 'fog.color', 'glow.color', 'hemi.sky', 'hemi.ground', 'ambient.color', 'sun.color', 'moon.color'];
// Each blended segment as [lower key, upper key, branch]: the anchors in ascending s on each side of the day.
const SEGMENTS = [['night', 'preDawn', 'rising'], ['preDawn', 'sunrise', 'rising'], ['sunrise', 'day', 'rising'],
  ['night', 'dusk', 'setting'], ['dusk', 'sunset', 'setting'], ['sunset', 'day', 'setting']];
const KEY_ANCHOR_S = { night: KEY_S.night, preDawn: KEY_S.twilight, dusk: KEY_S.twilight, sunrise: KEY_S.golden, sunset: KEY_S.golden, day: KEY_S.day };
const fOn = (s, branch) => (branch === 'rising' ? ((Math.asin(s) / TAU) + 1) % 1 : 0.5 - Math.asin(s) / TAU);

describe('the blend between keys, against OKLab', () => {
  it('no blend is darker than the OKLab line between its keys, or greyer by a visible step', () => {
    const N = 24;
    let n = 0, worstL = { d: -Infinity }, worstC = { d: -Infinity };
    for (const [lo, hi, branch] of SEGMENTS) {
      for (let i = 1; i < N; i++) {
        const s = KEY_ANCHOR_S[lo] + (KEY_ANCHOR_S[hi] - KEY_ANCHOR_S[lo]) * (i / N);
        const f = fOn(s, branch);
        const at = scriptKeysAt(f);
        expect([at.from, at.to].sort(), `SETUP: f ${f.toFixed(4)} is not in ${lo}..${hi}`).toEqual([lo, hi].sort());
        const fr = sampleScript(f);
        for (const p of BLEND_COLOURS) {
          const ref = mixv(lab(rgb(get(SCRIPT_KEYS[at.from], p))), lab(rgb(get(SCRIPT_KEYS[at.to], p))), at.t);
          const got = lab(rgb(get(fr, p)));
          const dL = ref[0] - got[0], dC = chroma(ref) - chroma(got);
          if (dL > worstL.d) worstL = { d: dL, at: `${p} ${at.from}->${at.to} t ${at.t.toFixed(2)}` };
          if (dC > worstC.d) worstC = { d: dC, at: `${p} ${at.from}->${at.to} t ${at.t.toFixed(2)}` };
          n++;
        }
      }
    }
    console.log(`[blend] ${n} samples; darkest against OKLab ${worstL.d.toFixed(4)} (${worstL.at}); greyest ${worstC.d.toFixed(4)} (${worstC.at})`);
    expect(n).toBe(SEGMENTS.length * (N - 1) * BLEND_COLOURS.length);
    expect(worstL.d, `a blend runs darker than the OKLab line: ${worstL.at}`).toBeLessThanOrEqual(VISIBLE_STEP);
    expect(worstC.d, `a blend greys out against the OKLab line: ${worstC.at}`).toBeLessThanOrEqual(VISIBLE_STEP);
  });

  it('the displayed horizon keeps its colour through dusk and dawn: never grey, never darker than OKLab between its ends', () => {
    const spans = [['sunset', 'dusk'], ['preDawn', 'sunrise']];
    let n = 0;
    for (const [a, b] of spans) {
      const f0 = ANCHOR_F[a], f1 = ANCHOR_F[b] < f0 ? ANCHOR_F[b] + 1 : ANCHOR_F[b];
      const show = (f) => { const fr = sampleScript(f % 1); return lab(displayed(dome(fr, fr.sky.horizon), fr.grade)); };
      const e0 = show(f0), e1 = show(f1), d = e1.map((v, i) => v - e0[i]), len2 = d.reduce((s, v) => s + v * v, 0);
      for (let i = 0; i <= 40; i++) {
        const f = f0 + (f1 - f0) * (i / 40), p = show(f);
        const t = Math.min(1, Math.max(0, p.reduce((s, v, j) => s + (v - e0[j]) * d[j], 0) / len2));
        const ref = mixv(e0, e1, t);
        expect(chroma(p), `${a}->${b} horizon greys out at f ${(f % 1).toFixed(4)}: C ${chroma(p).toFixed(3)}`).toBeGreaterThanOrEqual(0.04);
        expect(ref[0] - p[0], `${a}->${b} horizon runs dark at f ${(f % 1).toFixed(4)}`).toBeLessThanOrEqual(VISIBLE_STEP);
        n++;
      }
    }
    expect(n).toBe(82);
  });
});
