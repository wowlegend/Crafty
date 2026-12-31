// panelBundle.ts: the panels in one file of their own. Only lazyPanels.ts imports it, and only late: another import of any of these would bring it
// into the page's first download.
import { mergeStrings } from '../../night/nightStrings.js';
import { MENU_STRINGS } from '../../i18n/menuStrings.ts';
import { COUNTER_STRINGS } from '../../i18n/counterStrings.ts';
import '../primitives/moreGlyphs.ts';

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
export { LandMapPage } from '../map/LandMapPage.tsx';
export { SeaMapPanel } from '../SeaMapPanel.tsx';
export { DarkPage } from '../DarkPage.tsx';
export { HomeScreenPage, HomeScreenOffer } from '../HomeScreenPage.tsx';
export { PicturePage } from '../PicturePage.tsx';
export { InsideAppOffer } from '../InsideAppOffer.tsx';
