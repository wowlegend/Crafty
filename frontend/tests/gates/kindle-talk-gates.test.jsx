// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { ecs } from '../../src/ecs/world.ts';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.ts';
import { HEARTH_BRAZIER } from '../../src/world/homeAnchor.js';
import { worldNow } from '../../src/game/worldClock.ts';
import { CALM_REGEN_MS } from '../../src/game/vitality.ts';

// THE TALK VERB AT A COLD HEARTH, AND THE HEALER WHEN CALM (W3-A D2). G or Talk within KINDLE_RANGE of the cold brazier
// kindles it, ahead of a villager and a chest; the beat lives in the night chunk, so the verb awaits it, and a press
// before it arrives kindles once it does. The healer mends only when calm (the rule regeneration keeps).

// The night chunk, as a promise the test resolves when it chooses: a press before it arrives must wait for it.
let arrive;
const loadNight = vi.fn(() => new Promise((resolve) => { arrive = resolve; }));
vi.mock('../../src/night/nightLoader.ts', () => ({ loadNight: () => loadNight() }));
const { talkToNearest, KINDLE_RANGE } = await import('../../src/input/talk.js');

const S = () => useGameStore.getState();
const at = (x, z) => useGameStore.setState({ gameCamera: { position: new THREE.Vector3(x, 52, z) }, openNearbyChest: () => true });
const npc = (role, p) => {
  const e = makeNpcEntity(HUB_NPCS.find((n) => n.role === role), `npc_${role}`, 20);
  e.position.set(p[0], 51, p[1]);
  return ecs.add(e);
};
const clearWorld = () => { for (const e of [...ecs.entities]) ecs.remove(e); };
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  loadNight.mockClear();
  clearWorld();
});
afterEach(() => {
  clearWorld();
  useGameStore.setState(useGameStore.getInitialState(), true);
});

describe('the kindle on the talk verb', () => {
  it('within KINDLE_RANGE of a cold brazier, the press kindles, ahead of a villager and a chest, once the chunk arrives', async () => {
    const kindle = vi.fn();
    useGameStore.setState({ hearthLit: false, kindleHearth: kindle });
    npc('healer', [HEARTH_BRAZIER.x + 1, HEARTH_BRAZIER.z]);
    at(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + KINDLE_RANGE - 0.2);
    expect(talkToNearest(S())).toBe('kindle');
    expect(talkToNearest(S()), 'a second press before the chunk arrives').toBe('kindle');
    expect(loadNight, 'a second press before the chunk arrived fetched it again').toHaveBeenCalledTimes(1);
    expect(kindle, 'the kindle ran before its chunk arrived').not.toHaveBeenCalled();
    arrive();
    await flush();
    expect(kindle, 'two presses before the chunk kindled other than once').toHaveBeenCalledTimes(1);
    expect(S().selectedVillager, 'the press talked to the healer too').toBeFalsy();
  });

  it('beyond KINDLE_RANGE, or with the Hearth lit, the press is an ordinary talk', () => {
    useGameStore.setState({ hearthLit: false });
    at(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + KINDLE_RANGE + 0.2);
    expect(talkToNearest(S())).toBe('chest');
    useGameStore.setState({ hearthLit: true });
    at(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + 1);
    expect(talkToNearest(S())).toBe('chest');
    expect(loadNight).not.toHaveBeenCalled();
  });
});

describe('the relight of a doused Hearth (H1)', () => {
  it('within KINDLE_RANGE and calm, the press relights it once the chunk arrives; mid-fight it is an ordinary talk', async () => {
    const relight = vi.fn();
    const kindle = vi.fn();
    useGameStore.setState({ hearthLit: true, hearthFlame: 0, relightHearth: relight, kindleHearth: kindle,
      lastHurtAt: worldNow() - (CALM_REGEN_MS - 500) });
    at(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + KINDLE_RANGE - 0.2);
    expect(talkToNearest(S()), 'relit mid-fight').toBe('chest');
    expect(loadNight).not.toHaveBeenCalled();
    useGameStore.setState({ lastHurtAt: worldNow() - (CALM_REGEN_MS + 500) });
    expect(talkToNearest(S())).toBe('kindle');
    arrive();
    await flush();
    expect(relight).toHaveBeenCalledTimes(1);
    expect(kindle, 'a doused Hearth ran the cold Hearth\'s kindle').not.toHaveBeenCalled();
  });
});

describe('the healer mends only when calm', () => {
  it('refuses within CALM_REGEN_MS of a landed hit and says why once the night chunk arrives, and mends after it', async () => {
    const notes = [];
    useGameStore.setState({ addNotification: (m, type, opts) => notes.push([m, opts?.vars?.who]) });
    npc('healer', [10, 8]);
    at(10, 9);
    useGameStore.setState({ playerHealth: 10, lastHurtAt: worldNow() - (CALM_REGEN_MS - 500) });
    expect(talkToNearest(S())).toBe('busy');
    expect(S().playerHealth, 'the healer mended mid-fight').toBe(10);
    expect(notes, 'the line was shown before its strings arrived').toEqual([]);
    arrive();
    await flush();
    expect(notes[0]?.[0]).toBe('notice.healerBusy');
    expect(notes[0]?.[1]).toBeTruthy();
    useGameStore.setState({ lastHurtAt: worldNow() - (CALM_REGEN_MS + 500) });
    expect(talkToNearest(S())).toBe('heal');
    expect(S().playerHealth).toBe(S().maxHealth);
  });
});
