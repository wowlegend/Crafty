import type { Say } from '../../i18n/i18n.ts';
import { toVillage } from '../invited.ts';
import type { Problem } from '../session.ts';

/** What is said otherwise of a world open to all than of a friend's. */
const OF_WORLDS = ['offline', 'version', 'full', 'lost', 'closed', 'removed', 'gone'] as const;
/** Why it did not work or is over, in a friend's world or in one open to all. */
export function sayWhy(t: Say, problem: Problem, open: boolean): string {
  if (open && toVillage && (problem === 'spent' || problem === 'used' || problem === 'full' || problem === 'closed' || problem === 'removed')) return t(`coop.village.${problem}`);
  if (problem === 'ended') return t('coop.village.ended');
  if (problem === 'spent' || problem === 'used' || problem === 'idle') return t(`coop.world.why.${problem}`); // only what stands on our server has a day's end, or sends a page home that nobody sits at
  const own = OF_WORLDS.find((p) => open && p === problem);
  return own ? t(`coop.world.why.${own}`) : t(`coop.why.${problem}`);
}
