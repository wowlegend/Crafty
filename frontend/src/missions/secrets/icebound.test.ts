// The ship in the great wave as play goes through it: told of to whoever looks, deaf to everything but fire, and after three of them gone, with her sail left to all who were there.
import { beforeEach, expect, it, vi } from 'vitest';
import { caught, lasts } from '../../ship/caught.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { seedClimate } from '../../world/climate.ts';
import { waveStands } from '../../world/standingWaveHere.ts';
import { fromWave } from '../../world/standingWave.ts';
import { makeIcebound } from './icebound.ts';
import type { Shared } from './kind.ts';

let clock = 5000;
const net = vi.hoisted(() => ({ at: { id: 0, x: 0, y: 0, z: 0 }, does: {} as Record<string, (args: unknown, by: unknown) => void>, alone: false }));
vi.mock('../../game/worldClock.ts', async (load) => ({ ...await load<object>(), worldNow: () => clock, leaderNow: () => clock }));
vi.mock('../../net/role.ts', async (load) => ({ ...await load<object>(), leadsWorld: () => true, worldHears: () => !net.alone, onAct: (n: string, f: () => void) => { net.does[n] = f; }, act: (n: string, a?: unknown) => net.does[n]!(a, net.at) }));
vi.mock('../../net/players.ts', async (load) => ({ ...await load<object>(), me: () => net.at }));

const wave = { x: 300, z: 0, fx: -1, fz: 0 };
let said: string[], due: [number, () => void][], ice: ReturnType<typeof makeIcebound>, eye: number[];
const shared = { say: (k: string) => { said.push(k); }, sound: () => {}, once: (() => { let had = new Set<string>(); return (k: string) => { if (k === 'clear') had = new Set(); if (had.has(k)) return false; had.add(k); return true; }; })(),
  away: (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z), later: (ms: number, f: () => void) => { due.push([clock + ms, f]); } } as unknown as Shared;
const run = (ms: number) => { for (const end = clock + ms; clock < end; clock += 250) { ice.tick(); for (const d of due.filter(([at]) => at <= clock)) { due.splice(due.indexOf(d), 1); d[1](); } } };
const stand = (a: number, b: number) => { const [x, y, z] = fromWave(wave, [a, 1, b]); Object.assign(net.at, { x, y, z }); };
/** At her, or `off` metres beside. */
const aim = (off = 0) => { const at = ice.lies()!, v = { x: at.x - net.at.x, y: at.y - net.at.y, z: at.z + off - net.at.z }, l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; };
const look = (d: { x: number; y: number; z: number } | null) => { eye = d ? [0, 0, 0, 0, 0, 0, 0, 0, -d.x, -d.y, -d.z, 0] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]; };
beforeEach(() => {
  seedClimate(12345); clock = 5000; said = []; due = []; net.alone = false; waveStands(wave); shared.once('clear'); eye = [];
  Object.assign(caught, { melt: 0, struckAt: -Infinity, flight: null, gone: false });
  useGameStore.setState({ travelGear: {}, coins: 0, isAlive: true, gameStarted: true, missionShot: null, missionCard: null, gameCamera: { get matrixWorld() { return { elements: eye }; } } } as never);
  ice ??= makeIcebound(shared); ice.reset(); stand(0, 16); look(null);
});

it('is told of to whoever looks at her, then what holds her, and at last what would free her', () => {
  stand(0, 120); run(60_000); expect(said).toEqual([]);
  look(aim()); run(1000); expect(said).toEqual(['secret.icebound.seen']);
  stand(0, 16);
  // And they need not look at her for it: whoever climbs about under her has her over their head.
  look(null); run(7500); expect(said).toEqual(['secret.icebound.seen', 'secret.icebound.hint']);
  run(18_000); expect(said.slice(2)).toEqual(['secret.icebound.slow']);
  run(300_000); expect(said.slice(2)).toEqual(['secret.icebound.slow', 'secret.icebound.slow']);
});

it('takes fire alone, and only what meets her', () => {
  ice.cast('frost', net.at, aim()); ice.cast('frost', net.at, aim()); ice.cast('storm', net.at, aim()); ice.cast('fire', net.at, { x: -1, y: 0, z: 0 }); run(2000);
  expect([caught.melt, said]).toEqual([0, ['secret.icebound.frost', 'secret.icebound.cold']]);
  ice.cast('fire', net.at, aim(40)); ice.cast('fire', net.at, aim(40)); run(2000);
  expect([caught.melt, said.slice(2)]).toEqual([0, ['secret.icebound.beside']]);
  stand(0, 70); ice.cast('fire', net.at, aim()); run(2000);
  expect([caught.melt, said.at(-1)]).toEqual([0, 'secret.icebound.far']);
});

for (const alone of [false, true]) it(`three fires let her go, once, and leave the sail (${alone ? 'in a world that does not hear of it' : 'for all who are there'})`, () => {
  net.alone = alone;
  for (let i = 0; i < 3; i++) { ice.cast('fire', net.at, aim()); run(2000); }
  const s = useGameStore.getState();
  expect(said).toEqual(['secret.icebound.1', 'secret.icebound.2']);
  expect([s.travelGear.skysail, s.coins, caught.flight !== null, s.missionShot?.cuts.length]).toEqual([true, 150, true, 3]);
  run(40_000);
  expect(useGameStore.getState().missionCard?.id).toBe('secret.icebound.won');
  expect(said.at(-1)).toBe('secret.icebound.sail');
  expect([caught.flight, caught.gone, ice.lies()]).toEqual([null, true, null]);
  ice.cast('fire', net.at, { x: 1, y: 0, z: 0 }); run(2000);
  expect(useGameStore.getState().coins).toBe(150);
  // In another land there is another wave, and whoever has the sail gets coins.
  seedClimate(777); ice.reset(); expect(ice.lies()).not.toBe(null);
  for (let i = 0; i < 3; i++) { ice.cast('fire', net.at, aim()); run(2000); }
  run(lasts(caught.flight!) * 1000 + 1000);
  expect([useGameStore.getState().coins, said.at(-1)]).toEqual([300, 'secret.icebound.again']);
});

it('leaves nothing to a friend who is elsewhere', () => {
  Object.assign(net.at, { x: -400, z: 0 });
  for (let i = 0; i < 3; i++) net.does['secrets.melt']!(undefined, { x: 250, y: 30, z: 0 });
  expect([useGameStore.getState().travelGear.skysail, caught.melt]).toEqual([undefined, 0]);
});
