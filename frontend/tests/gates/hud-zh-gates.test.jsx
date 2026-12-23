// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';

/**
 * THE PLAY SCREEN READS IN CHINESE under zh-CN: each piece rendered from the real component against the real store and
 * dictionary, its whole text scanned for an English word. A word is two or more Latin letters in a row, or a letter written
 * onto a number (a unit: "69m"). Allowed: what a key prints (KEY_MAP's names) and the four Aspect names, which keep their
 * English in every locale. NOT SCANNED: an item and an achievement keep the names they were authored with, so their toasts
 * here carry a Chinese one in those places. No call site passes an English literal (notice-literal-gates.test.js).
 */
vi.mock('../../src/input/touchDevice', () => ({ isTouchUIMode: vi.fn(() => false), isTouchDevice: vi.fn(() => false) }));
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { ObjectiveLine } from '../../src/ui/hud/Way.jsx';
import { NotificationStack } from '../../src/ui/hud/News.jsx';
import { ActPrompt } from '../../src/ui/hud/ActPrompt.jsx';
import { DeathScreen } from '../../src/ui/hud/Over.jsx';
import { VictoryScreen } from '../../src/ui/panels/panelBundle.js';
import { Belt } from '../../src/ui/hud/Belt.jsx';
import { Compass } from '../../src/ui/Compass.jsx';
import { SimpleLevelUpEffect } from '../../src/SimpleExperienceSystem.jsx';
import { claimHudTick, emitHudTick } from '../../src/ui/hudTicker.js';
import { ControlsCard } from '../../src/ui/CombatInstructions.jsx';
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
  release = claimHudTick();
  useGameStore.setState({
    locale: 'zh-CN', gameCamera: { matrixWorld: new THREE.Matrix4(), position: { x: 40, y: 60, z: 40 } }, playerPosition: { x: 40, y: 60, z: 40 },
    reachedShrines: ['0_0'], hearthLit: true, hearthFlame: 1, treasureChestsList: [{ id: 1, position: [41, 60, 40] }],
  });
});
afterEach(() => {
  cleanup();
  if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
  release();
  useGameStore.setState({ locale: 'en', treasureChestsList: [] });
});

const tick = () => act(() => { emitHudTick(0); });
const HUNT = { id: 'zombie_slayer', mobType: 'zombie', title: 'Zombie Slayer', description: 'Defeat 10 Zombies', icon: 'zombie',
  progress: 3, target: 10, completed: false, claimed: false };
const HUD_STATE = { selectedBlock: null, inventory: { blocks: {} }, setSelectedBlock: () => {}, setShowSettings: () => {} };
const HUNT_DONE = { ...HUNT, progress: 10, completed: true };
const TOASTS = [
  { id: 1, type: 'warn', key: 'notice.dusk', vars: { how: '' } },
  { id: 2, type: 'danger', key: 'notice.siege.ferocious', vars: { n: 5 } },
  { id: 3, type: 'warn', key: 'notice.dawnReward', vars: { xp: 250, coins: 50, item: { key: 'loot.dawn.legendary' } } },
  { id: 4, type: 'danger', key: 'notice.bossDefeated', vars: { boss: { key: 'boss.dragonRisenN', vars: { roman: 'II', n: 2 } }, xp: 900 } },
  { id: 5, type: 'success', key: 'notice.element.frost', vars: { key: '2' } },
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
  take('objective line', render(<ObjectiveLine quests={[HUNT]} />).container);
  take('prompt', render(<ActPrompt />).container);
  take('hotbar level', render(<Belt gameState={HUD_STATE} level={4} xpProgress={30} />).getByTestId('hotbar-xp-row'));
  const compass = render(<Compass treasureChests={{ chests: [], openedChestIds: new Set() }} bossSystem={{ bossActive: false }} />);
  tick();
  take('compass', compass.getByTestId('hud-compass'));
  take('toasts', render(<NotificationStack notifications={TOASTS} />).getByTestId('notification-stack'));
  take('controls card', render(<ControlsCard />).getByTestId('controls-card'));
  take('level-up banner', render(<SimpleLevelUpEffect levelUpEffects={[{ id: 1, level: 5 }]} />).container);
  take('death', render(<DeathScreen onRespawn={() => {}} />).container);
  take('victory', render(<VictoryScreen onKeepExploring={() => {}} onNewWorld={() => {}} onPlayAgain={() => {}} />).container);
  return out;
}

describe('the play screen at rest under zh-CN', () => {
  it('every piece rendered, each with Chinese in it (the instrument sees text before it judges it)', () => {
    const pieces = renderAll();
    expect(pieces.map(([n]) => n), 'a piece went unrendered').toHaveLength(9);
    for (const [name, text] of pieces) expect(text, `${name} rendered no Chinese: "${text}"`).toMatch(HAN);
  });

  it('no English word in any of them', () => {
    const found = renderAll().map(([name, text]) => [name, englishWords(text)]).filter(([, w]) => w.length);
    expect(found, 'English on the zh-CN play screen').toEqual([]);
  });

  it('the scan finds an English word where there is one ', () => {
    act(() => useGameStore.setState({ locale: 'en' }));
    const found = new Map(renderAll().map(([name, text]) => [name, englishWords(text)]));
    expect(found.get('compass').join(' ')).toMatch(/\dm|N[EW]/);
    expect(found.get('objective line')).toContain('Defeat');
    expect(found.get('hotbar level')).toContain('Lv');
    expect(found.get('controls card')).toEqual(expect.arrayContaining(['Move', 'Attack']));
    expect(found.get('level-up banner')).toContain('Level');
  });
});
