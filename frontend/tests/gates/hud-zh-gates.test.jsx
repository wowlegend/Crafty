// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';

/**
 * THE PLAY SCREEN AT REST READS IN CHINESE under zh-CN: no English word in the strings the HUD lane owns. Each piece is
 * rendered from the real component against the real store and dictionary, driven by the real HUD ticker where it writes
 * through refs, and its whole text is scanned:
 *   the day-phase dial at dusk and at night; the objective line (its name and its distance); the IMBUE tell; the quest
 *   line with a hunt under way, on desktop and on touch, and the opened list; the hotbar's level; the compass strip (the
 *   eight points, HOME, the shrine, the Blight Heart); the toast stack carrying the dusk warning, a siege, a dawn with
 *   its loot, the dragon's defeat, an Aspect's unlock, and the quest, loot, reward and weather news, each built the way
 *   its call site builds it; a first session's controls card and the H hint it folds to;
 *   and the level-up banner at the screen's centre.
 * A word is two or more Latin letters in a row, or a letter written onto a number (a unit: "69m"). Allowed, and named
 * here: what a key prints (KEY_MAP's key names: R, Tab, Shift, WASD, ESC, F3, ...), digits, and the four Aspect names
 * (WILDHEART, VOIDHAND, SOULBIND, ELEMANCER), which keep their English in every locale as the controls do.
 * NOT SCANNED: a quest that is not a hunt keeps the words it was authored with (game/questText.js, the quest-text lane);
 * an NPC's name on the compass is the name on its tag; an item and an achievement keep the names they were authored
 * with in every language, so their toasts here carry a dawn loot name and a Chinese title in those places; the
 * combat log's plain-text entries. No call site passes an English literal (tests/gates/notice-literal-gates.test.js).
 */
vi.mock('../../src/input/touchDevice', () => ({ isTouchUIMode: vi.fn(() => false), isTouchDevice: vi.fn(() => false) }));
import { isTouchUIMode } from '../../src/input/touchDevice';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { DayPhaseDial, ObjectiveTracker, ImbueTell } from '../../src/HUD.jsx';
import { QuestTracker, NotificationStack } from '../../src/QuestSystem.jsx';
import { GameUI } from '../../src/ui/GameHud.jsx';
import { Compass } from '../../src/ui/Compass.jsx';
import { SimpleLevelUpEffect } from '../../src/SimpleExperienceSystem.jsx';
import { HALF_CYCLE_UNITS } from '../../src/game/dayNight.js';
import { claimHudTick, emitHudTick } from '../../src/ui/hudTicker.js';
import { exitCaptureMode } from '../../src/devtest/captureMode.js';
import { ControlsCard, ControlsHint } from '../../src/ui/CombatInstructions.jsx';
import { KEY_MAP } from '../../src/game/keyMap.js';
import { toNotification } from '../../src/ui/notifications.js';
import { questTitleVar } from '../../src/game/questText.js';
import { rewardParts } from '../../src/game/rewardNotice.js';

const KEY_NAMES = KEY_MAP.map((r) => r.key).filter((k) => /^[A-Za-z][A-Za-z0-9]+$/.test(k));
const PROPER = new RegExp(`\\b(WILDHEART|VOIDHAND|SOULBIND|ELEMANCER|${KEY_NAMES.join('|')})\\b`, 'g');
// Two or more Latin letters, or one written onto a number (a unit: "69m").
const englishWords = (text) => (text.replace(PROPER, '').match(/[A-Za-z]{2,}|\d[A-Za-z]\b/g) || []);
const HAN = /[一-鿿]/;

let release = null;
// jsdom lays nothing out, so every element is 0 px wide and the compass would place nothing; its strip is given its
// 280 px for the length of each case.
const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 280; } });
  exitCaptureMode();
  release = claimHudTick();
  useGameStore.setState({
    locale: 'zh-CN', gameCamera: { matrixWorld: new THREE.Matrix4() }, playerPosition: { x: 40, y: 60, z: 40 },
    reachedShrines: ['0_0'], imbueArmed: true, isDay: true, gameTime: HALF_CYCLE_UNITS * 0.95,
  });
});
afterEach(() => {
  cleanup();
  if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
  release();
  useGameStore.setState({ locale: 'en', imbueArmed: false });
});

const tick = () => act(() => { emitHudTick(0); });
const HUNT = { id: 'zombie_slayer', mobType: 'zombie', title: 'Zombie Slayer', description: 'Defeat 10 Zombies', icon: 'zombie',
  progress: 3, target: 10, completed: false, claimed: false };
const HUD_STATE = { selectedBlock: null, inventory: { blocks: {} }, setSelectedBlock: () => {}, setShowSettings: () => {} };
const HUNT_DONE = { ...HUNT, progress: 10, completed: true };
const TOASTS = [
  { id: 1, type: 'warn', key: 'notice.dusk' },
  { id: 2, type: 'danger', key: 'notice.siege.ferocious', vars: { n: 5 } },
  { id: 3, type: 'warn', key: 'notice.dawnReward', vars: { xp: 250, coins: 50, item: { key: 'loot.dawn.legendary' } } },
  { id: 4, type: 'danger', key: 'notice.bossDefeated', vars: { boss: { key: 'boss.dragonRisenN', vars: { roman: 'II', n: 2 } }, xp: 900 } },
  { id: 5, type: 'success', key: 'notice.aspect.roar', vars: { key: 'R' } },
  ...[
    ['notice.questComplete', 'quest', { vars: { title: questTitleVar(HUNT_DONE) }, each: true }],
    ['notice.achievementUnlocked', 'achievement', { vars: { title: '\u521d\u6218' }, each: true }],
    ['notice.questReward', 'reward', { vars: { parts: rewardParts(50, 20, [{ count: 2, item: { key: 'loot.dawn.rare' } }]) }, each: true }],
    ['notice.questRewardFor', 'reward', { vars: { titles: ['\u521d\u6218'], parts: rewardParts(50, 0) }, each: true }],
    ['notice.mobDropped', 'loot', { vars: { items: [{ key: 'loot.dawn.rare' }, { key: 'loot.dawn.epic' }] }, each: true }],
    ['notice.chestDropped', 'loot', { vars: { items: [{ key: 'loot.dawn.rare' }] }, each: true }],
    ['notice.looted', 'loot', { vars: { items: [{ key: 'loot.dawn.rare' }] }, each: true }],
    ['notice.lootedMany', 'loot', { vars: { n: 10 }, each: true }],
    ['notice.xp', 'loot', { vars: { n: 12 }, each: true }],
    ['notice.weather.snow', 'info'], ['notice.weather.dust', 'info'], ['notice.weather.rain', 'info'], ['notice.weather.clear', 'success'],
    ['notice.healed', 'reward', { vars: { who: '\u739b\u62c9' }, each: true }],
    ['notice.guideHint', 'quest', { vars: { who: '\u739b\u62c9' }, each: true }],
  ].map(([key, type, o], i) => ({ id: 6 + i, ...toNotification(key, type, o) })),
];

/** Every piece, rendered in zh-CN, as [name, its text]. */
function renderAll() {
  const out = [];
  // Text node by text node: textContent runs a keycap into its label ("RWILDHEART").
  const take = (name, node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const parts = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.nodeValue);
    out.push([name, parts.join(' ')]);
  };
  const dial = render(<DayPhaseDial />);
  take('dial at dusk', dial.getByTestId('day-phase-dial'));
  act(() => useGameStore.setState({ isDay: false, gameTime: HALF_CYCLE_UNITS * 1.5 }));
  dial.rerender(<DayPhaseDial />);
  take('dial at night', dial.getByTestId('day-phase-dial'));
  const obj = render(<ObjectiveTracker />);
  tick();
  take('objective line', obj.getByTestId('objective-tracker'));
  take('imbue tell', render(<ImbueTell />).container);
  for (const touch of [false, true]) {
    isTouchUIMode.mockReturnValue(touch);
    const q = render(<QuestTracker quests={[HUNT]} />);
    take(`quest line (${touch ? 'touch' : 'desktop'})`, q.getByTestId('quest-tracker'));
    act(() => { q.getByTestId('quest-tracker-line').click(); });
    take(`quest list (${touch ? 'touch' : 'desktop'})`, q.getByTestId('quest-tracker'));
    q.unmount();
  }
  isTouchUIMode.mockReturnValue(false);
  take('hotbar level', render(<GameUI gameState={HUD_STATE} level={4} xpProgress={30} />).getByTestId('hotbar-xp-row'));
  const compass = render(<Compass treasureChests={{ chests: [], openedChestIds: new Set() }} bossSystem={{ bossActive: false }} />);
  tick();
  take('compass', compass.getByTestId('compass-track'));
  take('toasts', render(<NotificationStack notifications={TOASTS} />).getByTestId('notification-stack'));
  take('controls card', render(<ControlsCard />).getByTestId('controls-card'));
  act(() => useGameStore.setState({ controlsSeen: false, controlsCardDone: true }));
  take('controls hint', render(<ControlsHint />).container.querySelector('[data-testid="controls-hint"]'));
  take('level-up banner', render(<SimpleLevelUpEffect levelUpEffects={[{ id: 1, level: 5 }]} />).container);
  return out;
}

describe('the play screen at rest under zh-CN', () => {
  it('every piece rendered, each with Chinese in it (the instrument sees text before it judges it)', () => {
    const pieces = renderAll();
    expect(pieces.map(([n]) => n), 'a piece went unrendered').toHaveLength(14);
    for (const [name, text] of pieces) expect(text, `${name} rendered no Chinese: "${text}"`).toMatch(HAN);
  });

  it('no English word in any of them', () => {
    const found = renderAll().map(([name, text]) => [name, englishWords(text)]).filter(([, w]) => w.length);
    expect(found, 'English on the zh-CN play screen').toEqual([]);
  });

  it('the scan finds an English word where there is one (the dial, the objective line, the level, the list, the controls)', () => {
    act(() => useGameStore.setState({ locale: 'en' }));
    const found = new Map(renderAll().map(([name, text]) => [name, englishWords(text)]));
    expect(found.get('dial at dusk')).toContain('DUSK');
    expect(found.get('objective line').join(' ')).toMatch(/\d*m\b|Shatter/);
    expect(found.get('hotbar level')).toContain('Lv');
    expect(found.get('quest list (desktop)')).toEqual(expect.arrayContaining(['Quests']));
    expect(found.get('controls card')).toEqual(expect.arrayContaining(['Move', 'Attack']));
    expect(found.get('controls hint')).toEqual(['Controls']);
    expect(found.get('level-up banner')).toContain('LEVEL');
  });
});
