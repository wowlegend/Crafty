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
  },
  'zh-CN': {
    'mission.open': '打开宝箱：对话（G）',
    'mission.dragon.fellFirst': '巨龙倒下了',
    'mission.dragon.fellFirst.text': '这片土地安全了。只剩下一件事：沉睡之岛上的宝藏。',
    'mission.dragon.fell': '巨龙倒下了',
    'mission.dragon.fell.text': '这片土地安全了，边境上再没有什么可怕的东西。至少现在没有。',
  },
};
