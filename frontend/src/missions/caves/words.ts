// words.ts: what the caves say (caves.ts).
import type { LinesOf } from '../../i18n/strings.ts';

export const WORDS = {
  en: {
    'mission.cave.found': 'A cave',
    'mission.cave.found.text': 'Ore glows in the dark down here. Follow the light, and strike what shines.',
    'mission.cave.sleeps': 'Something big is asleep by the best of the ore, and running feet wake it. Come with a heavy blow held ready: you tread softly, and it lands hard.',
    'mission.cave.wakes': '{name} wakes',
    'mission.cave.iron': 'Ironheart',
    'mission.cave.gold': 'Goldheart',
    'mission.cave.diamond': 'Diamondheart',
    'mission.cave.won': 'The vein is yours',
    'mission.cave.won.text': '{name} has fallen. Its heart was {n} {ore}, and nothing guards the rest.',
    'mission.cave.ore.iron': 'iron',
    'mission.cave.ore.gold': 'gold',
    'mission.cave.ore.diamond': 'diamonds',
  },
  'zh-CN': {
    'mission.cave.found': '一处洞穴',
    'mission.cave.found.text': '矿石在黑暗里发着光。跟着光走，看见发亮的就敲。',
    'mission.cave.sleeps': '最好的矿脉旁睡着一个大家伙，跑近了会吵醒它。按住重击再走过去：脚步轻，第一下也打得狠。',
    'mission.cave.wakes': '{name}醒了',
    'mission.cave.iron': '铁心巨像',
    'mission.cave.gold': '金心巨像',
    'mission.cave.diamond': '钻心巨像',
    'mission.cave.won': '矿脉归你了',
    'mission.cave.won.text': '{name}倒下了。它的心是{n}块{ore}，剩下的矿再没有谁守着。',
    'mission.cave.ore.iron': '铁',
    'mission.cave.ore.gold': '金',
    'mission.cave.ore.diamond': '钻石',
  },
};
export type CaveLine = LinesOf<typeof WORDS>;
