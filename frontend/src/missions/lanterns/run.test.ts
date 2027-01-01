import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./on.ts', () => ({ roadOn: true, today: () => 20818, hoursLeft: () => 5 }));
vi.mock('../../game/kinematicMove.ts', async (real) => ({ ...await real<object>(), placeBody: (_w: unknown, _b: unknown, p: { x: number; y: number; z: number }) => setPlayerPoint({ x: p.x, y: p.y + 1.5, z: p.z }) }));

import { Vector3 } from 'three';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.ts';
import { ALL_RELICS, relicPlaces } from '../../game/relics.ts';
import { livePaid } from '../../game/roadPaid.ts';
import { GameMethods } from '../../GameMethods.ts';
import { clearHazards, hazards } from '../../game/mobHazards.ts';
import { whileAway } from '../../net/heartbeat.ts';
import { act, setNetRole, type Actor } from '../../net/role.ts';
import { me, setFriends, type Player } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { ecs } from '../../ecs/world.ts';
import { makeMissions } from '../missions.ts';
import { missionRuns } from '../live.ts';
import { sitesHere } from '../ward.ts';
import { followed } from '../../ui/following.ts';
import { bellAt } from './bells.ts';
import { AGAIN, dayOf, flightOf, isleOf, LAST, payOf, roadOf, SONG, songOf } from './rules.ts';
import { groundAt, LANDS_AT, singerAt } from './shape.ts';
import type { RoadRun } from './run.ts';

const { getState, setState } = useGameStore;
let clock = 0;
const deps = { getState, setState, methods: GameMethods, deny() {}, sites: sitesHere, mobs: () => [...ecs.entities].filter((e) => e.isMob) as never, remove: (e: never) => { ecs.remove(e); }, now: () => clock };
const missions = makeMissions(deps), road = missionRuns().lanterns as unknown as RoadRun;
const camera = { rotation: { order: 'XYZ', x: 0, y: 0, z: 0 }, matrixWorld: { elements: Array.from({ length: 16 }, (_, i) => (i % 5 ? 0 : 1)) } };
const run = () => road.record().run!;
/** A place of the island the run is on, at the height of an eye there. */
const spot = (x: number, z: number, at = run()) => { const isle = isleOf(at), hung = road.isles().find((o) => o.isle === isle)!; const s = road.site()!, a = (s.turn * Math.PI) / 2, lx = hung.mid.x + x, lz = hung.mid.z + z; return { x: s.x + lx * Math.cos(a) + lz * Math.sin(a), y: s.floor + hung.mid.h + (groundAt(isle, x, z) ?? 0) + 2.4, z: s.z - lx * Math.sin(a) + lz * Math.cos(a) }; };
const friend = (at: object | null) => setFriends(at ? [{ id: 2, alive: true, ...at } as Player] : [], 0);
/** Seconds of the game: its four looks a second and its frames. `each` is done before every frame. */
const live = (secs: number, each?: () => void) => { for (let i = 0; i < secs * 20; i++) { clock += 50; each?.(); if (i % 5 === 0) missions.tick(); road.frame({ camera: camera as never, world: {} as never, body: {} as never, dt: 0.05 }); } };
const atGate = () => { const p = road.post()!; setPlayerPoint({ x: p.x, y: p.y + 1.7, z: p.z + 1 }); };
const clears = () => { for (const e of [...ecs.entities]) if ((e as { mission?: string }).mission === 'lanterns') ecs.remove(e); };
/** Up from the gate and onto the first island. */
const goUp = () => { atGate(); expect(road.offer()).toMatch(/^act\.lanterns/); road.use(); live(8); expect(me().y).toBeGreaterThan(90); };
/** The run put on step `at` by `side`, whatever stands there. */
const put = (at: number, side: number, phase = 'trial') => setState((s) => ({ missions: { ...s.missions, lanterns: { ...s.missions.lanterns, run: { ...run(), at, side, phase } } } }));
const where = (trial: string) => { for (let at = 1; at < LAST; at++) { const side = roadOf(20818).steps[at]!.findIndex((i) => i.trial === trial); if (side >= 0) return [at, side] as const; } throw new Error(`no ${trial} on the road of that day`); };

beforeEach(() => {
  setState(useGameStore.getInitialState(), true);
  setState({ gameStarted: true, isDay: true, coach: null, missions: {}, questSpine: { index: 5, accepted: true, done: false, held: true } as never, getMobFloor: () => 20, getMobGroundLevel: () => 20, playSpatialSound() {}, addNotification: vi.fn(), healPlayer() {}, grantXP() {}, gameCamera: camera as never, maxHealth: 100, playerHealth: 100 });
  GameMethods.mission = missions.door;
  setState({ spawnMob: ((x: number, z: number, type: string, y: number, { tag }: { tag: object }) => { const id = 9e5 + clock + ecs.entities.length; ecs.add({ isMob: true, id, type, health: 9e4, maxHealth: 9e4, position: new Vector3(x, y, z), ...tag } as never); return id; }) as never });
  setNetRole('solo'); friend(null); clears(); clock += 1e6;
  road.reset();
  setPlayerPoint({ x: 0, y: 21.7, z: 6 });
  live(1);
});
afterEach(() => { clearPlayerPoint(); setNetRole('solo'); friend(null); });

describe('the road beside the rest of the game', () => {
  it('takes neither the needle nor the village from whoever is not up there', () => {
    setState({ missions: { bell: { heard: true }, lanterns: { heard: true } } });
    live(1);
    const before = missions.door.road();
    expect(before?.id).toBe('bell');
    goUp();
    expect(getState().missionHere).toBe('lanterns');
    road.catches('zombie'); live(5); // felled: they are set down at the gate, and the wind leaves them there
    expect([run(), Math.hypot(me().x - road.post()!.x, me().z - road.post()!.z) < 5]).toEqual([null, true]);
    setPlayerPoint({ x: 0, y: 21.7, z: 3 }); setState({ playerPosition: { x: 0, y: 21.7, z: 3 } }); live(1);
    expect([getState().missionHere, missions.door.mark(), missions.door.road()]).toEqual([null, before!.at, before]);
    expect(followed(getState() as never, { x: 0, z: 3 }, {})).toMatchObject({ kind: 'mission' });
  });

  it('carries nobody off before their first night, nor from a fire under attack', () => {
    atGate();
    expect(road.offer()).toBe('act.lanterns');
    setState({ siege: { broken: false } as never });
    expect(road.offer()).toBe(null);
    setState({ siege: null, coach: 'light' as never });
    expect(road.offer()).toBe(null);
  });

  it('a world saved in the middle of it opens with the player at the gate and no road begun', () => {
    goUp();
    const at = me();
    setState({ resumeSpawn: { x: at.x, y: at.y - 1.5, z: at.z, stood: true } as never });
    road.reset();
    const r = getState().resumeSpawn!, p = road.post()!;
    expect(Math.hypot(r.x - p.x, r.z - p.z)).toBeLessThan(4);
    expect([(r as { stood?: boolean }).stood, run()]).toEqual([undefined, null]);
  });
});

describe('an island', () => {
  it('has a way home at any time, and pays each lantern in full once a day', () => {
    goUp();
    expect(road.back()).not.toBe(null);
    const coins = () => getState().coins, c0 = coins(), more = isleOf(run()).prize === 'coins' ? 20 : 0;
    road.ask('lit', 0);
    expect(coins() - c0).toBe(payOf(0).coins + more);
    expect(getState().roadPaid).toEqual({ day: 20818, lit: 1, most: 1 });
    setPlayerPoint({ ...road.back()!, y: road.back()!.y + 1.6 });
    road.use(); live(12);
    expect([run(), Math.hypot(me().x - road.post()!.x, me().z - road.post()!.z) < 5]).toEqual([null, true]);
    atGate(); expect(road.offer(), 'it does not say that today has paid').toBe('act.lanterns.again');
    goUp();
    const c1 = coins();
    road.ask('lit', 0);
    expect(coins() - c1).toBe(Math.ceil(payOf(0).coins * AGAIN));
    setState({ roadPaid: { day: 20818, lit: 2 } });
    road.ask('open', 0); live(1);
    expect(road.ways().map((w) => w.paid), 'the signs promise again what comes once').toEqual([true, true]);
  });

  it('once all five burn, others hang there: they pay in full every time, a crate too, and no second relic that day', () => {
    const drop = vi.fn(); GameMethods.dropCrate = drop;
    setState({ missions: { lanterns: { heard: true, seen: true, best: 5, day: 20818, lit: 5, run: null } } as never, roadPaid: { day: 20818, lit: 5, best: 900, most: 5, relic: 20818 } });
    live(1);
    expect(road.isles().every((o) => (o.isle === roadOf(20818).steps[o.at]![o.side])), 'the lit ones are still in the sky').toBe(true);
    atGate(); expect([road.offer(), road.gate()?.others]).toEqual(['act.lanterns.others', true]);
    for (let flight = 1; flight < 3; flight++) {
      goUp();
      expect([flightOf(run().day), dayOf(run().day)]).toEqual([flight, 20818]);
      const c0 = getState().coins, more = isleOf(run()).prize === 'coins' ? 20 : 0;
      road.ask('lit', 0);
      expect(getState().coins - c0).toBe(payOf(0).coins + more);
      put(LAST, 0); road.changed(); live(22); clears(); drop.mockClear();
      road.ask('lit', LAST); live(0.5);
      expect([drop.mock.calls.length, road.view()?.phase], 'the lanterns wait until the crate is open').toEqual([1, 'gift']);
      live(5);
      expect([road.offers(), run().phase]).toEqual([[], 'home']);
      expect(getState().roadPaid).toMatchObject({ day: 20818, lit: 5, most: 5, best: expect.any(Number) });
      setPlayerPoint({ ...road.ways()[0]!, y: road.ways()[0]!.y + 1.6 }); road.use(); live(25);
      expect(run()).toBe(null);
      expect(flightOf(road.isles()[0]!.isle.seed ? getState().missions.lanterns!.day as number : 0)).toBe(flight);
    }
  });

  it('gives today\'s relic on another flight to one who was not there when the lord of the day fell, and then no more', () => {
    GameMethods.dropCrate = vi.fn();
    setState({ missions: { lanterns: { heard: true, seen: true, best: 5, day: 20818, lit: 5, run: null } } as never, roadPaid: { day: 20818, lit: 4, most: 4 } });
    live(1); atGate();
    expect([road.gate()?.relic, road.waits()]).toEqual(['still', expect.objectContaining({ others: true, fresh: true })]);
    goUp(); put(LAST, 0); road.changed(); live(22); clears();
    road.ask('lit', LAST); live(5);
    expect(road.offers().every((o) => !!o.relic) && road.offers().length).toBe(3);
    expect(getState().roadPaid).toMatchObject({ lit: 4, relic: 20818 });
    road.reset(); live(1); atGate();
    expect([road.gate()?.relic, road.waits()?.fresh]).toEqual(['tomorrow', false]);
  });

  it('tells no time of another day, and says that the road is still there only when it is', () => {
    const said = vi.fn();
    setState({ addNotification: said, missions: { lanterns: { heard: true, seen: true, best: 5, day: 20818, lit: 5, run: null } } as never, roadPaid: { day: 20817, lit: 5, best: 9, most: 5 } });
    goUp(); put(LAST, 0); road.changed(); live(22); clears();
    GameMethods.dropCrate = vi.fn(); GameMethods.takeRelic = vi.fn();
    road.ask('lit', LAST); live(5); const [o] = road.offers(); setPlayerPoint({ x: o!.x, y: o!.y + 1.6, z: o!.z + 0.9 }); live(1); road.use(); live(4); const w = road.ways()[0]!; setPlayerPoint({ x: w.x, y: w.y + 1.6, z: w.z }); road.use(); live(25);
    expect(getState().missionCard?.id).toBe('mission.lanterns.card.whole');
    expect(getState().missionCard?.vars?.best).not.toBe('0:09');
    said.mockClear(); goUp(); const at = me();
    setState({ resumeSpawn: { x: at.x, y: at.y - 1.5, z: at.z } as never }); road.reset();
    expect(said.mock.calls.map(([line]) => line)).not.toContain('mission.lanterns.said.back');
  });

  it('takes nobody up who comes by when the others fly on: they are paid for no lantern they did not light', () => {
    atGate();
    setState({ missions: { lanterns: { heard: true, best: 5, run: { id: 9, day: 120818, at: 0, side: 0, phase: 'trial' } } } as never });
    live(4);
    expect([!!road.ride(), getState().roadPaid?.most ?? 0]).toEqual([false, 0]);
  });

  it('opens a second place for a relic with the fifth lantern, and says so', () => {
    goUp();
    for (let at = 0; at <= LAST; at++) { if (at) { road.ask('open', at - 1); live(1); road.ask('go', 0); live(12); } road.ask('lit', at); live(1); clears(); }
    expect([getState().roadPaid?.most, relicPlaces(getState()).length]).toEqual([5, 2]);
    expect(livePaid({ day: 20818, lit: 5, far: 8 })?.most, 'a save from before').toBe(8);
  });

  it('answers the key as the button says, by the lantern home with a star in the air too, and gives nobody a power before its stone has risen', () => {
    const [at, side] = where('volley');
    goUp(); put(at, side); live(11);
    const b = road.back()!, stand = () => setPlayerPoint({ x: b.x, y: b.y + 1.6, z: b.z }), flies = () => { const star = road.trial()!.king!().star; return !!star && !star.goes && star.grows === undefined; };
    stand(); for (let i = 0; i < 400 && !(flies() && road.offer() === 'act.lanterns.home'); i++) live(0.05, stand);
    expect([flies(), road.use(), road.ride()?.lands]).toEqual([true, true, 'home']);
    setState({ missions: {} }); road.reset(); live(1); goUp(); clears(); road.ask('lit', 0);
    let rose = 0, took = 0;
    live(6, () => { const o = road.offers()[1]; if (!o || took) return; rose ||= clock; setPlayerPoint({ x: o.x, y: o.y + 1.6, z: o.z + 3 }); road.use(); if (!road.offers().length) took = clock; });
    expect(took - rose).toBeGreaterThan(650);
  });

  it('whose stones sing helps one who cannot: after two wrong answers the next one glows', () => {
    const [at, side] = where('song');
    goUp(); put(at, side); live(8); clears();
    const isle = isleOf(run()), first = songOf(isle, 0)[0]!, sing = () => { for (let i = 0; i < 400 && road.view()?.told?.line !== 'lanterns.song.answer'; i++) live(0.05); };
    const strike = (i: number) => { const p = singerAt(i, SONG.stones); setPlayerPoint(spot(p.x, p.z + 1)); road.use(); };
    const glows = () => road.trial()!.singers!().filter((s) => s.lit > 0.2).map((s) => s.i);
    for (let k = 0; k < 2; k++) { sing(); live(1); expect(glows()).toEqual([]); strike((first + 1) % SONG.stones); }
    sing(); live(1);
    expect(glows()).toEqual([first]);
    expect(road.stones()).toHaveLength(SONG.stones);
    road.ask('lit', at);
    expect(road.stones(), 'they are walked into for as long as they stand there').toHaveLength(SONG.stones);
  });

  it('the last gives one relic for good, says what it does, and with all of them grown gives one thing and no more', () => {
    const take = vi.fn(), drop = vi.fn(); GameMethods.takeRelic = take; GameMethods.dropCrate = drop;
    goUp(); put(LAST, 0); live(22); clears();
    road.ask('lit', LAST); live(3);
    expect(road.offers().map((o) => !!o.relic && o.relic in ALL_RELICS)).toEqual([true, true, true]);
    setState({ inventory: { ...getState().inventory, blocks: Object.fromEntries(Object.keys(ALL_RELICS).map((n) => [n, 1])) }, relicTiers: Object.fromEntries(Object.keys(ALL_RELICS).map((n) => [n, 3])), roadPaid: null, missions: { lanterns: { heard: true } } as never });
    road.reset(); live(1); goUp(); put(LAST, 0); live(22); clears();
    road.ask('lit', LAST); live(5);
    expect(take, 'no small change for whoever has them all').not.toHaveBeenCalled();
    expect(drop.mock.lastCall?.[3]).toMatchObject({ least: 'legendary' });
    expect(getState().roadPaid, 'the time to beat').toMatchObject({ lit: LAST + 1, best: expect.any(Number) });
  });
});

describe('friends on the road', () => {
  const asked = (name: string, args: unknown, by: Player) => act(name, args, by as Actor);

  it('one who flies on alone finds ground under their feet', () => {
    goUp(); live(1); clears();
    const f = { ...spot(0, 0), id: 2 };
    friend(f); road.ask('lit', 0); road.ask('open', 0);
    setPlayerPoint({ x: 0, y: 21.7, z: 6 }); live(1);
    asked('missions.lanterns.go', { side: 0 }, f as never);
    expect(run().at).toBe(1);
    friend({ x: 0, y: 160, z: 0 }); live(6); // on their way: near no island
    expect(run()?.at).toBe(1);
    friend(spot(0, LANDS_AT.z)); live(2);
    expect(run()?.at).toBe(1);
  });

  it('one who never chooses a power holds nobody up for long', () => {
    goUp(); live(1); clears();
    const f = spot(3, 0); friend(f); asked('missions.lanterns.here', { id: run().id }, { ...f, id: 2 } as never);
    road.ask('lit', 0); live(3);
    expect(road.offers().length).toBeGreaterThan(0);
    const [read] = road.offers(); setPlayerPoint({ x: read!.x, y: read!.y + 1.6, z: read!.z + 0.9 }); live(3);
    expect(road.offers().length, 'whoever walks up to one to read it has not taken it').toBeGreaterThan(0);
    for (let i = 0; i < 9 && road.offers().length; i++) { const [o] = road.offers(); setPlayerPoint({ x: o!.x, y: o!.y + 1.6, z: o!.z + 0.9 }); live(1); road.use(); } // the camera looks along -z: it is the one before them
    expect(run().phase).toBe('gift');
    live(32);
    expect(run().phase).toBe('ways');
  });

  it('see what an island asks: the light that walks, the stones and the line', () => {
    for (const trial of ['light', 'song']) {
      const [at, side] = where(trial);
      road.reset(); live(1); goUp(); put(at, side); setNetRole('host' as never); friend(spot(2, 2)); live(10);
      if (trial === 'light') for (let k = 0, was = road.rings()[0]!; k < 40; k++) { live(0.25); const is = road.rings()[0]!; if (Math.hypot(is.x - was.x, is.z - was.z) < 0.4) break; was = is; } // not in the middle of a leap
      const told = getState().roadTold!;
      expect([told.key, told.line.startsWith(`lanterns.${trial}`)]).toEqual([`${run().id} ${at}`, true]);
      const sent = vi.fn(() => true), mine = { ring: road.rings()[0], stones: road.trial()!.singers?.().length };
      const { missions: records } = getState();
      // The same moment on the friend's page.
      road.reset(); setNetRole('guest', sent as never);
      setState({ missions: records, roadTold: told }); live(0.2);
      if (trial === 'light') expect(Math.hypot(road.rings()[0]!.x - mine.ring!.x, road.rings()[0]!.z - mine.ring!.z)).toBeLessThan(0.5);
      else {
        expect(road.trial()!.singers!()).toHaveLength(mine.stones!);
        const p = singerAt(2, SONG.stones); setPlayerPoint(spot(p.x, p.z + 1)); road.use();
        expect(sent).toHaveBeenCalledWith('missions.lanterns.ring', { i: 2 });
      }
      setNetRole('solo'); friend(null); clears(); setState({ missions: {}, roadTold: null });
    }
  });

  /** The host has gone home from the road, and a friend of level 1 stands alone at `x`, `z` of the island with that trial. */
  const friendAlone = (trial: string, x: number, z: number) => {
    const [at, side] = where(trial), stands = () => friend({ ...spot(x, z), self: false, level: 1 });
    road.reset(); setNetRole('solo'); setState({ missions: {} }); friend(null); clears(); live(1);
    goUp(); setNetRole('host' as never); stands(); road.catches('zombie'); live(1); setPlayerPoint({ x: 0, y: 21.7, z: 6 });
    put(at, side); stands(); live(1);
    expect(me().y).toBeLessThan(30);
  };
  it('have the sky strike on while the host looks at another tab, which draws no frame', () => {
    const b = bellAt(0);
    friendAlone('bells', b.x + 1.5, b.z);
    for (let i = 0; i < 20 * 20; i++) { clock += 50; for (const beat of whileAway) beat(0.05); if (i % 20 === 0) missions.tick(); }
    expect(road.trial()!.view().n).toBe(3);
  });
  it('are hurt by a share of their own health and not of a strong host\'s, who feels none of it at home', () => {
    const stops = vi.fn();
    for (const trial of ['bells', 'volley']) {
      friendAlone(trial, 0, 6); setState({ maxHealth: 490, triggerHitstop: stops as never }); clearHazards(); live(12);
      expect(hazards.length && Math.max(...hazards.map((h) => h.damage)), trial).toBeLessThan(25);
      expect(hazards.length, trial).toBeGreaterThan(0);
    }
    live(40, () => { const { king, more, ring } = road.trial() ?? {}, star = king?.().star, f = spot(0, 6); if (star && !star.goes && star.grows === undefined && Math.hypot(star.x - f.x, star.z - f.z) < 3) ring!(more!()[0]!); });
    expect(run().phase, 'the king is down').not.toBe('trial'); expect(stops).not.toHaveBeenCalled();
  });

  it('see the star of the stone king fly', () => {
    const [at, side] = where('volley'), says: unknown[] = [];
    goUp(); put(at, side); setNetRole('host' as never); friend(spot(2, 2)); live(6);
    live(12, () => { says.push(getState().roadTold); });
    const { missions: records } = getState();
    road.reset(); setNetRole('guest', vi.fn(() => true) as never);
    setState({ missions: records, roadTold: says[0] as never }); setPlayerPoint(spot(0, 8));
    let frames = 0, seen = 0;
    live(12, () => { setState({ roadTold: says[frames++] as never }); if (road.trial()?.king!().star) seen++; });
    expect(seen).toBeGreaterThan(50);
  });
});
