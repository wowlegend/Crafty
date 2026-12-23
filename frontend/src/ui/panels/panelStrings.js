// The panels' own words, in both languages. They travel with the panels' chunk (panelBundle.js) and join the one table on
// import, so the boot carries none of them. A word the HUD or the title also says is in i18n/strings.js.
import { mergeStrings } from '../../night/nightStrings.js';

mergeStrings({
  en: {
    'stat.dmg': '{n} DMG',
    'stat.mp': '{n} MP',
    'spellDesc.fire': 'Bursts into flame where it lands, and what it hits burns on.',
    'spellDesc.ice': 'Freezes what it hits to a crawl.',
    'spellDesc.lightning': 'Strikes fast, and arcs on to the enemies nearby.',
    'spellDesc.arcane': 'Passes clean through one enemy into the next.',
  },
  'zh-CN': {
    'stat.dmg': '{n} 伤害',
    'stat.mp': '{n} 法力',
    'spellDesc.fire': '命中后爆燃，被击中的敌人会继续燃烧。',
    'spellDesc.ice': '冰冻命中的敌人，使其寸步难行。',
    'spellDesc.lightning': '迅疾的闪电，会跳向附近的敌人。',
    'spellDesc.arcane': '贯穿一个敌人，再击中后面的下一个。',
  },
});
