// touchStrings.js — the lines a touch device reads in place of ones that name a keyboard key or a mouse button
// (i18n.js t). Loaded only on a touch device (App.jsx), so the boot chunk carries none of them. A line that was only
// keys is empty: its footer hides (empty:hidden) and the panel's own close button stays. The night chunk's lines
// (night/nightStrings.js) are here too: t() reads this table first whichever chunk merged the base line.

export const TOUCH_STRINGS = {
  en: {
    // The roar is held on its ring sector, the other three are tapped (ui/TouchControls.jsx).
    'notice.aspect.roar': 'Wildheart: hold it on the Aspect ring to roar',
    'notice.aspect.grab': 'Voidhand: tap it on the Aspect ring to grab and throw',
    'notice.aspect.snare': 'Soulbind: tap it on the Aspect ring to snare and fuse',
    'notice.aspect.imbue': 'Elemancer: tap it on the Aspect ring to imbue a cast',
    'villager.greet.chests': 'Unopened chests hold rich loot. Stand close and tap to open!',
    'panel.footer.gear': 'Tap gear to equip • Tap equipped gear to unequip',
    'panel.footer.spells': 'The Cast button casts the selected spell',
    'panel.footer.build': '', 'panel.footer.settings': '', 'panel.footer.journal': '',
    // The night chunk's lines (night/nightStrings.js).
    'notice.hearthLends': 'The Hearth lends you its fire. Hold Wildheart.',
    'notice.hearthDoused': 'The Hearth is out. Light it again.',
    'spine.takeHint': 'Talk again to take it on.',
    'notice.power.hook': 'The Ember Hook is yours! Look at a cliff or a tower and tap the hook button to zip to it. Hold it and let go halfway to swing. Hanging there, Jump leaps and pulling back drops.',
    'kite.word.fly': 'Turn by looking. Look down to dive. Tap Jump to fold the kite.',
    'kite.word.again': 'To fly again, jump from somewhere high and tap Jump in the air.',
    'notice.power.glider': 'The Ember Kite is yours! Jump from somewhere high, then tap Jump again to sail. Look down to dive, up to climb.',
  },
  'zh-CN': {
    'notice.aspect.roar': '狂野之心已解锁：在化身之力轮盘上按住它来咆哮',
    'notice.aspect.grab': '虚空之手已解锁：在化身之力轮盘上点它来抓取并投掷',
    'notice.aspect.snare': '灵缚已解锁：在化身之力轮盘上点它来束缚与融合',
    'notice.aspect.imbue': '元素使已解锁：在化身之力轮盘上点它来为法术灌注',
    'villager.greet.chests': '未开启的宝箱里藏着丰厚的战利品。靠近后点一下就能打开！',
    'panel.footer.gear': '点击装备以穿戴 • 点击已穿戴的装备以卸下',
    'panel.footer.spells': '“施法”按钮施放所选法术',
    'panel.footer.build': '', 'panel.footer.settings': '', 'panel.footer.journal': '',
    'notice.hearthLends': '炉火借你一身火力。按住狂野之心。',
    'notice.hearthDoused': '火塘熄灭了。重新点燃它。',
    'spine.takeHint': '再次交谈即可接下任务。',
    'notice.power.hook': '余烬钩爪归你了！看向悬崖或高塔，点一下钩爪按钮飞速拉过去。按住，途中松开就能荡出去。悬挂时点跳跃跃起，向后拉摇杆落下。',
    'kite.word.fly': '看向哪里就飞向哪里，往下看可俯冲。点跳跃收起风筝。',
    'kite.word.again': '想再飞，就从高处跳下，在空中再点跳跃。',
    'notice.power.glider': '余烬风筝归你了！从高处跳下，再点一次跳跃就能滑翔。向下看俯冲，向上看爬升。',
  },
};
