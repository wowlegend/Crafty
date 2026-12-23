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

// A PLAYER WHO CHOSE CHINESE ON THE TITLE READS NO ENGLISH IN A PANEL. The linter sees a word written into the markup
// (oxlint.config.ts COPY); a word that reaches the screen from a table or a message it does not, so each panel is mounted
// in Chinese and every word it shows or speaks is read. Items and blocks are still called by their English names
// (registry OPEN_ITEMS:OI-45), and so are the achievements (OI-71): the bag is empty here and those lists are too.
const NAMES = /VOIDHAND|WILDHEART|SOULBIND|ELEMANCER|Health Potion|Mana Potion|Grass Block|English|\b(Tab|Esc)\b/gi;
const NOOP = () => {};
const PANELS = {
  inventory: <Inventory onClose={NOOP} />,
  spells: <MagicSystem onClose={NOOP} />,
  talents: <SpellUpgradePanel onClose={NOOP} />,
  build: <BuildingTools onClose={NOOP} />,
  settings: <SettingsPanel onClose={NOOP} showStats={false} setShowStats={NOOP} onOpenWorldManager={NOOP} onOpenCredits={NOOP} />,
  chest: <ChestInventoryPanel coords="0_0_0" onClose={NOOP} />,
  trade: <TradingInterface villager={null} onClose={NOOP} />,
  quests: <QuestLog quests={[]} onClose={NOOP} />,
  achievements: <AchievementsPanel achievements={[]} unlockedAchievements={new Set()} stats={{ kills: 1 }} onClose={NOOP} />,
  death: <DeathScreen onRespawn={NOOP} />,
  victory: <VictoryOverlay onDismiss={NOOP} />,
};

const INITIAL = useGameStore.getInitialState();
beforeEach(() => useGameStore.setState({ ...INITIAL, locale: 'zh-CN', selectedBlock: 'grass', inventory: { blocks: {}, tools: {}, magic: {} }, chests: new Map() }, true));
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
});
