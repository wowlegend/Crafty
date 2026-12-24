// @vitest-environment jsdom
// One press, and what it is taken to mean where the player stands: the fire, a villager, a chest, a shrine, or nothing.
import { PerspectiveCamera } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ecs } from '../ecs/world.ts';
import { SHRINE_START_M } from '../game/frontier.ts';
import { clearPlayerPoint, setPlayerPoint } from '../game/playerPoint.ts';
import { CALM_REGEN_MS } from '../game/vitality.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.ts';
import { landmarkAt } from '../world/shrines.js';

// The night's part, which comes when the test says so.
const night = vi.hoisted(() => ({ load: vi.fn(), come: () => {} }));
vi.mock('../night/nightLoader.ts', () => ({ loadNight: night.load }));
import { actNear, KINDLE_RANGE, takeAhead, talk, talkToNearest, unlitShrineNear } from './talk.ts';

const S = () => useGameStore.getState();
const comes = async () => { night.come(); await new Promise((r) => { setTimeout(r); }); };
function at(x: number, z: number, y = 52) {
  const gameCamera = new PerspectiveCamera();
  gameCamera.position.set(x, y, z);
  useGameStore.setState({ gameCamera });
}
function npc(role: string, x: number, z: number) {
  const e = ecs.add(makeNpcEntity(HUB_NPCS.find((n) => n.role === role)!, 1, 51));
  e.position.x = x;
  e.position.z = z;
  return e;
}
const chest = vi.fn(() => true);
beforeEach(() => {
  chest.mockClear();
  night.load.mockReset().mockImplementation(() => new Promise<void>((resolve) => { night.come = resolve; }));
  useGameStore.setState({ ...useGameStore.getInitialState(), openNearbyChest: chest, hearthLit: true, hearthFlame: 1, addNotification: vi.fn() });
});
afterEach(() => { clearPlayerPoint(); ecs.clear(); useGameStore.setState(useGameStore.getInitialState(), true); vi.restoreAllMocks(); });

describe('a villager', () => {
  it('each does what their work is', () => {
    const does = Object.fromEntries(HUB_NPCS.map(({ role }) => {
      ecs.clear();
      npc(role, 500, 500);
      at(501, 500);
      return [role, talkToNearest(S())];
    }));
    expect(does).toEqual({ merchant: 'trade', smith: 'forge', guide: 'hint', healer: 'heal' });
    expect([S().showForge, S().showTradingInterface, S().selectedVillager?.role]).toEqual([true, true, HUB_NPCS.at(-1)!.role]);
  });

  it('is heard within four metres on the ground, where they stand now and while they live, and before any chest', () => {
    const smith = npc('smith', 500, 500);
    at(503.9, 500);
    expect(talkToNearest(S())).toBe('forge');
    at(504.1, 500);
    expect(talkToNearest(S())).toBe('chest');
    at(501, 500);
    smith.position.z = 560;
    expect(talkToNearest(S())).toBe('chest');
    smith.position.z = 500;
    smith.health = 0;
    expect(talkToNearest(S())).toBe('chest');
  });

  it('is who stands before a beast, whose camera is far behind it, not who stands behind its back', () => {
    npc('smith', 500, 500);
    const stand = (metres: number) => { setPlayerPoint({ x: 500, y: 52, z: 500 + metres }); at(500, 500 + metres + 4.5); };
    stand(2);
    expect([actNear(S()), talkToNearest(S())]).toMatchObject([{ act: 'talk', role: 'smith' }, 'forge']);
    stand(-5);
    expect(actNear(S())?.act).not.toBe('talk');
  });

  it('the healer mends only who is calm, or a siege would be fought beside them; else they say so', async () => {
    npc('healer', 500, 500);
    at(501, 500);
    useGameStore.setState({ playerHealth: 10, lastHurtAt: worldNow() - CALM_REGEN_MS + 500 });
    expect([talkToNearest(S()), S().playerHealth]).toEqual(['busy', 10]);
    await comes();
    expect(vi.mocked(S().addNotification!).mock.calls[0][0]).toBe('notice.healerBusy');
    useGameStore.setState({ lastHurtAt: worldNow() - CALM_REGEN_MS - 500 });
    expect([talkToNearest(S()), S().playerHealth]).toEqual(['heal', S().maxHealth]);
  });
});

it('with nothing in reach the press says so', () => {
  chest.mockReturnValueOnce(false);
  at(500, 500);
  vi.spyOn(performance, 'now').mockReturnValue(1e9);
  expect(talk(S())).toBeNull();
  expect(S().addNotification).toHaveBeenCalledWith('Nobody to talk to here, and nothing to open', 'warn');
});

describe('the Hearth', () => {
  const { x, z } = HEARTH_BRAZIER, kindleHearth = vi.fn(), relightHearth = vi.fn();
  beforeEach(() => { kindleHearth.mockClear(); relightHearth.mockClear(); useGameStore.setState({ kindleHearth, relightHearth }); });

  it('cold, is lit before anyone is talked to, once, however often it is pressed before the night has loaded', async () => {
    useGameStore.setState({ hearthLit: false });
    npc('healer', x + 1, z);
    at(x, z + KINDLE_RANGE - 0.2);
    expect([talkToNearest(S()), talkToNearest(S())]).toEqual(['kindle', 'kindle']);
    expect(kindleHearth).not.toHaveBeenCalled();
    await comes();
    expect([kindleHearth.mock.calls.length, night.load.mock.calls.length, S().selectedVillager]).toEqual([1, 1, null]);
  });

  it('from too far off, or burning, it is left alone', () => {
    at(x, z + 1);
    expect(talkToNearest(S())).not.toBe('kindle');
    useGameStore.setState({ hearthLit: false });
    at(x, z + KINDLE_RANGE + 0.2);
    expect(talkToNearest(S())).toBe('chest');
  });

  it('doused, is lit again once the player is calm', async () => {
    useGameStore.setState({ hearthFlame: 0, lastHurtAt: worldNow() - CALM_REGEN_MS + 500 });
    at(x, z + 1);
    expect(talkToNearest(S())).not.toBe('kindle');
    useGameStore.setState({ lastHurtAt: worldNow() - CALM_REGEN_MS - 500 });
    expect(talkToNearest(S())).toBe('kindle');
    await comes();
    expect([kindleHearth.mock.calls.length, relightHearth.mock.calls.length]).toEqual([0, 1]);
  });
});

describe('a shrine out in the land', () => {
  /** The first landmark of a type out from home. */
  const find = (type: number) => {
    for (let r = 0; r <= 48; r++) for (let cz = -r; cz <= r; cz++) for (let cx = -r; cx <= r; cx++) {
      const site = Math.max(Math.abs(cx), Math.abs(cz)) === r && landmarkAt(cx, cz);
      if (site && site.type === type) return site;
    }
    throw new Error(`no landmark of type ${type}`);
  };
  const shrine = find(0), arch = find(1);

  it('unlit, is held from beside it, once its chest is taken; lit, or too far, it is not', async () => {
    const holdShrine = vi.fn(), beside = () => at(shrine.worldX + SHRINE_START_M - 0.3, shrine.worldZ);
    useGameStore.setState({ holdShrine });
    beside();
    expect(talkToNearest(S())).toBe('chest');
    chest.mockReturnValue(false);
    expect(talkToNearest(S())).toBe('hold');
    await comes();
    expect(holdShrine).toHaveBeenCalledTimes(1);
    at(shrine.worldX + SHRINE_START_M + 0.3, shrine.worldZ);
    expect(talkToNearest(S())).toBeNull();
    useGameStore.setState({ litShrines: [`${shrine.cx}_${shrine.cz}`] });
    beside();
    expect(talkToNearest(S())).toBeNull();
    chest.mockReturnValue(true);
  });

  it('is no arch', () => { expect(unlitShrineNear(arch.worldX, arch.worldZ)).toBeNull(); });
});

it('a chest in reach opens in a new player\'s first fight too, by the key and by the second button, and nobody stops to chat', () => {
  setPlayerPoint({ x: 200, y: 50, z: 200 });
  const camera = new PerspectiveCamera(); // it looks along -z
  let opened = 0;
  useGameStore.setState({
    gameCamera: camera, coach: 'coach.pack', playerPosition: { x: 200, y: 50, z: 200 }, openNearbyChest: () => { opened += 1; return true; },
    treasureChestsList: [{ id: 1, position: [200, 50, 197], opened: false, resolved: true }],
  });
  expect(actNear(S())).toEqual({ act: 'chest' });
  expect(talkToNearest(S())).toBe('chest');
  expect(takeAhead(S(), camera)).toBe(true);
  expect(opened).toBe(2);
  camera.rotation.y = Math.PI;
  expect(takeAhead(S(), camera), 'a chest behind them').toBe(false);
});
