// The first picture at home waits for its houses, a while and no longer (render/firstVillage.ts).
import { Group, Mesh } from 'three';
import { beforeEach, expect, it, vi } from 'vitest';
import { HUB_FIRE } from '../../src/world/hubLayout.ts';

const line = vi.hoisted(() => ({ waits: new Set<object>() }));
vi.mock('../../src/render/stagedDraws.ts', () => ({ stillToCome: (of: { children: object[] }) => of.children.some((o) => line.waits.has(o)) }));
let made: typeof import('../../src/render/firstVillage.ts'), store: typeof import('../../src/store/useGameStore.tsx').useGameStore;
const stand = (x: number) => store.setState({ playerPosition: { x: HUB_FIRE.x + x, y: 0, z: HUB_FIRE.z } });
beforeEach(async () => { vi.resetModules(); line.waits.clear(); made = await import('../../src/render/firstVillage.ts'); store = (await import('../../src/store/useGameStore.tsx')).useGameStore; });

it('waits until the houses are set out, met and built', () => {
  stand(5);
  const { firstVillage, villageToCome } = made, house = new Mesh();
  expect(villageToCome(1000)).toBe(true);
  firstVillage.stands = new Group().add(house); firstVillage.met = 3; line.waits.add(house);
  expect(villageToCome(1500)).toBe(true);
  line.waits.clear();
  expect(villageToCome(1600)).toBe(false);
});
it('shows the land without them on a slow line, and far from home at once', () => {
  stand(5);
  expect([made.villageToCome(1000), made.villageToCome(4900), made.villageToCome(5100)]).toEqual([true, true, false]);
  stand(900);
  expect(made.villageToCome(1000)).toBe(false);
});
it('names the houses, the square and what stands about, and not the smoke', () => {
  expect(['village-lodge', 'village-about', 'village-floor', 'village-smoke', 'hearth-flame', ''].filter((name) => made.isHouse({ name }))).toEqual(['village-lodge', 'village-about', 'village-floor']);
});
