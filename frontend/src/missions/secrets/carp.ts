// carp.ts: the dragon's gate. The old story says that a carp which leaps a waterfall to its top becomes a dragon. At the foot of every fall
// (world/torrents.ts) gold carp leap and fall back, all day long; whoever swims in among them is taken up with them, and at the top the story is true. They leap at the
// water that falls from the Isleback too, while it hangs over the square, and whoever goes up with those stands on its back (isleGate.ts, isle.ts).
import { GameMethods } from '../../GameMethods.ts';
import { me } from '../../net/players.ts';
import { loadDragonModel } from '../../dragon/model.ts';
import { dismount, riding } from '../../pets/ride.ts';
import { owe } from '../../powers/book.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import type { Point } from '../../types/place.ts';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import { getClimateSeed } from '../../world/climate.ts';
import { falls } from '../../world/torrents.ts';
import { behind, borneUp, enters, gateOf, type Gate } from './carpWay.ts';
import { followIsle, isleGate } from './isleGate.ts';
import type { Shared } from './kind.ts';
import { settled } from '../../game/road.ts';

/** How far off the carp are drawn, metres; how near a fall somebody is told that something gold leaps there, and what it asks. */
export const CARP_SEEN_M = 420;
const TOLD_M = 230, HINT_M = 34;
const COINS = 100, XP = 100;
/** How long before the top the view comes round, seconds; how long it is true, ms; how long the same player waits for the next leap, seconds; how long they come down softly after one they let go of. */
const TURNS_S = 1.3, DRAGON_MS = 22_000, RESTS_S = 8, DOWN_S = 14, SOFT = 7, HOLDS_S = 1.5, LOST_M = 24;
/** The scale it sings on the way up. */
const NOTES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 28].map((n) => 2 ** (n / 12));
const clock = () => worldNow() / 1000;

export function makeCarp({ say, sound, once, away, later }: Shared) {
  let near: readonly Gate[] = [], leap: { g: Gate; since: number; note: number } | null = null, rested = -1e9, down = -1e9;
  let was = 0;
  /** Before they break out at the top the view comes round from the rock to the land. */
  function facesOut(g: Gate, t: number) {
    const now = clock(), dt = Math.min(0.1, now - was), cam = useGameStore.getState().gameCamera;
    was = now;
    if (!cam || t < g.secs - TURNS_S) return;
    const k = 1 - Math.exp(-dt * 4.5), off = Math.atan2(-g.out.x, -g.out.z) - cam.rotation.y;
    cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * k;
    cam.rotation.x += (-0.12 - cam.rotation.x) * k;
  }
  const known = new Map<string, Gate | null>(), by: Point = { x: 0, y: 0, z: 0 };
  const leave = () => { if (!leap) return; leap = null; rested = down = clock(); };
  function top({ key, goes }: Gate) {
    const p = me();
    leap = null; rested = down = clock();
    if (goes) return; // they stand on its back, and that is the whole of it
    GameMethods.powers?.wake('dragon', DRAGON_MS);
    sound('roar', p, 0.8, 90);
    say('secret.carp.fly');
    const s = useGameStore.getState(), first = !s.travelGear.leaps, seed = getClimateSeed(), what = `carp ${key}`;
    if (wasPaid(s.travelGear, seed, what)) return;
    s.addCoins?.(COINS); s.grantXP?.(XP, 'Quest');
    const st = useGameStore.getState();
    useGameStore.setState({ ...(st.isAlive !== false && { playerHealth: st.maxHealth ?? st.playerHealth, mana: st.maxMana ?? st.mana }), travelGear: { ...st.travelGear, leaps: (st.travelGear.leaps ?? 0) + 1, paid: withPaid(st.travelGear, seed, what) }, ...(first && { runeBook: owe(st.runeBook, st.level) }) });
    // The words wait until they are down again: nobody reads on wings.
    later(DRAGON_MS + 1500, () => {
      useGameStore.setState({ missionCard: { id: 'secret.carp.won', at: worldNow() } });
      say(first ? 'secret.carp.rune' : 'secret.carp.coins', { coins: COINS });
      if (first) say('notice.rune', { key: 'K' });
    });
  }
  return {
    /** The falls in sight with their carp: a new list when one comes or goes. */
    near() { isleGate(); return near; },
    /** The one being leapt, and how long ago the leap began, seconds; or null. */
    leaping: () => leap && { g: leap.g, t: clock() - leap.since },
    /** Four times a second. */
    tick() {
      const p = me(), st = useGameStore.getState();
      for (const key of known.keys()) if (!falls.has(key)) known.delete(key);
      for (const [key, fall] of falls) if (!known.has(key)) known.set(key, gateOf(key, fall));
      const over = settled(st) ? isleGate() : null, next = [over, ...known.values()].filter((g): g is Gate => !!g && away(p, g.foot) < CARP_SEEN_M);
      if (next.length !== near.length || next.some((g, i) => g !== near[i])) near = next;
      if (leap) {
        const n = Math.floor(((clock() - leap.since) / leap.g.secs) * NOTES.length);
        if (n !== leap.note && n < NOTES.length) { leap.note = n; sound('bowNote', p, NOTES[n]!, 60); }
        return;
      }
      if (st.isAlive === false) return;
      for (const g of near) {
        const d = away(p, g.foot);
        if (d < TOLD_M && !g.goes && once(`${g.key} gate`)) { say('secret.carp.seen'); void loadDragonModel(); }
        if (d < HINT_M && !g.goes && once('gate foot')) say('secret.carp.hint');
        if (!enters(g, p) || clock() - rested < RESTS_S || GameMethods.powers?.body()) continue;
        if (riding()) dismount();
        leap = { g, since: clock(), note: -1 };
        sound('splash', p, 0.8, 60);
        return;
      }
    },
    /** How it carries this player, m/s, or null. */
    carry(p: Readonly<Point>) {
      if (!leap) return null;
      const t = clock() - leap.since;
      if (leap.g.goes) followIsle();
      if (t > 1.5 && behind(leap.g, t, p) > LOST_M) { leave(); return null; } // held up by something, or set down elsewhere
      if (t >= leap.g.secs) { top(leap.g); return null; }
      facesOut(leap.g, t);
      return borneUp(leap.g, t, p, by);
    },
    /** They jump off: not in the first moments, when they still swam and jumped to get here. */
    leave() { if (leap && clock() - leap.since > HOLDS_S) leave(); },
    soft: () => (clock() - down < DOWN_S && !GameMethods.powers?.body() ? SOFT : Infinity),
    reset() { near = []; known.clear(); leap = null; rested = down = -1e9; },
  };
}
export type Carp = ReturnType<typeof makeCarp>;
