// keyMap.ts: every key the game answers to, as the controls panel teaches them and the README's table lists them (scripts/ci/controls-table.mjs). A
// new key needs its row here, and nothing checks that it has one. A row with `power` is taught once the player owns what it is for
// (travel/powers.ts). `labelKey` is what the panel shows; `label` is the README's English.
import type { Line } from '../i18n/i18n.ts';

export type KeyGroup = 'Move' | 'Combat' | 'Aspects' | 'Panels';
export interface KeyRow {
  readonly key: string;
  readonly code?: string;
  readonly label: string;
  readonly labelKey: Line;
  /** The line where a controller does it, if it does it another way. */
  readonly group: KeyGroup;
  readonly power?: 'glider' | 'hook' | 'map';
  /** Not on the controls panel. */
  readonly panelHide?: boolean;
}
export const KEY_MAP: readonly KeyRow[] = [
  // --- Move (continuous intents, player/keys.ts) ---
  { key: 'WASD',  label: 'Move',                    labelKey: 'controls.move',   group: 'Move' },
  { key: 'Space', label: 'Jump',                    labelKey: 'controls.jump',   group: 'Move' },
  { key: 'Space, Space', label: 'In the air: open or fold the Ember Kite', labelKey: 'controls.glide', group: 'Move', power: 'glider' },
  { key: 'Q', code: 'KeyQ', label: 'Throw the Ember Hook (hold, then let go to swing)', labelKey: 'controls.hook', group: 'Move', power: 'hook' },
  { key: 'Shift', label: 'Dodge-roll (at a lunge: perfect)', labelKey: 'controls.dodge', group: 'Move' },
  // --- Combat ---
  { key: 'LMB',   label: 'Attack (hold: heavy) / mine', labelKey: 'controls.attack', group: 'Combat' },
  { key: 'RMB',   label: 'Cast; with a block in hand, place it; open what is before you',  labelKey: 'controls.use',    group: 'Combat' },
  { key: 'C',     code: 'KeyC', label: 'Take a block in hand, or put it back', labelKey: 'controls.forcePlace', group: 'Combat' },
  { key: 'E',     code: 'KeyE', label: 'Guard, held; raised just in time: parry', labelKey: 'controls.guard', group: 'Combat' },
  { key: 'Z',     code: 'KeyZ', label: 'Drink a flask, or a potion (any lit fire fills the flasks)', labelKey: 'controls.drink', group: 'Combat' },
  { key: 'V',     code: 'KeyV', label: 'Look from behind the hero, or through their eyes', labelKey: 'controls.view', group: 'Combat' },
  { key: 'T',     code: 'KeyT', label: 'Melee (hold: heavy)', labelKey: 'controls.melee', group: 'Combat' },
  { key: 'Wheel', label: 'Cycle block',             labelKey: 'controls.wheel',  group: 'Combat', panelHide: true },
  // --- Powers (powers/) ---
  { key: '1–4', label: 'Fire, frost, storm, void (hold: the great one)', labelKey: 'controls.elements', group: 'Aspects' },
  { key: 'F', code: 'KeyF', label: 'Throw the last element again', labelKey: 'controls.cast', group: 'Aspects' },
  { key: 'R', code: 'KeyR', label: 'With a full fire: wake the Heart', labelKey: 'controls.awaken', group: 'Aspects' },
  { key: 'X', code: 'KeyX', label: 'Bind a monster whose bar is green; with nobody there, the squad: let one go, fuse two', labelKey: 'controls.bind', group: 'Aspects' },
  // --- Panels: three where there were seven (the HUD lane, DECISIONS 2026-10-29 item 96) ---
  { key: 'Tab', code: 'Tab',    label: 'Character: gear and powers', labelKey: 'controls.character', group: 'Panels' },
  { key: 'K',   code: 'KeyK',   label: 'Powers: elements, runes, the Heart', labelKey: 'controls.powers', group: 'Panels' },
  { key: 'J',   code: 'KeyJ',   label: 'Journal: quests, achievements',           labelKey: 'controls.journal',   group: 'Panels' },
  { key: 'B',   code: 'KeyB',   label: 'Build',                            labelKey: 'controls.build',     group: 'Panels' },
  { key: 'U',   code: 'KeyU',   label: 'Put on what you have just won',    labelKey: 'controls.wear',      group: 'Panels' },
  { key: 'G',   code: 'KeyG',   label: 'Talk (Mara: the Forge) / open chest', labelKey: 'controls.talk',   group: 'Panels' },
  { key: 'M',   code: 'KeyM',   label: 'Treasure map',                     labelKey: 'controls.map',       group: 'Panels', power: 'map' },
  { key: 'H',   code: 'KeyH',   label: 'Controls',                         labelKey: 'controls.controls',  group: 'Panels' },
  { key: 'F3',  code: 'F3',     label: 'Show stats',                       labelKey: 'controls.stats',     group: 'Panels', panelHide: true },
  { key: 'ESC', code: 'Escape', label: 'Settings / pause',                 labelKey: 'controls.pause',     group: 'Panels' },
];

// Display order of the groups in the controls panel.
export const KEY_GROUPS: readonly KeyGroup[] = ['Move', 'Combat', 'Aspects', 'Panels'];
/** Each group's heading key, for the controls panel. */
export const KEY_GROUP_LABEL_KEYS: Readonly<Record<KeyGroup, Line>> = { Move: 'controls.group.move', Combat: 'controls.group.combat', Aspects: 'controls.group.aspects', Panels: 'controls.group.panels' };
