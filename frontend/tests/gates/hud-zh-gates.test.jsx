// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';

// Nothing on the play screen is in English for who plays in Chinese: each piece is drawn, and its text searched for a word, or for a letter
// written onto a number (a unit: "69m"). What a key prints stays as it is.
vi.mock('../../src/input/touchDevice', () => ({ isTouchDevice: vi.fn(() => false) }));
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { ObjectiveLine } from '../../src/ui/hud/Way.jsx';
import { NotificationStack } from '../../src/ui/hud/News.jsx';
import { ActPrompt } from '../../src/ui/hud/ActPrompt.jsx';
import { DeathScreen } from '../../src/ui/hud/Over.jsx';
import { Belt } from '../../src/ui/hud/Belt.jsx';
import { Compass } from '../../src/ui/Compass.jsx';
import { SimpleLevelUpEffect } from '../../src/systems/SimpleExperienceSystem.jsx';
import { claimHudTick, emitHudTick } from '../../src/ui/hudTicker.js';
import { ControlsCard } from '../../src/ui/CombatInstructions.jsx';
import { KEY_MAP } from '../../src/game/keyMap.js';
import { toNotification } from '../../src/ui/notifications.js';
import { questTitleVar } from '../../src/game/questText.js';
import { TOLD } from '../_support/told.ts';
import { STORY_STRINGS } from '../../src/night/storyWords.ts';
import { mergeStrings } from '../../src/night/nightStrings.ts';
import { rewardParts } from '../../src/game/rewardNotice.js';

const KEY_NAMES = KEY_MAP.map((r) => r.key).filter((k) => /^[A-Za-z][A-Za-z0-9]+$/.test(k));
const PROPER = new RegExp(`\\b(${KEY_NAMES.join('|')})\\b`, 'g');
const englishWords = (text) => (text.replace(PROPER, '').match(/[A-Za-z]{2,}|\d[A-Za-z]\b/g) || []);
const HAN = /[一-鿿]/;

mergeStrings(STORY_STRINGS); // they come with the night's chunk
let release = null;
// jsdom lays nothing out, so every element is 0 px wide and the compass would place nothing; its strip is given its
// 280 px for the length of each case.
const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 280; } });
  release = claimHudTick();
  useGameStore.setState({
    locale: 'zh-CN', gameCamera: { matrixWorld: new THREE.Matrix4(), position: { x: 40, y: 60, z: 40 } }, playerPosition: { x: 40, y: 60, z: 40 },
    ...TOLD, spineViews: {}, reachedShrines: ['0_0'], hearthFlame: 1, treasureChestsList: [{ id: 1, position: [41, 60, 40] }],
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
    ['notice.guideHint', 'quest', { vars: { who: '\u739b\u62c9', line: { key: 'notice.tip.goal' } }, each: true }],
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
  take('objective line', render(<ObjectiveLine />).container);
  take('prompt', render(<ActPrompt />).container);
  take('hotbar level', render(<Belt />).getByTestId('hotbar-xp-row'));
  const compass = render(<Compass treasureChests={{ chests: [], openedChestIds: new Set() }} bossSystem={{ bossActive: false }} />);
  tick();
  take('compass', compass.getByTestId('hud-compass'));
  take('toasts', render(<NotificationStack notifications={TOASTS} />).getByTestId('notification-stack'));
  take('controls card', render(<ControlsCard />).getByTestId('controls-card'));
  take('level-up banner', render(<SimpleLevelUpEffect levelUpEffects={[{ id: 1, level: 5 }]} />).container);
  take('death', render(<DeathScreen onRespawn={() => {}} />).container);
  return out;
}

it('no English word on the play screen in Chinese, and Chinese in every piece of it', () => {
  const pieces = renderAll();
  expect(pieces.filter(([, text]) => !HAN.test(text) || englishWords(text).length)).toEqual([]);
  expect(pieces).toHaveLength(8);
  cleanup();
  act(() => useGameStore.setState({ locale: 'en' }));
  expect(renderAll().filter(([, text]) => !englishWords(text).length).map(([name]) => name), 'the search finds English where there is some').toEqual([]);
});
