// whale.ts: the bones of a whale that swam in the sky, lying where it came down. Its heart never quite stopped. When the sun is down its ghost
// swims over the land round them, and once a lap it comes home and fits its bones: who stands between the ribs then is taken along. It lets
// them down where it found them. Seen from a kilometre off (GhostWhales.tsx).
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { leaderNow, worldNow } from '../../game/worldClock.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import type { Point } from '../../types/place.ts';
import { isHostile } from '../../combat/targeting.js';
import { isSliding, slideMob } from '../../game/mobSlide.ts';
import { busy, film } from '../shot.ts';
import { eyeAt, OPEN, toStatue, type Kind, type Shared } from './kind.ts';
import { carried, LAP_S, lapOf, letsGo, makeWay, takes, type Way } from './whaleWay.ts';
import type { Statue } from './statues.ts';

const HEAR_M = 62, PAID_M = 68, SONG_S = 21;
/** This far under the ground, metres, somebody is in a cave or a hall, and is shown nothing of what lies overhead. The bones lie on heights, so it is not asked how far under them. */
const UNDER_M = 4;
/** Whoever it let go comes down softly for this long, seconds, no faster than this, m/s. */
/** By night its heart throws back what hunts that comes within this of it, this far, metres: whoever waits between the ribs waits in peace. */
const PEACE_M = 17, BACK_M = 13;
const DOWN_S = 22, SOFT = 6;

const ways = new Map<string, Way>();
/** The ghost's way round one set of bones. */
export function wayOf(s: Statue): Way {
  let way = ways.get(s.key);
  if (!way || way.statue.x !== s.x || way.statue.z !== s.z || way.statue.y !== s.y) {
    if (ways.size > 12) ways.clear();
    ways.set(s.key, way = makeWay(s, (x, z) => surfaceBlockAt(x, z).groundY));
  }
  return way;
}
const clock = () => worldNow() / 1000;
/** The time it swims by, seconds: every friend's page has its own clock, and all of them see it, and ride it, in one place. */
export const swimsBy = () => leaderNow() / 1000;

export function makeWhale({ found, ask, last, say, sound, once, away, sees, night, mobs, boards }: Shared) {
  let ride: { s: Statue; since: number; z: number } | null = null, down = -1e9, owed: string | null = null, rode: string | null = null, sung = -1; // whose secret this player's ride has earned, and whose they rode
  const by: Point = { x: 0, y: 0, z: 0 };
  const leave = () => { if (!ride) return; if (clock() - ride.since > 40) owed = rode = ride.s.key; ride = null; down = clock(); };
  const run: Kind = {
    kind: 'whale',
    prize: { rune: 'secret.whale.rune', coins: 'secret.whale.coins' },
    tick(s, d) {
      const t = swimsBy(), dark = night(), p = me();
      if (d < HEAR_M && !ride && found(s.key) < OPEN && p.y > surfaceBlockAt(p.x, p.z).groundY - UNDER_M) {
        if (once(`${s.key} whale ${dark}`)) say(dark ? 'secret.whale.night' : 'secret.whale.hint');
        if (d > 30 && !busy(useGameStore.getState()) && once('whale seen')) film([{ from: eyeAt(s, 34, 5, 58), to: eyeAt(s, 30, 9, 44), look: { x: s.x, y: s.y + 8, z: s.z }, lookTo: { x: s.x, y: s.y + 9, z: s.z }, ms: 3600 }]);
      }
      if (dark && Math.floor(t / SONG_S) !== sung) { sung = Math.floor(t / SONG_S); sound('whaleSong', wayOf(s).at(t), 0.94 + 0.05 * (sung % 3), 260); }
      if (ride?.s.key === s.key && (!dark || letsGo(t, t - (clock() - ride.since)))) leave();
      if (dark && !ride && takes(s, t, p) && boards()) {
        ride = { s, since: clock(), z: toStatue(s, p).z };
        sound('whaleSong', p, 1.12, 60);
        if (once(`${s.key} rides`)) say('secret.whale.taken');
      }
      if (owed === s.key && d < PAID_M) { owed = null; if (found(s.key) < OPEN) ask(s); }
    },
    lead(s) {
      if (!night()) return;
      for (const e of mobs()) {
        const d = away(e.position, s);
        if (d < PEACE_M && isHostile(e) && !isSliding(e) && !e.missionSworn && Math.abs(e.position.y - s.y) < 12) slideMob(e, (e.position.x - s.x) / (d || 1), (e.position.z - s.z) / (d || 1), BACK_M, worldNow(), 0.5);
      }
    },
    changed(s, n) { if (n >= OPEN && (rode === s.key || sees(s))) useGameStore.setState({ missionCard: { id: 'secret.whale.won', at: worldNow() } }); },
    asked: (s, n, from) => (n < OPEN && away(from, s) < PAID_M + 8 ? last('whale') : null),
  };
  return {
    ...run, leave,
    /** How the ghost carries this player, m/s, or null: they are not with it. */
    carry(p: Readonly<Point>) {
      if (!ride) return null;
      const t = swimsBy(), a = wayOf(ride.s).at(t, by);
      if (Math.hypot(p.x - a.x, p.z - a.z) > 70) { leave(); return null; } // held up by something, or gone off some other way
      return carried(wayOf(ride.s), t, p, ride.z, clock() - ride.since < 20, by);
    },
    soft: () => (clock() - down < DOWN_S ? SOFT : Infinity),
    reset() { ride = owed = rode = null; down = -1e9; },
    /** Seconds to its next coming home; for a robot that waits for it. */
    due: () => { const lap = lapOf(swimsBy()); return lap < 0 ? -lap : LAP_S - lap; },
  };
}
