// characterStyle.ts: how the characters are lit beyond the world's light, as numbers: the light along the edge and the flash of a contact.
import * as THREE from 'three';
import type { IUniform } from 'three';

// --- Art direction ---
export const RIM = { color: '#bfe2ff', power: 2.5, strength: 0.35 }; // every tier (render/feedbackGrammar.ts)
/** The realistic body's edge light: barely there at rest, because the sky already lights the edge. `told` is how strongly the edge
 *  burns at the end of a windup; a blood monster's own red edge stands at `blood`. */
export const REAL_RIM = { color: RIM.color, power: 3, strength: 0.08, told: 1.6, blood: 0.35 };

// --- The edge light and the contact flash (render/mobNodeMaterials.ts draws them). The flash whitens the band facing the key light, the one
// directional light (render/keyLight.ts: the sun by day, the moon by night), and leaves the shadow band, so a hit reads as contact without
// hiding the mob's shape. Cast shadow is ignored: a mob in shade still flashes on its lit side. 0 is no flash.
/** What the game writes on a body while it is drawn. */
export interface RimUniforms { uRimColor: IUniform<THREE.Color>; uRimPower: IUniform<number>; uRimStrength: IUniform<number>; /** 1: the edge takes the colour of what it lies on, so dark hair stays dark and brown; 0: the same on everything, to be read. */ uRimOwn: IUniform<number>; uFlash: IUniform<number> }
/** `told`: how strongly the edge burns at rest and at the end of a windup. */
export type Rimmed<M extends THREE.Material = THREE.Material> = M & { userData: { rim: RimUniforms; told?: [rest: number, told: number] } };
interface RimLook { color?: THREE.ColorRepresentation; power?: number; strength?: number; told?: number }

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
// boss fight's near-black sky at any hour (render/mood.ts: the obsidian state replaces the clock's light, so a dark body
// lit by its own phase colour vanished at noon as at midnight). A downed dragon's edge burns brighter: the window to
// strike reads from across the arena.
export const DRAGON_EDGE = { colors: ['#c084fc', '#fbbf24', '#f43f5e'], strength: 0.9, downed: 1.5 } as const;

export function dragonEdge(bossPhase: number, downed = false) {
  const i = Math.min(DRAGON_EDGE.colors.length - 1, Math.max(0, Math.floor(Number(bossPhase) || 0)));
  return { color: DRAGON_EDGE.colors[i], strength: downed ? DRAGON_EDGE.downed : DRAGON_EDGE.strength };
}
