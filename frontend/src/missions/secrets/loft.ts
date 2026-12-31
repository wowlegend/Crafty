// loft.ts: the hill that never came down. The ground's hold has slipped where it was torn off: in the well through its middle everything drifts up,
// and whoever steps off its edge comes down as softly as a leaf. No kite is asked for: walking into the well is all there is to know. What its
// keepers left stands on the turf up there.
import { me } from '../../net/players.ts';
import { riding } from '../../pets/ride.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import { busy, film } from '../shot.ts';
import { eyeAt, fromStatue, OPEN, type Kind, type Shared } from './kind.ts';
import { LEFT, LOFT } from './loftAir.ts';
import type { Statue } from './statues.ts';

const HEAR_M = 34, OPEN_M = 2.8;

export function makeLoft({ found, ask, last, say, sound, once, away, sees, boards }: Shared) {
  const left = (s: Statue) => ({ ...fromStatue(s, LEFT), y: s.y + LEFT.up });
  const chest = (s: Statue) => { const c = left(s), p = me(); return found(s.key) < OPEN && Math.abs(p.y - c.y) < 3 && away(p, c) < OPEN_M; };
  let rose = false;
  const run: Kind = {
    kind: 'loft',
    prize: { rune: 'secret.loft.rune', coins: 'secret.loft.coins' },
    tick(s, d) {
      const p = me(), up = p.y - s.y;
      const fresh = d < HEAR_M && up < 12 && found(s.key) < OPEN;
      if (fresh && once(`${s.key} loft`)) say('secret.loft.hint');
      if (fresh && !busy(useGameStore.getState()) && once('loft seen')) {
        const from = eyeAt(s, 9, 2, 46);
        film([{ from, to: { ...from, y: from.y + 3 }, look: { x: s.x, y: s.y + 8, z: s.z }, lookTo: { x: s.x, y: s.y + LOFT.top, z: s.z }, ms: 3400 }]);
      }
      if (riding() && d < LOFT.well - 1 && up > -2 && up < LOFT.top) boards(); // it carries whoever stands in it, and no beast with a rider
      const now = d < LOFT.well && up > 1.5 && up < LOFT.top;
      if (now && !rose) sound('stoneSnore', { x: p.x, y: p.y, z: p.z }, 1.7, 30);
      rose = now;
    },
    changed(s, n, here) {
      if (n < OPEN || !here) return;
      sound('gateOpen', left(s), 1.4);
      if (sees(s)) useGameStore.setState({ missionCard: { id: 'secret.loft.won', at: worldNow() } });
    },
    asked: (s, n, by) => (n < OPEN && away(by, left(s)) < OPEN_M + 4 ? last('loft') : null),
    use: (s) => chest(s) && ask(s),
    offer: (s) => (chest(s) ? 'act.chest' : null),
  };
  return run;
}
