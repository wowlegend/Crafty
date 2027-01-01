// @vitest-environment jsdom
// What a press starts at the fire and at a shrine. Both begin in the night's own download, which may still be on its way: a press before it is here
// waits for it, and is not lost.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { ecs } from '../ecs/world.ts';
import { story } from '../game/road.ts';
import { SHRINE_START_M } from '../game/frontier.ts';
import { PIECES, STORY } from '../game/story.ts';
import { CALM_REGEN_MS } from '../game/vitality.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.ts';
import { landmarkAt } from '../world/shrines.ts';

let arrive = () => {};
const loadNight = vi.fn(() => new Promise<void>((resolve) => { arrive = resolve; }));
vi.mock('../night/nightLoader.ts', () => ({ loadNight: () => loadNight() }));
const { KINDLE_RANGE, actNear, talkToNearest, unlitShrineNear } = await import('./talk.ts');

const S = () => useGameStore.getState();
const stand = (x: number, z: number, chest = false, y = 52) => { const gameCamera = new PerspectiveCamera(); gameCamera.position.set(x, y, z); useGameStore.setState({ gameCamera, openNearbyChest: () => chest }); };
const here = async () => { arrive(); await new Promise((r) => { setTimeout(r, 0); }); };
const landmark = (type: number) => {
  for (let r = 0; r <= 48; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) {
    const at = Math.max(Math.abs(x), Math.abs(z)) === r ? landmarkAt(x, z) : null;
    if (at?.type === type) return at;
  }
  throw new Error(`no landmark of type ${type} near the start`);
};
const reset = () => { ecs.clear(); loadNight.mockClear(); useGameStore.setState(useGameStore.getInitialState(), true); };
beforeEach(reset);
afterEach(reset);

it('at the cold fire it lights the Hearth once, however often it comes, before anybody who stands there is talked to', async () => {
  const kindleHearth = vi.fn();
  useGameStore.setState({ hearthLit: false, kindleHearth });
  const healer = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'healer')!, 1, 51);
  healer.position.set(HEARTH_BRAZIER.x + 1, 51, HEARTH_BRAZIER.z);
  ecs.add(healer);
  stand(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + KINDLE_RANGE - 0.2);
  expect([talkToNearest(S()), talkToNearest(S())]).toEqual(['kindle', 'kindle']);
  await here();
  expect(kindleHearth).toHaveBeenCalledTimes(1);
  expect(S().selectedVillager).toBeNull();
});

it('at a fire that has gone out it lights it again, once the fight is over', async () => {
  const relightHearth = vi.fn(), hurt = (ago: number) => useGameStore.setState({ lastHurtAt: worldNow() - ago });
  useGameStore.setState({ hearthLit: true, hearthFlame: 0, relightHearth });
  stand(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + 1);
  hurt(CALM_REGEN_MS - 500);
  expect(talkToNearest(S())).not.toBe('kindle');
  hurt(CALM_REGEN_MS + 500);
  expect(talkToNearest(S())).toBe('kindle');
  await here();
  expect(relightHearth).toHaveBeenCalledTimes(1);
});

it('told to start the night at the fire, they start it there with the village on the benches round them, and talk to the one they turn to', () => {
  useGameStore.setState({ hearthLit: true, hearthFlame: 1, questSpine: { index: 2 }, isDay: true, gameTime: 100, dawnRush: null, coach: null });
  const { x, z } = HEARTH_BRAZIER;
  for (const [role, dx, dz] of [['healer', 3.2, 1.2], ['guide', -2.4, 0.4]] as const) {
    const who = makeNpcEntity(HUB_NPCS.find((n) => n.role === role)!, 1, 51);
    who.position.set(x + dx, 51, z + dz);
    ecs.add(who);
  }
  stand(x + 2, z); // a camera looks north, along -z, until it is turned
  expect(actNear(S())).toEqual({ act: 'night' });
  S().gameCamera!.lookAt(x + 3.2, 52, z + 1.2);
  expect(actNear(S())).toMatchObject({ act: 'talk', role: 'healer' });
  S().gameCamera!.lookAt(x, 52, z); // and into the fire, with somebody on its other side
  expect(talkToNearest(S())).toBe('night');
  expect(S().dawnRush).not.toBeNull();
});

it('Old Pike thanks for the ring only where it is mended, and in a land under a law, which has none, he has a hint as ever', () => {
  const addNotification = vi.fn(), pike = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'guide')!, 1, 51);
  pike.position.set(40, 51, 40); ecs.add(pike);
  const asks = () => { stand(41, 40); S().gameCamera!.lookAt(40, 52, 40); expect(talkToNearest(S())).toBe('hint'); const [line, , said] = addNotification.mock.lastCall!; return said.vars.line?.key ?? line; };
  useGameStore.setState({ hearthLit: true, hearthFlame: 1, questSpine: { index: 5, accepted: true, done: false, held: true } as never, isDay: true, gameTime: 100, dawnRush: null, coach: null, missions: {}, addNotification });
  story.away = 'winter';
  try { expect([asks(), asks()]).toEqual(['mission.sleeps', 'hearsay.kite']); } finally { story.away = null; }
  useGameStore.setState({ bossTier: 1, bossDefeated: true, missions: { ...Object.fromEntries(STORY.map((id) => [id, { heard: true, seen: true, done: true }])), mend: { ring: Object.fromEntries(PIECES.map((id) => [id, true])) } } as never });
  expect(asks()).toBe('notice.guideThanks');
});

it('by day, once there has been a night, the fire asks how deep the next one goes; never by night, at a cold fire, or before the first', () => {
  const day = { hearthLit: true, hearthFlame: 1, isDay: true, dawnRush: null, coach: null, nightCount: 3, lordViews: {} as never, questSpine: null };
  const act = (patch = {}) => { useGameStore.setState({ ...day, ...patch }); return actNear(S())?.act ?? null; };
  stand(HEARTH_BRAZIER.x + 2, HEARTH_BRAZIER.z);
  expect(act()).toBe('deep');
  expect([act({ isDay: false }), act({ nightCount: 0 }), act({ lordViews: null })]).toEqual([null, null, null]);
  expect(act({ hearthFlame: 0 })).toBe('kindle');
  act();
  expect(talkToNearest(S())).toBe('deep');
  expect(S().showDark).toBe(true);
});

it('at an unlit shrine it starts the hold; a chest beside them comes first, and a lit shrine or an arch starts none', async () => {
  const shrine = landmark(0), arch = landmark(1), holdShrine = vi.fn();
  useGameStore.setState({ holdShrine });
  stand(shrine.worldX + 1, shrine.worldZ, true, shrine.surfaceY + 2);
  expect(talkToNearest(S())).toBe('chest');
  stand(shrine.worldX + SHRINE_START_M - 0.3, shrine.worldZ, false, shrine.surfaceY + 2);
  expect(talkToNearest(S())).toBe('hold');
  await here();
  expect(holdShrine).toHaveBeenCalledTimes(1);
  expect(unlitShrineNear({ x: shrine.worldX, y: shrine.surfaceY + 1, z: shrine.worldZ }, [`${shrine.cx}_${shrine.cz}`])).toBeNull();
  expect(unlitShrineNear({ x: arch.worldX, y: arch.surfaceY + 1, z: arch.worldZ })).toBeNull();
});
