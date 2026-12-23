import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { ALL_RELICS, RELICS, RELIC_MAX_TIER, wornAdds } from '../../src/game/relics.js';
import { SNARE_ARC } from '../../src/game/soulbind.js';
import { getItemSlot } from '../../src/game/equipment.js';
import { buildSaveData } from '../../src/game/saveSchema.js';

// THE RELIC SLOT (DECISIONS 2026-10-28 W1-H item 6): loot brings relics, one slot holds one, and the one held changes its
// verb. Driven through the store's own equip actions, the ones the Inventory's
// item click and slot click call.
const NAMES = Object.keys(RELICS);
const BAG = Object.keys(ALL_RELICS);
const s = () => useGameStore.getState();
const bag = () => s().inventory.blocks;

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ inventory: { blocks: Object.fromEntries(BAG.map((n) => [n, 1])), tools: {}, magic: {} } });
});

describe('a relic in the slot', () => {
  it('goes to the relic slot, and equipping it from the bag changes its verb; unequipping returns it and the verb', () => {
    let checked = 0;
    for (const name of NAMES) {
      const { key, add } = RELICS[name].mod;
      expect(getItemSlot(name), `${name} has no slot`).toBe('relic');
      expect(wornAdds(s(), key), `SETUP: ${key} is not at its base`).toBe(0);
      s().equipItem('relic', name);
      expect(s().equipment.relic).toBe(name);
      expect(bag()[name], `${name} stayed in the bag as well as the slot`).toBe(0);
      expect(wornAdds(s(), key), `${name} did not change ${key}`).toBe(add);
      s().unequipItem('relic');
      expect(s().equipment.relic).toBeNull();
      expect(bag()[name]).toBe(1);
      expect(wornAdds(s(), key)).toBe(0);
      checked++;
    }
    expect(checked).toBe(2);
  });

  it('holds one relic: equipping a second returns the first to the bag', () => {
    s().equipItem('relic', 'Ember Fang');
    s().equipItem('relic', 'Lodestone');
    expect(s().equipment.relic).toBe('Lodestone');
    expect(bag()['Ember Fang']).toBe(1);
    expect(wornAdds(s(), 'roarSec')).toBe(0);
  });

  it('adds what it says, once a tier, to its own verb alone, whatever the save says of the tier', () => {
    const adds = (relic, key, tier) => wornAdds({ equipment: { relic }, relicTiers: { [relic]: tier } }, key);
    expect([1, 2, 3].map((tier) => adds('Ember Fang', 'roarSec', tier))).toEqual([4, 8, 12]);
    expect([1, 2, 3].map((tier) => adds('Snare Knot', 'snareArc', tier) / SNARE_ARC)).toEqual([1, 2, 3]);
    expect([adds('Ember Fang', 'snareArc', 1), adds('Snare Knot', 'roarSec', 1), adds('Lodestone', 'roarSec', 1), adds('toString', 'roarSec', 1), wornAdds({}, 'roarSec')]).toEqual([0, 0, 0, 0, 0]);
    expect([adds('Ember Fang', 'roarSec', 99), adds('Ember Fang', 'roarSec', 'x')]).toEqual([4 * RELIC_MAX_TIER, 4]);
  });

  it('adds no stat and moves no health or mana cap', () => {
    const eff = s().getEffectiveAttributes();
    s().equipItem('relic', 'Prism Shard');
    const withRelic = { max: s().maxHealth, mana: s().maxMana };
    expect(s().getEffectiveAttributes()).toEqual(eff);
    s().unequipItem('relic');
    expect({ max: s().maxHealth, mana: s().maxMana }, 'the relic moved a cap').toEqual(withRelic);
  });

  it('is written to the save with the rest of the equipment', () => {
    s().equipItem('relic', 'Snare Knot');
    expect(JSON.parse(JSON.stringify(buildSaveData(s()))).progression.equipment.relic).toBe('Snare Knot');
  });
});
