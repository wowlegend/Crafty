// creatureStrings.js — the creature roster's words (names, the Field Guide, the evolution notice), in each locale. English
// comes from the roster itself (game/creatureRoster.js), so a name or blurb is written once; the zh-CN table is by hand.
// The creature chunk merges them (creatures/creatureChunk.js), so the boot bundle carries none of them; only the Journal's
// tab label, which shows before the chunk is in, lives in i18n/strings.js.
import { CREATURE_DEFS } from '../game/creatureRoster.js';

const LINE_KEY = (line) => line.toLowerCase().replace(/ line$/, '');

const EN = {
  // A creature's name is its mob noun, the word on its nametag, as i18n/strings.js derives the others' from MOB_TYPES.
  ...Object.fromEntries(CREATURE_DEFS.flatMap((d) => [[`mob.${d.id}.one`, d.name], [`mob.${d.id}.other`, `${d.name}s`]])),
  ...Object.fromEntries(CREATURE_DEFS.flatMap((d) => [
    [`creature.${d.id}.blurb`, d.blurb],
    ...(d.title ? [[`creature.${d.id}.title`, d.title]] : []),
  ])),
  ...Object.fromEntries([...new Set(CREATURE_DEFS.filter((d) => !d.legend).map((d) => d.line))].map((l) => [`creature.line.${LINE_KEY(l)}`, l])),
  'panel.fieldGuide': 'Field Guide',
  'panel.footer.fieldGuide': 'Strike a creature to rouse it, weaken it, then Soulbind it',
  'fieldGuide.count': '{seen} seen · {bound} bound of {total}',
  'fieldGuide.unseen': 'Not yet seen',
  'fieldGuide.stage': 'Stage {n} of 3',
  'fieldGuide.legendary': 'Legendary',
  'fieldGuide.bound': 'Bound',
  'fieldGuide.where': 'Lives in {lands}',
  'fieldGuide.whereNight': 'Walks {lands} at night',
  'fieldGuide.evolves': 'Evolves into {name} after {n} victories in your squad',
  'fieldGuide.final': 'Final stage',
  'fieldGuide.lands.fire': 'desert, mesa and savanna',
  'fieldGuide.lands.ice': 'snow and taiga',
  'fieldGuide.lands.lightning': 'plains and meadow',
  'fieldGuide.lands.arcane': 'forest, jungle and swamp',
  'element.fire': 'Fire',
  'element.ice': 'Ice',
  'element.lightning': 'Lightning',
  'element.arcane': 'Arcane',
  'notice.creatureEvolved': '{from} evolved into {to}!',
};

const ZH = {
  // Chinese has one plural form, so each creature's two nouns are the same word.
  ...Object.fromEntries(Object.entries({
    scorchnewt: '灼岩蝾', slagrunner: '熔渣奔蜥', calderox: '炉心蜥王',
    coalkid: '炭角羔', braziram: '炉角羊', pyrehorn: '焰冠羊',
    rimelet: '霜壳龟仔', shardshell: '晶刺龟', geodolith: '晶岩巨龟',
    frostkit: '霜猞崽', rimelynx: '凇猞猁', glacimane: '冰鬃猞',
    coilet: '线圈螺', spindyn: '旋电螺', dynamollusk: '雷塔螺',
    nimbell: '云铃', stormbell: '风暴铃', tempestine: '狂雷铃母',
    runekit: '符文兔', jackalumen: '灵辉兔', astralope: '星角羚',
    coffret: '小匣怪', lockjaw: '锁颚箱', vaultmaw: '金库巨口',
    ashwhale: '烬鲸', aurorel: '极光麋', thunderstilt: '雷鹭', orrery: '星轨仪',
  }).flatMap(([id, n]) => [[`mob.${id}.one`, n], [`mob.${id}.other`, n]])),
  'creature.scorchnewt.blurb': '一只小蝾螈，石质的背脊仍带着孵化地熔岩的余光。它爱在暖石上打盹，受惊时会吱吱地迸出火星。',
  'creature.slagrunner.blurb': '奔跑时背甲裂开，喷出闪烁的热浪。黄昏时它们成群掠过冷却的熔岩流。',
  'creature.calderox.blurb': '一座会走路的熔炉。冲锋时背上的两个排气口轰鸣不止，脚印能闷燃一个小时。',
  'creature.coalkid.blurb': '一只灰色羊毛的羔羊，两个角芽像炭火一样发光。牧人说羊圈里有一只炭角羔，整群羊都暖和。',
  'creature.braziram.blurb': '卷曲的角长成了铁黑色的火盆，每个里面都燃着一块炭。它用头槌解决一切争执。',
  'creature.pyrehorn.blurb': '巨角的碗中立着火焰。羊群跟着最年长的焰冠羊，借它的光度过寒冬。',
  'creature.rimelet.blurb': '一只小乌龟，壳上长冰晶，就像树长新芽。它高兴时会哼歌，冰晶也跟着叮当作响。',
  'creature.shardshell.blurb': '每个冬天它都会多长一根晶刺。数一数晶刺，就能知道它的年纪，像数树的年轮。',
  'creature.geodolith.blurb': '年迈的晶岩巨龟一半是生灵，一半是山丘。旅人曾在它背上扎营一夜而毫不知情。',
  'creature.frostkit.blurb': '一只毛茸茸的幼崽，耳尖挂着冰凌簇。它扑向雪花，却大多扑空。',
  'creature.rimelynx.blurb': '它在雪上无声无息，靠霜结成的声音狩猎。耳尖的簇毛能听见最轻的噼啪声。',
  'creature.glacimane.blurb': '一圈冰片鬃毛环绕颈间，低吼时咔咔作响。山村把它的面孔刻在门楣上。',
  'creature.coilet.blurb': '一只用铜绕成壳的蜗牛。暴雨来前它啜饮空气中的静电，摸它时触角会冒火花。',
  'creature.spindyn.blurb': '滑行时线圈旋转，积蓄电荷。把它独自留一夜，到早上它能点亮一盏灯。',
  'creature.dynamollusk.blurb': '一个缓慢而耐心的巨物，背着一座线圈塔。充满电时，闪电会从塔尖射向最近的敌人。',
  'creature.nimbell.blurb': '一朵小云，下面挂着钟形的身体。它跟在旅人身后飘，天气要变时就会鸣响。',
  'creature.stormbell.blurb': '充能时它的云会变暗。触须尖端一蜇，能让人麻上一会儿。',
  'creature.tempestine.blurb': '一团会走路的雷雨云。它的触须拖着闪电掠过地面，所到之处都弥漫着雨的气味。',
  'creature.runekit.blurb': '两个晶芽从它的毛里探出来，做梦时会发光。它能不着地地跳出一小段。',
  'creature.jackalumen.blurb': '它的晶角像罐子装着光一样装着古老的法术。闪身离去前，侧腹会闪过一道符文。',
  'creature.astralope.blurb': '符文环绕着它巨大的晶角。学者们追随星角羚群，解读它们足迹里留下的法术。',
  'creature.coffret.blurb': '一只在废墟里放久了而醒过来的小箱子。它从盖子下偷看，囤积闪亮的东西。',
  'creature.lockjaw.blurb': '它在真正的箱子之间一动不动地等待。你打开它，它也会把你“打开”。',
  'creature.vaultmaw.blurb': '一座长出了腿和胃口的铁库。传说打败它，就会洒出满地的宝藏。',
  'creature.ashwhale.blurb': '一头由灰烬与余火构成的鲸，在火之地的天空中游弋。它出现时，会落下温热的火星雨。',
  'creature.aurorel.blurb': '它的角接住极光并将其留住。它走过的地方，霜会开成水晶花。',
  'creature.thunderstilt.blurb': '它用铜色的长腿涉过雷云，用喙叉住闪电。',
  'creature.orrery.blurb': '一座由星环与星辰组成的活钟表。它缓缓转动，有人说它仍在编织夜空。',
  'creature.ashwhale.title': '阴燃巨兽',
  'creature.aurorel.title': '北境之麋',
  'creature.thunderstilt.title': '风暴之鹭',
  'creature.orrery.title': '星之织机',
  'creature.line.ember': '余烬系',
  'creature.line.brazier': '火盆系',
  'creature.line.geode': '晶洞系',
  'creature.line.lynx': '猞猁系',
  'creature.line.coil': '线圈系',
  'creature.line.bell': '铃系',
  'creature.line.rune': '符文系',
  'creature.line.vault': '宝库系',
  'panel.fieldGuide': '野外图鉴',
  'panel.footer.fieldGuide': '先攻击生灵将它激怒，削弱它，再用灵缚收服',
  'fieldGuide.count': '已见 {seen} · 已收服 {bound} / 共 {total}',
  'fieldGuide.unseen': '尚未见过',
  'fieldGuide.stage': '第 {n} 阶 / 共 3 阶',
  'fieldGuide.legendary': '传说',
  'fieldGuide.bound': '已收服',
  'fieldGuide.where': '栖息于{lands}',
  'fieldGuide.whereNight': '夜间出没于{lands}',
  'fieldGuide.evolves': '在你的队伍中获胜 {n} 次后进化为{name}',
  'fieldGuide.final': '最终形态',
  'fieldGuide.lands.fire': '沙漠、方山和稀树草原',
  'fieldGuide.lands.ice': '雪原和针叶林',
  'fieldGuide.lands.lightning': '平原和草甸',
  'fieldGuide.lands.arcane': '森林、丛林和沼泽',
  'element.fire': '火',
  'element.ice': '冰',
  'element.lightning': '雷',
  'element.arcane': '奥术',
  'notice.creatureEvolved': '{from}进化成了{to}！',
};

/** The roster's lines, en and zh-CN together, for night/nightStrings.js mergeStrings. */
export const CREATURE_STRINGS = Object.freeze({ en: EN, 'zh-CN': ZH });

/** The i18n key of a creature line's name. */
export const lineKey = (line) => `creature.line.${LINE_KEY(line)}`;
