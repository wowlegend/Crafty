// strings.js — the words every mission shares, merged with each mission's own (missions/<id>/words.js) when their chunk
// installs (missions/missions.js). A line needed before then (the ward's refusals) is in i18n/strings.js.
export const MISSION_STRINGS = {
  en: {
    'mission.open': 'open the chest: Talk (G)',
    // The first dragon's fall (world/bossSystem.js), once the giant's treasure is what ends the story.
    'mission.dragon.fellFirst': 'The dragon has fallen',
    'mission.dragon.fellFirst.text': 'The land is safe. One thing is left: the treasure on the sleeping island.',
    'mission.dragon.fell': 'The dragon has fallen',
    'mission.dragon.fell.text': 'The land is safe, and nothing on the frontier is left to fear. For now.',
    'mission.new': 'A new adventure',
    'compass.next': 'THIS WAY {m}m',
    'rematch.bell': 'The Silt Warden',
    'rematch.mirror': 'The Gloam',
    'rematch.ask': 'Fight {boss} again, at strength {n}',
    'rematch.stones': 'Where each boss fell, a stone now stands. Talk at one to fight it again, stronger every time.',
    'rematch.won': '{boss} falls again. +{coins} coins, and it will come back stronger.',
  },
  'zh-CN': {
    'mission.open': '打开宝箱：对话（G）',
    'mission.dragon.fellFirst': '巨龙倒下了',
    'mission.dragon.fellFirst.text': '这片土地安全了。只剩下一件事：沉睡之岛上的宝藏。',
    'mission.dragon.fell': '巨龙倒下了',
    'mission.dragon.fell.text': '这片土地安全了，边境上再没有什么可怕的东西。至少现在没有。',
    'mission.new': '新的冒险',
    'compass.next': '往这边 {m}米',
    'rematch.bell': '淤泥守卫',
    'rematch.mirror': '幽影',
    'rematch.ask': '再战{boss}，强度 {n}',
    'rematch.stones': '每个首领倒下的地方都立起了一块石头。在石头旁对话，就能再战一次，它每次都会更强。',
    'rematch.won': '{boss}再次倒下。+{coins} 金币，它还会变得更强。',
  },
};
