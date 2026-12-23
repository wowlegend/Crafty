// mobName.ts — a monster's name as the player reads it, in their language: its kind's, or "Blood Husk" for one the blood
// moon brought and "Blood Lord" for its leaders.
import { mobNoun } from './questText.js';

type T = (key: string, vars?: Record<string, unknown>) => string;

export function mobName(t: T, locale: string, type: string, rank: string | null = null): string {
  if (rank === 'bloodlord') return t('blood.lord');
  const name = mobNoun(t, locale, type, 1);
  return rank === 'blood' ? t('blood.name', { name }) : name;
}
