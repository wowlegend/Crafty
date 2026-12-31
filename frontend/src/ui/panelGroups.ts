// panelGroups.ts: the one menu and its tabs. Tab opens it on the gear, M on the map, J on the quests, B on building and Esc on the settings; from any of
// them the strip along the top (ui/PanelTabs.tsx) and Q and E reach the rest. Each tab is a panel with a flag of its own (ui/panelState.ts).
import type { Line } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { IconName } from './primitives/Icon.tsx';
import { PANEL_FLAGS, type PanelFlag } from './panelState.ts';

/** What a panel was opened on, a villager, a chest or a picture, which closing it lets go of. */
const OPENED_ON = { showTradingInterface: { selectedVillager: null }, showForge: { selectedVillager: null }, showChestInterface: { activeChestCoords: null }, showPicture: { picture: null } };
/** The panels a key or a press may open by the flag alone. The friends' page has a door of its own (store/panels.ts setShowFriends). */
type Page = Exclude<PanelFlag, keyof typeof OPENED_ON | 'showFriends'>;
interface Tab { readonly id: string; readonly flag: Page; readonly icon: IconName; readonly labelKey: Line; readonly also?: readonly Page[] }
/** The store's state, or any object with its panel flags. */
type Flags = { readonly [K in PanelFlag]?: unknown };

/** The tabs by the key that opens them, in strip order. `also` are the pages reached from inside one, under which it stays the lit tab. */
const PANEL_GROUPS = {
  character: [
    { id: 'gear', flag: 'showInventory', icon: 'backpack', labelKey: 'panel.tab.gear' },
    { id: 'powers', flag: 'showPowers', icon: 'magic', labelKey: 'panel.tab.powers' },
  ],
  map: [{ id: 'map', flag: 'showLandMap', icon: 'map', labelKey: 'panel.tab.map' }],
  journal: [
    { id: 'quests', flag: 'showQuestLog', icon: 'scroll', labelKey: 'panel.tab.quests' },
    { id: 'feats', flag: 'showAchievements', icon: 'trophy', labelKey: 'panel.tab.feats' },
    { id: 'creatures', flag: 'showFieldGuide', icon: 'paw', labelKey: 'panel.tab.creatures' },
  ],
  build: [{ id: 'build', flag: 'showBuildingTools', icon: 'hammer', labelKey: 'ui.build' }],
  settings: [{ id: 'settings', flag: 'showSettings', icon: 'settings', labelKey: 'ui.settings', also: ['showControls', 'showWorldManager', 'showCredits', 'showHomeScreen'] }],
} as const satisfies Record<string, readonly Tab[]>;
type PanelGroup = keyof typeof PANEL_GROUPS;
type TabId = (typeof PANEL_GROUPS)[PanelGroup][number]['id'];

/** Every tab, in strip order. */
export const MENU_TABS: readonly (Tab & { readonly id: TabId })[] = Object.values(PANEL_GROUPS).flat();

const lit = (tabs: typeof MENU_TABS, flags: Flags) => tabs.find((t) => flags[t.flag] || t.also?.some((f) => flags[f]));

/** The tab that is open, of `group` alone where one is named, or null. */
export const openTab = (group: PanelGroup | null, flags: Flags): TabId | null => lit(group ? PANEL_GROUPS[group] : MENU_TABS, flags)?.id ?? null;

/** What the group's key opens: its first tab, or nothing where one of its tabs is open, which it closes. */
export const toggleGroupTarget = (group: PanelGroup, flags: Flags): Page | null => (openTab(group, flags) ? null : PANEL_GROUPS[group][0].flag);

/** The tab `dir` steps along the strip from the open one, round its ends; null with none open. */
export function stepTab(flags: Flags, dir: 1 | -1): Page | null {
  const now = lit(MENU_TABS, flags), at = now ? MENU_TABS.indexOf(now) : -1;
  return at < 0 ? null : MENU_TABS[(at + dir + MENU_TABS.length) % MENU_TABS.length].flag;
}

/** Leave exactly `page` open, or no panel at all. */
export function openOnly(page: Page | null): void {
  const flags = Object.fromEntries(PANEL_FLAGS.map((f) => [f, f === page])) as Record<PanelFlag, boolean>;
  useGameStore.setState({ ...flags, selectedVillager: null, activeChestCoords: null, picture: null });
}

/** Close `flag` and touch no other. */
export const shutPanel = (flag: PanelFlag): void => useGameStore.setState({ [flag]: false, ...(flag in OPENED_ON ? OPENED_ON[flag as keyof typeof OPENED_ON] : null) });
