// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Inventory } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { RELICS, RUNE_RELICS, RELIC_MAX_TIER } from '../../src/game/relics.js';
import { relicEffectText } from '../../src/ui/relicText.js';
import { t } from '../../src/i18n/i18n.js';

// THE INVENTORY'S INSPECTOR SAYS WHAT IS TRUE OF THE ITEM.
//
// A relic tempered at Mara's Forge counts its modifier once per tier (game/relics.js wornAdds), so words fixed at
// tier I would tell a player holding a tier-III Ember Fang 4 s where the roar gains 12. An item that is not gear names
// only a use the game gives it: a block the place verb puts down, a price the Forge takes, a consumable, a chest, or a
// drop the merchant buys. Both halves are driven
// through the real Inventory panel by a hover, as the player reaches them, and the relic words are checked at every
// relic and tier against numbers written here by hand from each relic's modifier.
//
// WHAT THIS DOES NOT CHECK: the Forge card's temper line (tests/gates/forge-panel-gates.test.jsx), how the card looks,
// or a touch press-and-hold in place of a hover.
//
// Mutation-Proof: see the commit trailer.

const hover = (item) => {
  const tile = document.querySelector(`[data-item="${item}"]`);
  expect(tile, `SETUP: no inventory tile for "${item}"`).toBeTruthy();
  fireEvent.focus(tile);
};
const bag = (blocks, extra = {}) => useGameStore.setState({
  inventory: { blocks, magic: {}, tools: {} },
  equipment: { head: null, chest: null, weapon: null, offhand: null, boots: null, relic: null },
  ...extra,
});

beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); });
afterEach(() => { cleanup(); useGameStore.setState(useGameStore.getInitialState(), true); });

describe('a relic reads what it does at its own tier', () => {
  // Ember Fang +4 s a tier; Snare Knot +1 base arc (so tier N is N+1 times as wide); the rune relics one more each tier.
  const WORDS = {
    'Ember Fang': ['Your Heart stays awake 4 s longer, whichever you wear.', 'Your Heart stays awake 8 s longer, whichever you wear.', 'Your Heart stays awake 12 s longer, whichever you wear.'],
    Lodestone: [3, 4, 5].map((n) => `What you kill leaves a stone circling you, up to ${n}. A heavy blow sends them.`),
    'Snare Knot': ['Your snare\'s aim is twice as wide.', 'Your snare\'s aim is 3 times as wide.', 'Your snare\'s aim is 4 times as wide.'],
    'Prism Shard': [3, 4, 5].map((n) => `What a dying monster held jumps to the ${n} nearest.`),
  };

  it('at every relic and tier, the words match the modifier the game folds', () => {
    let checked = 0;
    for (const name of Object.keys({ ...RELICS, ...RUNE_RELICS })) {
      for (let tier = 1; tier <= RELIC_MAX_TIER; tier++) {
        expect(relicEffectText(t, name, tier), `${name} at tier ${tier}`).toBe(WORDS[name][tier - 1]);
        checked++;
      }
    }
    expect(checked, 'the walk covered a different number of relics and tiers than the table').toBe(Object.keys(WORDS).length * RELIC_MAX_TIER);
  });

  it('the inspector shows a bagged relic\'s tier and what it does there', () => {
    bag({ 'Ember Fang': 1, Lodestone: 1 }, { relicTiers: { 'Ember Fang': 3 } });
    render(<Inventory onClose={() => {}} />);
    hover('Ember Fang');
    expect(screen.getByTestId('relic-effect').textContent, 'a tier-III Ember Fang read its tier-I words').toBe('Your Heart stays awake 12 s longer, whichever you wear.');
    expect(screen.getByTestId('relic-tier').textContent).toBe('Tier III');
    hover('Lodestone');
    expect(screen.getByTestId('relic-effect').textContent).toBe('What you kill leaves a stone circling you, up to 3. A heavy blow sends them.');
    expect(screen.getByTestId('relic-tier').textContent).toBe('Tier I');
  });

  it('the inspector shows the worn relic at its tier', () => {
    bag({}, { relicTiers: { 'Prism Shard': 2 } });
    useGameStore.setState({ equipment: { ...useGameStore.getState().equipment, relic: 'Prism Shard' } });
    render(<Inventory onClose={() => {}} />);
    fireEvent.focus(screen.getByTestId('relic-slot'));
    expect(screen.getByTestId('relic-effect').textContent, 'the worn tier-II Prism Shard read its tier-I words').toBe('What a dying monster held jumps to the 4 nearest.');
  });
});

describe('an item that is not gear says what it is for', () => {
  const CASES = [
    ['Leather', 'A price Mara\'s Forge takes.'],
    ['Iron Nugget', 'A price Mara\'s Forge takes.'],
    ['Spider Eye', 'Bram pays 2 coins for one.'],
    ['stone', 'A block to build with, and a price Mara\'s Forge takes.'],
    ['coal', 'A block to build with, and a price Mara\'s Forge takes.'],
    ['cobblestone', 'A block to build with.'],
    ['chest', 'A storage chest: place it and keep items in it.'],
    ['lantern', 'A light: nothing wild spawns within 16 m of it, and at night it holds up those who come for the Hearth.'],
    ['Health Potion', 'Heals 51 health.'],
    ['Star Fragment', 'Gives 100 XP.'],
  ];

  it('each in the bag reads its own use', () => {
    bag(Object.fromEntries(CASES.map(([k]) => [k, 1])));
    render(<Inventory onClose={() => {}} />);
    let checked = 0;
    for (const [item, words] of CASES) {
      hover(item);
      expect(screen.getByTestId('item-use').textContent, `${item} misstates its use`).toBe(words);
      checked++;
    }
    expect(checked).toBe(CASES.length);
  });

  it('the words come through the locale', () => {
    bag({ Leather: 1, stone: 1 });
    useGameStore.setState({ locale: 'zh-CN' });
    render(<Inventory onClose={() => {}} />);
    hover('Leather');
    expect(screen.getByTestId('item-use').textContent).toBe('玛拉的锻炉收取的材料。');
    hover('stone');
    expect(screen.getByTestId('item-use').textContent).toBe('可用来建造的方块，也是玛拉锻炉收取的材料。');
  });
});
