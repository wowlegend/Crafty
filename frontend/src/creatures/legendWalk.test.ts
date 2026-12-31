// The four legendaries through the real spawn door and the real land, in the middle of a siege that has the night's monsters to itself.
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ecs, mobsQuery } from '../ecs/world.ts';
import { CREATURES, elementForBiome, registerCreatureTypes } from '../game/creatures.ts';
import type { CreatureId } from '../game/creatureIds.ts';
import type { GameState } from '../store/gameState.ts';
import { makeSpawnMob } from '../systems/spawnMob.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { makeLegendWalk, LEGEND_AFTER_S, LEGEND_FROM_HOME_M } from './legendWalk.ts';

beforeAll(() => { registerCreatureTypes(); });
afterEach(() => { for (const e of [...mobsQuery.entities]) ecs.remove(e); });

/** Somewhere in the middle of `element`'s lands. */
function landsOf(element: string) {
  const here = (x: number, z: number) => { const { biome, isWater } = surfaceBlockAt(x, z); return !isWater && elementForBiome(biome) === element; };
  for (let r = 300; r < 6000; r += 60) for (let a = 0; a < 6.28; a += 0.2) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (here(x, z) && here(x + 35, z) && here(x - 35, z) && here(x, z + 35) && here(x, z - 35)) return { x, z };
  }
  throw new Error(`no ${element} lands`);
}

function world(over: Partial<GameState> = {}) {
  let t = 0;
  const said = vi.fn();
  const state = { isDay: false, nightCount: 2, siege: { placing: true }, addNotification: said, getMobGroundLevel: () => 60, litShrines: [], lanterns: [], ...over } as unknown as GameState;
  const door = makeSpawnMob({ getState: () => state, add: (e) => ecs.add(e), liveCount: () => 999, player: () => ({ x: 0, z: 0 }), now: () => t, rng: () => 0.5 });
  Object.assign(state, { spawnMob: door.spawnMob });
  const step = makeLegendWalk({ getState: () => state });
  const legends = () => mobsQuery.entities.filter((e) => CREATURES[e.type as CreatureId]?.legend);
  return { state, said, legends, stand(at: { x: number; z: number }, seconds: number) { for (let i = 0; i < seconds; i++) { t += 1000; step(at); } } };
}

it.each([['fire', 'ashwhale'], ['ice', 'aurorel'], ['lightning', 'thunderstilt'], ['arcane', 'orrery']])('in the %s lands %s comes by within the minute, calm and in sight, once a night, and everyone there is told', (element, type) => {
  const w = world(), at = landsOf(element);
  w.stand(at, LEGEND_AFTER_S + 10);
  const [one, ...more] = w.legends();
  expect([one?.type, one?.passive, more.length]).toEqual([type, true, 0]);
  expect(Math.hypot(one.position.x - at.x, one.position.z - at.z)).toBeLessThan(45);
  expect(w.said.mock.calls.filter(([key]) => key === 'notice.legend')).toHaveLength(1);
  ecs.remove(one);
  w.stand(at, 200);
  expect(w.legends(), 'it came twice in a night').toEqual([]);
  w.state.nightCount += 1;
  w.stand(at, LEGEND_AFTER_S + 10);
  expect(w.legends()).toHaveLength(1);
});

it('none comes by day, or to the village', () => {
  const day = world({ isDay: true });
  day.stand(landsOf('fire'), 200);
  world().stand({ x: LEGEND_FROM_HOME_M - 1, z: 0 }, 200);
  expect(day.legends()).toEqual([]);
});
