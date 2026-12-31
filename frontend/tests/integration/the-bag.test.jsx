// @vitest-environment jsdom
// The bag and the merchant's counter, pressed as a player presses them: what a thing says it is for, what a press on it does,
// and what is in the bag and the purse after.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { Inventory } from '../../src/ui/panels/panelBundle.js';
import { TradingInterface } from '../../src/ui/TradingInterface.jsx';
import { SoundProvider } from '../../src/audio/SoundManager.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { gearStatRows } from '../../src/game/gearCompare.js';
import { faceIs, faceView } from '../../src/game/faceView.ts';
import { playerBlow } from '../../src/combat/damage.ts';
import { QUICK_SHARE } from '../../src/powers/elements.ts';

const g = () => useGameStore.getState();
const NOTHING_WORN = { head: null, chest: null, weapon: null, offhand: null, boots: null, relic: null };
const carry = (blocks, extra = {}) => useGameStore.setState({ inventory: { blocks, magic: {}, tools: {} }, equipment: NOTHING_WORN, ...extra });
const openBag = () => { const onClose = vi.fn(); return { onClose, ...render(<Inventory onClose={onClose} />) }; };
const tile = (item) => document.querySelector(`[data-item="${item}"]`);
const lookAt = (item) => fireEvent.focus(tile(item));
/** A tap as Chrome makes one: the press gives the button the focus unless it is refused, and then comes the click. */
const tap = (item) => { if (fireEvent.mouseDown(tile(item))) fireEvent.focus(tile(item)); fireEvent.click(tile(item)); };
const button = () => screen.getByTestId('item-act');
const fight = (container) => [...container.querySelectorAll('.fighter .stats b')].map((b) => b.textContent);

beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); });
afterEach(() => { cleanup(); delete navigator.maxTouchPoints; useGameStore.setState(useGameStore.getInitialState(), true); });

describe('the hero in the bag', () => {
  it('is asked to stand in the window for as long as it is open, and a portrait does until they do', () => {
    // A laid-out page: jsdom lays out nothing.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(500);
    carry({});
    const { unmount } = openBag(), win = screen.getByTestId('hero-window');
    expect(faceView.window).toMatchObject({ w: 200 / innerWidth, h: 500 / innerHeight });
    expect(win.querySelector('img')).not.toBeNull();
    act(() => faceIs(true));
    expect(win.querySelector('img')).toBeNull();
    unmount();
    expect(faceView.window).toBeNull();
    faceIs(false);
    vi.restoreAllMocks();
  });
});

describe('a press on a thing in the bag', () => {
  it.each([
    ['Health Potion', { playerHealth: 10, maxHealth: 100 }, 'playerHealth', 40],
    ['Health Potion', { playerHealth: 90, maxHealth: 100 }, 'playerHealth', 100],
    ['Mana Potion', { mana: 90, maxMana: 100 }, 'mana', 100],
  ])('a %s is drunk, up to the full', (potion, was, field, now) => {
    carry({ [potion]: 2 }, was);
    openBag();
    lookAt(potion);
    fireEvent.click(button());
    expect([g()[field], g().inventory.blocks[potion]]).toEqual([now, 1]);
  });

  it.each([['Health Potion', { playerHealth: 100, maxHealth: 100 }], ['Mana Potion', { mana: 100, maxMana: 100 }]])('a %s nobody needs is kept, and its button says so', (potion, full) => {
    carry({ [potion]: 2 }, full);
    openBag();
    lookAt(potion);
    expect(button().textContent).toBe('Already full: keep it for later');
    fireEvent.click(button());
    expect(g().inventory.blocks[potion]).toBe(2);
  });

  it('a sword is worn', () => {
    carry({ 'Iron Sword': 1 });
    openBag();
    fireEvent.click(tile('Iron Sword'));
    expect(g().equipment.weapon).toBe('Iron Sword');
  });

  it.each([['stone', 'stone', 1], ['Dragon Scale', 'dirt', 0]])('%s: a block is taken in hand and the bag closes, what cannot be placed does neither', (item, hand, closed) => {
    carry({ [item]: 5 }, { selectedBlock: 'dirt' });
    const { onClose } = openBag();
    fireEvent.click(tile(item));
    expect([g().selectedBlock, onClose.mock.calls.length]).toEqual([hand, closed]);
  });

  it('under a finger the first tap looks at a potion, and the second drinks it', () => {
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    carry({ 'Health Potion': 2 }, { playerHealth: 10, maxHealth: 100, selectedBlock: 'dirt' });
    const { onClose } = openBag();
    tap('Health Potion');
    expect([button().textContent, g().inventory.blocks['Health Potion']]).toEqual(['Use', 2]);
    tap('Health Potion');
    expect([g().inventory.blocks['Health Potion'], g().selectedBlock, onClose.mock.calls.length]).toEqual([1, 'dirt', 0]);
  });
});

describe('what the bag says of a thing', () => {
  it('a swap is judged by the stats of both: what it would lose is said too', () => {
    expect(gearStatRows({ agility: 4 }, { armor: 9 })).toEqual([
      { key: 'agility', value: 4, active: 0, diff: 4 }, { key: 'armor', value: 0, active: 9, diff: -9 },
    ]);
    expect(gearStatRows({ armor: 5 }, null)).toEqual([{ key: 'armor', value: 5, active: 0, diff: 5 }]);
    carry({ 'Iron Helmet': 1 }, { equipment: { ...NOTHING_WORN, head: 'Golden Crown' } });
    openBag();
    lookAt('Iron Helmet');
    for (const [stat, diff] of [['intellect', '-10'], ['armor', '+1'], ['strength', '+2']]) expect(screen.getByTestId(`gear-stat-${stat}`).textContent, stat).toContain(diff);
  });

  it('a weapon says first how hard it would hit, and wearing it hits that hard', () => {
    // Stormcaller has less strength than the Diamond Sword and a better blade: the card once said only the minus.
    carry({ Stormcaller: 1 }, { equipment: { ...NOTHING_WORN, weapon: 'Diamond Sword' } });
    const { container } = openBag();
    lookAt('Stormcaller');
    const card = container.querySelector('[data-testid^="gear-stat-"] [data-diff]');
    expect(Number(card.dataset.diff)).toBeGreaterThan(0);
    const promised = card.querySelector('b').textContent;
    fireEvent.click(button());
    expect(fight(container)[0]).toBe(promised);
  });

  it('the hit grows with the level while the bag is open; the spell in hand hits a fifth harder under a Golden Crown', () => {
    carry({}, { level: 1, activeSpell: 'iceball' });
    const { container } = openBag();
    const atOne = Number(fight(container)[0]);
    act(() => useGameStore.setState({ level: 10 }));
    expect(Number(fight(container)[0])).toBeGreaterThan(atOne);
    const spell = () => Number(fight(container)[1]);
    const blow = playerBlow(g()) * QUICK_SHARE.frost; // tests/game/powers-in-play.test.jsx: what it takes from a monster
    expect(spell()).toBe(Math.round(blow));
    act(() => useGameStore.setState({ equipment: { ...NOTHING_WORN, head: 'Golden Crown' } }));
    expect(spell()).toBeGreaterThan(blow);
  });

  it('a relic says what it does at its own tier, in the bag and worn', () => {
    carry({ 'Ember Fang': 1, Lodestone: 1 }, { relicTiers: { 'Ember Fang': 3, 'Prism Shard': 2 }, equipment: { ...NOTHING_WORN, relic: 'Prism Shard' } });
    openBag();
    const says = () => [screen.getByTestId('relic-tier').textContent, screen.getByTestId('relic-effect').textContent];
    lookAt('Ember Fang');
    expect(says()).toEqual(['Tier III', 'Your Heart stays awake 12 s longer, whichever you wear.']);
    lookAt('Lodestone');
    expect(says()).toEqual(['Tier I', 'What you kill leaves a stone circling you, up to 3. A heavy blow sends them.']);
    fireEvent.focus(screen.getByTestId('relic-slot'));
    expect(says()).toEqual(['Tier II', 'What a dying monster held jumps to the 4 nearest.']);
  });

  it('anything else says what it is for', () => {
    const uses = {
      Leather: 'A price Mara\'s Forge takes.',
      'Spider Eye': 'Bram pays 2 coins for one.',
      stone: 'A block to build with, and a price Mara\'s Forge takes.',
      cobblestone: 'A block to build with.',
      chest: 'A storage chest: place it and keep items in it.',
      lantern: 'A light: nothing wild spawns within 16 m of it, and at night it holds up those who come for the Hearth.',
      'Health Potion': 'Heals 30 health.',
      'Star Fragment': 'Gives 100 XP.',
    };
    carry(Object.fromEntries(Object.keys(uses).map((item) => [item, 1])), { maxHealth: 100 });
    openBag();
    for (const [item, use] of Object.entries(uses)) { lookAt(item); expect(screen.getByTestId('item-use').textContent, item).toBe(use); }
  });
});

describe('the merchant\'s counter', () => {
  const trade = (blocks, coins) => { carry(blocks, { coins }); render(<TradingInterface villager={{ npcName: 'Test Merchant' }} onClose={() => {}} />, { wrapper: SoundProvider }); };
  const after = (item) => [g().coins, g().inventory.blocks[item] ?? 0, screen.queryByTestId('trade-message')?.textContent];

  it('sells a potion for coins, and none to who cannot pay', () => {
    trade({}, 20);
    fireEvent.click(screen.getByTestId('merchant-buy-Health Potion'));
    expect(after('Health Potion').slice(0, 2)).toEqual([8, 1]);
    fireEvent.click(screen.getByTestId('merchant-buy-Health Potion'));
    expect(after('Health Potion')).toEqual([8, 1, 'Not enough: 12 coins (have 8)']);
  });

  it('buys what monsters drop, one or all of it, and no mined block', () => {
    trade({ Emerald: 2, Leather: 5, stone: 4 }, 2);
    expect(screen.queryByTestId('merchant-sell-stone')).toBeNull();
    fireEvent.click(screen.getByTestId('merchant-sell-buy-Emerald'));
    expect(after('Emerald')).toEqual([17, 1, 'Sold 1 Emerald for 15 coins']);
    fireEvent.click(screen.getByTestId('merchant-sell-all-Leather'));
    expect(after('Leather').slice(0, 2)).toEqual([27, 0]);
  });
});
