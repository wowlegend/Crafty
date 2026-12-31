// danceStrings.ts: the words of the dances, merged into the game's as their bar and their tunes load (i18n.ts mergeStrings).
export const DANCE_STRINGS = {
  en: {
    'dance.dance': 'Dance', 'dance.after': 'Night {n}',
    'dance.jig': 'The jig', 'dance.twist': 'The twist', 'dance.hen': 'The hen', 'dance.shuffle': 'The shuffle', 'dance.roof': 'Hands up', 'dance.fox': 'The fox', 'dance.golem': 'The golem', 'dance.floor': 'The floor', 'dance.top': 'The top',
    'dance.learnt': 'The night taught you a dance: {dance}. Press {Y}', 'dance.learntMany': 'The nights you held taught you {n} dances. Press {Y}',
    'dance.fromSinger': 'The singer on the road taught you a dance: {dance}',
    'dance.notHere': 'To dance, stand still on your own two feet',
  },
  'zh-CN': {
    'dance.dance': '跳舞', 'dance.after': '第{n}夜',
    'dance.jig': '吉格舞', 'dance.twist': '扭扭舞', 'dance.hen': '母鸡舞', 'dance.shuffle': '曳步舞', 'dance.roof': '举手舞', 'dance.fox': '狐舞', 'dance.golem': '石像舞', 'dance.floor': '地板舞', 'dance.top': '陀螺舞',
    'dance.learnt': '这一夜教会了你一支舞：{dance}。按{Y}', 'dance.learntMany': '你守过的夜教会了你{n}支舞。按{Y}',
    'dance.fromSinger': '路上的歌者教会了你一支舞：{dance}',
    'dance.notHere': '要跳舞，先站稳在自己的脚上',
  },
} as const;
