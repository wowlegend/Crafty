// gyre.ts: a storm that walks the desert, and another the snow: seen from two kilometres off, it takes whoever steps into its wall round and up
// and sets them down in its eye, where it is still and the light that keeps the storm going hangs over the ground. Whoever takes that is paid for it, once a storm.
// And the way out is through the wall again, high into the air.
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { leaderNow, worldNow } from '../../game/worldClock.ts';
import { climateNoise, getClimateSeed, surfaceBlockAt } from '../../world/climate.ts';
import { nearestLandmark } from '../../world/shrines.ts';
import { BLOCK_ID } from '../../world/blockIds.ts';
import { woodland } from '../../world/treePlanting.ts';
import { HEARTH_BRAZIER } from '../../world/homeAnchor.ts';
import { owe } from '../../powers/book.ts';
import { CYCLE_UNITS } from '../../game/dayNight.ts';
import type { Point } from '../../types/place.ts';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import type { Shared } from './kind.ts';
import { sitesHere } from '../ward.ts';
import { catches, drives, EDGE, EYE, gyresNear, lost, ROUND, stands, UNDER, walks, WHIRL_S, type Country, type Gyre, type Whirl } from './gyreWay.ts';

/** How far off one is drawn, metres. */
export const GYRE_SEEN_M = 1900;
const AGAIN_M = 120, TOLD_M = 520, HINT_M = 75, TAKES_M = 5, LOOK_MS = 3;
const COINS = 100, XP = 90;
/** Whoever is let go of comes down softly for this long, seconds, no faster than this, m/s; and is not taken again for as long as it says. */
const DOWN_S = 20, SOFT = 7, RESTS_S = 5, HOLDS_S = 2, LOST_M = 26;

const ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY;
const country: Country = (x, z, middle) => {
  const here = surfaceBlockAt(x, z), kind = here.isWater ? null : here.surfaceBlock === BLOCK_ID.sand && (here.biome === 'desert' || here.biome === 'mesa') ? 'sand' : here.surfaceBlock === BLOCK_ID.snow ? 'snow' : null;
  if (!kind || woodland(climateNoise(), x, z) > 0.4) return null; // a wood would hide it
  if (!middle) return kind;
  if (nearestLandmark(x, z, 2)) return null;
  for (const s of Object.values(sitesHere())) if (s && Math.hypot(x - s.x, z - s.z) < ROUND + 70) return null;
  return kind;
};
const clock = () => worldNow() / 1000;
/** The time a storm walks by, seconds: every friend's page has its own clock, and all of them see it, and meet in it, in one place. */
const walksBy = () => leaderNow() / 1000;

export function makeGyre({ say, sound, once, away, boards }: Shared) {
  let near: readonly Gyre[] = [], from: { x: number; z: number; day: number; seed: number } | null = null, whirl: { q: Gyre; w: Whirl; since: number } | null = null, down = -1e9, search: ReturnType<typeof gyresNear> | null = null;
  const by: Point = { x: 0, y: 0, z: 0 }, taken = new Set<string>();
  const leave = () => { if (whirl) { whirl = null; down = clock(); } };
  const shows = () => { const t = (useGameStore.getState().gameTime ?? 0) / CYCLE_UNITS; return stands(t - Math.floor(t)); };
  const at = (q: Gyre): Point => { const p = walks(q, walksBy()); return { x: p.x, y: ground(p.x, p.z), z: p.z }; };
  function take(q: Gyre, p: Point) {
    taken.add(q.key);
    const s = useGameStore.getState(), first = !s.travelGear.gyres;
    s.addCoins?.(COINS); s.grantXP?.(XP, 'Quest');
    const st = useGameStore.getState();
    useGameStore.setState({ ...(st.isAlive !== false && { playerHealth: st.maxHealth ?? st.playerHealth, mana: st.maxMana ?? st.mana }), travelGear: { ...st.travelGear, gyres: (st.travelGear.gyres ?? 0) + 1, paid: withPaid(st.travelGear, getClimateSeed(), `gyre ${q.key}`) }, ...(first && { runeBook: owe(st.runeBook, st.level) }), missionCard: { id: 'secret.gyre.won', at: worldNow() } });
    sound('starTaken', p, 0.8, 40);
    say(first ? 'secret.gyre.rune' : 'secret.gyre.coins', { coins: COINS });
    if (first) say('notice.rune', { key: 'K' });
  }
  return {
    /** The storms in sight: a new list when one comes or goes. */
    near: () => near,
    shows, at,
    /** Whether its light still hangs in its eye. */
    has: (q: Gyre) => !taken.has(q.key),
    /** How far into the wall of one a place is, 0 to 1: how thick what flies there is. */
    thick(p: Readonly<Point>) {
      let most = 0;
      for (const q of near) { const m = walks(q, walksBy()), off = Math.hypot(p.x - m.x, p.z - m.z), k = Math.min((off - EYE) / 6, (EDGE + 8 - off) / 12, 1); if (k <= most) continue; const up = p.y - ground(p.x, p.z); if (up < 60 && up > UNDER) most = k; }
      return most * shows();
    },
    /** How far through a whirl the player is, 0 to 1, or -1. */
    whirling: () => (whirl ? Math.min(1, (clock() - whirl.since) / WHIRL_S[whirl.w.way]) : -1),
    /** Four times a second. */
    tick() {
      const st = useGameStore.getState(), seed = getClimateSeed(), day = Math.floor((st.gameTime ?? 0) / CYCLE_UNITS), p = me();
      if (!whirl && (!from || from.day !== day || from.seed !== seed || away(p, from) > AGAIN_M)) {
        from = { x: p.x, z: p.z, day, seed };
        search = gyresNear(seed, day, HEARTH_BRAZIER, from, GYRE_SEEN_M, country);
      }
      for (const until = performance.now() + LOOK_MS; search && performance.now() < until;) {
        const { done, value } = search.next();
        if (!done) continue;
        search = null;
        for (const q of value) if (wasPaid(useGameStore.getState().travelGear, getClimateSeed(), `gyre ${q.key}`)) taken.add(q.key);
        if (value.length !== near.length || value.some((q, i) => q.key !== near[i]!.key)) near = value;
      }
      if (whirl || shows() < 0.6 || st.isAlive === false) return;
      for (const q of near) {
        const m = at(q), off = away(p, m);
        if (off < TOLD_M && once(`${q.key} gyre`)) say(q.kind === 'sand' ? 'secret.gyre.sand' : 'secret.gyre.snow');
        if (off < HINT_M && off > EDGE && !taken.has(q.key) && once('gyre wall')) say('secret.gyre.hint');
        if (off < TAKES_M && Math.abs(p.y - m.y) < 7 && !taken.has(q.key)) { take(q, p); return; }
        const way = off < EDGE ? catches(off, p.y - ground(p.x, p.z)) : null;
        if (!way || clock() - down < RESTS_S || !boards()) continue;
        whirl = { q, since: clock(), w: { since: walksBy(), way, angle: Math.atan2(p.z - m.z, p.x - m.x), off, y: p.y } };
        sound('wingFlap', p, 0.7, 60);
        if (once('gyre takes')) say('secret.whale.taken');
        return;
      }
    },
    /** How it carries this player, m/s, or null. */
    carry(p: Readonly<Point>) {
      if (!whirl) return null;
      const { q, w, since } = whirl, s = clock() - since, t = walksBy();
      w.since = t - s; // how long it has had them is by their own clock, which no change of leader moves
      if (s >= WHIRL_S[w.way]) { leave(); return null; }
      if (s > 2.5 && lost(q, w, t, p, ground) > LOST_M) { leave(); return null; } // held up by something, or set down elsewhere
      return drives(q, w, t, p, ground, by);
    },
    /** They jump off: not in the first moments, when they still ran and jumped to get here. */
    leave() { if (whirl && clock() - whirl.since > HOLDS_S) leave(); },
    soft: () => (clock() - down < DOWN_S ? SOFT : Infinity),
    reset() { near = []; from = search = null; whirl = null; down = -1e9; taken.clear(); },
  };
}
export type Gyres = ReturnType<typeof makeGyre>;
