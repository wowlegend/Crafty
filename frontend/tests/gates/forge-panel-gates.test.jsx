// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, renderHook, fireEvent, cleanup, screen, act } from '@testing-library/react';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { useInputManager } from '../../src/input/InputManager.jsx';
import { setActive } from '../../src/input/inputState.js';
import { ecs } from '../../src/ecs/world.js';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.js';
import { talkToNearest, TALK_RANGE, talk, talkOpenedPanel } from '../../src/input/talk.js';
import { getWeaponBaseDamage } from '../../src/game/equipment.js';

// MARA'S FORGE, THROUGH THE CARD AND THE TALK VERB (DECISIONS 2026-10-29 items 60-65). The real ForgePanel against the
// real store: each line shows its price beside what the player holds, a press on Buy spends exactly that and puts the
// new blade in hand with the craft sound, and a press the player cannot pay for says what is short and changes nothing.
// A double press on a line buys one thing, not the line's next too (input/ownPress.ts), and a bought tier's button leaves
// the card with its offer. The talk verb (input/talk.js, which G and the touch tray's
// Talk button both call) is driven against real NPC entities in the ECS, as the G handler reads them, and the G handler
// itself (InputManager) is driven by a keydown on the window: the Forge releases the pointer, a heal keeps it.
//
// WHAT THIS DOES NOT CHECK: a G press or a tap in the running game, a real browser's pointer lock or double click, the
// lazy panel chunk, or MenuSystem mounting the card (tests/e2e/forge.spec.js walks to Mara, presses G and buys on CI).
//
// Mutation-Proof: see the commit trailer.

const sounds = vi.hoisted(() => ({ playCraft: vi.fn() }));
vi.mock('../../src/audio/SoundManager', () => ({ useGameSounds: () => sounds }));
const { ForgePanel } = await import('../../src/ui/panels/panelBundle.js'); // with the counters' lines
const { setNetRole } = await import('../../src/net/role.ts');

const S = () => useGameStore.getState();
const tid = (id) => screen.getByTestId(id);
/** Look at an offer, as a press on its row does: its price and its hammer are drawn for the one looked at. */
const look = (id) => fireEvent.click(tid(`forge-offer-${id}`));
const npc = (role, at) => {
  const def = HUB_NPCS.find((n) => n.role === role);
  const e = makeNpcEntity(def, `npc_${role}`, 20);
  e.position.set(at[0], 20, at[1]);
  return ecs.add(e);
};
const clearWorld = () => { for (const e of [...ecs.entities]) ecs.remove(e); };

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  sounds.playCraft.mockClear();
  clearWorld();
});
afterEach(() => {
  cleanup();
  clearWorld();
  useGameStore.setState(useGameStore.getInitialState(), true);
});

describe('the Forge card', () => {
  it('asks no guest for deeper nights, who may have held them at home', () => {
    useGameStore.setState({ equipment: { ...S().equipment, weapon: 'Iron Sword' }, weaponTemper: { 'Iron Sword': 5 } });
    const says = () => { render(<ForgePanel onClose={() => {}} />); fireEvent.click(tid('forge-plus')); const said = tid('plus-most').textContent; cleanup(); return said; };
    expect(says()).toMatch(/hold a deeper one/i);
    setNetRole('guest');
    try { expect(says()).toMatch(/in a friend's world/i); } finally { setNetRole('solo'); }
  });

  it('lists the weapon, relic and goods lines, each price beside what the player holds', () => {
    useGameStore.setState({ coins: 12 });
    render(<ForgePanel onClose={() => {}} />);
    // The id tests/e2e/forge.spec.js waits on after G: the card, by the dialog's own name.
    expect(screen.getByRole('dialog', { name: "Mara's Forge" })).toBe(tid('forge-panel'));
    expect(tid('forge-look').textContent, 'the weapon line does not read as the reforge it sells')
      .toContain('Reforge Stone Sword into Iron Sword');
    expect(tid('forge-price-weapon:Iron Sword-iron').textContent).toBe('Iron Ore4 / 4');
    expect(tid('forge-price-weapon:Iron Sword-coins').textContent).toBe('coins12 / 30');
    expect(tid('forge-price-weapon:Iron Sword-coins').dataset.short, 'a price the player is short of is not marked').toBe('true');
    expect(tid('forge-price-weapon:Iron Sword-iron').dataset.short).toBe('false');
    expect(tid('forge-relic-none'), 'with no relic worn the relic line says nothing').toBeTruthy();
    for (const id of ['goods:chest', 'goods:cobblestone', 'goods:glass']) expect(tid(`forge-offer-${id}`)).toBeTruthy();
    look('goods:chest');
    expect(tid('forge-price-goods:chest-wood').textContent).toBe('Oak Wood16 / 8');
    expect(tid('forge-coins').textContent).toBe('12');
  });

  it('in Chinese, no sentence on the card ends or breaks in English punctuation', () => {
    useGameStore.setState({ locale: 'zh-CN', coins: 0, inventory: { blocks: { 'Militia Sword': 2 }, tools: {}, magic: {} } });
    render(<ForgePanel onClose={() => {}} />);
    fireEvent.click(tid('forge-giant-Militia Sword'));
    const told = tid('forge-giant-look').textContent;
    look('goods:lantern');
    fireEvent.click(tid('forge-buy-goods:lantern'));
    const short = tid('forge-message').textContent;
    for (const s of [told, short]) expect(s).not.toMatch(/[.,]/);
    expect(told).toContain('。');
  });

  it('two become a giant at the third blow, and it is the player\'s from the first press on', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      useGameStore.setState({ inventory: { blocks: { 'Militia Sword': 2 }, tools: {}, magic: {} } });
      render(<ForgePanel onClose={() => {}} />);
      fireEvent.click(tid('forge-giant-Militia Sword'));
      fireEvent.click(tid('forge-giant-buy-Militia Sword'));
      expect(useGameStore.getState().inventory.blocks).toMatchObject({ 'Militia Sword': 0, 'Giant Militia Sword': 1 });
      for (let i = 1; i <= 3; i++) {
        fireEvent.pointerDown(tid('giant-anvil'));
        act(() => { vi.advanceTimersByTime(500); });
        if (i < 3) expect(tid('giant-anvil').dataset.struck).toBe(`${i}`);
      }
      act(() => { vi.advanceTimersByTime(1000); });
      expect(tid('giant-made').dataset.weapon).toBe('Giant Militia Sword');
      fireEvent.click(tid('giant-equip'));
      expect(useGameStore.getState().equipment.weapon).toBe('Giant Militia Sword');
      expect(tid('forge-look')).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });

  it('a Diamond Sword kept in a chest closes the weapon line on the card', () => {
    render(<ForgePanel onClose={() => {}} />);
    expect(tid('forge-offer-weapon:Iron Sword'), 'PRESENCE: the card offers no reforge with the chest empty').toBeTruthy();
    cleanup();
    useGameStore.setState({ chests: new Map([['3,18,4', { inventory: { 'Diamond Sword': 1 } }]]) });
    render(<ForgePanel onClose={() => {}} />);
    expect(screen.queryByTestId('forge-offer-weapon:Iron Sword'), 'the card still sells a blade below the one in the chest').toBeNull();
    expect(tid('forge-weapon-max').textContent, 'the card does not name the blade the player keeps').toContain('Diamond Sword');
  });

  it('the weapon line reads as the reforge it sells in Chinese too', () => {
    useGameStore.setState({ coins: 12, locale: 'zh-CN' });
    render(<ForgePanel onClose={() => {}} />);
    expect(tid('forge-look').textContent, 'the Chinese weapon line does not read as the reforge it sells')
      .toContain('把石剑重铸成铁剑');
  });

  it('a press on Buy with enough spends the shown price, puts the new blade in hand and sounds', () => {
    useGameStore.setState({ coins: 30 });
    render(<ForgePanel onClose={() => {}} />);
    const before = getWeaponBaseDamage(S().equipment.weapon);
    fireEvent.click(tid('forge-buy-weapon:Iron Sword'));
    expect(S().equipment.weapon, 'the purchase left the old blade in hand').toBe('Iron Sword');
    expect(getWeaponBaseDamage(S().equipment.weapon)).toBeGreaterThan(before);
    expect([S().coins, S().inventory.blocks.iron, S().inventory.blocks['Stone Sword'] ?? 0]).toEqual([0, 0, 0]);
    expect(sounds.playCraft, 'the purchase was silent').toHaveBeenCalledTimes(1);
    expect(tid('forge-message').textContent).toBe('Forged: Iron Sword');
    expect(tid('forge-offer-weapon:Diamond Sword'), 'the card did not move on to the next blade').toBeTruthy();
  });

  it('a press on Buy the player cannot pay for says what is short and changes nothing', () => {
    useGameStore.setState({ coins: 5 });
    render(<ForgePanel onClose={() => {}} />);
    const before = { inventory: S().inventory, coins: S().coins, equipment: S().equipment };
    fireEvent.click(tid('forge-buy-weapon:Iron Sword'));
    expect(tid('forge-message').textContent).toBe('Not enough: 30 coins (have 5)');
    expect({ inventory: S().inventory, coins: S().coins, equipment: S().equipment }).toEqual(before);
    expect(sounds.playCraft, 'a refusal played the craft sound').not.toHaveBeenCalled();
  });

  it('a worn relic is offered its next tier, and the tier is bought', () => {
    useGameStore.setState({ coins: 40, equipment: { ...S().equipment, relic: 'Prism Shard' }, inventory: { ...S().inventory, blocks: { ...S().inventory.blocks, gold: 3 } } });
    render(<ForgePanel onClose={() => {}} />);
    look('relic:Prism Shard:2');
    fireEvent.click(tid('forge-buy-relic:Prism Shard:2'));
    expect(S().relicTiers).toEqual({ 'Prism Shard': 2 });
    expect(tid('forge-offer-relic:Prism Shard:3')).toBeTruthy();
  });

  it('each armour slot offers its next piece, paid in the night\'s drops, and the bought piece is worn', () => {
    const blocks = { ...S().inventory.blocks, Leather: 3, String: 2 };
    useGameStore.setState({ inventory: { ...S().inventory, blocks } });
    render(<ForgePanel onClose={() => {}} />);
    for (const piece of ['Wooden Shield', 'Leather Helmet', 'Leather Chestplate', 'Leather Boots']) {
      expect(tid(`forge-offer-armour:${piece}`), `the card offers no ${piece}`).toBeTruthy();
    }
    look('armour:Leather Helmet');
    expect(tid('forge-price-armour:Leather Helmet-Leather').textContent).toBe('Leather3 / 3');
    fireEvent.click(tid('forge-buy-armour:Leather Helmet'));
    expect(S().equipment.head, 'the bought helmet is not worn').toBe('Leather Helmet');
    expect([S().inventory.blocks.Leather, S().inventory.blocks.String]).toEqual([0, 0]);
    expect(tid('forge-message').textContent).toBe('Forged: Leather Helmet');
    expect(tid('forge-offer-armour:Iron Helmet'), 'the card did not move on to the next helmet').toBeTruthy();
  });

  it('a piece made stays in the bag, and the card says so, while something better is on', () => {
    useGameStore.setState({ inventory: { ...S().inventory, blocks: { ...S().inventory.blocks, Leather: 3, String: 2 } }, equipment: { ...S().equipment, head: 'Crown of the Dragon King' } });
    render(<ForgePanel onClose={() => {}} />);
    look('armour:Leather Helmet');
    fireEvent.click(tid('forge-buy-armour:Leather Helmet'));
    expect([S().equipment.head, S().inventory.blocks['Leather Helmet']]).toEqual(['Crown of the Dragon King', 1]);
    expect(tid('forge-message').textContent).toBe('Forged: Leather Helmet. It is in your bag: what you have on is better.');
  });

  it('a player who owns the top piece of every slot is told so', () => {
    const top = { offhand: 'Diamond Shield', head: 'Diamond Helmet', chest: 'Diamond Chestplate', boots: 'Diamond Boots' };
    useGameStore.setState({ equipment: { ...S().equipment, ...top } });
    render(<ForgePanel onClose={() => {}} />);
    expect(tid('forge-armour-max').textContent).toBe('You own the finest armour Mara makes.');
  });

  it('the temper offer says what the next tier does, in the player\'s locale', () => {
    useGameStore.setState({ equipment: { ...S().equipment, relic: 'Ember Fang' } });
    render(<ForgePanel onClose={() => {}} />);
    look('relic:Ember Fang:2');
    expect(tid('forge-effect-relic:Ember Fang:2').textContent, 'the tier II offer does not say what tier II does').toBe('Tempered: Your Heart stays awake 8 s longer, whichever you wear.');
    cleanup();
    useGameStore.setState({ relicTiers: { 'Ember Fang': 2 }, locale: 'zh-CN' });
    render(<ForgePanel onClose={() => {}} />);
    look('relic:Ember Fang:3');
    expect(tid('forge-effect-relic:Ember Fang:3').textContent).toBe('淬炼后：不论换上哪颗心，觉醒都多持续 12 秒。');
  });
});

describe('a double press buys one thing', () => {
  // The browser hit-tests each click where the pointer is, so the second click of a double press lands on whatever Buy
  // now stands in the line's place. press reads that Buy afresh for every click, as the pointer would.
  const lineBuy = (line) => document.querySelector(`[data-testid^="forge-buy-${line}:"]`);
  const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
  // The two clicks of a double press fall within the system's double-click time: 500 ms by default on Windows
  // (SetDoubleClickTime, learn.microsoft.com). The page must swallow a second click up to that, and no longer.
  const DOUBLE_CLICK_MS = 500;
  const press = (line) => fireEvent.click(lineBuy(line), { clientX: 900, clientY: 500 });
  beforeEach(() => { vi.useFakeTimers(); fireEvent.click(document.body, { clientX: 1, clientY: 1 }); });
  afterEach(() => { vi.useRealTimers(); });

  it('the weapon line: two clicks with the Diamond Sword affordable buy only the Iron Sword; a click after the window buys it', () => {
    useGameStore.setState({ coins: 110, inventory: { ...S().inventory, blocks: { ...S().inventory.blocks, diamond: 4 } } });
    render(<ForgePanel onClose={() => {}} />);
    const ironBuy = tid('forge-buy-weapon:Iron Sword');
    press('weapon');
    press('weapon');
    expect(S().equipment.weapon, 'the second click of a double press bought the next blade').toBe('Iron Sword');
    expect([S().coins, S().inventory.blocks.diamond], 'a double press spent more than the Iron Sword').toEqual([80, 4]);
    expect(lineBuy('weapon').dataset.testid, 'SETUP: the line did not move on to the Diamond Sword').toBe('forge-buy-weapon:Diamond Sword');
    wait(DOUBLE_CLICK_MS - 1);
    press('weapon');
    expect(S().equipment.weapon, `a click ${DOUBLE_CLICK_MS - 1} ms after a purchase bought again`).toBe('Iron Sword');
    wait(1);
    // The Iron Sword's own button, held as a focused button would be if a later build let focus reach a Buy: it left the
    // card with its offer, so a press on it cannot buy the offer that took its place.
    fireEvent.click(ironBuy);
    expect(S().equipment.weapon, 'the Iron Sword\'s button stayed in the card and bought the Diamond Sword').toBe('Iron Sword');
    press('weapon');
    expect(S().equipment.weapon, 'a click after the window did not buy the next blade').toBe('Diamond Sword');
    expect([S().coins, S().inventory.blocks.diamond]).toEqual([0, 0]);
  });

  it('the relic line: two clicks with tier III affordable temper to tier II only; a click after the window tempers to III', () => {
    useGameStore.setState({ coins: 140, equipment: { ...S().equipment, relic: 'Prism Shard' },
      inventory: { ...S().inventory, blocks: { ...S().inventory.blocks, gold: 3, diamond: 3 } } });
    render(<ForgePanel onClose={() => {}} />);
    look('relic:Prism Shard:2');
    const tierTwo = tid('forge-buy-relic:Prism Shard:2');
    press('relic');
    press('relic');
    expect(S().relicTiers, 'the second click of a double press tempered twice').toEqual({ 'Prism Shard': 2 });
    expect([S().coins, S().inventory.blocks.diamond]).toEqual([100, 3]);
    wait(DOUBLE_CLICK_MS - 1);
    press('relic');
    expect(S().relicTiers, `a click ${DOUBLE_CLICK_MS - 1} ms after a temper tempered again`).toEqual({ 'Prism Shard': 2 });
    wait(1);
    fireEvent.click(tierTwo);
    expect(S().relicTiers, 'the tier II button stayed in the card and bought tier III').toEqual({ 'Prism Shard': 2 });
    press('relic');
    expect(S().relicTiers, 'a click after the window did not temper to tier III').toEqual({ 'Prism Shard': 3 });
  });

  it('a pointer press on Buy does not take focus, so a key meant for the game cannot press it; a Buy focused by hand holds focus', () => {
    render(<ForgePanel onClose={() => {}} />);
    look('goods:chest');
    const chest = tid('forge-buy-goods:chest');
    // In the game Tab never reaches a Buy (InputManager closes the Forge on it), so focus is set by hand: this shows a
    // focused Buy holds focus and keeps its keys if a later build lets focus reach it.
    chest.focus();
    expect(document.activeElement, 'SETUP: a Buy cannot hold focus at all, so the check below would mean nothing').toBe(chest);
    chest.blur();
    // fireEvent returns false when a handler cancelled the event's default action, which for mousedown is the focus.
    expect(fireEvent.mouseDown(chest), 'a pointer press on Buy left the browser free to focus it').toBe(false);
  });
});

describe('the talk verb', () => {
  const at = (x, z) => useGameStore.setState({ gameCamera: { position: new THREE.Vector3(x, 21.6, z) }, openNearbyChest: () => null });

  it('beside Mara opens the Forge and selects her; the touch prompt yields control to it', () => {
    npc('smith', [8, -7]);
    npc('healer', [10, 8]);
    at(8 + TALK_RANGE - 0.5, -7);
    expect(talkToNearest(S())).toBe('forge');
    expect(S().showForge).toBe(true);
    expect(S().selectedVillager?.npcName).toBe('Mara the Smith');
    useGameStore.setState({ showForge: false });
    expect(talkOpenedPanel(talk(S())), 'opening the Forge did not yield control to it').toBe(true);
    expect(S().showForge).toBe(true);
  });

  it('beside the healer heals and opens nothing, so the player stays in play', () => {
    npc('healer', [10, 8]);
    at(10, 9);
    useGameStore.setState({ playerHealth: 10 });
    expect(talkOpenedPanel(talk(S()))).toBe(false);
    expect(S().playerHealth).toBe(S().maxHealth);
    expect(S().showForge).toBe(false);
  });

  it('talks within 4 m on the ground plane and not beyond (DECISIONS 2026-10-29 item 65)', () => {
    // Literal distances, not TALK_RANGE: the range itself is what this pins. The camera stands 1.6 m above Mara's
    // origin, so a talk measured in three dimensions would refuse the 3.9 m press.
    npc('smith', [8, -7]);
    at(8 + 3.9, -7);
    expect(talkToNearest(S()), 'Mara 3.9 m away on the ground was out of reach').toBe('forge');
    useGameStore.setState({ showForge: false });
    at(8 + 4.1, -7);
    expect(talkToNearest(S()), 'Mara 4.1 m away was talked to').toBe(null);
  });

  it('with nobody near, a chest in reach opens; with neither, the player is told nobody is near', () => {
    const notes = [];
    let opened = 0;
    useGameStore.setState({ addNotification: (text, kind) => notes.push([text, kind]) });
    // notifyDenied throttles on performance.now(); each press below reads a clock well past the last.
    const now = vi.spyOn(performance, 'now');
    try {
      at(100, 100);
      now.mockReturnValue(1e9);
      expect(talk(S()), 'a talk with nothing in reach reported something').toBe(null);
      expect(notes, 'a G press with nothing in reach said nothing').toEqual([['Nobody to talk to here, and nothing to open', 'warn']]);
      useGameStore.setState({ openNearbyChest: () => { opened++; return true; } });
      now.mockReturnValue(2e9);
      expect(talk(S()), 'a chest beside the player did not open on the talk verb').toBe('chest');
      expect(opened).toBe(1);
      expect(notes, 'a chest opened and the player was still told nobody was near').toHaveLength(1);
      npc('healer', [100, 100.5]);
      now.mockReturnValue(3e9);
      expect(talk(S()), 'the chest outranked a villager in reach').toBe('heal');
      expect(opened, 'a talk to a villager opened the chest too').toBe(1);
    } finally {
      now.mockRestore();
    }
  });

  it('reads the nearest living villager in range, live from the ECS', () => {
    const mara = npc('smith', [8, -7]);
    at(8 + TALK_RANGE + 0.5, -7);
    expect(talkToNearest(S()), 'a villager past the range was talked to').toBe(null);
    at(8, -7.5);
    mara.health = 0;
    expect(talkToNearest(S()), 'a dead villager was talked to').toBe(null);
    mara.health = 200;
    mara.position.set(8, 20, -100);
    expect(talkToNearest(S()), 'the talk read a stale position, not the entity').toBe(null);
  });
});

describe('the G key (the InputManager handler, as a keyboard reaches it)', () => {
  // A living player: the hook releases the pointer on mount for a dead one, which would count as the G press's release.
  const at = (x, z) => useGameStore.setState({ gameCamera: { position: new THREE.Vector3(x, 21.6, z) }, openNearbyChest: () => null });
  const pressG = () => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', key: 'g', bubbles: true })); });
  beforeEach(() => {
    document.exitPointerLock = vi.fn();
    setActive(true);
  });
  afterEach(() => { setActive(false); });

  it('beside Mara opens the Forge and releases the pointer, so the cursor can reach the card', () => {
    npc('smith', [8, -7]);
    at(8, -6);
    renderHook(() => useInputManager(true));
    pressG();
    expect(S().showForge, 'G beside Mara did not open the Forge').toBe(true);
    expect(document.exitPointerLock, 'the Forge opened with the pointer still locked, so the card cannot be clicked').toHaveBeenCalledTimes(1);
  });

  it('beside the healer heals and keeps the pointer, so the player stays in play', () => {
    npc('healer', [10, 8]);
    at(10, 9);
    useGameStore.setState({ playerHealth: 10 });
    renderHook(() => useInputManager(true));
    pressG();
    expect(S().playerHealth, 'SETUP: G beside the healer did not reach the talk verb').toBe(S().maxHealth);
    expect(document.exitPointerLock, 'a talk that opened no panel released the pointer').not.toHaveBeenCalled();
  });
});
