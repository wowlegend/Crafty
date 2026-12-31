// deeps.ts: a ship that went down (world/wrecks.ts). The lamp on her masthead still burns over the water; whoever dives to her finds a hole in her side, gold light
// in it and the captain's chest. Opened, it lets go of all the air she took down with her: that lifts whoever opened it out of her, up to the light and out into
// the air like a dolphin.
import { me } from '../../net/players.ts';
import { getClimateSeed } from '../../world/climate.ts';
import { owe } from '../../powers/book.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { fromStood, HOLE_AT, MOUTH_AT, type Wreck } from '../../world/wrecks.ts';
import { chestOf, wreckNear } from '../../world/wreckHere.ts';
import { worldNow } from '../../game/worldClock.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { Point } from '../../types/place.ts';
import type { Shared } from './kind.ts';

const TOLD_M = 170, HINT_M = 26, REACH_M = 3;
const COINS = 100, XP = 100;
/** How long after the lid moves the air goes, how long it may take to have them out of her, seconds, how fast it lifts them, and how fast they leave the water, m/s. */
const HOLDS_S = 0.8, OUT_S = 4, LIFTS = 13, LEAPS = 14, G = 13, DOWN_S = 12, SOFT = 9;
const clock = () => worldNow() / 1000;

export function makeDeeps({ say, sound, once, away, boards, later }: Shared) {
  let near: Wreck | null = null, opened: { key: string; at: number } | null = null, up: { w: Wreck; out: number; /** Which part of the way: to the hole, out of it, up, and through the air. */ leg: 0 | 1 | 2 | 3; broke: number } | null = null, down = -1e9;
  const paid = (w: Wreck) => wasPaid(useGameStore.getState().travelGear, getClimateSeed(), `wreck ${w.key}`);
  const by: Point = { x: 0, y: 0, z: 0 };
  const atChest = () => { const p = me(), c = near && !paid(near) && opened?.key !== near.key ? chestOf(near) : null; return !!c && Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) < REACH_M; };
  function give(w: Wreck) {
    const s = useGameStore.getState(), first = !s.travelGear.wrecks;
    s.addCoins?.(COINS); s.grantXP?.(XP, 'Quest');
    const t = useGameStore.getState();
    useGameStore.setState({ travelGear: { ...t.travelGear, wrecks: (t.travelGear.wrecks ?? 0) + 1, paid: withPaid(t.travelGear, getClimateSeed(), `wreck ${w.key}`) }, ...(first && { runeBook: owe(t.runeBook, t.level) }) });
    later(5200, () => {
      useGameStore.setState({ missionCard: { id: 'secret.deeps.won', at: worldNow() } });
      say(first ? 'secret.deeps.rune' : 'secret.deeps.coins', { coins: COINS });
      if (first) say('notice.rune', { key: 'K' });
    });
  }
  return {
    /** The one in sight, or null. */
    near: () => near,
    /** How long ago her chest was opened, seconds; Infinity for one that was before, -1 for one that is shut. */
    since: (w: Wreck) => (opened?.key === w.key ? clock() - opened.at : paid(w) ? Infinity : -1),
    /** Whether the air has this player. */
    lifts: () => !!up,
    offer: (): Line | null => (atChest() ? 'act.deeps' : null),
    use() {
      if (!near || !atChest()) return false;
      const w = near, c = chestOf(w);
      opened = { key: w.key, at: clock() };
      sound('stoneRoll', c, 1.3, 30);
      give(w);
      later(HOLDS_S * 1000, () => {
        const p = me();
        sound('splash', c, 0.6, 60);
        if (useGameStore.getState().isAlive === false || Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) > REACH_M * 2.5 || !boards()) return;
        up = { w, out: clock(), leg: 0, broke: 0 };
      });
      return true;
    },
    /** Four times a second. */
    tick() {
      const p = me();
      near = wreckNear(p.x, p.z);
      if (opened && opened.key !== near?.key) opened = null;
      if (!near || useGameStore.getState().isAlive === false) { up = null; return; }
      const d = away(p, near);
      if (paid(near)) return;
      if (d < TOLD_M && once('wreck seen')) say('secret.deeps.seen');
      if (d < HINT_M && p.y < SEA_LEVEL - 4 && once(`wreck ${near.key}`)) say('secret.deeps.hint');
    },
    /** How it carries this player, m/s, or null. */
    carry(p: Readonly<Point>) {
      if (!up) return null;
      const t = clock();
      if (up.leg === 3) {
        const v = LEAPS - G * (t - up.broke);
        if (v < 1) { up = null; down = t; return null; }
        by.x = by.z = 0; by.y = v;
        return by;
      }
      if (t - up.out > (up.leg === 2 ? 2 * OUT_S : OUT_S)) { up = null; return null; } // held fast by something: they swim
      const to = fromStood(up.w, up.leg === 0 ? HOLE_AT : MOUTH_AT), dx = to.x - p.x, dy = to.y - p.y, dz = to.z - p.z, off = Math.hypot(dx, dz);
      if (up.leg === 2) {
        by.x = dx * 0.6; by.z = dz * 0.6; by.y = LIFTS;
        if (p.y > SEA_LEVEL + 0.2) { up.leg = 3; up.broke = t; sound('splash', p, 0.9, 80); by.x = by.z = 0; by.y = LEAPS; }
        return by;
      }
      const d = Math.hypot(off, dy) || 1;
      if (d < 0.9) up.leg = up.leg === 0 ? 1 : 2;
      const k = 7 / d;
      by.x = dx * k; by.y = dy * k; by.z = dz * k;
      return by;
    },
    leave() { if (up && clock() - up.out > 1) { up = null; down = clock(); } },
    soft: () => (clock() - down < DOWN_S ? SOFT : Infinity),
    reset() { near = opened = up = null; down = -1e9; },
  };
}
export type Deeps = ReturnType<typeof makeDeeps>;
