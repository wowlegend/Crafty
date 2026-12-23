// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore.jsx';
import { SoundProvider } from '../SoundManager.jsx';
import { Inventory } from '../ui/GamePanels.jsx';
import { ChestInventoryPanel } from '../ui/ChestInventoryPanel.jsx';
import { ForgePanel } from '../ui/panels/ForgePanel.jsx';
import { nametagFor } from '../game/nametagData.js';

// What Mara asks for is called the same in her Forge, the bag and a chest: a player who reads "Iron Ore" in one finds it in
// the other. The save's keys (`iron`, `birch_wood`) are never shown, and `diamond` the ore and `Diamond` the gem are told apart.
const INITIAL = useGameStore.getInitialState();
const HELD = { iron: 9, diamond: 4, Diamond: 1, birch_wood: 3, flower_red: 2 };
const NAMES = { en: ['Iron Ore', 'Diamond Ore', 'Diamond', 'Birch Wood', 'Red Flower'], 'zh-CN': ['铁矿石', '钻石矿石', '钻石', '白桦木', '红花'] };

beforeEach(() => useGameStore.setState({ ...INITIAL, coins: 500, inventory: { blocks: HELD, tools: {}, magic: {} },
  equipment: { ...INITIAL.equipment, weapon: 'Stone Sword' }, chests: new Map([['0_0_0', { inventory: HELD }]]) }, true));
afterEach(() => { cleanup(); useGameStore.setState(INITIAL, true); });

describe.each(['en', 'zh-CN'])('things are called by their names in %s', (locale) => {
  beforeEach(() => useGameStore.setState({ locale }));

  it('in the bag, in a chest and in what the Forge asks for', () => {
    const { container: bag } = render(<Inventory onClose={() => {}} />, { wrapper: SoundProvider });
    expect([...bag.querySelectorAll('.group[title]')].map((el) => el.getAttribute('title')).sort()).toEqual([...NAMES[locale]].sort());
    const { container: chest } = render(<ChestInventoryPanel coords="0_0_0" onClose={() => {}} />);
    for (const name of NAMES[locale]) expect(chest.textContent.split(name).length, `${name} in the chest and the bag beside it`).toBeGreaterThan(2);
    const { container: forge } = render(<ForgePanel onClose={() => {}} />, { wrapper: SoundProvider });
    expect(forge.textContent).toContain(NAMES[locale][0]);
    expect(forge.textContent + chest.textContent).not.toMatch(/birch_wood|flower_red/);
  });

  it('on a nametag, a villager by their own name', () => {
    expect(nametagFor({ type: 'villager', npcName: 'Bram the Trader' }, 1).text).toBe(locale === 'en' ? 'Bram the Trader' : '商人布拉姆');
  });
});
