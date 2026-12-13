// nightStrings.js — the night chunk's own lines, and how they join the game's string tables (i18n/strings.js), which t()
// and tIn() read at the call. It lives in the night chunk, its only caller, so the boot chunk pays nothing for it
// (DECISIONS 2026-11-01 (W3-A PR C) items 498 and 533). tests/i18n/key-resolution.test.js merges this table before it
// resolves the t() calls, so a key that lives only here resolves there as it will in the game.
import { STRINGS } from '../i18n/strings.js';
import { LOCALES } from '../i18n/i18n.js';

/**
 * The night's lines, en and zh-CN together, merged when the chunk installs (night/night.js). The units that speak add
 * theirs here (D2's kindle, R1's lend, H1's flame, D3's dawn). D2's Pike line and healer refusal are raised after their callers
 * await loadNight(), so they live here too. A line a player can need before the chunk arrives (it is fetched once
 * the world is built) belongs in i18n/strings.js instead, or its caller awaits night/nightLoader.js loadNight() first,
 * since t() of a key not yet merged shows the key itself.
 */
export const NIGHT_STRINGS = {
  en: {
    'notice.hearthLends': 'The Hearth lends you its fire. Hold R.',
    'notice.kindled': 'The Hearth burns. Its fire wakes the Primal Roar in you. Something stirs on the ridge.',
    'notice.lightHearth': 'Old Pike: the Hearth has gone cold. Light it before dark: stand by the brazier and Talk (G).',
    'notice.healerBusy': '{who} cannot mend you mid-fight. Come back when the fighting stops.',
    'notice.hearthDoused': 'The Hearth is out. Clear the brazier, then Talk (G) to light it again.',
    'notice.hearthRelit': 'The Hearth burns again.',
    'notice.hearthHeld': 'The Hearth held through the night.',
    'notice.hearthOut': 'You came through the night, but the Hearth is out.',
    'notice.lanternHint': 'Mara can forge you a lantern: light your own ground before the next dusk.',
    'notice.holdBegun': 'The shrine wakes. Hold the light: stay inside the ring until it burns.',
    'notice.holdWave': 'More of the Blight are coming for the shrine.',
    'notice.shrineLit': 'The shrine burns. Its light keeps the wilds back, and you will rise here if you fall nearby.',
    'notice.holdLeft': 'You left the ring and the shrine went dark. Talk (G) at it to try again.',
    'notice.holdFell': 'The shrine went dark when you fell. Talk (G) at it to try again.',
    'notice.holdDragon': 'The shrine will not wake while the dragon is abroad.',
    'hud.holdLight': 'Hold the light',
    'hud.holdOutside': 'Back to the ring:',
  },
  'zh-CN': {
    'notice.hearthLends': '炉火借你一身火力。按住 R。',
    'notice.kindled': '火塘燃起。炉火唤醒了你体内的原始咆哮。山脊上有东西在动。',
    'notice.lightHearth': '老派克：火塘熄了。天黑前把它点燃：站到火盆旁对话（G）。',
    'notice.healerBusy': '{who} 无法在战斗中为你疗伤。等战斗平息再来。',
    'notice.hearthDoused': '火塘熄灭了。清开火盆旁的敌人，再对话（G）重新点燃。',
    'notice.hearthRelit': '火塘重新燃起。',
    'notice.hearthHeld': '火塘守住了整整一夜。',
    'notice.hearthOut': '你熬过了这一夜，但火塘已经熄灭。',
    'notice.lanternHint': '玛拉能为你打一盏灯笼：在下一个黄昏前照亮你自己的地盘。',
    'notice.holdBegun': '神龛苏醒了。守住光芒：待在光圈里，直到它燃起。',
    'notice.holdWave': '更多凋敝之物正向神龛袭来。',
    'notice.shrineLit': '神龛燃起来了。它的光让荒野退散；若你在附近倒下，会在这里醒来。',
    'notice.holdLeft': '你离开了光圈，神龛暗了下去。在它旁边对话（G）再试一次。',
    'notice.holdFell': '你倒下时神龛暗了下去。在它旁边对话（G）再试一次。',
    'notice.holdDragon': '巨龙在外时，神龛不会苏醒。',
    'hud.holdLight': '守住光芒',
    'hud.holdOutside': '回到光圈：',
  },
};

/**
 * Add `tables` (en and zh-CN with the same keys) to the game's tables, or throw, so a line never ships in one language
 * only. A key the tables already hold keeps its text: the same text is skipped (a chunk loaded again), a different one
 * throws. Nothing is added unless every key passes. Returns the keys added.
 */
export function mergeStrings(tables) {
  const [en, zh] = LOCALES.map((loc) => tables[loc] || {});
  const keys = Object.keys(en);
  const bad = [...Object.keys(zh), ...keys].filter((k) => !(k in en && k in zh)
    || (k in STRINGS.en && (STRINGS.en[k] !== en[k] || STRINGS['zh-CN'][k] !== zh[k])));
  if (bad.length) throw new Error(`mergeStrings: unpaired or clashing keys ${bad}`);
  const added = keys.filter((k) => !(k in STRINGS.en));
  for (const k of added) {
    STRINGS.en[k] = en[k];
    STRINGS['zh-CN'][k] = zh[k];
  }
  return added;
}
