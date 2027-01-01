import { describe, it, expect, afterEach } from 'vitest';
import { t, setTouchStrings, loadTouchStrings } from '../../src/i18n/i18n.js';
import { STRINGS } from '../_support/everyWord.js';
import { TOUCH_STRINGS } from '../../src/i18n/touchStrings.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// No line that a finger's player reads names a key, a mouse button or a hover: a touch device loads i18n/touchStrings.ts, which says what a finger does
// instead. Every table of words is looked through, so a new line that names a key fails until it has its own there. That App asks for that table on a
// touch device is tests/ui/what-app-starts.test.jsx's.
/** A keyboard key, a mouse button or a hover, in either language. */
const KEYBOARD = /\b([Pp]ress|[Hh]over|([Rr]ight-|[Ll]eft-)?[Cc]lick|G|R|V|X|Z|B|J|Q|Tab|Esc|F3|Shift|RMB|LMB)\b|按\s*\{?[A-Za-z]|右键|左键|悬停|鼠标|\{key\}/;
/** Lines a finger never reads, or that name no key: why each is here. */
const NOT_FOR_TOUCH = {
  'ui.awake_hint': 'the click a desktop\'s browser wants before play; a finger is in play at once',
  ...Object.fromEntries(['second.keys', 'second.how', 'controls.second'].map((k) => [k, 'the arrow keys of whoever sits beside a keyboard (input/secondHands.ts); a tablet is not shown them'])),
  'chest.move': 'its press is any press',
  'stones.how.mouse': 'a stone tells a finger nothing of how a heavy blow is struck (ui/powers/StoneWords.tsx)',
  'waking.heart.key': 'the stone\'s words show a finger their own line, stones.full (ui/powers/StoneWords.tsx)',
  'speed.copyBy.hand': 'its press is a finger\'s',
  'set.invert.mouse': 'names the mouse whose switch it is, which only a device with one shows (ui/menu/SettingsPage.tsx)',
  'ship.keys': 'the ship shows a finger its own line, ship.keys.touch',
  'ship.gun': 'the ship shows a finger its own line, ship.gun.touch',
  'ship.sky': 'the ship shows a finger its own line, ship.sky.touch',
  'coop.came.keys': 'the word of who has come shows a finger its own line, coop.came.touch',
  'controls.forcePlace': 'the list of keys is a desktop player\'s (ui/CombatInstructions.tsx)',
  'maps.chart.key': 'the map shows a finger its own line, maps.chart.tap',
  ...Object.fromEntries(['keys.press', 'keys.shut', 'keys.now', 'keys.swapped', 'keys.change'].map((k) => [k, 'a key is changed on a keyboard\'s own list (ui/ControlsPanel.tsx)'])),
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
  it('the loader fetches the table on a touch device and nothing on a desktop', async () => {
    setTouchStrings(null);
    expect(loadTouchStrings(false)).toBeNull();
    expect(t('gear.hint')).toBe(STRINGS.en['gear.hint']);
    await loadTouchStrings(true);
    expect(t('gear.hint')).toBe(TOUCH_STRINGS.en['gear.hint']);
  });
});
