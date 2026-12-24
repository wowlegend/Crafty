/** Messages a second one friend's browser may send: a busy fight is under a hundred, a broken page has no end. */
export const WORDS_PER_S = 600;
/** How many seconds of what a friend may say a break can hold back: net/relay.ts keeps 4000 words, and a second's is WORDS_PER_S. */
const SAVED_S = 7;

/**
 * So many a second from one friend's browser. A line that `mends` itself brings all of a break in one breath, so there what was not
 * asked for is saved up, and never more than SAVED_S. Take `more`; answers how far past what is allowed that is, 0 or less for not at all.
 */
export function allowance(perSecond: number, mends: () => boolean) {
  let at = -Infinity, taken = 0, allowed = 0;
  return (more = 1) => {
    const t = performance.now(), gone = t - at;
    if (gone > 1000) { allowed = Math.min(mends() ? perSecond * SAVED_S : perSecond, Math.max(0, allowed - taken) + perSecond * gone / 1000); at = t; taken = 0; }
    return (taken += more) - allowed;
  };
}
