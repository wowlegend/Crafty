// grotto.ts: a blue grotto (world/grottos.ts). From the shore one sees a rock with blue light in a crack; whoever dives finds the way in, comes up in its pool and
// climbs out on a shore under a hole full of sky, where a giant shell holds a pearl. Taken, it leaves its light in the water: all the pool wakes, and stays awake.
import { me } from '../../net/players.ts';
import { getClimateSeed } from '../../world/climate.ts';
import { owe } from '../../powers/book.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { fromGrotto, PEARL_AT, type Grotto } from '../../world/grottos.ts';
import { grottoNear } from '../../world/grottoHere.ts';
import { setStands } from '../../ship/ship.ts';
import { worldNow } from '../../game/worldClock.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { Shared } from './kind.ts';

/** It is told of from so near, with the eye over the water on the side its gap is, and the rock before it: a boy who was told under water, beside another rock, looked for the light
 *  for a quarter of an hour (playtest, 1 Jan 2027). */
const TOLD_M = 95, HINT_M = 24, REACH_M = 2.9;
const COINS = 120, XP = 120;
const clock = () => worldNow() / 1000;
/** Where its pearl lies. */
export const pearlOf = (g: Grotto) => fromGrotto(g, { x: PEARL_AT.x + 0.6, y: PEARL_AT.y + 0.2, z: PEARL_AT.z });

export function makeGrotto({ say, sound, once, away, later }: Shared) {
  let near: Grotto | null = null, taken: { key: string; at: number } | null = null;
  const name = (g: Grotto) => `grotto ${g.key}`, paid = (g: Grotto) => wasPaid(useGameStore.getState().travelGear, getClimateSeed(), name(g));
  const atShell = () => { if (!near || paid(near) || taken?.key === near.key) return false; const p = me(), q = pearlOf(near); return Math.hypot(p.x - q.x, p.y - 1 - q.y, p.z - q.z) < REACH_M; };
  return {
    /** The one in sight, or null. */
    near: () => near,
    /** How long ago its pearl was taken, seconds; Infinity for one that was before, -1 for one that is there. */
    since: (g: Grotto) => (taken?.key === g.key ? clock() - taken.at : paid(g) ? Infinity : -1),
    offer: (): Line | null => (atShell() ? 'act.pearl' : null),
    use() {
      if (!near || !atShell()) return false;
      const g = near, at = pearlOf(g), s = useGameStore.getState(), first = !s.travelGear.pearls;
      taken = { key: g.key, at: clock() };
      sound('starTaken', at, 0.62, 60);
      s.addCoins?.(COINS); s.grantXP?.(XP, 'Quest');
      const t = useGameStore.getState();
      useGameStore.setState({ travelGear: { ...t.travelGear, pearls: (t.travelGear.pearls ?? 0) + 1, paid: withPaid(t.travelGear, getClimateSeed(), name(g)) }, ...(first && { runeBook: owe(t.runeBook, t.level) }) });
      later(1600, () => useGameStore.setState({ missionCard: { id: 'secret.grotto.won', at: worldNow() } }));
      later(5600, () => { say(first ? 'secret.grotto.rune' : 'secret.grotto.coins', { coins: COINS }); if (first) say('notice.rune', { key: 'K' }); });
      return true;
    },
    /** Four times a second. */
    tick() {
      const p = me(), was = near;
      near = grottoNear(p.x, p.z);
      if (near !== was) setStands(near ? [{ x: near.x, z: near.z, half: [14.5, 14.5] }] : [], 'grotto');
      if (taken && taken.key !== near?.key) taken = null;
      if (!near || paid(near) || useGameStore.getState().isAlive === false) return;
      const d = away(p, near), eye = useGameStore.getState().gameCamera?.matrixWorld.elements, gap = fromGrotto(near, { x: -12, y: 3.4, z: 1.2 });
      if (d < TOLD_M && eye && eye[13] > SEA_LEVEL + 0.4) {
        const dx = gap.x - eye[12], dz = gap.z - eye[14], l = Math.hypot(dx, dz) || 1, out = { x: (gap.x - near.x) / 12, z: (gap.z - near.z) / 12 };
        if ((-eye[8] * dx - eye[10] * dz) / l > 0.86 && -(out.x * dx + out.z * dz) / l > 0.3 && once('grotto seen')) say('secret.grotto.seen');
      }
      if (d < HINT_M && p.y < SEA_LEVEL && once(name(near))) say('secret.grotto.hint');
    },
    reset() { near = taken = null; setStands([], 'grotto'); },
  };
}
export type Grottos = ReturnType<typeof makeGrotto>;
