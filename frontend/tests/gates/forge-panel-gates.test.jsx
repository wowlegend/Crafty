// @vitest-environment jsdom
// Mara's Forge: what a press on Buy takes and gives, by the real panel over the real store. What she offers at all is forge.ts's own test's.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.tsx';

const sounds = vi.hoisted(() => ({ playCraft: vi.fn() }));
vi.mock('../../src/audio/SoundManager', () => ({ useGameSounds: () => sounds }));
const { ForgePanel } = await import('../../src/ui/panels/ForgePanel.tsx');

const S = () => useGameStore.getState(), tid = (id) => screen.getByTestId(id);
/** The Forge, for a player with these besides what a new one has. */
function forge({ blocks = {}, equipment = {}, ...more } = {}) {
  cleanup();
  const s = useGameStore.getInitialState();
  useGameStore.setState({ ...s, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, ...blocks } }, equipment: { ...s.equipment, ...equipment }, ...more }, true);
  render(<ForgePanel onClose={() => {}} />);
}
/** An offer is looked at by a press on its row; its price and its hammer are drawn for that one. */
const look = (id) => fireEvent.click(tid(`forge-offer-${id}`));
const buy = (id) => fireEvent.click(tid(`forge-buy-${id}`));
beforeEach(() => sounds.playCraft.mockClear());
afterEach(() => { cleanup(); vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState(), true); });

it('shows a price beside what is held, marks what is short, and a press then says so and changes nothing', () => {
  forge({ coins: 12 });
  expect(tid('forge-look').textContent).toContain('Reforge Stone Sword into Iron Sword');
  const part = (item) => { const { textContent, dataset } = tid(`forge-price-weapon:Iron Sword-${item}`); return [textContent, dataset.short]; };
  expect([part('iron'), part('coins')]).toEqual([['Iron Ore4 / 4', 'false'], ['coins12 / 30', 'true']]);
  const { inventory, coins, equipment } = S();
  buy('weapon:Iron Sword');
  expect(tid('forge-message').textContent).toBe('Not enough: 30 coins (have 12)');
  expect(S()).toMatchObject({ inventory, coins, equipment });
  expect(sounds.playCraft).not.toHaveBeenCalled();
});

it('a blade, a piece of armour and a temper are paid for, put on, and give place to the next', () => {
  forge({ coins: 30 });
  buy('weapon:Iron Sword');
  expect([S().equipment.weapon, S().coins, S().inventory.blocks.iron, S().inventory.blocks['Stone Sword'] ?? 0]).toEqual(['Iron Sword', 0, 0, 0]);
  expect(tid('forge-message').textContent).toBe('Forged: Iron Sword');
  expect(sounds.playCraft).toHaveBeenCalledTimes(1);
  tid('forge-offer-weapon:Diamond Sword');

  forge({ blocks: { Leather: 3, String: 2 } });
  look('armour:Leather Helmet');
  buy('armour:Leather Helmet');
  expect([S().equipment.head, S().inventory.blocks.Leather, S().inventory.blocks.String]).toEqual(['Leather Helmet', 0, 0]);
  tid('forge-offer-armour:Iron Helmet');

  forge({ coins: 40, blocks: { gold: 3 }, equipment: { relic: 'Prism Shard' } });
  look('relic:Prism Shard:2');
  buy('relic:Prism Shard:2');
  expect(S().relicTiers).toEqual({ 'Prism Shard': 2 });
  tid('forge-offer-relic:Prism Shard:3');
});

it('a line that has nothing more says why: no relic worn, the finest armour, or a better blade in a chest at home', () => {
  forge();
  tid('forge-relic-none');
  forge({ equipment: { offhand: 'Diamond Shield', head: 'Diamond Helmet', chest: 'Diamond Chestplate', boots: 'Diamond Boots' }, chests: new Map([['3,18,4', { inventory: { 'Diamond Sword': 1 } }]]) });
  tid('forge-armour-max');
  expect(tid('forge-weapon-max').textContent).toContain('Diamond Sword');
  expect(screen.queryByTestId('forge-offer-weapon:Iron Sword')).toBeNull();
});

it('a temper says what the next tier does, in the player\'s language, and no Chinese sentence ends in English', () => {
  forge({ equipment: { relic: 'Ember Fang' } });
  look('relic:Ember Fang:2');
  expect(tid('forge-effect-relic:Ember Fang:2').textContent).toBe('Tempered: Your beast lasts 8 s longer.');
  forge({ equipment: { relic: 'Ember Fang' }, relicTiers: { 'Ember Fang': 2 }, locale: 'zh-CN', blocks: { 'Militia Sword': 2 } });
  look('relic:Ember Fang:3');
  expect(tid('forge-effect-relic:Ember Fang:3').textContent).toBe('\u6dec\u70bc\u540e\uff1a\u91ce\u517d\u5f62\u6001\u591a\u6301\u7eed 12 \u79d2\u3002');
  fireEvent.click(tid('forge-giant-Militia Sword'));
  expect(tid('forge-giant-look').textContent).toMatch(/\u3002/);
  expect(tid('forge-giant-look').textContent).not.toMatch(/[.,]/);
});

describe('a double press', () => {
  const DOUBLE_CLICK_MS = 500; // as long as Windows waits for the second
  // The second click lands on whatever Buy has taken the first one's place.
  const there = (line) => document.querySelector(`[data-testid^="forge-buy-${line}:"]`);
  const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });

  it.each([
    ['weapon', { coins: 110, blocks: { diamond: 4 } }, 'weapon:Iron Sword', () => S().equipment.weapon, 'Iron Sword', 'Diamond Sword'],
    ['relic', { coins: 140, blocks: { gold: 3, diamond: 3 }, equipment: { relic: 'Prism Shard' } }, 'relic:Prism Shard:2', () => S().relicTiers['Prism Shard'], 2, 3],
  ])('of the %s line buys one, though the next could be paid for too', (line, has, first, got, one, next) => {
    vi.useFakeTimers();
    forge(has);
    look(first);
    const button = there(line);
    fireEvent.click(button);
    fireEvent.click(there(line));
    expect([got(), there(line).disabled]).toEqual([one, true]);
    wait(DOUBLE_CLICK_MS - 1);
    fireEvent.click(there(line));
    expect(got()).toBe(one);
    wait(1);
    fireEvent.click(button); // it has left with its offer
    expect(got()).toBe(one);
    fireEvent.click(there(line));
    expect(got()).toBe(next);
  });
});

it('a press on Buy takes no focus, so a key meant for the game cannot press it again', () => {
  forge();
  expect(fireEvent.mouseDown(tid('forge-buy-weapon:Iron Sword'))).toBe(false);
});
