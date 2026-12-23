// Character render language (S1-B M2b): PURE single source of truth for the
// stylized mob/boss/prop look — a subtle 2-band toon gradient, a fresnel
// rim-light shader patch with the contact flash's lit-band term, and the inverted-hull outline config. No JSX / no
// R3F import here (keeps it node-testable);
// the React <MobToonMaterial> wrapper lives in MobToonMaterial.tsx.
import * as THREE from 'three';
import type { IUniform } from 'three';

// --- Art direction ---
// The light ramp, sampled by three at dotNL * 0.5 + 0.5 (gradientmap_pars_fragment): a shade side, a lit side, and a
// short painted turn between them (`from` to `to`, in dotNL) in place of a hard step, which cut sculpted faces into
// jagged islands wherever a normal hovered at the edge.
export const TOON = { shadow: 0.5, lit: 1.0, from: -0.08, to: 0.3 };
export const RIM = { color: '#bfe2ff', power: 2.5, strength: 0.35 }; // every tier (render/feedbackGrammar.js)
// The realistic body's edge light (render/MobRealMaterial.jsx): barely there at rest, because the sky already lights the
// edge. It has no ink outline to heat before a blow, so `told` is how strongly the edge burns at the end of a windup; a
// blood monster's own red edge stands at `blood`.
export const REAL_RIM = { color: RIM.color, power: 3, strength: 0.08, told: 1.6, blood: 0.35 };

// --- The contact flash (feedback-grammar plan M2): uFlash whitens the band facing the key light, the one directional
// light (render/keyLight.js: the sun by day, the moon by night), and leaves the shadow band, so a hit reads as contact
// without hiding the mob's shape. Cast shadow is ignored: a mob in shade still flashes on its lit side. 0 is the
// identity, so the beast and the props that share this program are untouched.
export const FLASH_GLSL = {
  decl: 'uniform float uFlash;',
  apply: 'float fgLit = 1.0;\n#if NUM_DIR_LIGHTS > 0\nfgLit = step(0.0, dot(normal, directionalLights[0].direction));\n#endif\n' +
    'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), uFlash * fgLit);\n',
};
export const OUTLINE = {
  color: '#0b0e14',
  // drei <Outlines> default mode (screenspace=false) -> `thickness` is ≈ constant
  // SCREEN PIXELS (resolution-buffer px), NOT world units. ~3px reads as a crisp
  // ink line at any distance (gameplay-robust). (drei's 0.05 default is for the
  // screenspace=true world-unit mode, which we don't use.)
  mob:  { thickness: 2.8 },
  boss: { thickness: 6 },
  prop: { thickness: 3 },
};

// --- The toon gradient (memoized singleton) ---
// Intentionally process-lifetime: never disposed, shared by every toon material by design.
const RAMP_TEXELS = 64;
let _gradient: THREE.DataTexture | null = null;
/** The ramp's value at a surface facing the light by `dotNL` (-1 to 1). */
export function toonRamp(dotNL: number) {
  const t = Math.min(1, Math.max(0, (dotNL - TOON.from) / (TOON.to - TOON.from)));
  return TOON.shadow + (TOON.lit - TOON.shadow) * t * t * (3 - 2 * t);
}
export function getToonGradient() {
  if (_gradient) return _gradient;
  const data = new Uint8Array(RAMP_TEXELS * 4);
  for (let i = 0; i < RAMP_TEXELS; i++) {
    const v = Math.round(toonRamp(((i + 0.5) / RAMP_TEXELS) * 2 - 1) * 255);
    data.set([v, v, v, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, RAMP_TEXELS, 1, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _gradient = tex;
  return tex;
}

// --- Fresnel rim-light: additive view-dependent edge glow on a toon material.
// Independent of emissive, so an authored glow (an elite's ember crest) survives every look the rim carries.
/** What the game writes on a body while it is drawn. */
export interface RimUniforms { uRimColor: IUniform<THREE.Color>; uRimPower: IUniform<number>; uRimStrength: IUniform<number>; /** 1: the edge is as bright as what it lies on, so dark hair keeps its colour; 0: the same on everything, to be read. */ uRimOwn: IUniform<number>; uFlash: IUniform<number> }
/** `told`: how strongly the edge burns at rest and at the end of a windup, for a body with no hull to say it. */
export type Rimmed<M extends THREE.Material = THREE.Material> = M & { userData: { rim: RimUniforms; told?: [rest: number, told: number] } };
export interface RimLook { color?: THREE.ColorRepresentation; power?: number; strength?: number; told?: number }

export function installRim<M extends THREE.Material>(material: M, { color = RIM.color, power = RIM.power, strength = RIM.strength, told = 0 }: RimLook = {}): Rimmed<M> {
  material.userData.rim = {
    uRimColor: { value: new THREE.Color(color) },
    uRimPower: { value: power },
    uRimStrength: { value: strength },
    uRimOwn: { value: 0 },
    uFlash: { value: 0 },
  };
  if (told) material.userData.told = [strength, told];
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, material.userData.rim);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 uRimColor;\nuniform float uRimPower;\nuniform float uRimStrength;\nuniform float uRimOwn;\n${FLASH_GLSL.decl}`
      )
      .replace(
        '#include <dithering_fragment>',
        // vNormal + vViewPosition are standard varyings in three lit materials (toon included); `normal` and
        // `directionalLights` are in scope in the toon program's main().
        'float rimDot = 1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);\n' +
        'float rimOwn = mix(1.0, min(1.0, 0.12 + 2.2 * dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), uRimOwn);\n' +
        'gl_FragColor.rgb += uRimColor * pow(rimDot, uRimPower) * uRimStrength * rimOwn;\n' +
        `${FLASH_GLSL.apply}#include <dithering_fragment>`
      );
  };
  // All rim materials share ONE compiled program (perf): stable cache key.
  material.customProgramCacheKey = () => 'mobToonRim';
  return material as Rimmed<M>;
}

/**
 * BOSS EMISSIVE, BY SURFACE KIND — the art rule that stops the payoff reading as a plastic box.
 *
 * THE DEFECT (QUEUE B3 / Q15). The torso is a `<boxGeometry args={[3,2,4]} />` at `roughness={0.15}
 * metalness={0.9}` — a genuinely beautiful obsidian setup — and then an emissive of the phase colour at
 * 0.8 to 2.2 floods every bit of it. The obsidian stops being obsidian and the result reads as a flat
 * purple box: cheaper-looking than the trash mobs, and it is the climax of the entire run.
 *
 * AND THE RATIO WAS BACKWARDS. The WINGS — thin membranes, the one surface on the model that should
 * carry a phase glow because light passing through a membrane is what that glow imitates — sat at
 * `emissiveIntensityVal * 0.4`, i.e. forty percent of the armour plate. The surface that should have
 * been brightest was dimmer than the one that should have been darkest.
 *
 * THE RULE: emissive belongs on surfaces light can PASS THROUGH or ESCAPE FROM — membranes, eyes, the
 * seams between plates — and not on the plates themselves. A phase-coloured glow on obsidian reads as
 * plastic; the same colour on a membrane beside unflooded obsidian reads as HEAT. `bodyColor` is not
 * touched: the obsidian was always right, and "fix the boss" by lightening it would lose the one thing
 * that already worked.
 *
 * A plate keeps a low sheen rather than zero, so the phase still registers in its crevices and at
 * grazing angles — deleting it outright would flatten the boss the other way.
 *
 * The damage FLASH is deliberately kind-independent: it must dominate every surface at once or it stops
 * reading as a hit, which is the whole point of `src/render/bossFlash.test.js`.
 */
export const BOSS_FLASH_EMISSIVE = 3.0;

/** Per-phase emissive intensity by surface kind. Phase index is clamped, so an unknown phase is safe. */
export const BOSS_EMISSIVE: Readonly<Record<'plate' | 'membrane', readonly number[]>> = {
  plate:    [0.10, 0.18, 0.26], // obsidian armour — a sheen, never a flood
  membrane: [1.10, 1.80, 2.60], // wings — this is where the phase colour lives
};
// NO `eye` BAND, deliberately. I wrote one, and the gate caught it as dead config within the minute:
// the boss eyes are `<meshBasicMaterial color={eyeColor} toneMapped={false} />`. A basic material is
// unlit and untone-mapped, so the eyes are already the brightest thing on the model BY CONSTRUCTION,
// through a better mechanism than emissive — they cannot be dimmed by the scene and they never blow out
// the tone curve. Adding an emissive band for them would have been a table entry nothing reads, and the
// gate's first run also showed the entry was WRONG: at phase 2 it sat at 3.20 against a flash of 3.00,
// so a hit would have made the eyes DIMMER. Two defects in one unwired constant.

export function bossEmissiveIntensity(kind: keyof typeof BOSS_EMISSIVE, bossPhase: number, isFlashing = false) {
  if (isFlashing) return BOSS_FLASH_EMISSIVE;
  const band = BOSS_EMISSIVE[kind] || BOSS_EMISSIVE.plate;
  const i = Math.min(band.length - 1, Math.max(0, Math.floor(Number(bossPhase) || 0)));
  return band[i];
}

// The Shadow Dragon's edge light, per fight phase: its eyes' colour, at a strength that draws its outline against the
// boss fight's near-black sky at any hour (render/mood.js: the obsidian state replaces the clock's light, so a dark body
// lit by its own phase colour vanished at noon as at midnight). A downed dragon's edge burns brighter: the window to
// strike reads from across the arena. tests/render/dragonEdge.test.js holds the contrast.
export const DRAGON_EDGE = { colors: ['#c084fc', '#fbbf24', '#f43f5e'], strength: 0.9, downed: 1.5 } as const;

export function dragonEdge(bossPhase: number, downed = false) {
  const i = Math.min(DRAGON_EDGE.colors.length - 1, Math.max(0, Math.floor(Number(bossPhase) || 0)));
  return { color: DRAGON_EDGE.colors[i], strength: downed ? DRAGON_EDGE.downed : DRAGON_EDGE.strength };
}
