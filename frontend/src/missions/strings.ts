// strings.ts — the words every mission shares, merged with each mission's own (missions/<id>/words.ts) when their chunk
// installs (missions/missions.js). A line needed before then (the ward's refusals) is in i18n/strings.js.
import type { Words } from './types.ts';

export const MISSION_STRINGS = {
  en: {
    'mission.open': 'open the chest: Talk (G)',
    'mission.byFriend': 'A friend won this for your world, and the reward is yours too.',
    'mission.new': 'A new adventure',
    'mend.done': 'What was broken is mended',
    'compass.next': 'THIS WAY {m}m',
    'rematch.bell': 'The Silt Warden',
    'rematch.mirror': 'The Gloam',
    'rematch.ask': 'Fight {boss} again, at strength {n}',
    'rematch.stones': 'Where each boss fell, a stone now stands. Talk at one to fight it again, stronger every time.',
    'rematch.won': '{boss} falls again. +{coins} coins, and it will come back stronger.',
  },
  'zh-CN': {
    'mission.open': '打开宝箱：对话（G）',
    'mission.byFriend': '朋友替你的世界赢下了这一关，奖励也有你一份。',
    'mission.new': '新的冒险',
    'mend.done': '破碎之处，重归完整',
    'compass.next': '往这边 {m}米',
    'rematch.bell': '淤泥守卫',
    'rematch.mirror': '幽影',
    'rematch.ask': '再战{boss}，强度 {n}',
    'rematch.stones': '每个首领倒下的地方都立起了一块石头。在石头旁对话，就能再战一次，它每次都会更强。',
    'rematch.won': '{boss}再次倒下。+{coins} 金币，它还会变得更强。',
  },
} satisfies Words;
