// touchStrings.ts — the lines a touch device reads in place of ones that name a keyboard key or a mouse button
// (i18n.js t). Loaded only on a touch device (App.jsx), so the boot chunk carries none of them. A line that was only
// keys is empty: its footer hides (empty:hidden) and the panel's own close button stays. The night chunk's lines
// (night/nightStrings.js) are here too: t() reads this table first whichever chunk merged the base line.

import type { Line } from './i18n.ts';

export const TOUCH_STRINGS = {
  en: {
    'gear.hint': 'Tap anything to look at it.',
    'aspect.voidhand.how': 'Look at a monster and tap Voidhand to lift it, then throw it or slam it down.',
    'aspect.wildheart.how': 'Hold Wildheart with a full fire to become a beast.',
    'aspect.soulbind.how': 'Tap Soulbind at a weakened creature and it joins you.',
    'aspect.elemancer.how': 'Tap Elemancer, then cast: the spell comes down huge.',
    'set.stats': 'Performance numbers', 'set.smooth.what': 'As many frames as the screen can show. Off holds 60 and saves the battery.',
    'ui.resume_hint': 'Tap to go on.',
    // The roar is held on its ring sector, the other three are tapped (ui/TouchControls.jsx).
    'notice.aspect.roar': 'New power! With a full fire, hold it on the Aspect ring to become a beast.',
    'coach.roar': 'Hold the paw to become a beast',
    'notice.aspect.grab': 'New power! Look at a monster and tap it on the Aspect ring to lift it. Attack throws it, cast slams it down.',
    'notice.aspect.snare': 'New power! Weaken a monster, then tap it on the Aspect ring and it fights for you.',
    'notice.aspect.imbue': 'New power! Tap it on the Aspect ring, then cast: fire calls a meteor, ice a freeze, lightning a storm, arcane a black hole.',
    'notice.tip.dodge': 'Tap dodge just as a foe lunges: it staggers, and your next hits land harder.',
    'deny.aspectLocked': '{aspect} not yet unlocked — open Talents',
    'deny.aspectLockedBare': 'Not yet unlocked — open Talents',
    'notice.talentsRespec.one': 'Talents now change your Aspects: {n} talent point to spend in Talents',
    'notice.talentsRespec.other': 'Talents now change your Aspects: {n} talent points to spend in Talents',
    'villager.greet.attack': 'Greetings traveler! One button swings your blade, the Cast button throws your active magic!',
    'villager.greet.talents': 'A storm is brewing. Every level earns a talent point: spend it in Talents!',
    // A mission's own lines (missions/tower/words.ts).
    'mission.giant.go.open': 'open the chest', 'mission.giant.go.again': 'open the chest to wake it for a rematch', 'mission.giant.go.treasure': 'take the treasure',
    // The missions' lines (missions/strings.ts, missions/tower/words.ts).
    'mission.open': 'open the chest: tap the prompt',
    'mission.tower.go.out': 'look up at the front door and tap the hook button to catch its edge',
    'mission.tower.card.done.text': 'Tap the hook button and it pulls you to walls, ledges and anything it can bite. The front door is open, high over the valley.',
    'villager.greet.chests': 'Unopened chests hold rich loot. Stand close and tap the prompt to open!',
    // The night chunk's lines (night/nightStrings.js).
    'notice.hearthLends': 'The Hearth lends you its fire. Hold Wildheart.',
    'notice.hearthDoused': 'The Hearth is out. Light it again.',
    'spine.takeHint': 'Talk again to take it on.',
    'notice.power.hook': 'The Ember Hook is yours! Look at a cliff or a tower and tap the hook button to zip to it. Hold it and let go halfway to swing. Hanging there, Jump leaps and pulling back drops.',
    'kite.word.fly': 'Turn by looking. Look down to dive. Tap Jump to fold the kite.',
    'kite.word.again': 'To fly again, jump from somewhere high and tap Jump in the air.',
    'notice.power.glider': 'The Ember Kite is yours! Jump from somewhere high, then tap Jump again to sail. Look down to dive, up to climb.',
  } satisfies Partial<Record<Line, string>>,
  'zh-CN': {
    'gear.hint': '轻点物品即可查看。',
    'aspect.voidhand.how': '看着怪物点“虚空之手”把它举起，再掷出或砸下。',
    'aspect.wildheart.how': '余烬满时按住“狂野之心”，化身野兽。',
    'aspect.soulbind.how': '对虚弱的生灵点“灵缚”，它会加入你。',
    'aspect.elemancer.how': '点“元素使”后施法，法术威力惊人。',
    'set.stats': '性能数据', 'set.smooth.what': '按屏幕能显示的最高帧数运行。关闭时为 60 帧，更省电。',
    'ui.resume_hint': '点一下画面继续。',
    'notice.aspect.roar': '新能力！火焰满时，在化身之力轮盘上按住它，化身野兽。',
    'coach.roar': '按住爪印化身猛兽',
    'notice.aspect.grab': '新能力！看着怪物，在化身之力轮盘上点它，把怪物举起来。攻击把它扔出去，施法把它砸下来。',
    'notice.aspect.snare': '新能力！先削弱怪物，再在化身之力轮盘上点它，怪物就会为你而战。',
    'notice.aspect.imbue': '新能力！在化身之力轮盘上点它再施法：火焰召来陨石，冰召来冻结，闪电召来风暴，奥术召来黑洞。',
    'notice.tip.dodge': '在敌人扑来的瞬间点闪避按钮：完美闪避会让它踉跄，你接下来的几击更重。',
    'deny.aspectLocked': '{aspect} 尚未解锁：打开天赋',
    'deny.aspectLockedBare': '尚未解锁：打开天赋',
    'notice.talentsRespec.one': '天赋现在会改变你的化身之力：有 {n} 个天赋点可在天赋页分配',
    'notice.talentsRespec.other': '天赋现在会改变你的化身之力：有 {n} 个天赋点可在天赋页分配',
    'villager.greet.attack': '你好，旅行者！攻击按钮挥剑，“施法”按钮施放当前法术！',
    'villager.greet.talents': '风暴将至。每升一级获得一个天赋点：到天赋页分配吧！',
    'mission.giant.go.open': '打开宝箱', 'mission.giant.go.again': '打开宝箱叫醒它，再战一场', 'mission.giant.go.treasure': '拿走宝藏',
    'mission.open': '打开宝箱：点提示',
    'mission.tower.go.out': '抬头看大门，点钩爪按钮勾住门边',
    'mission.tower.card.done.text': '点一下钩爪按钮，它会把你拉向墙壁、平台和任何咬得住的东西。大门开了，高高悬在山谷之上。',
    'villager.greet.chests': '未开启的宝箱里藏着丰厚的战利品。靠近后点提示即可打开！',
    'notice.hearthLends': '炉火借你一身火力。按住狂野之心。',
    'notice.hearthDoused': '火塘熄灭了。重新点燃它。',
    'spine.takeHint': '再次交谈即可接下任务。',
    'notice.power.hook': '余烬钩爪归你了！看向悬崖或高塔，点一下钩爪按钮飞速拉过去。按住，途中松开就能荡出去。悬挂时点跳跃跃起，向后拉摇杆落下。',
    'kite.word.fly': '看向哪里就飞向哪里，往下看可俯冲。点跳跃收起风筝。',
    'kite.word.again': '想再飞，就从高处跳下，在空中再点跳跃。',
    'notice.power.glider': '余烬风筝归你了！从高处跳下，再点一次跳跃就能滑翔。向下看俯冲，向上看爬升。',
  },
};
