// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { ecs } from '../../src/ecs/world.ts';
import { landmarkAt } from '../../src/world/shrines.js';
import { SHRINE_START_M } from '../../src/game/frontier.ts';
import { HOLD } from '../../src/night/shrineHold.ts';

// THE TALK VERB AT AN UNLIT SHRINE (W3-B R2). G or Talk within SHRINE_START_M of a frontier shrine's crystal starts the
// hold there, once the night chunk (which holds its rules) arrives; a chest beside the player is opened first, and a
// lit shrine, or a sky-arch, starts nothing. Driven through the real talk verb and the real landmark hash.

let arrive;
const loadNight = vi.fn(() => new Promise((resolve) => { arrive = resolve; }));
vi.mock('../../src/night/nightLoader.ts', () => ({ loadNight: () => loadNight() }));
const { talkToNearest, unlitShrineNear } = await import('../../src/input/talk.js');

const S = () => useGameStore.getState();
// The first real shrine (type 0) and sky-arch (type 1) out from the origin, by the live landmark hash.
const find = (type) => {
  for (let r = 0; r <= 48; r++) {
    for (let cz = -r; cz <= r; cz++) for (let cx = -r; cx <= r; cx++) {
      if (Math.max(Math.abs(cx), Math.abs(cz)) !== r) continue;
      const s = landmarkAt(cx, cz);
      if (s && s.type === type) return s;
    }
  }
  return null;
};
const shrine = find(0);
const KEY = `${shrine.cx}_${shrine.cz}`;
const at = (x, z, chest = false) => useGameStore.setState({ gameCamera: { position: new THREE.Vector3(x, 60, z) }, openNearbyChest: () => chest });
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  loadNight.mockClear();
  for (const e of [...ecs.entities]) ecs.remove(e);
});
afterEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); });

describe('the hold on the talk verb', () => {
  it('the start radius the press uses is the hold\'s own', () => {
    expect(HOLD.startRadius).toBe(SHRINE_START_M);
  });

  it('within the start radius of an unlit shrine the press starts the hold there, once the chunk arrives', async () => {
    const hold = vi.fn();
    useGameStore.setState({ holdShrine: hold });
    at(shrine.worldX + SHRINE_START_M - 0.3, shrine.worldZ);
    expect(talkToNearest(S())).toBe('hold');
    expect(hold, 'the hold started before its chunk arrived').not.toHaveBeenCalled();
    arrive();
    await flush();
    expect(hold).toHaveBeenCalledTimes(1);
    expect(hold.mock.calls[0][0]).toEqual({ key: KEY, x: shrine.worldX, y: shrine.surfaceY + 0.15, z: shrine.worldZ });
  });

  it('a chest beside the player is opened first; beyond the radius, or at a lit shrine, nothing starts', () => {
    at(shrine.worldX + 1, shrine.worldZ, true);
    expect(talkToNearest(S())).toBe('chest');
    at(shrine.worldX + SHRINE_START_M + 0.3, shrine.worldZ);
    expect(talkToNearest(S())).toBe(null);
    useGameStore.setState({ litShrines: [KEY] });
    at(shrine.worldX, shrine.worldZ);
    expect(talkToNearest(S())).toBe(null);
    expect(loadNight).not.toHaveBeenCalled();
  });

  it('finds only a shrine: no landmark, or a sky-arch, is no shrine', () => {
    expect(unlitShrineNear(shrine.worldX, shrine.worldZ)).toMatchObject({ key: KEY });
    const arch = find(1);
    expect(arch, 'SETUP: no sky-arch within 48 chunks of the origin').toBeTruthy();
    expect(unlitShrineNear(arch.worldX, arch.worldZ)).toBe(null);
  });
});
