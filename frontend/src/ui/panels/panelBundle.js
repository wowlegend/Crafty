// panelBundle.js — the on-demand panels, bundled as ONE lazy chunk (plan 2026-09-23-crafty-lazy-panels).
//
// Only ui/panels/lazyPanels.js imports this file, and only through import(): that is what keeps every panel below
// — and whatever only they use — out of the boot bundle. A second static importer of any of these modules would
// pull it back in (tests/gates/lazy-panels-gates.test.js checks the built bundle for exactly that).
import { mergeStrings } from '../../night/nightStrings.js';
import { MENU_STRINGS } from '../../i18n/menuStrings.js';
import { COUNTER_STRINGS } from '../../i18n/counterStrings.js';

mergeStrings(MENU_STRINGS);
mergeStrings(COUNTER_STRINGS);

export { Inventory } from '../menu/GearPage.jsx';
export { BuildingTools } from '../menu/BuildPage.jsx';
export { SettingsPanel } from '../menu/SettingsPage.jsx';
export { MagicSystem } from '../menu/SpellsPage.jsx';
export { ForgePanel } from './ForgePanel';
export { SpellUpgradePanel } from '../SpellUpgradePanel';
export { CreditsScreen } from '../CreditsScreen';
export { WorldManager } from '../../WorldManager';
export { TradingInterface } from '../TradingInterface';
export { QuestLog } from '../QuestLog';
export { ChestInventoryPanel } from '../ChestInventoryPanel';
export { BossHealthBar } from '../BossHealthBar';
export { FrameStats } from '../../render/FrameStats.jsx';
export { AchievementsPanel } from '../AchievementsPanel.jsx';
export { ControlsPanel } from '../ControlsPanel.jsx';
export { CratePanel } from '../crates/CratePanel.jsx';
export { FieldGuidePanel } from '../FieldGuidePanel.jsx';
export { VictoryScreen } from '../VictoryScreen.jsx';
export { PupNamePanel } from '../PupNamePanel.tsx';
export { SeaMapPanel } from '../SeaMapPanel.tsx';
