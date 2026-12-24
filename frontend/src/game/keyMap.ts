// keyMap.ts: every key the game has, as the controls panel teaches them (through t(), by `labelKey`). `code` is there for what a keydown handles; walking
// and the mouse have none. A row with a `power` is taught once the player owns what it is for (travel/powers.ts).
import type { Line } from '../i18n/i18n.ts';

export type KeyGroup = 'Move' | 'Combat' | 'Aspects' | 'Panels';
export interface KeyRow {
  readonly key: string;
  readonly code?: string;
  readonly labelKey: Line;
  readonly group: KeyGroup;
  readonly power?: 'glider' | 'hook' | 'map';
  /** Not on the controls panel. */
  readonly panelHide?: boolean;
}
export const KEY_MAP: readonly KeyRow[] = [
  // --- Move ---
  { key: 'WASD', labelKey: 'controls.move',   group: 'Move' },
  { key: 'Space', labelKey: 'controls.jump',   group: 'Move' },
  { key: 'Space, Space', labelKey: 'controls.glide', group: 'Move', power: 'glider' },
  { key: 'Q', code: 'KeyQ', labelKey: 'controls.hook', group: 'Move', power: 'hook' },
  { key: 'Shift', labelKey: 'controls.dodge', group: 'Move' },
  // --- Combat ---
  { key: 'LMB', labelKey: 'controls.attack', group: 'Combat' },
  { key: 'RMB', labelKey: 'controls.use',    group: 'Combat' },
  { key: 'C',     code: 'KeyC', labelKey: 'controls.forcePlace', group: 'Combat' },
  { key: 'E',     code: 'KeyE', labelKey: 'controls.guard', group: 'Combat' },
  { key: 'V',     code: 'KeyV', labelKey: 'controls.view', group: 'Combat' },
  { key: 'T',     code: 'KeyT', labelKey: 'controls.melee', group: 'Combat' },
  { key: 'Wheel', labelKey: 'controls.wheel',  group: 'Combat', panelHide: true },
  // --- Powers ---
  { key: '1–4', labelKey: 'controls.elements', group: 'Aspects' },
  { key: 'F', code: 'KeyF', labelKey: 'controls.cast', group: 'Aspects' },
  { key: 'R', code: 'KeyR', labelKey: 'controls.awaken', group: 'Aspects' },
  { key: 'X', code: 'KeyX', labelKey: 'controls.bind', group: 'Aspects' },
  // --- Panels ---
  { key: 'Tab', code: 'Tab', labelKey: 'controls.character', group: 'Panels' },
  { key: 'K',   code: 'KeyK', labelKey: 'controls.powers', group: 'Panels' },
  { key: 'J',   code: 'KeyJ', labelKey: 'controls.journal',   group: 'Panels' },
  { key: 'B',   code: 'KeyB', labelKey: 'controls.build',     group: 'Panels' },
  { key: 'G',   code: 'KeyG', labelKey: 'controls.talk',   group: 'Panels' },
  { key: 'M',   code: 'KeyM', labelKey: 'controls.map',       group: 'Panels', power: 'map' },
  { key: 'H',   code: 'KeyH', labelKey: 'controls.controls',  group: 'Panels' },
  { key: 'F3',  code: 'F3', labelKey: 'controls.stats',     group: 'Panels', panelHide: true },
  { key: 'ESC', code: 'Escape', labelKey: 'controls.pause',     group: 'Panels' },
];

// Display order of the groups in the controls panel.
export const KEY_GROUPS: readonly KeyGroup[] = ['Move', 'Combat', 'Aspects', 'Panels'];
/** Each group's heading key, for the controls panel. */
export const KEY_GROUP_LABEL_KEYS: Readonly<Record<KeyGroup, Line>> = { Move: 'controls.group.move', Combat: 'controls.group.combat', Aspects: 'controls.group.aspects', Panels: 'controls.group.panels' };
