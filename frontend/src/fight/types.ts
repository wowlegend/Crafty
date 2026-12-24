// types.ts: what a fight is made of. Every fighter (the hero, a friend, a husk, a giant's hand) attacks with a Move and is
// struck by a Blow, whoever they are.
//
// Body space, for every fighter: the origin between the feet, +y up, +z ahead, +x its own left, metres. Times are milliseconds on
// the fighter's own clock, which a blow holds for the two who meet and for nobody else (fighter.ts).

import type { Stage } from './charge.ts';

export interface Vec3 { x: number; y: number; z: number }

/** Where the hand is and which way what it holds points, at a time: [ms, x, y, z, dx, dy, dz]. The direction need not be of length 1. */
export type PathKey = readonly [number, number, number, number, number, number, number];
/** One path is read three times: by what it hits, by the eye in first person and by the body seen from outside. */
export type Path = readonly PathKey[];
/** Any other thing that changes through a move: [ms, ...values]. */
export type Track = readonly (readonly number[])[];

export type Element = 'fire' | 'frost' | 'storm' | 'void' | 'water';
export type BlowKind = 'edge' | 'point' | 'blunt' | 'claw' | 'bite' | 'wave';
/** 1 a knife, 2 a sword, 3 a finisher or an axe, 4 a great sword or a charged blow, 5 a hammer or a giant. */
export type Force = 1 | 2 | 3 | 4 | 5;
export type Reaction = 'flinch' | 'stagger' | 'reel' | 'launch' | 'knockdown' | 'crumple';
export type Material = 'flesh' | 'hide' | 'bone' | 'bark' | 'chitin' | 'stone' | 'metal' | 'ember' | 'ice' | 'spirit';
export type Side = 'F' | 'B' | 'L' | 'R';

/** What a move does to whom it meets. */
export interface BlowShape {
  /** Times the attacker's own. */
  damage: number;
  /** How hard it lands: the hold, the camera, the sound, how far a body goes. Damage never says that. */
  force: Force;
  /** What it takes off the struck one's poise. */
  poise: number;
  kind: BlowKind;
  element?: Element;
  /** At least this, whatever the poise. */
  least?: Reaction;
  /** 'heavy' breaks a guard, 'no' goes through one. */
  guard?: 'yes' | 'heavy' | 'no';
  /** Metres the struck one is driven back. */
  push?: number;
}

export type Tell = 'quick' | 'heavy' | 'unguardable';

/** How the body goes with a move, where it has no clip of its own yet (body.ts). Angles in radians. */
export interface Drawn {
  /** x, y, z off the standing hips; then yaw, pitch, roll. */
  hips: Track;
  /** The chest's yaw, pitch and roll, in body space. */
  chest: Track;
  head?: Track;
  /** The other hand: a path of its own, or on the weapon's grip. */
  left: Path | 'grip';
  /** When which foot goes where: from, to, side, x, z (body space at the end of the step). */
  feet: readonly (readonly [number, number, 'L' | 'R', number, number])[];
}

export interface Move {
  id: string;
  /** The clip in the body's model, `end` long. */
  clip: string;
  /** When its edge can hurt: more than one for a flurry. */
  live: readonly (readonly [number, number])[];
  /** From here the next attack may take over. */
  next: number;
  /** From here a dodge or a guard may, as it may until the first `live` begins. */
  out: number;
  end: number;
  /** How far ahead the root has gone by then, metres. */
  step: Track;
  /** The same to its left, for a move that goes sideways. */
  aside?: Track;
  /** While it cannot be touched. */
  safe?: readonly [number, number];
  /** It leaps to whom it is for from as far as this, metres, drawn back all the way. */
  lunge?: number;
  /** When it strikes the ground, if nothing was in the way. */
  floor?: number;
  /** Its edge comes down this far to the left of the way the body faces, radians: the body faces past its target by as much. */
  leads?: number;
  /** How fast it turns to its target until it is live, radians a second. */
  turn: number;
  path: Path;
  /** The part of the weapon that cuts, metres from the grip. A claw's is short. */
  edge: readonly [number, number];
  blow: BlowShape;
  /** A great blow that was held for: how far, 1 to 3 (charge.ts). */
  held?: Stage;
  tell?: Tell;
  drawn?: Drawn;
}

/** One blow landing. */
export interface Blow extends BlowShape {
  by: FighterId;
  to: FighterId;
  /** Where it met the body, world. */
  at: Vec3;
  /** The way the edge was going there, world, of length 1. */
  dir: Vec3;
  move: string;
}
export type FighterId = number | string;
export type Answer = 'hit' | 'broke' | 'guarded' | 'guardBroke' | 'parried' | 'dodged' | 'killed' | 'immune' | 'missed';
