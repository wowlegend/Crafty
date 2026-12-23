// panelGroups.js: the one menu and its tabs. Tab opens it on the gear, J on the quests, B on building and Esc on the
// settings; from any of them the strip along the top (ui/PanelTabs.jsx) and Q and E reach the rest. Each tab is a panel
// with a flag of its own, so every reader of those flags (the key gate, the pause-on-unlock, the resume overlay, the
// canvas pace: ui/panelState.js) keeps working.
import { PANEL_FLAGS } from './panelState.ts';

/** The tabs by the key that opens them, in strip order. `flag` is the panel flag a tab opens; `also`, the flags of the
 *  pages reached from inside it, under which it stays the lit tab. */
export const PANEL_GROUPS = Object.freeze({
  character: Object.freeze([
    { id: 'gear', flag: 'showInventory', icon: 'backpack', labelKey: 'panel.tab.gear' },
    { id: 'spells', flag: 'showMagic', icon: 'magic', labelKey: 'panel.tab.spells' },
    { id: 'talents', flag: 'showSpellUpgrades', icon: 'star', labelKey: 'panel.tab.talents' },
  ]),
  journal: Object.freeze([
    { id: 'quests', flag: 'showQuestLog', icon: 'scroll', labelKey: 'panel.tab.quests' },
    { id: 'feats', flag: 'showAchievements', icon: 'trophy', labelKey: 'panel.tab.feats' },
    { id: 'creatures', flag: 'showFieldGuide', icon: 'paw', labelKey: 'panel.tab.creatures' },
  ]),
  build: Object.freeze([{ id: 'build', flag: 'showBuildingTools', icon: 'hammer', labelKey: 'ui.build' }]),
  settings: Object.freeze([{ id: 'settings', flag: 'showSettings', icon: 'settings', labelKey: 'ui.settings', also: ['showControls', 'showWorldManager', 'showCredits'] }]),
});

/** Every tab, in strip order. */
export const MENU_TABS = Object.freeze(Object.values(PANEL_GROUPS).flat());

/**
 * The panels a key, a tab or Esc closes before it opens its own: every panel (ui/panelState.js PANEL_FLAGS). A narrower
 * list leaves a panel (the trade panel, a chest) open under the next one, and closing that one then has a panel still
 * drawn behind it.
 */
export const CLOSED_ON_SWITCH = PANEL_FLAGS;

const lit = (tabs, flags) => tabs.find((t) => flags && (flags[t.flag] || t.also?.some((f) => flags[f])));

/** PURE. The tab open in `flags` (the store's state, or any object with its panel flags), of `group` alone when one is
 *  named, else null. */
export function openTab(group, flags) {
  return lit(group ? PANEL_GROUPS[group] ?? [] : MENU_TABS, flags)?.id ?? null;
}

/**
 * PURE. The flag writes that leave exactly `openFlag` open ({ flag: boolean }, every flag in CLOSED_ON_SWITCH).
 * `openFlag` null closes them all.
 */
export function panelWrites(openFlag) {
  const out = {};
  for (const f of CLOSED_ON_SWITCH) out[f] = f === openFlag;
  return out;
}

/**
 * PURE. What the group's key does in `flags`: close the group when one of its tabs is open (null), else open its first
 * tab (that tab's flag).
 */
export function toggleGroupTarget(group, flags) {
  return openTab(group, flags) ? null : PANEL_GROUPS[group][0].flag;
}

/** PURE. The flag of the tab `dir` steps along the strip from the open one, round its ends; null with no tab open. */
export function stepTab(flags, dir) {
  const at = MENU_TABS.indexOf(lit(MENU_TABS, flags));
  return at < 0 ? null : MENU_TABS[(at + dir + MENU_TABS.length) % MENU_TABS.length].flag;
}

/**
 * Apply `writes` through each flag's setter, `local`'s first (a caller's own seam), else the store's. A villager's panels
 * (trade, the forge) and the chest panel, once written closed, let go of the villager or the chest they were opened on,
 * as their own close controls do (MenuSystem).
 */
export function applyPanelWrites(writes, store, local = {}) {
  for (const [flag, value] of Object.entries(writes)) {
    const setter = `set${flag[0].toUpperCase()}${flag.slice(1)}`;
    const fn = local[setter] || store?.[setter];
    if (typeof fn === 'function') fn(value);
  }
  if (writes.showTradingInterface === false && writes.showForge === false) store?.setSelectedVillager?.(null);
  if (writes.showChestInterface === false) store?.setActiveChestCoords?.(null);
}

/** Close every panel (Esc, and the way out of a group): the writes and their companions above. */
export function closeAllPanels(store, local) {
  applyPanelWrites(panelWrites(null), store, local);
}
