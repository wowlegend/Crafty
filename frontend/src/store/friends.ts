// friends.ts: what a world shared with friends changes here (net/).
import type { Duel } from '../net/duel.ts';
import type { Carries } from '../net/carry.ts';
import type { Slice } from './gameState.ts';

export interface FriendsFields {
  /** The friendly battle, or null. */
  duel: Duel | null;
  /** Who has whom on their shoulders (net/carry.ts), or null for nobody. */
  carries: Carries | null;
}

export const friends = () => ({
  // The friend whose world this page shows has closed it, or the link was lost: the way home is up.
  visitOver: false,
  // The friendly battle (net/duel.ts), whole or null, and whether this player fights in it.
  duel: null,
  carries: null,
  sparring: false,
}) satisfies Slice;
