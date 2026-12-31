// hotspring.ts: warm springs on a hill in the snow. Their water closes wounds, slowly, for whoever stands in it; and every three quarters of a minute the
// vent on top throws whatever stands on it into the sky, by a clock that friends share, so that they go up together. Who climbs there and waits has found it.
import { BODY_OVER_FEET_M as FEET_M, EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { me } from '../../net/players.ts';
import { sharedSeconds } from '../../net/sharedClock.ts';
import { riding } from '../../pets/ride.ts';
import { addShake } from '../../game/cameraShakeChannel.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import type { Point } from '../../types/place.ts';
import { OUT_M, poolAt, VENT } from '../../world/hotspring.ts';
import { ERUPTS, JET_M, roundOf, throwsUp } from '../../world/hotspringClock.ts';
import { busy, film } from '../shot.ts';
import { eyeAt, fromStatue, OPEN, toStatue, type Kind, type Shared } from './kind.ts';
import type { Statue } from './statues.ts';

const HEAR_M = 48, FEEL_M = 40;
/** What a second in the water gives back, of all a body has. */
const HEALS = 0.03;
/** The fastest anything falls about it, m/s: the steam bears it up. */
const SOFT = 8;

/** The feet of a body whose middle is at `p`, in the spring's own frame. */
const feet = (s: Statue, p: Readonly<Point>) => ({ ...toStatue(s, p), y: p.y - FEET_M - s.y });
/** How fast the vent carries a body at `p` up, m/s; 0 where it doesn't. */
export function blows(s: Statue, p: Readonly<Point>): number {
  const q = feet(s, p);
  return q.y < VENT.y - 2 ? 0 : throwsUp(roundOf(sharedSeconds(), s.x, s.z), q.x, q.y, q.z);
}
/** The fastest a body falls at `p`, m/s. */
export const steams = (s: Statue, p: Readonly<Point>) => (Math.hypot(p.x - s.x, p.z - s.z) < OUT_M + 16 && p.y - s.y < VENT.y + JET_M + 30 ? SOFT : Infinity);

export function makeHotspring({ found, ask, last, say, sound, once, away, sees, boards }: Shared): Kind {
  let growled = -1e9, healed = 0;
  const vent = (s: Statue) => ({ ...fromStatue(s, VENT), y: s.y + VENT.y });
  return {
    kind: 'hotspring',
    prize: { rune: 'secret.hotspring.rune', coins: 'secret.hotspring.coins' },
    tick(s, d) {
      if (d > HEAR_M) return;
      const eye = me(), p = { x: eye.x, y: eye.y - EYE_HEIGHT_M, z: eye.z }, now = worldNow(), into = roundOf(sharedSeconds(), s.x, s.z), q = feet(s, p);
      if (found(s.key) < OPEN && once(`${s.key} spring`)) {
        say('secret.hotspring.hint');
      }
      if (found(s.key) < OPEN && !busy(useGameStore.getState()) && once('spring seen')) {
        const v = vent(s), from = eyeAt(s, 12, 5, 27);
        film([{ from, to: { ...from, y: from.y + 5 }, look: { x: s.x, y: s.y + 3, z: s.z }, lookTo: { ...v, y: v.y + 3 }, ms: 3600 }]);
      }
      // It growls before it goes, and the ground shakes.
      if (into > ERUPTS.every - ERUPTS.growls && now - growled > 1000 * ERUPTS.growls * 2) { growled = now; sound('stoneRise', vent(s), 0.55, 70); }
      if ((into > ERUPTS.every - ERUPTS.growls || into < 1.2) && d < FEEL_M) addShake(into < 1.2 ? 0.5 : 0.22);
      if (blows(s, p)) {
        if (riding()) boards(); // it throws whoever stands on it, and no beast with a rider
        if (q.y > VENT.y + 7 && found(s.key) < OPEN) ask(s);
      }
      if (now - healed < 1000 || !poolAt(q.x, q.y, q.z)) return;
      healed = now;
      const g = useGameStore.getState();
      if (!g.isAlive || g.playerHealth >= g.maxHealth) return;
      g.healPlayer(Math.max(1, Math.round(g.maxHealth * HEALS)));
      if (once('spring heals')) say('secret.hotspring.warm');
    },
    changed(s, n, here) { if (n >= OPEN && here && sees(s, 40)) useGameStore.setState({ missionCard: { id: 'secret.hotspring.won', at: worldNow() } }); },
    asked: (s, n, by) => (n < OPEN && away(by, vent(s)) < 12 ? last('hotspring') : null),
  };
}
