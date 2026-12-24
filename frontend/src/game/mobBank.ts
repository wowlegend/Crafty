// mobBank.ts: what a kill banks into the ember bar (game/ember.ts). A mob's type says its own (MOB_TYPES); the bosses and the dragons are no type of mob and
// go by name.
import { MOB_TYPES } from './mobTypes.ts';

const PER_KILL_DEFAULT = 12;
const BOSS_BANK = 60;

export const bankForKill = (mobType: string): number => (/boss|dragon/i.test(mobType) ? BOSS_BANK : MOB_TYPES[mobType]?.bank ?? PER_KILL_DEFAULT);
