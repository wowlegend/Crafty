// bow.ts: after a storm a rainbow stands on the land, with its feet on the ground, and whoever steps into one is carried over it to the other. What
// everybody has always said is true: there is gold at the end of it, once for each one ridden to the end.
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import { climateNoise, getClimateSeed, surfaceBlockAt } from '../../world/climate.ts';
import { woodland } from '../../world/treePlanting.ts';
import { HEARTH_BRAZIER } from '../../world/homeAnchor.ts';
import { owe } from '../../powers/book.ts';
import { CYCLE_UNITS } from '../../game/dayNight.ts';
import type { Point } from '../../types/place.ts';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import { astray, borneAlong, bowsNear, clears, dayOf, footAt, shows, type Bow, type Footing } from './bowWay.ts';
import type { Shared } from './kind.ts';
import { lies } from './stars.ts';

/** How far off one is drawn, metres. */
export const BOW_SEEN_M = 1500;
const AGAIN_M = 90, FOOT_M = 6, TOLD_M = 480, HINT_M = 55;
/** How long a look for them takes at most, ms, four times a second. */
const LOOK_MS = 4;
const COINS = 90, XP = 80;
/** Whoever steps off it comes down softly for this long, seconds, no faster than this, m/s. */
const DOWN_S = 24, SOFT = 6, HOLDS_S = 2.5, LOST_M = 25;
/** The scale it sings under a rider, a note to a stretch of it: up to its crown, and down again. */
const NOTES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 21, 19, 16, 14, 12, 9, 7, 4, 2, 0, 12].map((n) => 2 ** (n / 12));

/** In a clearing, where its light is seen on the ground. */
const foot: Footing = (x, z, open) => (open && woodland(climateNoise(), x, z) > -0.1 ? null : lies(x, z));
const clock = () => worldNow() / 1000;

export function makeBow({ say, sound, once, away, boards }: Shared) {
  let near: readonly Bow[] = [], from: { x: number; z: number; day: number; seed: number } | null = null, ride: { q: Bow; from: 0 | 1; since: number; note: number } | null = null, down = -1e9, spent = false, search: ReturnType<typeof bowsNear> | null = null;
  const by: Point = { x: 0, y: 0, z: 0 };
  const leave = () => { if (!ride) return; ride = null; down = clock(); spent = true; }; // and has to step out of its foot before it takes them again
  const there = () => shows(getClimateSeed(), useGameStore.getState().gameTime ?? 0);
  function home(q: Bow, end: Point) {
    leave();
    const s = useGameStore.getState(), first = !s.travelGear.bows, seed = getClimateSeed(), what = `bow ${q.key}`;
    if (wasPaid(s.travelGear, seed, what)) return;
    s.addCoins?.(COINS); s.grantXP?.(XP, 'Quest');
    const st = useGameStore.getState();
    useGameStore.setState({ ...(st.isAlive !== false && { playerHealth: st.maxHealth ?? st.playerHealth, mana: st.maxMana ?? st.mana }), travelGear: { ...st.travelGear, bows: (st.travelGear.bows ?? 0) + 1, paid: withPaid(st.travelGear, seed, what) }, ...(first && { runeBook: owe(st.runeBook, st.level) }), missionCard: { id: 'secret.bow.won', at: worldNow() } });
    sound('starTaken', end, 1, 40);
    say(first ? 'secret.bow.rune' : 'secret.bow.coins', { coins: COINS });
    if (first) say('notice.rune', { key: 'K' });
  }
  return {
    /** The bows in sight: a new list when one comes or goes. */
    near: () => near,
    /** How plainly they stand now, 0 to 1: one that is being ridden stays until its rider is over. */
    shows: () => (ride ? Math.max(0.75, there()) : there()),
    /** How far along the player is, 0 to 1, or -1 when they are not on one. */
    riding: () => (ride ? Math.min(1, (clock() - ride.since) / ride.q.secs) : -1),
    /** Four times a second. */
    tick() {
      const st = useGameStore.getState(), t = st.gameTime ?? 0, seed = getClimateSeed(), day = dayOf(t), k = there(), p = me();
      const clear = clears(seed, day), soon = clear !== null && t / CYCLE_UNITS - day > clear - 0.05 && t / CYCLE_UNITS - day < clear + 0.1;
      if (k === 0 && !ride && !soon) { if (near.length) near = []; from = search = null; return; }
      if (!ride && (!from || from.day !== day || from.seed !== seed || away(p, from) > AGAIN_M)) {
        from = { x: p.x, z: p.z, day, seed };
        search = bowsNear(seed, day, HEARTH_BRAZIER, from, BOW_SEEN_M, foot, (x, z) => surfaceBlockAt(x, z).groundY);
      }
      for (const until = performance.now() + LOOK_MS; search && performance.now() < until;) {
        const { done, value } = search.next();
        if (!done) continue;
        search = null;
        if (value.length !== near.length || value.some((q, i) => q.key !== near[i]!.key)) near = value;
      }
      if (ride) {
        const n = Math.floor(((clock() - ride.since) / ride.q.secs) * (NOTES.length - 1));
        if (n !== ride.note && n < NOTES.length) { ride.note = n; sound('bowNote', p, NOTES[n]!, 60); }
        return;
      }
      if (k < 0.5 || st.isAlive === false) return;
      let inside = false;
      for (const q of near) {
        const d = Math.min(away(p, q.a), away(p, q.b));
        if (d < TOLD_M && once(`${q.key} bow`)) say('secret.bow.seen');
        if (d < HINT_M && once('bow foot')) say('secret.bow.hint');
        const at = footAt(q, p, FOOT_M);
        if (at === null) continue;
        inside = true;
        if (spent || !boards()) continue;
        ride = { q, from: at, since: clock(), note: -1 };
        if (once('bow rides')) say('secret.whale.taken');
        return;
      }
      spent &&= inside;
    },
    /** How it carries this player, m/s, or null. */
    carry(p: Readonly<Point>) {
      if (!ride) return null;
      const t = clock() - ride.since, { q } = ride, end = ride.from ? q.a : q.b;
      if (t > 3 && astray(q, ride.from, t, p) > LOST_M) { leave(); return null; } // held up by something, or set down elsewhere
      if (t >= q.secs + 0.4) { home(q, end); return null; }
      return borneAlong(q, ride.from, t, p, by);
    },
    /** They jump off: not in the first moments, when they still ran and jumped to get here. */
    leave() { if (ride && clock() - ride.since > HOLDS_S) leave(); },
    soft: () => (clock() - down < DOWN_S ? SOFT : Infinity),
    reset() { near = []; from = search = null; ride = null; down = -1e9; spent = false; },
  };
}
export type Bows = ReturnType<typeof makeBow>;
