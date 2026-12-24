// The mending as play sees it: a finished mission's stone waits for someone to be there, mends once, and is a haven after.
import { beforeEach, expect, it, vi } from 'vitest';
import { loadedTrees } from '../../world/loadedTrees.js';
import { TREE_KIND } from '../../world/treeKinds.js';
import { makeMend, MEND } from './mend.ts';

vi.mock('../../net/role.ts', () => { const does: Record<string, (args: object) => void> = {}; return { act: (name: string, args: object) => does[name](args), onAct: (name: string, fn: () => void) => { does[name] = fn; } }; });
const at = vi.hoisted(() => ({ x: 900, y: 60, z: 900, away: false }));
vi.mock('../../net/players.ts', async (load) => ({ ...await load<object>(), me: () => at }));

const SITE = { x: 200, z: -60, y: 60, turn: 1 };
let state: any, clock: number, gone: number[];
const monster = (id: number, x: number, z: number, more = {}) => ({ id, passive: false, health: 10, position: { x, y: 60, z }, ...more });

function world(missions: object, mobs: object[] = []) {
  state = { missions, isAlive: true, havens: [] };
  const deps: any = { getState: () => state, setState: (p: object) => Object.assign(state, p), now: () => clock, mobs: () => mobs, remove: (m: { id: number }) => gone.push(m.id) };
  return makeMend(deps, () => [{ id: 'bell', site: () => SITE }] as any);
}
const treeKind = () => loadedTrees.chunks.get('mend:bell')?.[3];
const run = (mend: ReturnType<typeof world>, ms: number) => { for (const end = clock + ms; clock < end; clock += 250) mend.tick(); };
const stand = (mend: ReturnType<typeof world>, off: number) => { const [p] = mend.places(); at.x = p.x + off; at.y = p.y; at.z = p.z; return p; };

beforeEach(() => { clock = 5000; gone = []; loadedTrees.delete('mend:bell'); });

it('is broken, with a bare tree, until its mission is done', () => {
  const mend = world({ bell: { heard: true } });
  stand(mend, 6); run(mend, 3000);
  expect([mend.age('bell'), treeKind(), state.havens.length]).toEqual([-1, TREE_KIND.coralbare, 0]);
});

it('waits for someone to see it, then mends once and stays mended', () => {
  const mend = world({ bell: { done: true } });
  stand(mend, 300); run(mend, 3000);
  expect(mend.age('bell')).toBe(-1);
  // Not from a hall far under it, where a treasure can lie.
  stand(mend, 10); at.y -= 50; run(mend, 3000);
  expect(mend.age('bell')).toBe(-1);
  // Nor from a page that nobody looks at.
  at.y += 50; at.away = true; run(mend, 3000);
  expect(mend.age('bell')).toBe(-1);
  at.away = false; run(mend, 1000);
  expect(state.missions.mend.bell).toBe(true);
  expect(mend.age('bell')).toBeLessThan(1000);
  run(mend, MEND.over);
  expect(treeKind()).toBe(TREE_KIND.coral);
  // The world opened again: mended from the first look, with nothing to watch.
  const later = world({ bell: { done: true }, mend: { bell: true } });
  run(later, 500);
  expect([later.age('bell'), state.havens.length]).toEqual([Infinity, 1]);
});

it('drives the monsters off from round it, and leaves a friend and a mission its own', () => {
  const mobs: object[] = [], mend = world({ bell: { done: true } }, mobs), p = stand(mend, 10);
  mobs.push(monster(1, p.x + 5, p.z), monster(2, p.x + 90, p.z), monster(3, p.x, p.z + 4, { isAlly: true }), monster(4, p.x, p.z + 4, { mission: 'bell' }), monster(5, p.x, p.z, { passive: true }));
  run(mend, 1500);
  expect(gone).toEqual([1]);
});
