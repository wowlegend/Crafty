import { describe, it, expect, afterEach } from 'vitest';
import { t, setTouchStrings, loadTouchStrings } from '../../src/i18n/i18n.js';
import { STRINGS } from '../../src/i18n/strings.js';
import { TOUCH_STRINGS } from '../../src/i18n/touchStrings.js';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.js';
import { COOP_STRINGS } from '../../src/net/ui/coopStrings.js';
import { FISHING_STRINGS } from '../../src/fishing/strings.js';
import { CREATURE_STRINGS } from '../../src/i18n/creatureStrings.js';
import { MENU_STRINGS } from '../../src/i18n/menuStrings.js';
import { COUNTER_STRINGS } from '../../src/i18n/counterStrings.js';
import { POWER_STRINGS } from '../../src/i18n/powerStrings.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// ON A TOUCH DEVICE NO LINE NAMES A KEY THE TABLET LACKS (AUDIT:replica-1101:4-ui-21). A touch device loads
// i18n/touchStrings.js (App.jsx), and t() then reads each line that names a key, a mouse button or a hover from it: what a
// finger does (the power button, the Talk button) or, where the line was only keys, nothing. A desktop never loads it.
// Every table of words the game merges is swept here, so a new line that names a key fails until it has its touch line.
//
// BLIND SPOT: the strings are read through the real t() with the real table installed, not off a mounted panel on a
// real iPad; that App calls loadTouchStrings(isTouchDevice()) at import is held by review.
const TABLES = [NIGHT_STRINGS, COOP_STRINGS, FISHING_STRINGS, CREATURE_STRINGS, MENU_STRINGS, COUNTER_STRINGS, POWER_STRINGS,
  ...Object.values(import.meta.glob(['../../src/missions/strings.ts', '../../src/missions/*/words.ts', '../../src/ship/words.ts'], { eager: true })).flatMap(Object.values)];
for (const table of TABLES) if (table?.en && table['zh-CN']) mergeStrings(table);
/** A keyboard key, a mouse button or a hover, in either language. */
const KEYBOARD = /\b([Pp]ress|[Hh]over|([Rr]ight-|[Ll]eft-)?[Cc]lick|G|R|V|X|Z|B|J|Q|Tab|Esc|F3|Shift|RMB|LMB)\b|按\s*\{?[A-Za-z]|右键|左键|悬停|鼠标|\{key\}/;
/** Lines a finger never reads, or that name no key: why each is here. */
const NOT_FOR_TOUCH = {
  'ui.awake_hint': 'the click a desktop\'s browser wants before play; a finger is in play at once',
  'gear.hint': 'the bag shows a finger its own line, gear.hintTouch (ui/menu/GearPage.jsx)',
  ...Object.fromEntries(['voidhand', 'wildheart', 'soulbind', 'elemancer'].map((a) => [`aspect.${a}.how`, `Talents shows a finger aspect.${a}.touch`])),
  'chest.move': 'its press is any press',
  'ship.keys': 'the ship shows a finger its own line, ship.keys.touch',
  'controls.forcePlace': 'the list of keys is a desktop player\'s (ui/CombatInstructions.jsx)',
  'maps.chart.key': 'the map shows a finger its own line, maps.chart.tap',
  ...Object.fromEntries(['compass.maps.x', 'mission.maps.go.dig', 'mission.maps.card.captain.joined.text', 'maps.chart.whole'].map((k) => [k, 'its X is on the sand'])),
  'notice.keyHint': 'the key of a line that a touch device gets without one (game/ember.ts)',
};
const names = (locale) => Object.keys(STRINGS[locale]).filter((k) => !(k in NOT_FOR_TOUCH) && KEYBOARD.test(STRINGS[locale][k]));

afterEach(() => { useGameStore.setState({ locale: 'en' }); setTouchStrings(TOUCH_STRINGS); });

describe('touch copy names no key', () => {
  for (const locale of ['en', 'zh-CN']) {
    it(`${locale}: every line that names a key says what a finger does instead`, () => {
      useGameStore.setState({ locale });
      setTouchStrings(TOUCH_STRINGS);
      expect(names(locale).length).toBeGreaterThan(15);
      const leaked = names(locale).filter((k) => KEYBOARD.test(t(k, { key: 'R' })));
      expect(leaked.map((k) => `${k}: ${t(k, { key: 'R' })}`), 'give each a line in i18n/touchStrings.js').toEqual([]);
    });
  }
  it('each touch line replaces a line both tables have, and the two touch tables pair', () => {
    for (const loc of Object.keys(TOUCH_STRINGS)) {
      expect(Object.keys(TOUCH_STRINGS[loc]).filter((k) => !(k in STRINGS[loc])), `${loc}: a touch line with no base`).toEqual([]);
    }
    expect(Object.keys(TOUCH_STRINGS['zh-CN']).sort()).toEqual(Object.keys(TOUCH_STRINGS.en).sort());
  });
  it('the loader fetches the table on a touch device and nothing on a desktop', async () => {
    setTouchStrings(null);
    expect(loadTouchStrings(false)).toBeNull();
    expect(t('villager.greet.chests')).toBe(STRINGS.en['villager.greet.chests']);
    await loadTouchStrings(true);
    expect(t('villager.greet.chests')).toBe(TOUCH_STRINGS.en['villager.greet.chests']);
  });
});
