// heedable.ts: what there is about the player for their hero to look at (heeds.ts): chests, monsters that have not noticed them, and who lives here.
import { mobsQuery } from '../ecs/world.ts';
import { me } from '../net/players.ts';
import { animals, animalsHere } from '../pets/villageAnimals.ts';
import { parents } from '../pets/villageFamily.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Heeded } from './heeds.ts';

const CHEST_M = 13, FOE_M = 17, FOLK_M = 5.5, ANIMAL_M = 6;
const chests = new WeakMap<object, Heeded>(), out: Heeded[] = [];

/** The same list every time, filled anew. Not Tansy: she may be hiding. */
export function heedable(): readonly Heeded[] {
  const p = me();
  out.length = 0;
  for (const c of useGameStore.getState().treasureChestsList) {
    if (c.resolved === false) continue;
    let h = chests.get(c);
    if (!h) chests.set(c, h = { of: c, at: { x: c.position[0], y: c.position[1] - 0.6, z: c.position[2] }, far: CHEST_M, holds: true });
    out.push(h);
  }
  for (const e of mobsQuery.entities) {
    if (!(e.health > 0) || e.dyingUntil || e.missionHidden || e.missionSleeps || Math.abs(e.position.x - p.x) > FOE_M * 1.3) continue;
    out.push({ of: e, at: e.position, far: e.isNPC ? FOLK_M : e.passive ? ANIMAL_M : FOE_M, holds: !e.isNPC && !e.passive });
  }
  for (const f of parents) if (f.out) out.push({ of: f, at: f, far: FOLK_M, holds: false });
  if (animalsHere()) for (const a of animals) if (a.placed && a.kind === 'cat') out.push({ of: a, at: a, far: ANIMAL_M, holds: false });
  return out;
}
