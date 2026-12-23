// touchStrings.js — the lines a touch device reads in place of ones that name a keyboard key or a mouse button
// (i18n.js t). Loaded only on a touch device (App.jsx), so the boot chunk carries none of them. A line that was only
// keys is empty: its footer hides (empty:hidden) and the panel's own close button stays. The night chunk's lines
// (night/nightStrings.js) and the panels' (ui/panels/) are here too: t() reads this table first whichever chunk merged the
// base line.

import { GRAB_COST, FUSE_COST, IMBUE_COST } from '../game/ember.js';

export const TOUCH_STRINGS = {
  en: {
    // The roar is held on its ring sector, the other three are tapped (ui/TouchControls.jsx).
    'notice.aspect.roar': 'WILDHEART unlocked — hold it on the Aspect ring to roar',
    'notice.aspect.grab': 'VOIDHAND unlocked — tap it on the Aspect ring to grab & hurl',
    'notice.aspect.snare': 'SOULBIND unlocked — tap it on the Aspect ring to snare & fuse',
    'notice.aspect.imbue': 'ELEMANCER unlocked — tap it on the Aspect ring to imbue cast',
    'chest.pressG': 'Tap Talk to open',
    'villager.greet.chests': 'Unopened chests hold rich loot. Stand close and tap Talk to unlock!',
    'panel.gearHint': 'Tap an item to see what it is and what it does',
    'panel.footer.spells': 'The Cast button casts the selected spell',
    'panel.footer.gear': '', 'panel.footer.build': '', 'panel.footer.settings': '', 'panel.footer.journal': '',
    // The Talents page (ui/panels/talentStrings.ts) and Settings.
    'panel.showStats': 'Show Stats',
    'talent.voidhand_grasp.desc': `Unlocks the VOIDHAND grab: in combat, tap it on the Aspect ring to seize a phantom block (costs ${GRAB_COST} ember); hurl it with the sword button or slam it down with Cast.`,
    'talent.wildheart_roar.desc': 'Unlocks the WILDHEART transformation: with a full ember bar, hold it on the Aspect ring to become an element-beast (your loaded spell picks the form).',
    'talent.soulbind_snare.desc': 'Unlocks the SNARE verb: tap SOULBIND on the Aspect ring to bind a weakened creature to your squad.',
    'talent.elemancer_imbue.desc': 'Unlocks IMBUE: tap ELEMANCER on the Aspect ring, and your next cast paints an element zone into the world.',
    'guide.wildheart.1': 'At a FULL bar, at night: hold WILDHEART on the Aspect ring to ROAR into an element-beast. Your loaded spell picks the form.',
    'guide.voidhand.1': 'In combat, tap VOIDHAND on the Aspect ring to SEIZE a phantom block out of the world.',
    'guide.voidhand.2': 'The sword button HURLS it at your aim; Cast SLAMS it down, an anvil onto whatever stands under it.',
    'guide.soulbind.2': 'Aim at it and tap SOULBIND on the Aspect ring: the tether tightens and it JOINS your squad.',
    'guide.soulbind.3': `It heels and fights beside you. Stand TWO bound creatures together and tap SOULBIND to FUSE them into a hybrid (${FUSE_COST} ember).`,
    'guide.elemancer.1': `Tap ELEMANCER on the Aspect ring to ARM an imbue: the white-gold ring appears (${IMBUE_COST} ember).`,
    'guide.elemancer.2': 'Cast (your loaded spell is the element): the impact paints an ELEMENT ZONE. Fire burns, ice slows, lightning pulses, arcane lures.',
    // The night chunk's lines (night/nightStrings.js).
    'notice.hearthLends': 'The Hearth lends you its fire. Hold WILDHEART on the Aspect ring.',
    'notice.hearthDoused': 'The Hearth is out. Clear the brazier, then tap Talk to light it again.',
    'notice.holdLeft': 'You left the ring and the shrine went dark. Tap Talk at it to try again.',
    'notice.holdFell': 'The shrine went dark when you fell. Tap Talk at it to try again.',
    'spine.takeHint': 'Tap Talk again to take it on.',
    'notice.power.hook': 'The Ember Hook is yours! Look at a cliff or a tower and tap the hook button to zip to it. Hold it and let go halfway to swing. Hanging there, Jump leaps and pulling back drops.',
    'kite.word.fly': 'Turn by looking. Look down to dive. Tap Jump to fold the kite.',
    'kite.word.again': 'To fly again, jump from somewhere high and tap Jump in the air.',
    'notice.power.glider': 'The Ember Kite is yours! Jump from somewhere high, then tap Jump again to sail. Look down to dive, up to climb.',
  },
  'zh-CN': {
    'notice.aspect.roar': 'WILDHEART 已解锁：在化身之力轮盘上按住它来咆哮',
    'notice.aspect.grab': 'VOIDHAND 已解锁：在化身之力轮盘上点它来抓取并投掷',
    'notice.aspect.snare': 'SOULBIND 已解锁：在化身之力轮盘上点它来束缚与融合',
    'notice.aspect.imbue': 'ELEMANCER 已解锁：在化身之力轮盘上点它来为法术灌注',
    'chest.pressG': '点“交谈”打开',
    'villager.greet.chests': '未开启的宝箱里藏着丰厚的战利品。靠近后点“交谈”打开！',
    'panel.gearHint': '点一下物品，看看它是什么、有什么用',
    'panel.footer.spells': '“施法”按钮施放所选法术',
    'panel.footer.gear': '', 'panel.footer.build': '', 'panel.footer.settings': '', 'panel.footer.journal': '',
    'panel.showStats': '显示性能数据',
    'talent.voidhand_grasp.desc': `解锁 VOIDHAND 抓取：战斗中在化身之力轮盘上点它，抓起一块幻影方块（消耗 ${GRAB_COST} 余烬）；用剑按钮投掷，用“施法”按钮砸下。`,
    'talent.wildheart_roar.desc': '解锁 WILDHEART 变身：余烬槽满时，在化身之力轮盘上按住它，化为元素野兽（所选法术决定形态）。',
    'talent.soulbind_snare.desc': '解锁束缚：在化身之力轮盘上点 SOULBIND，把虚弱的生物收入你的小队。',
    'talent.elemancer_imbue.desc': '解锁注能：在化身之力轮盘上点 ELEMANCER，下一次施法便会绘出一片元素区域。',
    'guide.wildheart.1': '余烬满槽、入夜之后，在化身之力轮盘上按住 WILDHEART 咆哮，化为元素野兽。所选法术决定形态。',
    'guide.voidhand.1': '战斗中，在化身之力轮盘上点 VOIDHAND，从世界里抓起一块幻影方块。',
    'guide.voidhand.2': '剑按钮朝准星投掷；“施法”按钮砸下，像铁砧一样砸中下方的一切。',
    'guide.soulbind.2': '瞄准它，在化身之力轮盘上点 SOULBIND：灵索收紧，它便加入你的小队。',
    'guide.soulbind.3': `它会跟着你并肩作战。让两只已束缚的生物站在一起，点 SOULBIND 把它们融合成混种（${FUSE_COST} 余烬）。`,
    'guide.elemancer.1': `在化身之力轮盘上点 ELEMANCER 准备注能，白金色的光环随之出现（${IMBUE_COST} 余烬）。`,
    'guide.elemancer.2': '施法（所选法术就是元素）：命中处绘出元素区域。火灼烧，冰减速，雷脉冲，奥术引诱。',
    'notice.hearthLends': '炉火借你一身火力。在化身之力轮盘上按住 WILDHEART。',
    'notice.hearthDoused': '火塘熄灭了。清开火盆旁的敌人，再点“交谈”重新点燃。',
    'notice.holdLeft': '你离开了光圈，神龛暗了下去。在它旁边点“交谈”再试一次。',
    'notice.holdFell': '你倒下时神龛暗了下去。在它旁边点“交谈”再试一次。',
    'spine.takeHint': '再次点“交谈”接下任务。',
    'notice.power.hook': '余烬钩爪归你了！看向悬崖或高塔，点一下钩爪按钮飞速拉过去。按住，途中松开就能荡出去。悬挂时点跳跃跃起，向后拉摇杆落下。',
    'kite.word.fly': '看向哪里就飞向哪里，往下看可俯冲。点跳跃收起风筝。',
    'kite.word.again': '想再飞，就从高处跳下，在空中再点跳跃。',
    'notice.power.glider': '余烬风筝归你了！从高处跳下，再点一次跳跃就能滑翔。向下看俯冲，向上看爬升。',
  },
};
