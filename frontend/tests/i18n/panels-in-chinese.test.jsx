// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { SoundProvider } from '../../src/SoundManager.jsx';
import { Inventory, MagicSystem, BuildingTools, SettingsPanel } from '../../src/ui/GamePanels.jsx';
import { SpellUpgradePanel } from '../../src/ui/SpellUpgradePanel.jsx';
import { ChestInventoryPanel } from '../../src/ui/ChestInventoryPanel.jsx';
import { TradingInterface } from '../../src/ui/TradingInterface.jsx';
import { AchievementsPanel } from '../../src/ui/AchievementsPanel.jsx';
import { QuestLog } from '../../src/ui/QuestLog.jsx';
import { DeathScreen, VictoryOverlay } from '../../src/GameSystems.jsx';
import { ForgePanel } from '../../src/ui/panels/ForgePanel.jsx';
import { QUEST_LIST, ACHIEVEMENTS, makeRepeatableQuest } from '../../src/QuestSystem.jsx';
import { loreFor, themedDescription } from '../../src/game/questLore.js';
import { ITEMS } from '../../src/data/items.js';
import { BLOCK_TYPES } from '../../src/world/Blocks.js';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.js';
import { SPINE_VIEWS } from '../../src/night/questSpineViews.jsx';
import { notificationText, toNotification } from '../../src/ui/notifications.js';
import { questTitleVar } from '../../src/game/questText.js';
import { rewardParts } from '../../src/game/rewardNotice.js';

mergeStrings(NIGHT_STRINGS); // the story's own words, as night/night.js merges them

// A PLAYER WHO CHOSE CHINESE ON THE TITLE READS NO ENGLISH IN A PANEL. The linter sees a word written into the markup
// (oxlint.config.ts COPY); a word that reaches the screen from a table or a message it does not, so each panel is mounted
// in Chinese and every word it shows or speaks is read. The bag and the chest hold one of everything, and the Journal
// lists every quest and every feat, so a new one with no Chinese name (i18n/zhNames.js) fails here. The Aspects keep their
// own names in every language.
const NAMES = /VOIDHAND|WILDHEART|SOULBIND|ELEMANCER|English|\b(Tab|Esc)\b/gi;
const EVERYTHING = Object.fromEntries([...Object.values(ITEMS).map((d) => d.name), ...Object.keys(BLOCK_TYPES)].map((k) => [k, 2]));
const QUESTS = [...QUEST_LIST, makeRepeatableQuest(0)].map((q) => ({ ...q, description: themedDescription(q), ...loreFor(q.id), progress: 0 }));
const NOOP = () => {};
const PANELS = {
  inventory: <Inventory onClose={NOOP} />,
  spells: <MagicSystem onClose={NOOP} />,
  talents: <SpellUpgradePanel onClose={NOOP} />,
  build: <BuildingTools onClose={NOOP} />,
  settings: <SettingsPanel onClose={NOOP} showStats={false} setShowStats={NOOP} onOpenWorldManager={NOOP} onOpenCredits={NOOP} />,
  chest: <ChestInventoryPanel coords="0_0_0" onClose={NOOP} />,
  trade: <TradingInterface villager={null} onClose={NOOP} />,
  forge: <ForgePanel villager={null} onClose={NOOP} />,
  quests: <QuestLog quests={QUESTS} onClose={NOOP} />,
  achievements: <AchievementsPanel achievements={ACHIEVEMENTS} unlockedAchievements={new Set()} stats={{ kills: 1 }} onClose={NOOP} />,
  death: <DeathScreen onRespawn={NOOP} />,
  victory: <VictoryOverlay onDismiss={NOOP} />,
};

const INITIAL = useGameStore.getInitialState();
beforeEach(() => useGameStore.setState({ ...INITIAL, locale: 'zh-CN', selectedBlock: 'grass',
  inventory: { blocks: EVERYTHING, tools: {}, magic: {} }, chests: new Map([['0_0_0', { inventory: EVERYTHING, name: 'Wooden Chest' }]]), coins: 500,
  equipment: { ...INITIAL.equipment, weapon: 'Giant Everfrost', relic: 'Lodestone' },
  questSpine: { index: 3, accepted: true, done: false }, spineViews: SPINE_VIEWS,
}, true));
afterEach(() => { cleanup(); useGameStore.setState(INITIAL, true); });

describe('a panel in Chinese', () => {
  it.each(Object.entries(PANELS))('%s', (_name, panel) => {
    const { container } = render(panel, { wrapper: SoundProvider });
    const words = [...container.querySelectorAll('*')].flatMap((el) => [
      ...[...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent),
      ...['aria-label', 'title', 'placeholder', 'alt'].map((a) => el.getAttribute(a) ?? ''),
    ]);
    expect(words.join('').length, 'SETUP: the panel shows no words at all').toBeGreaterThan(10);
    expect(words.filter((w) => /[A-Za-z]{3}/.test(w.replace(NAMES, '')))).toEqual([]);
  });

  it('and so do the toasts that name a thing: loot, a reward, a quest, a feat', () => {
    const said = [
      ['notice.looted', { items: ['Bone', 'Giant Everfrost', 'stone'] }],
      ['notice.questReward', { parts: rewardParts(10, 5, [{ item: 'Iron Sword', count: 1 }]) }],
      ['notice.questComplete', { title: questTitleVar(QUEST_LIST[1]) }],
      ['notice.achievementUnlocked', { title: { key: `feat.${ACHIEVEMENTS[0].id}.title`, or: ACHIEVEMENTS[0].title } }],
    ].map(([key, vars]) => notificationText(toNotification(key, 'info', { vars })));
    expect(said.filter((w) => /[A-Za-z]/.test(w))).toEqual([]);
    expect(said[0]).toBe('拾取：骨头、巨型永霜、石头');
  });
});
