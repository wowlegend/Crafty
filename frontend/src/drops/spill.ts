// spill.ts: what comes out of a monster that fell, let go into the world: its experience as wisps, its purse as coins. They are entities
// like any other: game/xpOrbStepper.ts moves them, systems/XPOrbSystem.tsx pays them, view.ts draws them.
import * as THREE from 'three';
import type { XpOrb } from '../ecs/entity.ts';
import type { Point, Triple } from '../types/place.ts';
import { ecs, xpOrbsQuery } from '../ecs/world.ts';
import { MAX_XP_ORBS } from '../game/xpOrbStepper.ts';
import { simStream } from '../game/simRandom.ts';
import { nextSpawnId } from '../systems/_npcShared.ts';

const DROP_POP = simStream('drop-pop');
/** The least a body is taken to be high, metres over its own point, before its model is in. */
const TALL_M = 1.1;
/** The first leaves it this long after the blow, and the next this much later each: a string of them, not a puff. */
const FIRST_S = 0.14, NEXT_S = 0.055;

/** How many pieces `n` may be now: a blow that fells a dozen at once leaves each of them fewer and larger, or the pool's bound would take them unseen. */
const pieces = (n: number) => Math.max(1, Math.min(n, Math.round(n * (1 - xpOrbsQuery.entities.length / (MAX_XP_ORBS * 0.8)))));

/** `amount` of experience in at most `n` wisps, drawn out of a body wherever it has been thrown to by then. */
export function spillWisps(amount: number, n: number, { position: body, bodyTop }: { position: Point; bodyTop?: number }) {
  n = pieces(n);
  const tall = Math.max(0.5, bodyTop ?? TALL_M);
  for (let i = 0; i < n; i++) {
    const a = ((i + DROP_POP() * 0.8) / n) * Math.PI * 2, out = 1.2 + DROP_POP() * 1.6;
    ecs.add({
      id: nextSpawnId(), isXPOrb: true, amount: Math.ceil(amount / n),
      body, rise: tall * (0.1 + 0.7 * DROP_POP()),
      position: new THREE.Vector3(body.x, body.y, body.z), velocity: new THREE.Vector3(Math.cos(a) * out, 1.4 + DROP_POP() * 1.8, Math.sin(a) * out),
      spin: DROP_POP() * Math.PI * 2, age: -(FIRST_S + i * NEXT_S),
    } satisfies XpOrb);
  }
}

/** At most `n` coins at `at`, thrown up and out `wait` seconds from now. Each carries its share, so what lands in the purse is `amount` to the coin. */
export function spillPurse(amount: number, n: number, at: Triple, wait = 0) {
  n = Math.min(pieces(n), Math.max(0, Math.floor(amount)));
  for (let i = 0; i < n; i++) {
    const a = ((i + DROP_POP()) / n) * Math.PI * 2, out = 1.1 + DROP_POP() * 1.9;
    ecs.add({
      id: nextSpawnId(), isXPOrb: true, coin: true, amount: Math.floor(amount / n) + (i < amount % n ? 1 : 0),
      position: new THREE.Vector3(at[0], at[1] + 0.6, at[2]), velocity: new THREE.Vector3(Math.cos(a) * out, 4.2 + DROP_POP() * 2.6, Math.sin(a) * out),
      spin: DROP_POP() * Math.PI * 2, age: -wait,
    } satisfies XpOrb);
  }
}
