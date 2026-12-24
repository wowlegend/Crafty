// skull.ts: something glitters up the dragon skull's nose, far out of reach. Cold air always did make him sneeze: three
// breaths of frost up the nose, and out it comes, with everything else he has had up there for a thousand years.
import { me } from '../../net/players.ts';
import type { Cast } from '../../powers/elements.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import { film } from '../shot.ts';
import type { Point } from '../../types/place.ts';
import { aimedAt, eyeAt, fromStatue, OPEN, type Kind, type Shared } from './kind.ts';
import type { Statue } from './statues.ts';

/** The hole of his nose, and which way he points it, in the statue's frame (scripts/art/shapes/dragon-skull.npz). */
export const NOSE = Object.freeze({ x: 2.35, up: 3.6, z: -3.2, turn: 0.37 });
/** How many breaths of cold it takes; how long after the last he sneezes, ms; and how hard. */
export const SNEEZE = Object.freeze({ breaths: 3, after: 1100, push: 34, lift: 7, reach: 13 });
const HEAR_M = 18, AIM_M = 2.4;

export function makeSkull({ found, ask, last, away, sees, say, sound, once, later, push }: Shared) {
  const at = (s: Statue) => ({ ...fromStatue(s, NOSE), y: s.y + NOSE.up });
  let blown = -1e9;
  const run: Kind = {
    kind: 'skull',
    prizeIn: SNEEZE.after + 3400,
    prize: { rune: 'secret.skull.rune', coins: 'secret.skull.coins' },
    tick(s, d) { if (d < HEAR_M && found(s.key) < OPEN && once(`${s.key} skull`)) say('secret.skull.hint'); },
    changed(s, n, here) {
      if (!here) return;
      const nose = at(s), seen = sees(s);
      if (n < OPEN) { sound('skullSniff', nose, 1 + 0.12 * n, 40); say(n === 1 ? 'secret.skull.ah' : 'secret.skull.aah'); return; }
      sound('skullSniff', nose, 1.35, 40);
      // Seen from the side: him, and whoever was looking up his nose.
      const [l, r] = [eyeAt(s, -9.5, 0, 5), eyeAt(s, 13, 0, 3)], side = r.y <= l.y + 0.5 ? 1 : -1, x = NOSE.x + side * 10.5;
      if (seen) film([{ from: eyeAt(s, x, 3.2, 1), to: eyeAt(s, x + side, 3.6, 4), look: { ...nose, y: nose.y + 0.4 }, lookTo: { ...fromStatue(s, { x: 4, z: 2.5 }), y: s.y + 3.2 }, ms: SNEEZE.after + 2300 }]);
      later(SNEEZE.after, () => {
        blown = worldNow();
        sound('skullSneeze', nose, 1, 120);
        if (seen) {
          useGameStore.getState().triggerCameraShake?.(2.4);
          later(1300, () => useGameStore.setState({ missionCard: { id: 'secret.skull.won', at: worldNow() } }));
        }
        // Whoever stands in the way of it goes with it.
        const p = me(), a = s.yaw + NOSE.turn, x = p.x - nose.x, z = p.z - nose.z, d = Math.hypot(x, z) || 1;
        if (d < SNEEZE.reach && (x * Math.sin(a) + z * Math.cos(a)) / d > 0.4) push({ x: Math.sin(a) * SNEEZE.push, y: SNEEZE.lift, z: Math.cos(a) * SNEEZE.push });
      });
    },
    asked: (s, n, by, el) => (n < SNEEZE.breaths && el === 'frost' && away(by, s) < HEAR_M + 6 ? (n + 1 === SNEEZE.breaths ? last('skull') : n + 1) : null),
    cast(s, el: Cast, from: Point, dir: Point) {
      if (found(s.key) >= OPEN || !aimedAt(at(s), from, dir, HEAR_M + 6, AIM_M)) return;
      if (el === 'frost') ask(s, el); else say(el === 'fire' ? 'secret.skull.warm' : 'secret.skull.tickle');
    },
  };
  /** How long ago he sneezed before this player, ms. */
  return { ...run, sneezed: () => worldNow() - blown };
}
