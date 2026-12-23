// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { makeMissions } from '../../src/missions/missions.js';
import { sitesHere, takenByMission, wardHere } from '../../src/missions/ward.js';
import { computeHeight, landBeforeMissions } from '../../src/world/heightAt.js';
import { climateNoise, surfaceBlockAt } from '../../src/world/climate.js';
import { setNetRole } from '../../src/net/role.js';

/**
 * A chest an old save left where a mission's land now stands gives its things back, once. Every other chest is its
 * owner's: this pass runs each time a world loads, and once emptied chests by the sea and round the Hearth.
 */
const S = () => useGameStore.getState();
const key = (c) => c.join('_');
const bag = () => S().inventory.blocks;
const sword = { inventory: { 'Diamond Sword': 1, diamond: 40 } };
const missions = makeMissions({ getState: S, setState: useGameStore.setState, methods: {}, sites: sitesHere, mobs: () => [], remove: () => {}, now: () => 0, deny: () => {} });

/** A cell a few metres down in the ground the shrine's mountain raised, clear of its rooms. */
function insideTheMountain() {
  const noise = climateNoise(), site = sitesHere().mirror;
  for (let r = 20; r < 90; r++) {
    for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const x = site.x + dx, z = site.z + dz, now = computeHeight(noise, x, z).baseHeight;
      const y = Math.floor(now) - 3;
      if (y > landBeforeMissions(noise)(x, z) + 2 && !wardHere(x, y, z)) return [x, y, z];
    }
  }
  throw new Error('SETUP: no raised ground round the shrine');
}
/** Load a world holding `chests` as a page does, `old` for one saved before any mission stood, and wake the missions. */
function load(chests, { old = false } = {}) {
  const save = buildSaveData({ ...useGameStore.getInitialState(), chests: new Map(chests) }, { position: { x: 0, y: 50, z: 0 } });
  if (old) save.migrated = ['talents.cut', 'boss.resumeWipe'];
  S().loadWorldData(save);
  missions.reset();
}
/** Refresh the page: what was played is saved and read back. */
function refresh() {
  S().loadWorldData(JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 50, z: 0 } }))));
  missions.reset();
}

beforeEach(() => useGameStore.setState(useGameStore.getInitialState(), true));
afterEach(() => setNetRole('solo'));

describe('the chests of an old save, as the missions wake', () => {
  it('one on the coast, one over the sea and one sunk by the Hearth stay as they were', () => {
    const coast = [-78, surfaceBlockAt(-78, -6).surfaceY + 1, -6];
    const kept = [coast, [-400, 30, -400], [-20, 45, -14], [5, 51, 5]];
    load(kept.map((c) => [key(c), sword]), { old: true });
    expect([...S().chests.keys()].sort()).toEqual(kept.map(key).sort());
    expect(bag().diamond ?? 0).toBe(0);
  });

  it('one the mountain was raised over gives its things back, once', () => {
    const buried = insideTheMountain();
    expect(takenByMission(...buried)).toBe('mirror');
    load([[key(buried), sword]], { old: true });
    expect(S().chests.size).toBe(0);
    expect(bag()).toMatchObject({ 'Diamond Sword': 1, diamond: 40 });
    refresh();
    expect(bag().diamond).toBe(40);
  });

  it('one its owner dug into the mountain since stays there at every load', () => {
    const buried = insideTheMountain();
    load([], { old: true });
    useGameStore.setState({ chests: new Map([[key(buried), sword]]) });
    refresh();
    expect(S().chests.get(key(buried))?.inventory).toEqual(sword.inventory);
    load([[key(buried), sword]]);
    expect(S().chests.size, 'a world begun since the mountain').toBe(1);
  });

  it("a friend's browser takes nothing out of the host's chests", () => {
    setNetRole('guest');
    load([[key(insideTheMountain()), sword]], { old: true });
    expect(S().chests.size).toBe(1);
    expect(bag().diamond ?? 0).toBe(0);
  });
});
