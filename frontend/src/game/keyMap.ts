// keyMap.ts: every key the game answers to, as the controls panel teaches them and the README's table lists them (scripts/ci/controls-table.mjs). A
// new key needs its row here, and nothing checks that it has one. `code` is the deed's name wherever the player lays it (input/bindings.ts), `each` the
// deeds of a row that stands for several. A row with `power` is taught once the player owns what it is for (travel/powers.ts). `labelKey` is what the
// panel shows; `label` is the README's English.
import type { Line } from '../i18n/i18n.ts';

export type KeyGroup = 'Move' | 'Combat' | 'Aspects' | 'Panels' | 'Friends';
export interface KeyRow {
  readonly key: string;
  readonly code?: string;
  readonly each?: readonly (readonly [code: string, Line])[];
  readonly label: string;
  readonly labelKey: Line;
  /** The line where a controller does it, if it does it another way. */
  readonly group: KeyGroup;
  readonly power?: 'glider' | 'hook';
  /** Not on the controls panel. */
  readonly panelHide?: boolean;
}
export const KEY_MAP: readonly KeyRow[] = [
  // --- Move (continuous intents, player/keys.ts) ---
  { key: 'WASD',  each: [['KeyW', 'keys.ahead'], ['KeyA', 'keys.left'], ['KeyS', 'keys.backward'], ['KeyD', 'keys.right']], label: 'Move', labelKey: 'controls.move', group: 'Move' },
  { key: 'Space', code: 'Space', label: 'Jump',                    labelKey: 'controls.jump',   group: 'Move' },
  { key: 'Space, Space', label: 'In the air: open or fold the Ember Kite', labelKey: 'controls.glide', group: 'Move', power: 'glider' },
  { key: 'Q', code: 'KeyQ', label: 'Throw the Ember Hook (hold, then let go to swing)', labelKey: 'controls.hook', group: 'Move', power: 'hook' },
  { key: 'Shift', code: 'ShiftLeft', label: 'Dodge-roll (at a lunge: perfect)', labelKey: 'controls.dodge', group: 'Move' },
  // --- Combat ---
  { key: 'LMB',   label: 'Attack (hold: heavy) / mine', labelKey: 'controls.attack', group: 'Combat' },
  { key: 'RMB',   label: 'Cast; with a block in hand, place it; open what is before you',  labelKey: 'controls.use',    group: 'Combat' },
  { key: 'C',     code: 'KeyC', label: 'Take a block in hand, or put it back', labelKey: 'controls.forcePlace', group: 'Combat' },
  { key: 'E',     code: 'KeyE', label: 'Guard, held; raised just in time: parry', labelKey: 'controls.guard', group: 'Combat' },
  { key: 'Z',     code: 'KeyZ', label: 'Drink a flask, or a potion (any lit fire fills the flasks)', labelKey: 'controls.drink', group: 'Combat' },
  { key: 'L',     code: 'KeyL', label: 'Keep your eyes on the great one you fight, or let go', labelKey: 'controls.watch', group: 'Combat' },
  { key: 'V',     code: 'KeyV', label: 'Look from behind the hero, or through their eyes', labelKey: 'controls.view', group: 'Combat' },
  { key: 'T',     code: 'KeyT', label: 'Melee (hold: heavy)', labelKey: 'controls.melee', group: 'Combat' },
  { key: 'Wheel', label: 'Cycle block',             labelKey: 'controls.wheel',  group: 'Combat', panelHide: true },
  // --- Powers (powers/) ---
  { key: '1–4', each: [['Digit1', 'element.fire'], ['Digit2', 'element.frost'], ['Digit3', 'element.storm'], ['Digit4', 'element.void']], label: 'Fire, frost, storm, void (hold: the great one)', labelKey: 'controls.elements', group: 'Aspects' },
  { key: 'F', code: 'KeyF', label: 'Throw the last element again', labelKey: 'controls.cast', group: 'Aspects' },
  { key: 'R', code: 'KeyR', label: 'With a full fire: wake the Heart', labelKey: 'controls.awaken', group: 'Aspects' },
  { key: 'X', code: 'KeyX', label: 'Bind a monster whose bar is green; with nobody there, the squad: let one go, fuse two', labelKey: 'controls.bind', group: 'Aspects' },
  // --- Panels: three where there were seven (the HUD lane, DECISIONS 2026-10-29 item 96) ---
  { key: 'Tab', code: 'Tab',    label: 'Character: gear and powers', labelKey: 'controls.character', group: 'Panels' },
  { key: 'K',   code: 'KeyK',   label: 'Powers: elements, runes, the Heart', labelKey: 'controls.powers', group: 'Panels' },
  { key: 'J',   code: 'KeyJ',   label: 'Journal: quests, achievements',           labelKey: 'controls.journal',   group: 'Panels' },
  { key: 'B',   code: 'KeyB',   label: 'Build',                            labelKey: 'controls.build',     group: 'Panels' },
  { key: 'U',   code: 'KeyU',   label: 'Put on what you have just won, or take a new creature along', labelKey: 'controls.wear', group: 'Panels' },
  { key: 'G',   code: 'KeyG',   label: 'Talk (Mara: the Forge) / open chest', labelKey: 'controls.talk',   group: 'Panels' },
  { key: 'M',   code: 'KeyM',   label: 'Map of the land',                  labelKey: 'controls.map',       group: 'Panels' },
  { key: 'I',   code: 'KeyI',   label: 'Take a picture',                   labelKey: 'controls.picture',   group: 'Panels' },
  { key: 'H',   code: 'KeyH',   label: 'Controls',                         labelKey: 'controls.controls',  group: 'Panels' },
  { key: 'F3',  code: 'F3',     label: 'Show stats',                       labelKey: 'controls.stats',     group: 'Panels', panelHide: true },
  { key: 'ESC', code: 'Escape', label: 'Settings / pause',                 labelKey: 'controls.pause',     group: 'Panels' },
  // --- With friends (net/ui/CoopLayer.tsx) ---
  { key: 'Y',   code: 'KeyY',   label: 'Say something, or ask for a friendly battle', labelKey: 'controls.greet', group: 'Friends' },
  { key: 'N',   code: 'KeyN',   label: 'Point at something',               labelKey: 'controls.point',     group: 'Friends' },
  { key: 'O',   code: 'KeyO',   label: 'Yes, to a friend who asks',        labelKey: 'controls.yes',       group: 'Friends' },
  { key: '\u2190 \u2191 \u2193 \u2192', label: 'Somebody beside you plays one of your creatures (Enter: strike, /: its skill, right Shift: leap, comma: the next one)', labelKey: 'controls.second', group: 'Friends' },
  { key: 'P',   code: 'KeyP',   label: 'No, to a friend who asks',         labelKey: 'controls.no',        group: 'Friends' },
];
/** What of a row the player may lay on another key. Esc is the browser's, and F3 has its switch in Settings. */
export const laysOn = (r: KeyRow): readonly (readonly [code: string, Line])[] => r.each ?? (r.code && r.code !== 'Escape' && r.code !== 'F3' ? [[r.code, r.labelKey]] : []);

// Display order of the groups in the controls panel.
export const KEY_GROUPS: readonly KeyGroup[] = ['Move', 'Combat', 'Aspects', 'Panels', 'Friends'];
/** Each group's heading key, for the controls panel. */
export const KEY_GROUP_LABEL_KEYS: Readonly<Record<KeyGroup, Line>> = { Move: 'controls.group.move', Combat: 'controls.group.combat', Aspects: 'controls.group.aspects', Panels: 'controls.group.panels', Friends: 'controls.group.friends' };
