// Each hero's own hands as their eyes see them (scripts/art/sculpt/cast hand_r, hand_l), in the order of game/heroes.ts.
import spellbladeLeft from './models/hand-spellblade-left.glb?url';
import spellbladeRight from './models/hand-spellblade-right.glb?url';
import tansyLeft from './models/hand-tansy-left.glb?url';
import tansyRight from './models/hand-tansy-right.glb?url';
import wardenLeft from './models/hand-warden-left.glb?url';
import wardenRight from './models/hand-warden-right.glb?url';
import wayfinderLeft from './models/hand-wayfinder-left.glb?url';
import wayfinderRight from './models/hand-wayfinder-right.glb?url';

export const HERO_HANDS: readonly { right: string; left: string }[] = [
  { right: wardenRight, left: wardenLeft },
  { right: wayfinderRight, left: wayfinderLeft },
  { right: spellbladeRight, left: spellbladeLeft },
  { right: tansyRight, left: tansyLeft },
];
