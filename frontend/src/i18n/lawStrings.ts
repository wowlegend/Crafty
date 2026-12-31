// lawStrings.ts: what a land under a law is called (world/law.ts), merged as one is opened (night/openLaw.ts).
import type { LinesOf } from './strings.ts';

export const LAW_STRINGS = {
  en: { 'law.winter': 'The Long Winter', 'law.moon': 'The Near Moon', 'law.bloom': 'The Great Bloom', 'law.ash': 'The Land Without Colour', 'law.ember': 'The Ember Sky', 'law.flood': 'The Drowned Year', 'law.mirror': 'The Mirror Land', 'law.night': 'The Night Without End', 'law.wind': 'The Great Wind', 'law.caps': 'The Great Caps', 'law.deep': 'The Sea Overhead', 'law.above': 'The Valley Above' },
  'zh-CN': { 'law.winter': '漫长的冬天', 'law.moon': '近月之地', 'law.bloom': '繁花之年', 'law.ash': '失色之地', 'law.ember': '余烬天空', 'law.flood': '沉没之年', 'law.mirror': '镜之地', 'law.night': '永夜之地', 'law.wind': '大风之地', 'law.caps': '巨菇之地', 'law.deep': '头顶之海', 'law.above': '天上山谷' },
} as const;
export type LawLine = LinesOf<typeof LAW_STRINGS>;
