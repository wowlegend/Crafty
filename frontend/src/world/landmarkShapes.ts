// landmarkShapes.js — what each landmark is built of, as a list of boxes (pure: no Three, no store, node-testable).
//
// Two kinds of box: a `body` box is solid stone, lit and shaded like the land; a `glow` box is a light (a crystal, a
// beacon) that the renderer draws at `intensity` times its colour, unlit, so the bloom picks it up. world/LandmarkField.jsx
// draws every landmark in reach from these lists, the near ones and the ones on the horizon alike, so a landmark looks
// the same at 2 km as on its plinth and nothing is swapped on the way in.
//
// `glowInCapture` false marks a light the capture frames leave out (the crystals and the lair's beacon are real-play
// only, so the frames judge the stone); the arch's beacon draws in both.
import { shrineParts } from './shrineShape.ts';
import type { Triple } from '../types/place.ts';

export const SHRINE_PAL = { stone: '#8A8A8A', dark: '#5A5A5A', crystal: '#E0B468' };
export const ARCH_PAL = { stone: '#8A8A8A', dark: '#5A5A5A' };
export const LIT_EMBER = '#FFB347';
export const COLD_CRYSTAL = '#9FB4CC';
export const ARCH_BEACON = '#F5D76E';
export const MONOLITH_PAL = { base: '#150B22', crown: '#2A1240', spike: '#3A1A55', beacon: '#A030F0' };

/** A landmark's top: tall enough to read over the valley mist (fog thickest under Y 56) from anywhere. */
export function landmarkTop(baseY: number) {
  return Math.max(baseY + 58, 104);
}

// The ground under a landmark is the column at its centre; its plinth may stand on a slope or, seen from far off, on a
// far-field ring a little lower than the real ground. A footing this deep under the base keeps it from floating.
export const FOOTING_M = 6;

interface Stone { position: Triple; size: Triple; color: string; glow: false }
interface Light extends Omit<Stone, 'glow'> { glow: true; intensity: number; glowInCapture: boolean }
export type LandmarkBox = Stone | Light;
export type LandmarkKind = 'shrine' | 'arch' | 'monolith';

const box = (position: Triple, size: Triple, color: string): Stone => ({ position, size, color, glow: false });
const glowBox = (position: Triple, size: Triple, color: string, intensity: number, glowInCapture: boolean): Light => ({ position, size, color, glow: true, intensity, glowInCapture });

/** Shrine (type 0): the stepped plinth, four pillars, canopy and crystal of shrineShape.js, and the crystal's light. */
export function shrineBoxes(baseY: number, lit = false) {
  const top = landmarkTop(baseY);
  const boxes: LandmarkBox[] = [box([0, baseY - FOOTING_M / 2, 0], [11, FOOTING_M, 11], SHRINE_PAL.stone)];
  for (const p of shrineParts(baseY, top)) boxes.push(box(p.position, p.size, SHRINE_PAL[p.tone]));
  boxes.push(lit
    ? glowBox([0, top + 1, 0], [3.0, 3.0, 3.0], LIT_EMBER, 7.0, false)
    : glowBox([0, top + 1, 0], [2.4, 2.4, 2.4], COLD_CRYSTAL, 0.9, false));
  return boxes;
}

/** Sky-arch (type 1): two legs, a span across the top and a beacon standing clear above the span. */
export function archBoxes(baseY: number): LandmarkBox[] {
  const top = landmarkTop(baseY);
  const h = top - baseY;
  const legX = 5;
  return [
    box([-legX, baseY + h / 2 - FOOTING_M / 2, 0], [2.2, h + FOOTING_M, 2.2], ARCH_PAL.stone),
    box([legX, baseY + h / 2 - FOOTING_M / 2, 0], [2.2, h + FOOTING_M, 2.2], ARCH_PAL.stone),
    box([0, top, 0], [legX * 2 + 2.2, 2.4, 2.2], ARCH_PAL.dark),
    // The span's top is top + 1.2; the beacon's underside at top + 1.4 keeps it out of the span, where it would draw nothing.
    glowBox([0, top + 2.4, 0], [2.0, 2.0, 2.0], ARCH_BEACON, 4.5, true),
  ];
}

/** The Blight Heart's monolith over the lair: taller than any shrine (the last landmark of the run), with a violet light. */
export function monolithBoxes(baseY: number): LandmarkBox[] {
  const top = Math.max(baseY + 78, 132);
  const h = top - baseY;
  return [
    box([0, baseY + h / 2 - FOOTING_M / 2, 0], [9, h + FOOTING_M, 9], MONOLITH_PAL.base),
    box([0, top - 6, 0], [5.5, 14, 5.5], MONOLITH_PAL.crown),
    box([0, top + 2, 0], [2.4, 6, 2.4], MONOLITH_PAL.spike),
    glowBox([0, top + 6, 0], [3.4, 3.4, 3.4], MONOLITH_PAL.beacon, 6.0, false),
  ];
}

/** The boxes of a landmark of `kind` standing on `baseY`, in its own frame (x, z about 0). */
export function landmarkBoxes(kind: LandmarkKind, baseY: number, lit = false) {
  if (kind === 'shrine') return shrineBoxes(baseY, lit);
  if (kind === 'arch') return archBoxes(baseY);
  return monolithBoxes(baseY);
}
