// legendWalk.ts: the four legendaries walk their lands by night, one for each element. The night's monsters are the siege's alone, so the
// spawner's own refill rests (systems/SpawnerSystem.tsx) and never brings one: this does. Whoever has been out in an element's lands for a
// while in the dark, away from the village, sees its legendary come by, once a night, as calm as any wild creature until it is struck.
import type { StoreApi } from 'zustand';
import type { Flat } from '../types/place.ts';
import type { Element, GameState } from '../store/gameState.ts';
import { alliesQuery, mobsQuery } from '../ecs/world.ts';
import { isLegend, type CreatureId } from '../game/creatureIds.ts';
import { elementForBiome, pickCreature } from '../game/creatures.ts';
import { simStream } from '../game/simRandom.ts';
import { net } from '../net/role.ts';
import { surfaceBlockAt } from '../world/climate.ts';

/** This long in its lands by night, seconds, and it comes. */
export const LEGEND_AFTER_S = 40;
/** No nearer the Hearth than this, metres: the village's nights are for its fire. */
export const LEGEND_FROM_HOME_M = 60;
/** How far from the player it comes, metres: far enough to walk up on, near enough to be seen. */
const FROM_M = 28, TO_M = 42;
const TRIES = 10;

type Store = Pick<StoreApi<GameState>, 'getState'>;

/** The walk of one visit. Its step runs once a second: `here` is the player at this browser. */
export function makeLegendWalk(store: Store, rng = simStream('legend')) {
  let night = -1;
  const stood = new Map<Element, number>(), came = new Set<string>(), told = new Set<unknown>();

  /** Whose lands (x, z) lies in; nobody's in the water. */
  const landsAt = (x: number, z: number) => { const { biome, isWater } = surfaceBlockAt(x, z); return isWater ? null : elementForBiome(biome); };
  /** Said once of each, on every browser that sees it, whoever's brought it. */
  const tell = (s: GameState) => {
    for (const e of mobsQuery.entities) {
      if (!isLegend(e.type) || !(e.health > 0) || told.has(e.id)) continue;
      told.add(e.id);
      s.addNotification?.('notice.legend', 'info', { vars: { name: { key: `mob.${e.type}.one` } } });
      s.playSpatialSound?.('motifSoulbind', [e.position.x, e.position.y, e.position.z], 0.6, 90);
    }
  };

  return function step(here: Flat) {
    const s = store.getState();
    tell(s);
    if (s.isDay || !(net.spawnsHere?.() ?? true) || s.shrineHold || Math.hypot(here.x, here.z) < LEGEND_FROM_HOME_M) return;
    if (s.nightCount !== night) { night = s.nightCount; stood.clear(); came.clear(); }
    const lands = landsAt(here.x, here.z);
    if (!lands) return;
    const so = (stood.get(lands) ?? 0) + 1, one = pickCreature(lands, 0, { night: true });
    stood.set(lands, so);
    if (so < LEGEND_AFTER_S || !one || came.has(one)) return;
    for (const { type } of [...mobsQuery.entities, ...alliesQuery.entities]) if (type === one) return; // it walks once at a time
    for (let k = 0; k < TRIES; k++) {
      const a = rng() * Math.PI * 2, r = FROM_M + rng() * (TO_M - FROM_M), x = here.x + Math.cos(a) * r, z = here.z + Math.sin(a) * r;
      if (landsAt(x, z) !== lands || s.spawnMob?.(x, z, one satisfies CreatureId, null, { source: 'legend' }) == null) continue;
      came.add(one);
      tell(s);
      return;
    }
  };
}
