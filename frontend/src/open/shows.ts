// shows.ts: what a stranger's powers may put before the others' eyes. Their page says what it shows and where, and it may be a changed one:
// what is not near them is nobody's to see, and what flashes, shakes and booms comes no oftener than a hard fight makes it. What a page
// then lets through of all of them together is its own to say (net/gentle.ts).
import { allowance } from '../net/allowance.ts';
import type { PlayerId } from '../net/messages.ts';
import { NOTE } from '../powers/notes.ts';
import type { Point, Triple } from '../types/place.ts';

/** Further from its caster than this no power reaches, metres. */
const REACH_M = 60;
/** Where in a note its place begins; one that has none is worn or held. */
const PLACE = new Map<number, number>([
  [NOTE.picture, 3], [NOTE.flight, 3], [NOTE.patch, 2], [NOTE.pillar, 2], [NOTE.hole, 1], [NOTE.shade, 3], [NOTE.idol, 2], [NOTE.spike, 1], [NOTE.sea, 1],
  [NOTE.sky, 2], [NOTE.arms, 2], [NOTE.thrown, 2], [NOTE.sound, 2], [NOTE.goesOff, 2], [NOTE.pounds, 2], [NOTE.held, 0], [NOTE.worn, 0], [NOTE.great, 0], [NOTE.lit, 0],
]);
/** How many of each a second: all of them (a page tells 150), what is heard, what bursts, and what is called down on a whole place. */
const LIMITS: readonly { of(kind: number): boolean; most: number }[] = [
  { of: () => true, most: 180 },
  { of: (k) => k === NOTE.sound, most: 20 },
  { of: (k) => k === NOTE.goesOff || k === NOTE.pounds || k === NOTE.arms, most: 8 },
  { of: (k) => k === NOTE.sky || k === NOTE.great || k === NOTE.idol || k === NOTE.hole, most: 2 },
];

export function makeShows() {
  const spent = new Map<PlayerId, ReturnType<typeof allowance>[]>();
  return {
    /** Of the notes that `from`, who stands at `by`, told from `o`: those that the others are to see. */
    pass(from: PlayerId, by: Point, o: Triple, notes: readonly number[][]) {
      let past = spent.get(from);
      if (!past) spent.set(from, past = LIMITS.map(({ most }) => allowance(most, () => false)));
      return notes.filter((n) => {
        const at = PLACE.get(n[0]);
        if (at === undefined || (at > 0 && !(Math.hypot(o[0] + n[at] / 10 - by.x, o[2] + n[at + 2] / 10 - by.z) < REACH_M))) return false;
        return LIMITS.every(({ of }, i) => !of(n[0]) || past[i]() <= 0);
      });
    },
    left(from: PlayerId) { spent.delete(from); },
  };
}
