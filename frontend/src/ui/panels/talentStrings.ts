// The talents' and the Aspect guide's words. The English is their own (game/talentTree.js, game/aspectGuide.js); the Chinese
// is here, with the same prices read from the same place. It travels with the Talents page, its only reader.
import { mergeStrings } from '../../night/nightStrings.js';
import { ASPECT_TREES } from '../../game/talentTree.js';
import { ASPECT_GUIDE } from '../../game/aspectGuide.js';
import { ENDURANCE_SEC_PER_RANK } from '../../game/beastTransform.js';
import { ROAR_COST, GRAB_COST, SNARE_COST, FUSE_COST, IMBUE_COST, DAILY_BUILD_CAP } from '../../game/ember.js';

const en: Record<string, string> = {};
for (const node of ASPECT_TREES.flatMap((tree) => tree.nodes)) {
  en[`talent.${node.id}`] = node.name;
  en[`talent.${node.id}.desc`] = node.desc;
}
for (const [aspect, guide] of Object.entries(ASPECT_GUIDE)) {
  en[`guide.${aspect}.meter`] = guide.meter;
  guide.steps.forEach((step, i) => { en[`guide.${aspect}.${i}`] = step; });
}

const FILL = '白天亲手击败怪物会为余烬槽充能';

mergeStrings({
  en,
  'zh-CN': {
    'talent.voidhand_grasp': '念力抓取',
    'talent.voidhand_grasp.desc': `解锁 VOIDHAND 抓取：战斗中按 V 抓起一块幻影方块（消耗 ${GRAB_COST} 余烬）；攻击键投掷，施法键砸下。`,
    'talent.voidhand_twin': '双重抓取',
    'talent.voidhand_twin.desc': '一次抓取握住两块方块：先投掷或砸下一块，另一块仍在手中。',
    'talent.voidhand_reach': '长久握持',
    'talent.voidhand_reach.desc': '每级使抓起的方块在手中多停留 4 秒。',
    'talent.voidhand_singularity': '奇点',
    'talent.voidhand_singularity.desc': '砸击范围扩大 1.5 米。与“视界”互斥。',
    'talent.voidhand_horizon': '视界',
    'talent.voidhand_horizon.desc': '抓起的方块在手中多停留 8 秒。与“奇点”互斥。',

    'talent.wildheart_roar': '原始咆哮',
    'talent.wildheart_roar.desc': '解锁 WILDHEART 变身：余烬槽满时按住 R，化为元素野兽（所选法术决定形态）。',
    'talent.wildheart_endurance': '原始耐力',
    'talent.wildheart_endurance.desc': `每级使咆哮后的野兽形态多持续 ${ENDURANCE_SEC_PER_RANK} 秒。`,
    'talent.wildheart_apex': '顶级掠食者',
    'talent.wildheart_apex.desc': '野兽的攻击伤害提高 25%。与“桀骜不驯”互斥。',
    'talent.wildheart_untamed': '桀骜不驯',
    'talent.wildheart_untamed.desc': '野兽形态多持续 8 秒。与“顶级掠食者”互斥。',

    'talent.soulbind_snare': '灵魂束缚',
    'talent.soulbind_snare.desc': '解锁束缚：把虚弱的生物收入你的小队（X）。',
    'talent.soulbind_wide': '宽域束缚',
    'talent.soulbind_wide.desc': '束缚的瞄准范围扩大到两倍。',
    'talent.soulbind_pack': '兽群守护者',
    'talent.soulbind_pack.desc': '小队多一个位置：可以有第三只生物与你同行。',
    'talent.soulbind_communion': '灵魂共鸣',
    'talent.soulbind_communion.desc': '生物的生命降到一半就能束缚，不必等到三分之一。与“守护壁垒”互斥。',
    'talent.soulbind_bulwark': '守护壁垒',
    'talent.soulbind_bulwark.desc': '小队再多一个位置。与“灵魂共鸣”互斥。',

    'talent.elemancer_imbue': '元素注能',
    'talent.elemancer_imbue.desc': '解锁注能：为下一次施法蓄力，在世界中绘出一片元素区域（Z）。',
    'talent.elemancer_chain': '连锁注能',
    'talent.elemancer_chain.desc': '每级使注能区域多跳向 8 米内的一个敌人。',
    'talent.elemancer_conflux': '汇流',
    'talent.elemancer_conflux.desc': '注能区域扩大 50%。与“野火”互斥。',
    'talent.elemancer_wildfire': '野火',
    'talent.elemancer_wildfire.desc': '注能区域多跳向两个敌人。与“汇流”互斥。',

    'guide.wildheart.meter': `余烬：咆哮用掉一整槽（${ROAR_COST}）`,
    'guide.wildheart.0': `${FILL}；建造每天最多再加 ${DAILY_BUILD_CAP}。`,
    'guide.wildheart.1': '余烬满槽、入夜之后，按住 R 咆哮，化为元素野兽。所选法术（1-4）决定形态。',
    'guide.wildheart.2': '爪击、扑击、横冲直撞；形态有时限（天赋可延长）。',
    'guide.wildheart.3': '黎明会清空余烬槽，所以每晚都把它用掉。',

    'guide.voidhand.meter': `余烬：一次抓取消耗 ${GRAB_COST}`,
    'guide.voidhand.0': `${FILL}（一次抓取消耗 ${GRAB_COST}）。`,
    'guide.voidhand.1': '战斗中按 V，从世界里抓起一块幻影方块。',
    'guide.voidhand.2': '左键朝准星投掷；右键砸下，像铁砧一样砸中下方的一切。',
    'guide.voidhand.3': '你的基地就是弹药：白天建造，夜里投掷。',

    'guide.soulbind.meter': `余烬：束缚消耗 ${SNARE_COST}，融合消耗 ${FUSE_COST}`,
    'guide.soulbind.0': `${FILL}（一次束缚消耗 ${SNARE_COST}）。`,
    'guide.soulbind.1': '把任意敌人打到约三分之一生命，它的血条会变成翠绿色。',
    'guide.soulbind.2': '瞄准它并按住 X：灵索收紧，它便加入你的小队。',
    'guide.soulbind.3': `它会跟着你并肩作战。让两只已束缚的生物站在一起，按住 X 把它们融合成混种（${FUSE_COST} 余烬）。`,

    'guide.elemancer.meter': `余烬：一次注能消耗 ${IMBUE_COST}；建造也会充能`,
    'guide.elemancer.0': `白天多动手：每放置一块方块都会增加余烬，每天最多 ${DAILY_BUILD_CAP}；白天击败怪物再加更多。`,
    'guide.elemancer.1': `按 Z 准备注能，白金色的光环随之出现（${IMBUE_COST} 余烬）。`,
    'guide.elemancer.2': '施法（1-4 选择元素）：命中处绘出元素区域。火灼烧，冰减速，雷脉冲，奥术引诱。',
    'guide.elemancer.3': '元素反应：火遇冰化作蒸汽（两者都消失）；任何法术落在奥术符文上，都会变得更大。',
  },
});
