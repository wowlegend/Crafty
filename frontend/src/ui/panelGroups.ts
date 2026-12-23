// panelGroups.js: the one menu and its tabs. Tab opens it on the gear, J on the quests, B on building and Esc on the
// settings; from any of them the strip along the top (ui/PanelTabs.jsx) and Q and E reach the rest. Each tab is a panel
// with a flag of its own, so every reader of those flags (the key gate, the pause-on-unlock, the resume overlay, the
// canvas pace: ui/panelState.js) keeps working.
import type { Line } from '../i18n/i18n.ts';
import type { GameState } from '../store/gameState.ts';
import type { IconName } from './primitives/Icon.tsx';
import { PANEL_FLAGS, type PanelFlag } from './panelState.ts';

interface Tab { readonly id: string; readonly flag: PanelFlag; readonly icon: IconName; readonly labelKey: Line; readonly also?: readonly PanelFlag[] }
/** The store's state, or any object with its panel flags. */
type Flags = { readonly [K in PanelFlag]?: unknown } | null | undefined;
type Writes = { [K in PanelFlag]?: boolean };
type Setters = { [K in `set${Capitalize<PanelFlag>}`]?: ((open: boolean) => void) | undefined };
type Owner = (Setters & Partial<Pick<GameState, 'setSelectedVillager' | 'setActiveChestCoords'>>) | null | undefined;

/** The tabs by the key that opens them, in strip order. `flag` is the panel flag a tab opens; `also`, the flags of the
 *  pages reached from inside it, under which it stays the lit tab. */
export const PANEL_GROUPS = {
  character: [
    { id: 'gear', flag: 'showInventory', icon: 'backpack', labelKey: 'panel.tab.gear' },
    { id: 'spells', flag: 'showMagic', icon: 'magic', labelKey: 'panel.tab.spells' },
    { id: 'talents', flag: 'showSpellUpgrades', icon: 'star', labelKey: 'panel.tab.talents' },
  ],
  journal: [
    { id: 'quests', flag: 'showQuestLog', icon: 'scroll', labelKey: 'panel.tab.quests' },
    { id: 'feats', flag: 'showAchievements', icon: 'trophy', labelKey: 'panel.tab.feats' },
    { id: 'creatures', flag: 'showFieldGuide', icon: 'paw', labelKey: 'panel.tab.creatures' },
  ],
  build: [{ id: 'build', flag: 'showBuildingTools', icon: 'hammer', labelKey: 'ui.build' }],
  settings: [{ id: 'settings', flag: 'showSettings', icon: 'settings', labelKey: 'ui.settings', also: ['showControls', 'showWorldManager', 'showCredits'] }],
} as const satisfies Record<string, readonly Tab[]>;
export type PanelGroup = keyof typeof PANEL_GROUPS;
export type TabId = (typeof PANEL_GROUPS)[PanelGroup][number]['id'];

/** Every tab, in strip order. */
export const MENU_TABS: readonly (Tab & { readonly id: TabId })[] = Object.values(PANEL_GROUPS).flat();

/**
 * The panels a key, a tab or Esc closes before it opens its own: every panel (ui/panelState.js PANEL_FLAGS). A narrower
 * list leaves a panel (the trade panel, a chest) open under the next one, and closing that one then has a panel still
 * drawn behind it.
 */
export const CLOSED_ON_SWITCH = PANEL_FLAGS;

const lit = (tabs: typeof MENU_TABS, flags: Flags) => tabs.find((t) => flags && (flags[t.flag] || t.also?.some((f) => flags[f])));

/** PURE. The tab open in `flags` (the store's state, or any object with its panel flags), of `group` alone when one is
 *  named, else null. */
export function openTab(group: PanelGroup | null, flags: Flags): TabId | null {
  return lit(group ? PANEL_GROUPS[group] ?? [] : MENU_TABS, flags)?.id ?? null;
}

/**
 * PURE. The flag writes that leave exactly `openFlag` open ({ flag: boolean }, every flag in CLOSED_ON_SWITCH).
 * `openFlag` null closes them all.
 */
export function panelWrites(openFlag: PanelFlag | null): Writes {
  const out: Writes = {};
  for (const f of CLOSED_ON_SWITCH) out[f] = f === openFlag;
  return out;
}

/**
 * PURE. What the group's key does in `flags`: close the group when one of its tabs is open (null), else open its first
 * tab (that tab's flag).
 */
export function toggleGroupTarget(group: PanelGroup, flags: Flags): PanelFlag | null {
  return openTab(group, flags) ? null : PANEL_GROUPS[group][0].flag;
}

/** PURE. The flag of the tab `dir` steps along the strip from the open one, round its ends; null with no tab open. */
export function stepTab(flags: Flags, dir: 1 | -1): PanelFlag | null {
  const now = lit(MENU_TABS, flags), at = now ? MENU_TABS.indexOf(now) : -1;
  return at < 0 ? null : MENU_TABS[(at + dir + MENU_TABS.length) % MENU_TABS.length].flag;
}

/**
 * Apply `writes` through each flag's setter, `local`'s first (a caller's own seam), else the store's. A villager's panels
 * (trade, the forge) and the chest panel, once written closed, let go of the villager or the chest they were opened on,
 * as their own close controls do (MenuSystem).
 */
export function applyPanelWrites(writes: Writes, store: Owner, local: Setters = {}): void {
  for (const [flag, value] of Object.entries(writes) as [PanelFlag, boolean][]) {
    const setter = `set${flag[0].toUpperCase()}${flag.slice(1)}` as keyof Setters;
    const fn = local[setter] || store?.[setter];
    if (typeof fn === 'function') fn(value);
  }
  if (writes.showTradingInterface === false && writes.showForge === false) store?.setSelectedVillager?.(null);
  if (writes.showChestInterface === false) store?.setActiveChestCoords?.(null);
}

/** Close every panel (Esc, and the way out of a group): the writes and their companions above. */
export function closeAllPanels(store: Owner, local?: Setters): void {
  applyPanelWrites(panelWrites(null), store, local);
}
