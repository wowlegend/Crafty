// Character render language (S1-B M2b): PURE single source of truth for the
// stylized mob/boss/prop look — a subtle 2-band toon gradient, the numbers of the fresnel
// rim light and the contact flash, and the inverted-hull outline config. No JSX / no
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

export const OUTLINE = {
  color: '#0b0e14',
  // drei <Outlines> default mode (screenspace=false) -> `thickness` is ≈ constant
  // SCREEN PIXELS (resolution-buffer px), NOT world units. ~3px reads as a crisp
  // ink line at any distance (gameplay-robust). (drei's 0.05 default is for the
  // screenspace=true world-unit mode, which we don't use.)
  mob:  { thickness: 2.8 },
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

// --- The edge light and the contact flash (render/mobNodeMaterials.ts draws them). The flash whitens the band facing the key light, the one
// directional light (render/keyLight.ts: the sun by day, the moon by night), and leaves the shadow band, so a hit reads as contact without
// hiding the mob's shape. Cast shadow is ignored: a mob in shade still flashes on its lit side. 0 is no flash.
/** What the game writes on a body while it is drawn. */
export interface RimUniforms { uRimColor: IUniform<THREE.Color>; uRimPower: IUniform<number>; uRimStrength: IUniform<number>; /** 1: the edge takes the colour of what it lies on, so dark hair stays dark and brown; 0: the same on everything, to be read. */ uRimOwn: IUniform<number>; uFlash: IUniform<number> }
/** `told`: how strongly the edge burns at rest and at the end of a windup, for a body with no hull to say it. */
export type Rimmed<M extends THREE.Material = THREE.Material> = M & { userData: { rim: RimUniforms; told?: [rest: number, told: number] } };
export interface RimLook { color?: THREE.ColorRepresentation; power?: number; strength?: number; told?: number }

/** What a body's material holds in `userData.rim`, by the names the shader reads. */
export function rimUniforms({ color = RIM.color, power = RIM.power, strength = RIM.strength }: RimLook = {}): RimUniforms {
  return {
    uRimColor: { value: new THREE.Color(color) },
    uRimPower: { value: power },
    uRimStrength: { value: strength },
    uRimOwn: { value: 0 },
    uFlash: { value: 0 },
  };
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
