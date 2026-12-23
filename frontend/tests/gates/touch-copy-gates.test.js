import { describe, it, expect, afterEach } from 'vitest';
import { t, setTouchStrings, loadTouchStrings } from '../../src/i18n/i18n.js';
import { STRINGS } from '../../src/i18n/strings.js';
import { TOUCH_STRINGS } from '../../src/i18n/touchStrings.js';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.js';
import '../../src/ui/panels/panelStrings.js';
import '../../src/ui/panels/talentStrings.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// ON A TOUCH DEVICE NO LINE NAMES A KEY THE TABLET LACKS (AUDIT:replica-1101:4-ui-21). The chest prompt, the Aspect
// unlock toasts, the panel footers and the villager's chest line told an iPad player to press G, R, Tab or Esc, or to
// right-click. A touch device loads i18n/touchStrings.js (App.jsx), and t() then reads each of those lines from it: what
// a finger does (the Aspect ring, the Talk button) or, where the line was only keys, nothing. A desktop never loads it.
//
// The Talents page taught each power by its key (press V, hold X), and Settings names F3: a chip and a dozen lines.
//
// The night chunk's lines that name a key (the Hearth's lend, its lighting, the shrine hold, the quest spine's take) are
// read the same way, with the chunk's table merged as night/night.js merges it when it installs.
//
// BLIND SPOT: the strings are read through the real t() with the real table installed, not off a mounted panel on a
// real iPad; that App calls loadTouchStrings(isTouchDevice()) at import is held by review.
const KEYS = [
  'chest.pressG', 'villager.greet.chests',
  'notice.aspect.roar', 'notice.aspect.grab', 'notice.aspect.snare', 'notice.aspect.imbue',
  'panel.showStats', 'panel.gearHint', 'panel.footer.gear', 'panel.footer.spells', 'panel.footer.build', 'panel.footer.settings', 'panel.footer.journal',
  'talent.voidhand_grasp.desc', 'talent.wildheart_roar.desc', 'talent.soulbind_snare.desc', 'talent.elemancer_imbue.desc',
  'guide.wildheart.1', 'guide.voidhand.1', 'guide.voidhand.2', 'guide.soulbind.2', 'guide.soulbind.3', 'guide.elemancer.1', 'guide.elemancer.2',
  'notice.hearthLends', 'notice.hearthDoused', 'notice.power.glider', 'notice.power.hook', 'notice.holdLeft', 'notice.holdFell', 'spine.takeHint',
  'kite.word.fly', 'kite.word.again',
  'deny.aspectLocked', 'deny.aspectLockedBare', 'notice.talentsRespec.one', 'notice.talentsRespec.other',
  'villager.greet.attack', 'villager.greet.talents', 'tip.dodge',
];
/** Lines that say "click" in English alone: the Chinese is what a finger does too. */
const CLICKS = ['ui.resume_hint', 'chest.toChest', 'chest.toBackpack'];
/** Lines that match and are right as they are: the caller fills the key in, a browser's tab, and the mouse a desktop is asked for. */
const FINE = ['notice.keyHint', 'save.otherTab', 'ui.awake_hint'];
mergeStrings(NIGHT_STRINGS);
/** A keyboard key, a mouse button or a hover, in either language. */
const KEYBOARD = /\b(press|hover|right-click|left-click|click)\b|\b(G|R|V|X|Z|B|J|U|Tab|Esc|F3|1-4|Shift)\b|按\s*\{?[A-Za-z]|右键|左键|悬停|\{key\}/i;

afterEach(() => { useGameStore.setState({ locale: 'en' }); setTouchStrings(TOUCH_STRINGS); });

describe('touch copy names no key', () => {
  for (const locale of ['en', 'zh-CN']) {
    it(`${locale}: with the touch table none of the lines names a key; without it each still does`, () => {
      useGameStore.setState({ locale });
      setTouchStrings(TOUCH_STRINGS);
      const leaked = [...KEYS, ...CLICKS].filter((k) => KEYBOARD.test(t(k, { key: 'R' })));
      expect(leaked.map((k) => `${k}: ${t(k, { key: 'R' })}`), 'a touch line names a key').toEqual([]);
      setTouchStrings(null);
      const plain = KEYS.filter((k) => !KEYBOARD.test(t(k, { key: 'R' })));
      expect(plain, 'SETUP: a desktop line no longer names a key, so the pattern proves nothing for it').toEqual([]);
    });
  }
  it('no other line names one: a new line that does needs a touch line', () => {
    const missing = [];
    for (const locale of ['en', 'zh-CN']) {
      for (const [k, line] of Object.entries(STRINGS[locale])) {
        // The controls list is a keyboard's (ui/ControlsPanel.jsx), and {n}x{n} is a size.
        if (k in TOUCH_STRINGS[locale] || FINE.includes(k) || k.startsWith('controls.')) continue;
        if (KEYBOARD.test(line.replace(/\{n\}x/g, ''))) missing.push(`${locale} ${k}: ${line}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it('each touch line replaces a line both tables have, and the two touch tables pair', () => {
    for (const loc of Object.keys(TOUCH_STRINGS)) {
      expect(Object.keys(TOUCH_STRINGS[loc]).filter((k) => !(k in STRINGS[loc])), `${loc}: a touch line with no base`).toEqual([]);
    }
    expect(Object.keys(TOUCH_STRINGS['zh-CN']).sort()).toEqual(Object.keys(TOUCH_STRINGS.en).sort());
    expect(Object.keys(TOUCH_STRINGS.en).sort()).toEqual([...KEYS, ...CLICKS].sort());
  });
  it('the loader fetches the table on a touch device and nothing on a desktop', async () => {
    setTouchStrings(null);
    expect(loadTouchStrings(false)).toBeNull();
    expect(t('chest.pressG')).toBe(STRINGS.en['chest.pressG']);
    await loadTouchStrings(true);
    expect(t('chest.pressG')).toBe(TOUCH_STRINGS.en['chest.pressG']);
  });
});
