// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

/**
 * THE GAUNTLETS SAY WHICH FORM THE PLAYER IS IN (render/viewmodel.js stepFormTint, render/playerRender.jsx).
 *
 * In first person the player's own beast draws nothing but its shadow (DECISIONS 2026-10-29 item 80), so nothing on
 * screen said which form was on. While a form is on, the gauntlets carry the form's colour (render/viewmodel.js
 * FORM_TINT.colour: the beast's own element glow, render/beastAvatarParts.js ELEMENT_COLOR, but a crimson for fire, whose
 * orange vanished into the ember gold) on their ink outlines and in the ember core at the core's HDR gain, easing in with
 * the form and out after it, the fading form keeping its own colour until it is gone.
 * Checked as a function (each form's colour, the ease both ways, each colour standing off the ember gold as displayed
 * through the grade and NEUTRAL (tests/gates/_lightModel.js), no allocation per frame, measured as in
 * hot-path-alloc-gates) and mounted: StableMagicHands through R3F (tests/gates/_r3f.jsx) with drei's real Outlines and
 * a held block, the form set in the store.
 * BLIND SPOT: nothing is drawn; the plate is measured at its albedo, unlit, and the bloom is left out; how the colour
 * reads in the world is the lookbook's self set (the evidence frames).
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei's real Outlines (the rim is its material), without the rest of drei; its own fiber import takes the mock above.
vi.mock('@react-three/drei', async () => ({ Outlines: (await import('@react-three/drei/core/Outlines.js')).Outlines }));
const { mountR3F } = await import('./_r3f.jsx');
(await import('../render/_modelsFromDisk.js')).modelsFromDisk();
const { stepFormTint, makeCoreMaterial, GAUNTLET, FORM_TINT } = await import('../../src/render/viewmodel.js');
const { ELEMENT_COLOR, BEAST_AVATAR_ELEMENTS } = await import('../../src/render/beastAvatarParts.js');
const { StableMagicHands } = await import('../../src/render/playerRender.jsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { youngBytesPerCall, NO_ALLOCATION_BYTES } = await import('./_youngGrowth.js');
const { oklch, displayed, linearFromHex } = await import('./_lightModel.js');
const { sampleScript } = await import('../../src/render/colourScript.js');

// The lookbook's self set shoots the forms at these cycles (scripts/visual/lookbook.mjs SELF_FORM_CYCLES).
const SELF_CYCLES = [0.3, 0.75];
// OKLab distance a form's colour must stand off the plate as displayed: the fire rim that did not read in the 0.30
// frames stood 0.10 to 0.11 off, the hawk's yellow rim that did read 0.15 (evidence/w2e-follow, DECISIONS item 87).
const STAND_OFF = 0.15;
const lin = (c) => [c.r, c.g, c.b];
const dE = (p, q) => Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

const EMBER_CORE = new THREE.Color(GAUNTLET.core).multiplyScalar(GAUNTLET.coreGain);
const coreOf = (el) => new THREE.Color(FORM_TINT.colour[el]).multiplyScalar(GAUNTLET.coreGain);
// The bracers' forged gold (scripts/art/sculpt/cast/_hand.py).
const PLATE = new THREE.Color('#E8963A');
const INK = new THREE.Color(GAUNTLET.ink);
const glowOf = (el) => new THREE.Color(FORM_TINT.colour[el]);
/** Two outline materials, as drei's Outlines makes them: a colour uniform. */
const fakeRims = () => [0, 1].map(() => ({ uniforms: { color: { value: INK.clone() } } }));
const near = (a, b, eps = 1e-6) => Math.abs(a.r - b.r) < eps && Math.abs(a.g - b.g) < eps && Math.abs(a.b - b.b) < eps;
const hex = (c) => `${c.r.toFixed(3)},${c.g.toFixed(3)},${c.b.toFixed(3)}`;

/** Run the tint `s` seconds at 60 Hz with the form `el` (null: none). */
function run(tint, el, s, core, rims) {
  for (let i = 0; i < Math.round(s * 60); i++) stepFormTint(tint, el, 1 / 60, core, rims);
  return tint;
}

describe('stepFormTint', () => {
  it('eases each form\'s glow into the core and the outlines, and back to the ember and the ink after', () => {
    let checked = 0;
    for (const el of BEAST_AVATAR_ELEMENTS) {
      const core = makeCoreMaterial();
      expect(near(core.color, EMBER_CORE), 'SETUP: a fresh core is not the ember').toBe(true);
      const rims = fakeRims();
      const tint = { w: 0, el: null };
      stepFormTint(tint, el, 1 / 60, core, rims);
      expect(tint.w, `${el}: the first frame must start the ease, not finish it`).toBeGreaterThan(0.05);
      expect(tint.w, `${el}: the first frame must start the ease, not finish it`).toBeLessThan(0.5);
      run(tint, el, 0.5, core, rims);
      expect(tint.w, `${el}: the glow is not in by the end of the form's entrance (game/beastMorph.js MORPH_SEC)`).toBeGreaterThan(0.98);
      run(tint, el, 0.7, core, rims);
      expect(near(core.color, coreOf(el), 1e-3), `${el}: the core is ${hex(core.color)}, not the form's glow ${hex(coreOf(el))}`).toBe(true);
      expect(rims.every((m) => near(m.uniforms.color.value, glowOf(el), 1e-3)), `${el}: the outlines are ${hex(rims[0].uniforms.color.value)}, not the form's glow`).toBe(true);
      // The form ends: a few frames in, the fading glow is still the form's own hue, dimmer; then the ember is back.
      run(tint, null, 0.1, core, rims);
      const w = tint.w;
      expect(w, `${el}: the glow left at once`).toBeGreaterThan(0.2);
      const fading = EMBER_CORE.clone().lerp(coreOf(el), w);
      expect(near(core.color, fading, 1e-6), `${el}: the fading core is ${hex(core.color)}, not the form's colour going`).toBe(true);
      expect(near(rims[1].uniforms.color.value, INK.clone().lerp(glowOf(el), w), 1e-6), `${el}: the fading outline is not the form's colour going`).toBe(true);
      run(tint, null, 1.5, core, rims);
      expect(near(core.color, EMBER_CORE), `${el}: the core did not come back to the ember`).toBe(true);
      expect(rims.every((m) => near(m.uniforms.color.value, INK)), `${el}: the outlines did not come back to the ink`).toBe(true);
      core.dispose();
      checked += 1;
    }
    expect(checked).toBe(4);
    const hues = BEAST_AVATAR_ELEMENTS.map((el) => coreOf(el).getHSL({}).h);
    expect(new Set(hues.map((h) => h.toFixed(2))).size, 'SETUP: two forms share a hue').toBe(4);
  });

  it('each form\'s colour stands off the ember gold it is drawn on, as displayed; fire by hue and lightness off the plates and the ember core', () => {
    // Pins the OKLab matrices on hue as well as lightness (Ottosson's published sRGB primaries).
    const red = oklch(linearFromHex('#FF0000')), blue = oklch(linearFromHex('#0000FF'));
    expect([+red.L.toFixed(2), +red.h.toFixed(1), +blue.L.toFixed(2), +blue.h.toFixed(1)], 'SETUP: the OKLab conversion is off')
      .toEqual([0.63, 29.2, 0.45, 264.1]);
    const landed = {};
    for (const el of BEAST_AVATAR_ELEMENTS) {
      const core = makeCoreMaterial();
      const rims = fakeRims();
      run({ w: 0, el: null }, el, 1.5, core, rims);
      landed[el] = { rim: lin(rims[0].uniforms.color.value), core: lin(core.color) };
      core.dispose();
    }
    let checked = 0;
    for (const cycle of SELF_CYCLES) {
      const g = sampleScript(cycle).grade;
      const D = (c) => oklch(displayed(c, g));
      const plate = D(lin(PLATE));
      for (const el of BEAST_AVATAR_ELEMENTS) {
        const rim = dE(D(landed[el].rim), plate), stone = dE(D(landed[el].core), plate);
        expect(rim, `${el} at ${cycle}: the outline stands ${rim.toFixed(3)} (OKLab) off the plate, under ${STAND_OFF}`).toBeGreaterThanOrEqual(STAND_OFF);
        expect(stone, `${el} at ${cycle}: the core stands ${stone.toFixed(3)} (OKLab) off the plate, under ${STAND_OFF}`).toBeGreaterThanOrEqual(STAND_OFF);
        checked += 1;
      }
    }
    expect(checked).toBe(2 * 4);
    const fire = oklch(landed.fire.rim);
    for (const [name, ref] of [['plate', PLATE], ['ember core', new THREE.Color(GAUNTLET.core)]]) {
      const o = oklch(lin(ref));
      expect(hueGap(fire.h, o.h), `fire's hue is ${hueGap(fire.h, o.h).toFixed(1)} degrees off the ${name}'s`).toBeGreaterThanOrEqual(30);
      expect(o.L - fire.L, `fire's lightness is ${(o.L - fire.L).toFixed(3)} under the ${name}'s`).toBeGreaterThanOrEqual(0.1);
    }
    // The other three forms keep the beast's own rim.
    for (const el of ['ice', 'lightning', 'arcane']) {
      const want = lin(new THREE.Color(ELEMENT_COLOR[el].glow));
      expect(landed[el].rim.every((v, i) => Math.abs(v - want[i]) < 1e-3), `${el} no longer takes the beast's rim`).toBe(true);
    }
  });

  it('allocates nothing per frame, easing or held', () => {
    const core = makeCoreMaterial();
    const tint = { w: 0, el: null };
    const rims = fakeRims();
    const bytes = youngBytesPerCall((i) => stepFormTint(tint, (i >> 6) & 1 ? 'ice' : null, 1 / 60, core, rims));
    expect(tint.w, 'SETUP: the probe never lit the gauntlets').toBeGreaterThan(0);
    expect(bytes, `stepFormTint allocates ${bytes.toFixed(1)} bytes a frame`).toBeLessThan(NO_ALLOCATION_BYTES);
  });
});

let r = null;
afterEach(async () => {
  if (r) await r.unmount();
  r = null;
  useGameStore.setState({ beastFormActive: false, activeBeastForm: null });
});

describe('StableMagicHands, stepped through R3F', () => {
  it('lights both hands\' stones and outlines in the form\'s colour while it is on, and leaves the outlines of what they hold ink', async () => {
    r = await mountR3F(<StableMagicHands selectedBlock={1} attackType={null} attackStartTime={{ current: 0 }} />);
    const scene = () => r.three().scene;
    await vi.waitFor(async () => {
      await r.step(1);
      for (const n of ['hand-right-glow', 'hand-left-glow', 'wand']) if (!scene().getObjectByName(n)) throw new Error(`${n} has not loaded`);
    }, { timeout: 10000 });
    const cores = [], rims = [], held = [];
    scene().traverse((o) => {
      if (!o.isMesh) return;
      if (/^hand-(right|left)-glow$/.test(o.name)) cores.push(o);
      if (!(o.material.uniforms?.color && o.material.uniforms.thickness)) return;
      let up = o.parent;
      while (up && up.name !== 'hand-model') up = up.parent;
      (up ? rims : held).push(o);
    });
    expect(cores.length, 'SETUP: the two stones').toBe(2);
    expect(rims.length, 'SETUP: the two hands\' outlines').toBe(2);
    expect(held.length, 'SETUP: the wand\'s and the block\'s outlines').toBe(2);
    await r.step(2);
    expect(cores.every((m) => near(m.material.color, EMBER_CORE)), 'as a human the stones are not the ember').toBe(true);
    expect(rims.every((o) => near(o.material.uniforms.color.value, INK)), 'as a human an outline is not the ink').toBe(true);
    useGameStore.setState({ beastFormActive: true, activeBeastForm: 'arcane' });
    await r.step(75);
    expect(cores.every((m) => near(m.material.color, coreOf('arcane'), 1e-3))).toBe(true);
    expect(rims.every((o) => near(o.material.uniforms.color.value, glowOf('arcane'), 1e-3))).toBe(true);
    expect(held.every((o) => near(o.material.uniforms.color.value, INK)), 'what the hands hold took the form\'s colour').toBe(true);
    useGameStore.setState({ beastFormActive: false, activeBeastForm: null });
    await r.step(90);
    expect(cores.every((m) => near(m.material.color, EMBER_CORE)), 'after the form the stones did not return to the ember').toBe(true);
    expect(rims.every((o) => near(o.material.uniforms.color.value, INK)), 'after the form the outlines did not return to the ink').toBe(true);
  });
});
