// strings.ts — the words every mission shares, merged with each mission's own (missions/<id>/words.ts) when their chunk
// installs (missions/missions.js). A line needed before then (the ward's refusals) is in i18n/strings.js.
import type { Words } from './types.ts';

export const MISSION_STRINGS = {
  en: {
    'mission.open': 'open the chest: Talk (G)',
  },
  'zh-CN': {
    'mission.open': '打开宝箱：对话（G）',
  },
} satisfies Words;
