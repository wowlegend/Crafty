// mobName.ts — a monster's name as the player reads it, in their language: its kind's, or "Blood Husk" for one the blood
// moon brought and "Blood Lord" for its leaders. Every nametag asks every frame, so an answer is kept until the language
// changes; one that its table did not hold yet (a chunk still on its way) is not.
import { MOB_TYPES } from './mobTypes.ts';
import { STRINGS } from '../i18n/strings.js';
import { t } from '../i18n/i18n.js';
import { useGameStore } from '../store/useGameStore.jsx';

const TABLES: Record<string, object | undefined> = STRINGS;
const plain = new Map<string, string>(), blood = new Map<string, string>();
let lord: string | null = null, locale: string | null = null;

const known = (key: string) => key in (TABLES[locale ?? 'en'] ?? STRINGS.en);

export function mobName(type: string, rank: string | null = null): string {
  const now = useGameStore.getState().locale || 'en';
  if (now !== locale) { locale = now; plain.clear(); blood.clear(); lord = null; }
  if (rank === 'bloodlord') {
    if (lord) return lord;
    const name = t('blood.lord');
    if (known('blood.lord')) lord = name;
    return name;
  }
  const kept = rank === 'blood' ? blood : plain;
  const had = kept.get(type);
  if (had) return had;
  const key = `mob.${type}.one`;
  let name = key in STRINGS.en ? t(key) : MOB_TYPES[type]?.displayName ?? (type ? type.charAt(0).toUpperCase() + type.slice(1) : 'Unknown');
  if (rank === 'blood') name = t('blood.name', { name });
  if (known(key) && (rank !== 'blood' || known('blood.name'))) kept.set(type, name);
  return name;
}
