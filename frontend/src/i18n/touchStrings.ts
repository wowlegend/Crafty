// touchStrings.ts — the lines a touch device reads in place of ones that name a keyboard key or a mouse button
// (i18n.js t). Loaded only on a touch device (App.jsx), so the boot chunk carries none of them. A line that was only
// keys is empty: its footer hides (empty:hidden) and the panel's own close button stays. The night chunk's lines
// (night/nightStrings.js) are here too: t() reads this table first whichever chunk merged the base line.

import type { Line } from './i18n.ts';

export const TOUCH_STRINGS = {
  en: {
    'notice.padSilent': 'No sound yet: tap the screen once to wake it',
    'gear.hint': 'Tap anything to look at it.',
    'set.stats': 'Performance numbers', 'set.smooth.what': 'As many frames as the screen can show. Off holds 60 and saves the battery.',
    'ui.resume_hint': 'Tap to go on.',
    'notice.element.frost': 'Frost is yours: tap the power button, then Frost. Hold for a wall of ice',
    'notice.element.storm': 'Storm is yours: tap the power button, then Storm. Hold to become the lightning',
    'notice.element.void': 'Void is yours: tap the power button, then Void. Hold to pick a monster up and throw it',
    // The names on the elements round the power button (ui/touch/PowerPad.tsx), before the powers page has brought its own.
    'element.fire': 'Fire', 'element.frost': 'Frost', 'element.storm': 'Storm', 'element.void': 'Void',
    'notice.bind': 'You can bind monsters: strike one until its bar turns green, then tap the new button, and it fights for you',
    'deny.bindFull': 'Your squad is full, {n} of {n}. Tap again to let one go',
    'notice.squad.fuse': '{a} and {b} can become one: {name}! When the fight is over, tap the bind button',
    'panel.footer.fieldGuide': 'To bind one: strike it until its bar turns green, then tap the bind button',
    'notice.rune': 'A rune to choose: tap the glowing rune',
    'notice.heart.dragon': 'You are the dragon! Hold jump to rise, hold attack to breathe fire',
    'notice.heart.won.dragon': 'The Dragon\'s Heart is yours. Wear it on the powers page, and become the dragon',
    'notice.heart.won.giant': 'The Giant\'s Heart is yours. Wear it on the powers page, and grow as tall as the trees',
    'notice.powersNew': 'Magic is new! Runes for you to choose: {n}. Tap the glowing rune',
    'coach.roar': 'Tap the glowing flame: become the fire’s own dragon',
    'coach.strike': 'Tap the big sword button to strike!',
    'coach.cast': 'Now tap the power button and throw fire',
    'notice.tip.dodge': 'Tap dodge just as a foe lunges: it staggers, and your next hits land harder.',
    // A mission's own lines (missions/tower/words.ts).
    'mission.giant.go.open': 'open the chest', 'mission.giant.go.again': 'open the chest to wake it for a rematch', 'mission.giant.go.treasure': 'take the treasure',
    // The missions' lines (missions/strings.ts, missions/tower/words.ts).
    'mission.open': 'open the chest: tap the prompt',
    'mission.tower.go.out': 'look up at the front door and tap the hook button to catch its edge',
    'mission.tower.card.done.text': 'Tap the hook button and it pulls you to walls, ledges and anything it can bite. The front door is open, high over the valley.',
    // The night chunk's lines (night/nightStrings.js).
    'notice.hearthLends': 'The Hearth lends you its fire. Tap the big flame!',
    'notice.hearthDoused': 'The Hearth is out. Light it again.',
    'notice.power.hook': 'The Ember Hook is yours! Look at a cliff or a tower and tap the hook button to zip to it. Hold it and let go halfway to swing. Hanging there, Jump leaps and pulling back drops.',
    'kite.word.fly': 'Turn by looking. Look down to dive. Tap Jump to fold the kite.',
    'kite.word.again': 'To fly again, jump from somewhere high and tap Jump in the air.',
    'notice.power.glider': 'The Ember Kite is yours! Jump from somewhere high, then tap Jump again to sail. Look down to dive, up to climb.',
  } satisfies Partial<Record<Line, string>>,
  'zh-CN': {
    'notice.padSilent': '还没有声音：点一下屏幕即可唤醒',
    'gear.hint': '轻点物品即可查看。',
    'set.stats': '性能数据', 'set.smooth.what': '按屏幕能显示的最高帧数运行。关闭时为 60 帧，更省电。',
    'ui.resume_hint': '点一下画面继续。',
    'notice.element.frost': '冰霜归你了：按力量键，再点“霜”；按住立起冰墙',
    'notice.element.storm': '雷电归你了：按力量键，再点“雷”；按住化身闪电',
    'notice.element.void': '虚空归你了：按力量键，再点“空”；按住抓起怪物扔出去',
    'element.fire': '火', 'element.frost': '霜', 'element.storm': '雷', 'element.void': '空',
    'notice.bind': '你能收服怪物了：把它打到血条变绿，再点新按钮，它就会为你而战',
    'deny.bindFull': '队伍满了：{n} / {n}。再点一次，放走一个',
    'notice.squad.fuse': '{a}和{b}能合为一体：{name}！战斗结束后点收服按钮',
    'panel.footer.fieldGuide': '收服方法：攻击它直到血条变绿，再点收服按钮',
    'notice.powersNew': '魔法焕然一新！有 {n} 枚符文等你选择：点发光的符文',
    'notice.rune': '有符文可选：点发光的符文',
    'notice.heart.dragon': '你就是巨龙！按住跳跃升空，按住攻击喷火',
    'notice.heart.won.dragon': '龙之心归你了。在力量页戴上它，化身巨龙',
    'notice.heart.won.giant': '巨人之心归你了。在力量页戴上它，长得和大树一样高',
    'coach.roar': '点发光的火焰：化身炉火之龙',
    'coach.strike': '点大大的剑按钮攻击！',
    'coach.cast': '再点力量键，扔出一团火',
    'notice.tip.dodge': '在敌人扑来的瞬间点闪避按钮：完美闪避会让它踉跄，你接下来的几击更重。',
    'mission.giant.go.open': '打开宝箱', 'mission.giant.go.again': '打开宝箱叫醒它，再战一场', 'mission.giant.go.treasure': '拿走宝藏',
    'mission.open': '打开宝箱：点提示',
    'mission.tower.go.out': '抬头看大门，点钩爪按钮勾住门边',
    'mission.tower.card.done.text': '点一下钩爪按钮，它会把你拉向墙壁、平台和任何咬得住的东西。大门开了，高高悬在山谷之上。',
    'notice.hearthLends': '炉火借你一身火力。点那团大火焰！',
    'notice.hearthDoused': '火塘熄灭了。重新点燃它。',
    'notice.power.hook': '余烬钩爪归你了！看向悬崖或高塔，点一下钩爪按钮飞速拉过去。按住，途中松开就能荡出去。悬挂时点跳跃跃起，向后拉摇杆落下。',
    'kite.word.fly': '看向哪里就飞向哪里，往下看可俯冲。点跳跃收起风筝。',
    'kite.word.again': '想再飞，就从高处跳下，在空中再点跳跃。',
    'notice.power.glider': '余烬风筝归你了！从高处跳下，再点一次跳跃就能滑翔。向下看俯冲，向上看爬升。',
  },
};
