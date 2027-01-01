// @vitest-environment jsdom
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { ecs } from '../ecs/world.ts';
import { clearPlayerPoint, setPlayerPoint } from '../game/playerPoint.ts';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { stance } from '../game/stanceState.ts';
import { worldNow } from '../game/worldClock.ts';
import { actNear, takeAhead, talk, talkIsTaken, talkToNearest } from './talk.ts';

const S = () => useGameStore.getState();
afterEach(() => { clearPlayerPoint(); ecs.clear(); useGameStore.setState(useGameStore.getInitialState(), true); });

// In a beast form the camera stands 4.5 m behind the body, past the reach of a word.
it('a beast talks to who stands before it, not to who stands behind its back', () => {
  const smith = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'smith')!, 1, 51);
  ecs.add(smith);
  const { x, y, z } = smith.position;
  const stand = (metres: number) => {
    setPlayerPoint({ x, y: y + 1, z: z + metres });
    const camera = new PerspectiveCamera();
    camera.position.set(x, y + 3, z + metres + 4.5);
    useGameStore.setState({ gameCamera: camera });
  };
  stand(2);
  expect(actNear(S())).toMatchObject({ act: 'talk', role: 'smith' });
  expect(talkToNearest(S())).toBe('forge');
  stand(-5);
  expect(actNear(S())?.act).not.toBe('talk');
});

it('nobody but the healer has a word for whoever is fought, and no shop opens in their face', () => {
  const who = (role: string) => { ecs.clear(); const e = makeNpcEntity(HUB_NPCS.find((n) => n.role === role)!, 1, 51); ecs.add(e); setPlayerPoint({ x: e.position.x, y: 52, z: e.position.z + 1.5 }); useGameStore.setState({ gameCamera: new PerspectiveCamera() }); };
  for (const [near, now, talks] of [[true, {}, false], [false, { fightSize: 1 }, true], [false, { bossActive: true }, false], [false, { bossActive: false }, true]] as const) {
    stance.engaged = near;
    useGameStore.setState(now);
    who('smith');
    expect([actNear(S())?.act === 'talk', talkToNearest(S())]).toEqual([talks, talks ? 'forge' : null]);
    who('healer');
    expect(actNear(S())?.act).toBe('talk');
  }
});

it('the ship in the air is the press\'s last word: for nobody beside a neighbour, in a fight neither', () => {
  const smith = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'smith')!, 1, 51), hail = vi.fn(() => true), { x, z } = smith.position;
  GameMethods.ship = { hail, use: () => true, steering: () => false } as never;
  onTestFinished(() => { delete GameMethods.ship; });
  for (const shipState of ['sky', 'aloft'] as const) {
    ecs.clear(); ecs.add(smith); setPlayerPoint({ x, y: 52, z: z + 2 });
    useGameStore.setState({ shipState, bossActive: false, showForge: false });
    expect([actNear(S())?.act, talkToNearest(S())]).toEqual(['talk', 'forge']);
    useGameStore.setState({ bossActive: true });
    expect([actNear(S()), talkToNearest(S()), hail.mock.calls.length]).toEqual([null, null, 0]);
    useGameStore.setState({ bossActive: false }); ecs.clear();
    expect([actNear(S()), talkIsTaken(S()), talkToNearest(S())]).toEqual([{ act: 'ship', line: `ship.word.${shipState}` }, false, 'ship']);
    hail.mockClear();
  }
});

it('on a beach she is called with the eyes up, a line is cast with them down, and a chest that lies there comes before both', () => {
  let down = false;
  const use = vi.fn(() => true), cast = vi.fn(() => true);
  GameMethods.ship = { use, steering: () => false } as never;
  GameMethods.fishing = { use: cast, out: () => false, eyed: () => down } as never;
  onTestFinished(() => { delete GameMethods.ship; delete GameMethods.fishing; });
  setPlayerPoint({ x: 0, y: 52, z: 0 });
  useGameStore.setState({ shipState: 'call', fishPrompt: false, playerPosition: { x: 0, y: 52, z: 0 } as never });
  expect([actNear(S()), talkIsTaken(S()), talkToNearest(S())]).toEqual([{ act: 'ship', line: 'ship.word.call' }, true, 'ship']);
  down = true;
  expect(talkIsTaken(S()), 'the water is free to offer itself').toBe(false);
  useGameStore.setState({ fishPrompt: true });
  expect([actNear(S()), talkToNearest(S())]).toEqual([{ act: 'fish' }, 'fish']);
  down = false;
  useGameStore.setState({ treasureChestsList: [{ id: 'c', position: [0.8, 51, 0] }] as never, openNearbyChest: () => true as never });
  expect([actNear(S()), talkToNearest(S())]).toEqual([{ act: 'chest' }, 'chest']);
  expect([use.mock.calls.length, cast.mock.calls.length]).toEqual([1, 1]);
});

it('the talk key at a crate is the blade\'s where the view is on it, and never digs where it is not', () => {
  const crate = { position: { x: 0, y: 51, z: -2 } }, struck = vi.fn(), pressed = vi.fn(), camera = new PerspectiveCamera();
  Object.assign(GameMethods, { crateNear: () => crate, strikeCrates: struck });
  onTestFinished(() => { delete GameMethods.crateNear; delete GameMethods.strikeCrates; });
  setPlayerPoint({ x: 0, y: 52, z: 0 });
  useGameStore.setState({ gameCamera: camera, pressPrimary: pressed, playerPosition: { x: 0, y: 52, z: 0 } as never });
  expect(actNear(S())).toEqual({ act: 'crate' });
  expect([talkToNearest(S()), pressed.mock.calls.length, struck.mock.calls.length]).toEqual(['crate', 1, 0]);
  camera.lookAt(-5, -3, 0); camera.updateMatrixWorld();
  expect([talkToNearest(S()), pressed.mock.calls.length, struck.mock.calls.length]).toEqual(['crate', 1, 1]);
});

it('of two who stand and talk the one looked at answers, though the other is as near', () => {
  const people = (['smith', 'merchant'] as const).map((role, i) => makeNpcEntity(HUB_NPCS.find((n) => n.role === role)!, i + 1, 51));
  people[0].position.set(4, 51, -6.75); people[1].position.set(2.65, 51, -6.95); // behind the fire, as world/hubErrands.ts has them
  for (const e of people) ecs.add(e);
  const camera = new PerspectiveCamera();
  useGameStore.setState({ gameCamera: camera });
  for (const [x, z] of [[1.6, -6.2], [3.2, -6.1], [4.3, -5.4], [3.3, -4.8]]) for (const [back, up] of [[0, 1.6], [3.5, 2.6]]) for (const e of people) {
    const d = Math.hypot(e.position.x - x, e.position.z - z);
    setPlayerPoint({ x, y: 52, z });
    camera.position.set(x - ((e.position.x - x) / d) * back, 51 + up, z - ((e.position.z - z) / d) * back);
    camera.lookAt(e.position.x, 52, e.position.z);
    expect([x, z, back, (actNear(S()) as { role?: string }).role]).toEqual([x, z, back, e.role]);
  }
});

it('whoever hangs over the village on the Isleback is offered nobody down there, nor the fire', () => {
  ecs.add(makeNpcEntity(HUB_NPCS.find((n) => n.role === 'smith')!, 1, 51));
  const { x, z } = [...ecs.entities][0]!.position!;
  useGameStore.setState({ gameCamera: new PerspectiveCamera(), hearthLit: false });
  for (const [px, pz, act] of [[x, z + 1, 'talk'], [HEARTH_BRAZIER.x, HEARTH_BRAZIER.z, 'kindle']] as const) {
    setPlayerPoint({ x: px, y: 52, z: pz });
    expect(actNear(S())?.act).toBe(act);
    setPlayerPoint({ x: px, y: 190, z: pz });
    expect(actNear(S())).toBeNull();
    expect(talkToNearest(S())).toBeNull();
  }
});

it('a press that comes to nothing says why: the first fight comes first, a fire waits for the fight to end, or nobody is there', () => {
  const smith = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'smith')!, 1, 51);
  ecs.add(smith);
  let clock = performance.now();
  const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
  const said: string[] = [];
  const press = () => { clock += 2000; talk(S()); return said.at(-1); };
  const stand = (x: number, z: number) => { setPlayerPoint({ x, y: 52, z }); useGameStore.setState({ gameCamera: new PerspectiveCamera(), addNotification: (line: unknown) => { said.push(String(line)); } }); };
  try {
    stand(smith.position.x, smith.position.z + 1.5);
    useGameStore.setState({ coach: 'coach.pack' });
    expect(press()).toMatch(/line at the top/);
    ecs.clear();
    expect(press()).toMatch(/Nobody to talk to/);
    stand(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + 1);
    useGameStore.setState({ coach: null, hearthLit: true, hearthFlame: 0, lastHurtAt: worldNow() });
    expect(actNear(S()), 'a thumb has no button to be told by').toEqual({ act: 'kindle' });
    expect(press()).toMatch(/light the Hearth/);
  } finally { now.mockRestore(); }
});

it('a chest in reach opens in a new player\'s first fight too, by the key and by the second button, and nobody stops to chat', () => {
  setPlayerPoint({ x: 200, y: 50, z: 200 });
  const camera = new PerspectiveCamera(); // it looks along -z
  let opened = 0;
  useGameStore.setState({
    gameCamera: camera, coach: 'coach.pack', playerPosition: { x: 200, y: 50, z: 200 }, openNearbyChest: () => { opened += 1; return true; },
    treasureChestsList: [{ id: 1, position: [200, 50, 197], resolved: true, kind: 'oak' }],
  });
  expect(actNear(S())).toEqual({ act: 'chest' });
  expect(talkToNearest(S())).toBe('chest');
  expect(takeAhead(S(), camera)).toBe(true);
  expect(opened).toBe(2);
  camera.rotation.y = Math.PI;
  expect(takeAhead(S(), camera), 'a chest behind them').toBe(false);
});

it('a friend beside them is picked up only where the press is nobody else\'s: a chest, a shrine and the water come first', () => {
  let chest = true, up = false;
  const camera = new PerspectiveCamera();
  camera.position.set(4000, 52, 4000);
  setPlayerPoint({ x: 4000, y: 52, z: 4000 });
  useGameStore.setState({ gameCamera: camera, hearthLit: true, hearthFlame: 1, openNearbyChest: () => chest });
  GameMethods.shoulders = { offer: () => ({ line: 'coop.carry.up' }), full: () => up, bears: () => false, use: () => true, busy: () => false, throws: () => false, walk: () => 1 };
  try {
    expect(talkToNearest(S())).toBe('chest');
    chest = false;
    expect([talkToNearest(S()), actNear(S())?.act, talkIsTaken(S())]).toEqual(['carry', 'carry', false]);
    up = true;
    expect(talkIsTaken(S())).toBe(true);
  } finally { delete GameMethods.shoulders; }
});
