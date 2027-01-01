// @vitest-environment jsdom
// The great wave comes a second after the land it stands on, and may find somebody in its place, or what they made there before there was a wave.
import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { job } from '../world/standingWave.job.ts';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
const physics = vi.hoisted(() => ({ world: null as unknown, rapier: null as unknown }));
vi.mock('@react-three/rapier', () => ({ useRapier: () => physics }));
vi.mock('../utils/helpers.ts', () => ({ helper: () => { const one = { onmessage: null as ((e: unknown) => void) | null, postMessage(ask: Parameters<typeof job>[0]) { job(ask, (data) => { one.onmessage?.({ data }); }); }, terminate() {} }; return one; } }));
vi.stubGlobal('Worker', class {});
await RAPIER.init();
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { climateNoise, seedClimate, surfaceBlockAt } = await import('../world/climate.ts');
const { waveOf } = await import('../world/heightAt.ts');
const { SEA_LEVEL } = await import('../world/oceanProfile.ts');
const { fromWave, inWave } = await import('../world/standingWave.ts');
const { iceInSea, waveHere } = await import('../world/standingWaveHere.ts');
const { placeAtHit } = await import('../world/placeAtHit.ts');
const { mineAtHit } = await import('../world/mineAtHit.ts');
const { FIRST_WORLD_SEED, FROZEN, TERRACED } = await import('../world/worldSeed.ts');
const { setPlayerPoint } = await import('../game/playerPoint.ts');
const { useGameStore } = await import('../store/useGameStore.tsx');
const { StandingWave, StandingWaveGround } = await import('./StandingWave.tsx');

type Blocks = [string, number][];
interface Column { x: number; z: number; top: number; shut: boolean }
const OLD = FIRST_WORLD_SEED - FROZEN - TERRACED, S = useGameStore.getState;
seedClimate(OLD);
const wave = waveOf(climateNoise())!;
/** The columns along its crest, `b` of its own measure before it. */
const columns = (b: number) => Array.from({ length: 190 }, (_, i) => { const [x, , z] = fromWave(wave, [i - 95, 0, b]).map(Math.floor) as [number, number, number], { surfaceY: top, groundY } = surfaceBlockAt(x, z); return { x, z, top, shut: inWave(wave, x + 0.5, groundY + 0.5, z + 0.5) }; });
const land = Array.from({ length: 118 }, (_, i) => columns(i - 70)).flat();
/** On the bed of the sea under it; and where the land comes up out of its ice. */
const bed = columns(-10).filter((c) => c.top < SEA_LEVEL - 3).slice(0, 3) as [Column, Column, Column], hill = land.filter((c) => !c.shut && c.top > SEA_LEVEL + 2).slice(0, 3) as [Column, Column, Column];

let over = async () => {};
afterEach(() => over());
async function opens(blocks: Blocks = [], chests: string[] = []) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  physics.world = world; physics.rapier = RAPIER;
  const comes = (now: Blocks, at: string[] = []) => useGameStore.setState({ worldBlocks: new Map(now), chests: new Map(at.map((k) => [k, { inventory: {}, name: '' }])), worldLoadedAt: S().worldLoadedAt + 1 });
  comes(blocks, chests);
  const r = await mountR3F(<><StandingWave tier="low" /><StandingWaveGround /></>, { webgpu: true });
  over = () => r.unmount();
  const stands = async () => { for (let i = 0; i < 61; i++) await r.step(16); return waveHere() !== null; };
  return { r, world, comes, stands };
}

it('keeps away from what players made in its place before there was one, and from nothing beside it', async () => {
  const at = ({ x, z }: { x: number; z: number }, y: number) => `${x}_${y}_${z}`, [one, two, three] = bed, ends = async (blocks: Blocks, chests?: string[]) => { const it = await (await opens(blocks, chests)).stands(); await over(); return it; };
  expect(await ends([[at(one, 40), 3], [at(two, 40), 3]]), 'two stones on the beach').toBe(true);
  expect(await ends(bed.map((c) => [at(c, 14), 3])), 'a dome under the water').toBe(false);
  expect(await ends([[at(one, 30), 4]], [at(one, 30)]), 'a lone chest').toBe(false);
  expect(await ends(bed.map((c) => [at(c, c.top - 2), 0])), 'a mine').toBe(false);
  expect(await ends([1, 2, 3, 4].map((up) => [at(three, three.top + up), 0])), 'a tree that was felled').toBe(true);
  expect(await ends(hill.flatMap((c) => [1, 2, 3].map((up): [string, number] => [at(c, c.top + up), 3]))), 'a house on the hill that comes up out of its ice').toBe(true);
});

it('stands or not by the world one is in, be it a friend\'s with the same land, and comes over nobody who takes their house down', async () => {
  const house = bed.map((c): [string, number] => [`${c.x}_14_${c.z}`, 3]), { comes, stands } = await opens(house);
  expect([await stands(), iceInSea()]).toEqual([false, null]);
  comes([]);
  expect([await stands(), iceInSea()]).toEqual([true, wave]);
  useGameStore.setState({ worldBlocks: new Map(house) }); // the rest of a friend's world is told
  expect(await stands()).toBe(false);
  useGameStore.setState({ worldBlocks: new Map(house.slice(1)) });
  expect(await stands()).toBe(false);
});

it('closes round nobody: a hero a save has put in it walks out first, wherever the lens is', async () => {
  const { r, world, stands } = await opens(), inIt = (p: THREE.Vector3) => [0, 0.9].some((down) => inWave(wave, p.x, p.y - down, p.z));
  let hero: THREE.Vector3 | null = null, lens = new THREE.Vector3();
  for (const { x, z, top } of land) {
    if (top <= SEA_LEVEL) continue;
    const eye = new THREE.Vector3(x + 0.5, top + 2.6, z + 0.5), turn = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => eye.clone().add(new THREE.Vector3(Math.sin(k * 0.785) * 3.2, 0.7, Math.cos(k * 0.785) * 3.2))).find((l) => !inWave(wave, l.x, l.y, l.z) && !inWave(wave, l.x, l.y - 2, l.z));
    if (inIt(eye) && turn) { hero = eye; lens = turn; break; }
  }
  const stand = async (p: THREE.Vector3) => { setPlayerPoint({ x: p.x, y: p.y - 0.67, z: p.z }); r.three().camera.position.copy(lens); return [await stands(), world.colliders.len()]; };
  expect(await stand(hero!)).toEqual([true, 0]);
  expect(await stand(new THREE.Vector3(...fromWave(wave, [0, 3, 54])))).toEqual([true, 1]);
});

it('lets nothing be set down or dug in it, and both on the hill beside it', async () => {
  await (await opens()).stands();
  const edits: number[] = [], post = vi.fn(), from = new THREE.Vector3(0, -1, 0);
  useGameStore.setState({ selectedBlock: 'dirt', buildingMode: 'single', buildSize: 1, inventory: { ...S().inventory, dirt: 9 } } as never);
  const face = (c: Column) => ({ hitPoint: new THREE.Vector3(c.x + 0.5, c.top + 1, c.z + 0.5), normal: { x: 0, y: 1, z: 0 }, direction: from });
  const sets = (c: Column) => placeAtHit(face(c), { editCells: ({ cells }, done) => { edits.push(cells.length); const all = cells.map((_, i) => i); done(all, all, []); } });
  const digs = (c: Column) => mineAtHit({ ...face(c), targetedX: c.x, targetedY: c.top, targetedZ: c.z, targetCoords: `${c.x}_${c.top}_${c.z}` }, { post, editCells: vi.fn() });
  expect([await sets(bed[0]), await digs(bed[0]), edits.length, post.mock.calls.length]).toEqual([0, 0, 0, 0]);
  expect([await sets(hill[0]), await digs(hill[0]), edits.length, post.mock.calls.length]).toEqual([1, 1, 1, 1]);
});
