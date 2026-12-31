// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';

// WHAT EACH PIECE OF THE HUD SAYS, rendered from the real components on the real store. Where a piece stands, and that no two
// meet, is tests/e2e/hud-at-rest.spec.js's: jsdom has no layout.
vi.mock('../../src/input/touchDevice', () => ({ isTouchDevice: vi.fn(() => false) }));
import { isTouchDevice } from '../../src/input/touchDevice';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { hudMode } from '../../src/ui/hudLayout.js';
import { Vitals } from '../../src/ui/hud/Vitals.jsx';
import { Belt } from '../../src/ui/hud/Belt.jsx';
import { ObjectiveLine } from '../../src/ui/hud/Way.jsx';
import { NotificationStack } from '../../src/ui/hud/News.jsx';
import { ActPrompt } from '../../src/ui/hud/ActPrompt.jsx';
import { DeathScreen } from '../../src/ui/hud/Over.jsx';
import { TargetFrame } from '../../src/ui/TargetFrame.jsx';
import { BossHealthBar } from '../../src/ui/BossHealthBar.jsx';
import { HOTBAR_BLOCKS } from '../../src/world/Blocks';
import { EMBER_MAX } from '../../src/game/ember.js';
import { ownsTouch } from '../../src/input/touchOwnership.js';
import { ecs } from '../../src/ecs/world.js';
import * as THREE from 'three';
import { GameMethods } from '../../src/GameMethods.ts';
import { awake } from '../../src/powers/build.ts';
import { worldNow } from '../../src/game/worldClock.ts';
import { mobEntity } from '../../src/game/mobTypes.ts';
import { nametagFor } from '../../src/game/nametagData.ts';
import { mirror } from '../../src/player/mirror.ts';
import { greatNear } from '../../src/fight/greatFoes.ts';
import { me } from '../../src/net/players.ts';
import { setPadHeld } from '../../src/input/pad.ts';

const S = () => useGameStore.getState();
import { TOLD } from '../_support/told.ts';
import { STORY_STRINGS } from '../../src/night/storyWords.ts';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.ts';
mergeStrings(NIGHT_STRINGS); mergeStrings(STORY_STRINGS); // they come with the night's chunk
const set = (patch) => act(() => useGameStore.setState(patch));
beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); isTouchDevice.mockReturnValue(false); });
afterEach(() => { cleanup(); vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState(), true); });

describe('the layout for each screen', () => {
  it.each([
    [1280, 800, false, 'keys'], [390, 664, false, 'keys'], [1180, 820, true, 'tall'], [820, 1180, true, 'tall'], [1133, 744, true, 'tall'],
    [390, 844, true, 'phone'], [375, 667, true, 'phone'], [844, 390, true, 'short'], [932, 430, true, 'short'],
  ])('%i x %i, touch %s: %s', (w, h, touch, want) => expect(hudMode(w, h, touch)).toBe(want));
});

const FULL = { playerHealth: 100, maxHealth: 100, mana: 50, maxMana: 50 };
const number = (id) => { const n = screen.getByTestId(id).querySelector('.vital-num'); return n.style.opacity === '1' ? n.textContent : null; };

describe('the vitals', () => {
  it('a number stands beside a bar only when it is not full, or for a moment after it moved', () => {
    vi.useFakeTimers();
    set(FULL);
    render(<Vitals />);
    expect([number('stat-health'), number('stat-mana')], 'full bars at rest').toEqual([null, null]);
    set({ playerHealth: 73 });
    expect(number('stat-health')).toBe('73');
    expect(screen.getByTestId('stat-health').querySelector('[data-fill]').style.transform).toBe('scaleX(0.73)');
    set(FULL);
    expect(number('stat-health'), 'healed to the full: said once more').toBe('100');
    act(() => vi.advanceTimersByTime(3000));
    expect(number('stat-health')).toBeNull();
  });

  it('the fire stands as high as the ember meter, in the player\'s language', () => {
    set({ ember: 40, locale: 'zh-CN' });
    render(<Vitals />);
    const fire = screen.getByTestId('ember-bar');
    expect([fire.getAttribute('aria-label'), fire.getAttribute('aria-valuenow'), fire.dataset.full]).toEqual(['余烬', '40', 'false']);
    const lit = () => fire.querySelector('.fire-lit').style.clipPath;
    expect(lit()).toMatch(/^inset\(60%/);
    set({ ember: EMBER_MAX, questSpine: { index: 3 } });
    expect(fire.dataset.full).toBe('true');
    expect(lit(), 'a full fire is cut off at its tip').toMatch(/^inset\(-/);
    // The Heart it woke is awake for so long, and the fire that is empty by then says how much of that is left.
    set({ ember: 0, heartLeft: 0.25 });
    expect([lit().slice(0, 9), fire.dataset.full, fire.getAttribute('aria-valuenow')]).toEqual(['inset(75%', 'false', '25']);
    set({ heartLeft: null });
    expect(lit()).toMatch(/^inset\(100%/);
  });

  const keys = () => [...screen.getByTestId('powers').querySelectorAll('.power')].map((el) => [el.dataset.testid, el.textContent, el.dataset.lit]);
  const book = (b) => set({ runeBook: { ...useGameStore.getInitialState().runeBook, ...b } });
  it('each element in hand has a round with its key, dark while the mana is short for it, and the one last thrown is bright', () => {
    set({ mana: 100, ember: 30, activeSpell: 'iceball' });
    book({ open: ['fire', 'frost', 'storm'] });
    render(<Vitals />);
    expect(keys()).toEqual([['element-fire', '1', 'true'], ['element-frost', '2', 'true'], ['element-storm', '3', 'true']]);
    expect([...document.querySelectorAll('[data-inhand="true"]')].map((el) => el.dataset.testid)).toEqual(['element-frost']);
    set({ mana: 9 });
    expect(keys().map(([, , lit]) => lit)).toEqual(['false', 'true', 'false']);
    Object.assign(awake, { heart: 'blade', until: worldNow() + 15000 }); // an awakened Heart casts for nothing
    set({ mana: 8 });
    expect(keys().map(([, , lit]) => lit)).toEqual(['true', 'true', 'true']);
    awake.heart = null;
  });

  it('the flasks beat for somebody badly hurt who can drink one, and not for a beast, who cannot', () => {
    set({ ...FULL, playerHealth: 20, flasks: 2 });
    render(<Vitals />);
    expect(screen.getByTestId('flasks').dataset.low).toBe('true');
    set({ beastFormActive: true });
    expect(screen.getByTestId('flasks').dataset.low).toBe('false');
  });

  it('the full fire shows the key that wakes the Heart, and a rune to choose shows the key to its page', () => {
    set({ ember: EMBER_MAX, questSpine: { index: 3 } });
    book({ owed: ['spell', 'heavy'] });
    render(<Vitals />);
    expect(screen.getByTestId('awaken-key').textContent).toBe('R');
    const waiting = screen.getByTestId('rune-waiting');
    expect(waiting.textContent).toBe('K2');
    fireEvent.click(waiting);
    expect(useGameStore.getState().showPowers).toBe(true);
    set({ showPowers: false, ember: 60 });
    expect(screen.queryByTestId('awaken-key')).toBeNull();
  });

  it('a thumb screen has the elements on its own button, and keeps the rune to choose', () => {
    isTouchDevice.mockReturnValue(true);
    set({ ember: EMBER_MAX, questSpine: { index: 3 } });
    book({ open: ['fire', 'frost'], owed: ['spell'] });
    render(<Vitals />);
    expect(keys().map(([id]) => id)).toEqual(['rune-waiting']);
  });

  it('the earned powers take no room until one is given', () => {
    render(<Vitals />);
    expect(screen.queryByTestId('earned-power')).toBeNull();
    set({ powers: [{ id: 'dive', icon: 'mana', label: 'Dive' }] });
    expect(screen.getByTestId('earned-power').getAttribute('aria-label')).toBe('Dive');
  });
});

describe('the belt', () => {
  const belt = (blocks) => { set({ selectedBlock: 'grass', inventory: { ...useGameStore.getInitialState().inventory, blocks } }); return <Belt />; };
  const slot = (b) => document.querySelector(`[data-hotbar-block="${b}"]`);
  // Every placement spends a block, so a last one and none must not look alike.
  it('draws the count of every slot, 0 and 1 included, and dims only the empty ones', () => {
    render(belt({ grass: 5, dirt: 1, stone: 0, sand: 1200 }));
    expect(HOTBAR_BLOCKS.every(slot), 'SETUP: a slot is missing').toBe(true);
    const read = (b) => [slot(b).querySelector('[data-hotbar-count]').textContent, slot(b).dataset.empty];
    expect(['grass', 'dirt', 'stone', 'wood', 'sand'].map(read)).toEqual([['5', 'false'], ['1', 'false'], ['0', 'true'], ['0', 'true'], ['999+', 'false']]);
  });
  it('has a lit slot with its count for a block chosen in the bag, among nine as ever', () => {
    render(belt({ snow: 7 }));
    expect(slot('snow')).toBeNull();
    act(() => useGameStore.getState().setSelectedBlock('snow'));
    expect([slot('snow').querySelector('[data-hotbar-count]').textContent, slot('snow').className.includes('slot-lit'), document.querySelectorAll('[data-hotbar-block]').length]).toEqual(['7', true, 9]);
  });
  it.each([[0, '0%'], [75, '50%'], [400, '100%'], [-5, '0%'], [undefined, '0%']])('%s XP toward level 3 fills the thread to %s', (currentXP, width) => {
    set({ level: 2, currentXP });
    render(<Belt />);
    expect([screen.getByTestId('hotbar-xp').style.width, screen.getByTestId('hotbar-level').textContent]).toEqual([width, 'Lv 2']);
  });
  it('names the shape that is being built with, and says nothing of single blocks', () => {
    render(belt({}));
    expect(screen.queryByTestId('belt-shape')).toBeNull();
    set({ buildingMode: 'wall' });
    expect(screen.getByTestId('belt-shape').querySelector('svg')).not.toBeNull();
  });
  it('shows the spell in hand on a keyboard, and owns its taps on touch', () => {
    set({ activeSpell: 'iceball' });
    render(belt({}));
    expect(screen.getByTestId('spell-in-hand').dataset.spell).toBe('iceball');
    expect([!!ownsTouch(slot('dirt')), !!ownsTouch(document.body)]).toEqual([true, false]);
  });
});

describe('the objective line', () => {
  it('once the story is told says what is most worth going for, in the player\'s language, and never a count', () => {
    set({ ...TOLD, spineViews: {}, isDay: true, gameTime: 450, playerPosition: { x: 0, y: 50, z: 0 }, lordViews: { called: () => 'Duskshank' } });
    const said = (tale, untold = null) => { GameMethods.mission = { tale: () => tale, untold: () => untold }; const { container, unmount } = render(<ObjectiveLine />); const text = container.textContent; unmount(); return text; };
    try {
      expect(said({ x: 9, z: 9, of: 'healer', to: null })).toBe('Sister Wren\u2019s story leads out there. The compass shows the way');
      expect(said({ x: 0, z: 0, of: 'healer', to: 'healer' })).toBe('Tell Sister Wren what you found');
      expect(said(null, 'smith')).toBe('Tonight: Duskshank');
      set({ gameTime: 100 });
      expect(said(null, 'smith'), 'the morning is not about the night').toBe('Mara the Smith has a story to tell you');
      expect(said(null)).toBe('A shrine out there still lies dark. Light it');
      set({ locale: 'zh-CN' });
      expect(said(null)).toBe('远处还有一座神龛没亮，去点亮它');
      set({ missions: { giant: { done: true, owed: true } } });
      expect(said(null, 'smith'), 'the last piece first').toBe('回家，看巨环升起');
    } finally { GameMethods.mission = null; }
  });
});

describe('the fight', () => {
  const MOB = { id: 7, type: 'zombie', health: 5, maxHealth: 20, isAlly: false };
  it('names the one aimed at in the player\'s language over its health; a villager is a name alone; nothing with no target', () => {
    const { container } = render(<TargetFrame />);
    expect(container.textContent).toBe('');
    set({ targetEntity: MOB });
    expect(container.textContent).toBe('Husk');
    expect(container.querySelector('[data-fill]').style.transform).toBe('scaleX(0.25)');
    set({ locale: 'zh-CN' });
    expect(container.textContent).toBe('尸傀');
    const mara = { ...MOB, type: 'villager', role: 'smith', npcName: 'Mara the Smith' };
    set({ targetEntity: mara });
    expect(container.textContent).toBe('玛拉');
    set({ locale: 'en' });
    expect([container.textContent, container.querySelector('[data-fill]')]).toEqual(['Mara', null]);
  });
  it('a guardian is named by its own name, not its body\'s kind', () => {
    set({ targetEntity: { ...MOB, type: 'moss_brute', npcName: 'The Slabback', nameKey: 'mission.tower.card.keeper' } });
    expect(render(<TargetFrame />).container.textContent).toBe('The Slabback');
  });
  it('one of the great ones is named as any other till it has seen the player, and then by the bar at the top; asleep it is a rock', () => {
    const { x, y, z } = me(), foe = ecs.add(Object.assign(mobEntity('moss_brute', 1, { x: x + 3, y, z }, 0, 0), { great: 'tower' }));
    GameMethods.checkMobsInMeleeCone = () => [foe];
    const named = (more) => {
      Object.assign(foe, more);
      mirror({ mirroredAt: -1, soulbind: { cooldownUntil: 0 }, camera: new THREE.PerspectiveCamera() }, { state: { clock: { elapsedTime: 1 } }, verbNow: 0, at: { x, y, z } });
      const { queryByTestId, unmount } = render(<TargetFrame />), on = !!queryByTestId('target-frame');
      unmount();
      return [on, greatNear() === foe];
    };
    try {
      expect([named({ isAggro: false }), named({ isAggro: true }), named({ isAggro: false, missionSleeps: true })]).toEqual([[true, false], [false, true], [false, false]]);
    } finally { delete GameMethods.checkMobsInMeleeCone; ecs.remove(foe); }
  });
  it('a foe the snare would take wears the snare\'s jade, a boar struck weak too; one of rank, a mission\'s own, and whoever stands before a player who cannot bind yet never do', () => {
    const jade = (type, more, binds = 2) => {
      set({ binds });
      const foe = Object.assign(mobEntity(type, 1, { x: 0, y: 0, z: 0 }, 0, 0), more);
      foe.health = foe.maxHealth * (more.share ?? 0.2);
      GameMethods.checkMobsInMeleeCone = () => [foe];
      ecs.add(foe);
      mirror({ mirroredAt: -1, soulbind: { cooldownUntil: 0 }, camera: new THREE.PerspectiveCamera() }, { state: { clock: { elapsedTime: 1 } }, verbNow: 0, at: { x: 0, y: 0, z: 0 } });
      const { getByTestId, unmount } = render(<TargetFrame />), on = getByTestId('target-frame').dataset.ally;
      unmount();
      ecs.remove(foe);
      expect(nametagFor(foe, 3, '', binds > 0).color === '#3DFFB0', `${type}: its nametag says otherwise`).toBe(on === 'true');
      return on;
    };
    try {
      expect([jade('zombie', {}), jade('zombie', { share: 1 }), jade('zombie', { elite: 'ember' }), jade('moss_brute', { mission: 'bell' }), jade('pig', {}), jade('zombie', {}, 0)]).toEqual(['true', 'false', 'false', 'false', 'true', 'false']);
    } finally { delete GameMethods.checkMobsInMeleeCone; }
  });
  it('the dragon\'s line: its tier\'s name in the player\'s language, its life, and a cut at each phase', () => {
    const bar = (p) => <BossHealthBar bossActive bossMaxHealth={700} {...p} />;
    set({ bossHealth: 350 });
    const { rerender, container } = render(bar({}));
    expect(container.textContent).toBe('Shadow Dragon');
    expect(container.querySelector('[data-fill]').style.transform).toBe('scaleX(0.5)');
    expect([...container.querySelectorAll('.boss-notch:not(.great-notch)')].map((n) => n.style.left)).toEqual(['60%', '30%']);
    expect(container.querySelectorAll('.great-notch'), 'its ten plates').toHaveLength(9);
    set({ locale: 'zh-CN' });
    rerender(bar({ bossTier: 2 }));
    expect(container.textContent).toBe('复苏的暗影巨龙（第 2 次）');
  });
});

describe('the news', () => {
  it('holds the newest few, each in the player\'s language', () => {
    set({ locale: 'zh-CN' });
    render(<NotificationStack max={2} notifications={[{ id: 1, type: 'info', text: 'old' }, { id: 2, type: 'warn', key: 'notice.dusk' }, { id: 3, type: 'loot', text: 'new' }]} />);
    expect(screen.getAllByTestId('notification').map((n) => n.dataset.notificationId)).toEqual(['2', '3']);
    expect(screen.getAllByTestId('notification')[0].textContent).toMatch(/[一-鿿]/);
  });
});

describe('what Talk would do', () => {
  const at = (x, z) => ({ gameCamera: { position: { x, y: 60, z } }, playerPosition: { x, y: 60, z } });
  const CHEST = [{ id: 1, position: [502, 60, 500] }];
  it('a keyboard is told the key; away from everything there is no prompt', () => {
    set({ ...at(500, 500), treasureChestsList: CHEST, litShrines: [], hearthLit: true, hearthFlame: 1 });
    render(<ActPrompt />);
    expect(screen.getByTestId('act-prompt').textContent).toBe('GOpen the chest');
    cleanup();
    set({ treasureChestsList: [] });
    render(<ActPrompt />);
    expect(screen.queryByTestId('act-prompt')).toBeNull();
  });
  it('on touch the prompt is the button, and it does it', () => {
    isTouchDevice.mockReturnValue(true);
    const openNearbyChest = vi.fn(() => true);
    set({ ...at(500, 500), treasureChestsList: CHEST, hearthLit: true, hearthFlame: 1, openNearbyChest });
    render(<ActPrompt />);
    const button = screen.getByTestId('act-prompt');
    expect([button.tagName, !!ownsTouch(button)]).toEqual(['BUTTON', true]);
    fireEvent.click(button);
    expect(openNearbyChest).toHaveBeenCalledTimes(1);
    expect(button.querySelector('.pad')).toBeNull();
    act(() => setPadHeld('xbox')); // and with a controller held to the tablet it says which of its buttons does it
    expect(button.querySelector('.pad').dataset.pad).toBe('west');
    act(() => setPadHeld(null));
  });
  it('Talk stays while a villager is still speaking: a thumb has no other way to press it', () => {
    const smith = ecs.add({ isMob: true, type: 'villager', health: 20, role: 'smith', npcName: 'Mara', id: 'smith', position: { x: 501, y: 60, z: 500 } });
    try {
      set({ ...at(500, 500), treasureChestsList: [], hearthLit: true, hearthFlame: 1, spineCard: { mode: 'taken', index: 1, who: 'smith', at: 0 } });
      isTouchDevice.mockReturnValue(true);
      render(<ActPrompt />);
      expect(screen.getByTestId('act-prompt').dataset.act).toBe('talk');
    } finally { ecs.remove(smith); set({ spineCard: null }); }
  });
});

describe('the end of a run', () => {
  it('counts the nights that were seen through, not the one the player fell in', () => {
    const says = (patch) => { set({ level: 4, ...patch }); render(<DeathScreen onRespawn={() => {}} />); const said = screen.getByTestId('death-screen').textContent; cleanup(); return said; };
    expect(says({ nightCount: 1, isDay: false })).not.toMatch(/survived/);
    expect(says({ nightCount: 2, isDay: false })).toMatch(/1 night survived/);
    expect(says({ nightCount: 2, isDay: true })).toMatch(/2 nights survived/);
  });

  it('says so in the player\'s language, with one way back', () => {
    set({ locale: 'zh-CN', level: 4, nightCount: 3 });
    const back = vi.fn();
    render(<DeathScreen onRespawn={back} />);
    expect(screen.getByTestId('death-screen').textContent).not.toMatch(/[A-Za-z]{2,}/);
    expect(document.querySelectorAll('button')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('death-respawn'));
    expect(back).toHaveBeenCalledTimes(1);
    expect(S().level).toBe(4);
  });
});
