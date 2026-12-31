// mobArchetypes.ts: whom each kind notices and how far it reaches. What it does then is game/mobMoves.ts. A kind with no row
// of its own takes the usual numbers.

export interface Archetype {
  /** It turns on a player this near. */
  readonly aggroRange: number;
  /** And lets them go past aggroRange times this. */
  readonly leashMult: number;
  /** A player this near is in reach of it: what the combat stance measures a threat by. */
  readonly meleeRange: number;
  /** How far over or under it a blow at arm's length still lands. */
  readonly verticalReach: number;
}

export const DEFAULT_ARCHETYPE: Archetype = Object.freeze({ aggroRange: 20, leashMult: 1.5, meleeRange: 2.5, verticalReach: 2.5 });

export const ARCHETYPES: Readonly<Record<string, Partial<Archetype>>> = Object.freeze({
  // It will not lose you, and it reaches further.
  moss_brute: Object.freeze({ leashMult: 4.0, meleeRange: 3.2, verticalReach: 3.2 }),
  // Its hall is all it minds (missions/caves/caves.ts).
  oreheart: Object.freeze({ aggroRange: 24, leashMult: 1.6, meleeRange: 3.4, verticalReach: 3.4 }),
  // It gives up if you break away.
  skitterling: Object.freeze({ aggroRange: 16, leashMult: 1.15, meleeRange: 1.8 }),
  // It finds you from a long way off.
  duskhound: Object.freeze({ aggroRange: 28, leashMult: 2.0 }),
});

/** The profile for a mob type: its own row over the usual one. */
export function archetypeFor(type: string): Archetype {
  return { ...DEFAULT_ARCHETYPE, ...(ARCHETYPES[type] ?? {}) };
}

/** How near a siege marcher must find the player to turn on them while it is unhurt. It is bound for the Hearth's brazier: with a hostile's full sense every
 *  one turned on whoever was near the home, and no march reached the flame. */
export const MARCHER_SENSE_M = 2.5;

/** Whether a mob is a siege marcher still bound for the brazier. One that was struck turns on whoever did it. */
export function marching({ siege, marchX, health = 0, maxHealth = 0 }: { siege?: boolean; marchX?: number | null; health?: number; maxHealth?: number }) {
  return !!siege && marchX != null && !(health < maxHealth);
}

/** How far a mob senses, by what it is about: one routed from a light the player rose at (night/siegeRun.ts) senses nothing and drops a chase at once. */
export function senseFor(archetype: Archetype, marching: boolean, routed = false): Pick<Archetype, 'aggroRange' | 'leashMult'> {
  if (routed) return { aggroRange: 0, leashMult: 0 };
  if (!marching) return { aggroRange: archetype.aggroRange, leashMult: archetype.leashMult };
  return { aggroRange: Math.min(archetype.aggroRange, MARCHER_SENSE_M), leashMult: archetype.leashMult };
}
