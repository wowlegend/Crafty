// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import type { BufferGeometry, Material, Mesh, Texture } from 'three';
import { CLAY, type ClayName } from './makers.ts';

// The shapes' worker as a page has it, answering a moment later; and how many of them there are.
const workers = vi.hoisted(() => new Set<object>());
vi.mock('../../utils/helpers.ts', () => ({ helper: () => new (class {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor() { workers.add(this); }
  postMessage(name: ClayName) { setTimeout(() => { if (workers.has(this)) this.onmessage?.({ data: { name, lumps: CLAY[name]() } }); }, 0); }
  terminate() { workers.delete(this); }
})() }));
vi.stubGlobal('Worker', class {});
const { buildNext, groupOf, letGo, models } = await import('./models.ts');

const all = async (last?: 'outside') => { for (let i = 0; i < 100; i++) { while (buildNext(last)); await new Promise((r) => { setTimeout(r, 1); }); if (!workers.size && !buildNext(last)) return; } };
const NOT = 'outside';
/** Every shape, material and picture of the rooms, or of the outside. */
function held(outside: boolean) {
  const shapes = new Set<BufferGeometry>(), looks = new Set<Material>(), pictures = new Set<Texture>();
  for (const [name, part] of Object.entries(models())) if ((name === NOT) === outside) for (const p of [part].flat()) groupOf(p).traverse((o) => {
    const { isMesh, geometry, material } = o as Mesh<BufferGeometry, Material>;
    if (!isMesh) return;
    shapes.add(geometry); looks.add(material);
    for (const v of [...Object.values(material), ...((material.userData.pictures ?? []) as unknown[])]) if ((v as Texture | null)?.isTexture) pictures.add(v as Texture);
  });
  return { shapes, looks, pictures };
}
type Thing = BufferGeometry | Material | Texture;
const given = new Set<Thing>();
const watch = (h: ReturnType<typeof held>) => { for (const x of [...h.shapes, ...h.looks, ...h.pictures] as Thing[]) (x as BufferGeometry).addEventListener('dispose', () => { given.add(x); }); };

it('a player who never comes near the tower keeps no worker for its rooms, and one who has gone far from it again keeps none of them', async () => {
  await all('outside');
  expect([Object.keys(models()), workers.size]).toEqual([['outside'], 0]);

  await all();
  const outside = held(true), rooms = held(false);
  expect([Object.keys(models()).length, workers.size]).toEqual([16, 0]);
  watch(outside); watch(rooms);
  letGo();
  expect([Object.keys(models()), [...rooms.shapes].filter((x) => !given.has(x)).length]).toEqual([['outside'], 0]);
  for (const kind of ['looks', 'pictures'] as const) expect([...rooms[kind] as Set<Thing>].filter((x) => !given.has(x) && !(outside[kind] as Set<Thing>).has(x)), kind).toEqual([]);
  expect([...outside.shapes, ...outside.looks, ...outside.pictures].filter((x) => given.has(x)), 'the outside is still to be seen').toEqual([]);

  await all();
  const again = held(false);
  expect([again.shapes.size, again.looks.size, again.pictures.size], 'and on the next way there it is all made again').toEqual([rooms.shapes.size, rooms.looks.size, rooms.pictures.size]);
  expect([...again.shapes, ...again.looks, ...again.pictures].filter((x) => given.has(x))).toEqual([]);
}, 30000);
