// panelBundle.js — the on-demand panels, bundled as ONE lazy chunk (plan 2026-09-23-crafty-lazy-panels).
//
// Only ui/panels/lazyPanels.js imports this file, and only through import(): that is what keeps every panel below
// — and whatever only they use — out of the boot bundle. A second static importer of any of these modules would
// pull it back in (tests/gates/lazy-panels-gates.test.js checks the built bundle for exactly that).
import { mergeStrings } from '../../night/nightStrings.js';
import { MENU_STRINGS } from '../../i18n/menuStrings.ts';
import { COUNTER_STRINGS } from '../../i18n/counterStrings.ts';

mergeStrings(MENU_STRINGS);
mergeStrings(COUNTER_STRINGS);

export { Inventory } from '../menu/GearPage.tsx';
export { BuildingTools } from '../menu/BuildPage.tsx';
export { SettingsPanel } from '../menu/SettingsPage.tsx';
export { ForgePanel } from './ForgePanel.tsx';
export { PowersPanel } from '../powers/PowersPanel.tsx';
export { CreditsScreen } from '../CreditsScreen.tsx';
export { WorldManager } from '../menu/WorldManager.jsx';
export { TradingInterface } from '../TradingInterface.tsx';
export { QuestLog } from '../QuestLog.tsx';
export { ChestInventoryPanel } from '../ChestInventoryPanel.tsx';
export { BossHealthBar } from '../BossHealthBar.tsx';
export { FrameStats } from '../../render/FrameStats.jsx';
export { AchievementsPanel } from '../AchievementsPanel.tsx';
export { ControlsPanel } from '../ControlsPanel.tsx';
export { CratePanel } from '../crates/CratePanel.tsx';
export { FieldGuidePanel } from '../FieldGuidePanel.tsx';
export { PupNamePanel } from '../PupNamePanel.tsx';
export { SeaMapPanel } from '../SeaMapPanel.tsx';
export { HomeScreenPage, HomeScreenOffer } from '../HomeScreenPage.tsx';
export { PicturePage } from '../PicturePage.tsx';
export { InsideAppOffer } from '../InsideAppOffer.tsx';
