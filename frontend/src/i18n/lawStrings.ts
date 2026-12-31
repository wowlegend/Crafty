// lawStrings.ts: what a land under a law is called (world/law.ts), merged as one is opened (night/openLaw.ts).
import type { LinesOf } from './strings.ts';

export const LAW_STRINGS = {
  en: { 'law.winter': 'The Long Winter', 'law.moon': 'The Near Moon', 'law.bloom': 'The Great Bloom', 'law.ash': 'The Land Without Colour', 'law.ember': 'The Ember Sky', 'law.flood': 'The Drowned Year', 'law.mirror': 'The Mirror Land', 'law.night': 'The Night Without End', 'law.wind': 'The Great Wind', 'law.caps': 'The Great Caps', 'law.deep': 'The Sea Overhead', 'law.above': 'The Valley Above',
    'act.law.winter': 'Fly to the Long Winter', 'act.law.moon': 'Fly to the Near Moon', 'act.law.bloom': 'Fly to the Great Bloom', 'act.law.ash': 'Fly to the Land Without Colour', 'act.law.ember': 'Fly to the Ember Sky', 'act.law.flood': 'Fly to the Drowned Year', 'act.law.mirror': 'Fly to the Mirror Land', 'act.law.night': 'Fly to the Night Without End', 'act.law.wind': 'Fly to the Great Wind', 'act.law.caps': 'Fly to the Great Caps', 'act.law.deep': 'Fly to the Sea Overhead', 'act.law.above': 'Fly to the Valley Above' },
  'zh-CN': { 'law.winter': '漫长的冬天', 'law.moon': '近月之地', 'law.bloom': '繁花之年', 'law.ash': '失色之地', 'law.ember': '余烬天空', 'law.flood': '沉没之年', 'law.mirror': '镜之地', 'law.night': '永夜之地', 'law.wind': '大风之地', 'law.caps': '巨菇之地', 'law.deep': '头顶之海', 'law.above': '天上山谷',
    'act.law.winter': '飞往漫长的冬天', 'act.law.moon': '飞往近月之地', 'act.law.bloom': '飞往繁花之年', 'act.law.ash': '飞往失色之地', 'act.law.ember': '飞往余烬天空', 'act.law.flood': '飞往沉没之年', 'act.law.mirror': '飞往镜之地', 'act.law.night': '飞往永夜之地', 'act.law.wind': '飞往大风之地', 'act.law.caps': '飞往巨菇之地', 'act.law.deep': '飞往头顶之海', 'act.law.above': '飞往天上山谷' },
} as const;
export type LawLine = LinesOf<typeof LAW_STRINGS>;
