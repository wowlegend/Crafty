// words.ts: what the statues' secrets say (secrets.ts).
import type { LinesOf } from '../../i18n/strings.ts';

export const WORDS = {
  en: {
    'secret.owl.asleep': 'The stone owl is asleep. Owls hunt at night.',
    'secret.owl.awake': 'The stone owl is awake, and it is staring at something.',
    'secret.owl.ran': 'A golden mouse! Follow the owl\'s eyes: they never lose it.',
    'secret.owl.home': 'The mouse has gone to ground, and something is coming up.',
    'secret.owl.rune': 'The mouse was keeping a rune, and it is yours now.',
    'secret.owl.coins': 'The mouse was keeping {coins} coins, and they are yours now.',
  },
  'zh-CN': {
    'secret.owl.asleep': '石头猫头鹰睡着了。猫头鹰在夜里捕猎。',
    'secret.owl.awake': '石头猫头鹰醒了，正盯着什么东西。',
    'secret.owl.ran': '一只金色的老鼠！跟着猫头鹰的目光走，它从不跟丢。',
    'secret.owl.home': '老鼠钻进了地里，有什么东西正在升上来。',
    'secret.owl.rune': '老鼠守着一枚符文，现在它是你的了。',
    'secret.owl.coins': '老鼠守着 {coins} 枚金币，现在都是你的了。',
  },
};
export type SecretLine = LinesOf<typeof WORDS>;
