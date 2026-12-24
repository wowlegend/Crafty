// lions.ts: two stone lions keep a ring of stone, and what they cannot bear is a turned back. Walk in between them as anyone
// would and they throw you out again. The way through is backwards, with your eyes on them.
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import type { Flat } from '../../types/place.ts';
import { fromStatue, OPEN, toStatue, type Kind, type Shared } from './kind.ts';
import type { Statue } from './statues.ts';

/** Where the lions sit, in front of the ring, and how wide the way between them is, in the statue's frame, metres. */
export const LIONS = Object.freeze({ x: 4.4, z: 7.2, wide: 4.2 });
/** The ring: its middle's height, and how wide it is open. */
export const RING = Object.freeze({ up: 4.4, r: 5 });
const HEAR_M = 20;
/** How long somebody has to turn round once they are in; how long a back may be shown after that; and how hard they throw. */
export const PATIENCE = Object.freeze({ in: 2600, back: 450, throw: 120, lift: 6 });

export function makeLions({ found, ask, last, away, sees, say, sound, once, look, push }: Shared) {
  let whose = '', since = 0, shown = 0, was = 0, threw = -1e9, front = '';
  /** How far this player has come through, eyes on the lions, 0 to 1. */
  let through = 0;
  const leave = () => { whose = ''; through = 0; shown = 0; };
  const run: Kind = {
    kind: 'gate',
    prizeIn: 2400,
    prize: { rune: 'secret.gate.rune', coins: 'secret.gate.coins' },
    tick(s, d) {
      if (found(s.key) >= OPEN || d > HEAR_M + 8) { if (whose === s.key) leave(); return; }
      if (d < HEAR_M && once(`${s.key} lions`)) say('secret.gate.hint');
      const now = worldNow(), p = toStatue(s, me()), dt = Math.min(500, now - was);
      was = now;
      const before = p.z >= LIONS.z - 0.4, aside = Math.abs(p.x) > LIONS.wide;
      if (before) front = s.key;
      if (whose !== s.key) {
        // In from the front: whoever comes the other way is leaving, and lions do not mind that.
        if (before || front !== s.key || now - threw < 700) return;
        front = '';
        if (aside || p.z < 0.3) return;
        whose = s.key; since = now; shown = 0;
        sound('lionGrowl', at(s), 1.25, 30);
      } else if (before || (aside && p.z > 0.3)) { leave(); return; }
      const l = look(), c = Math.cos(s.yaw), n = Math.sin(s.yaw), eyes = l.x * n + l.z * c > 0.25; // towards the lions' side
      if (eyes) {
        if (p.z <= 0.3) { ask(s, 'through'); leave(); return; }
        through = Math.min(1, Math.max(0, (LIONS.z - p.z) / LIONS.z)); shown = 0; since = now - PATIENCE.in;
        return;
      }
      through = 0;
      // Out of time, or through the ring with a back as rude as that.
      if (p.z > 0.8) {
        if (now - since < PATIENCE.in) return;
        shown += dt;
        if (shown < PATIENCE.back) return;
      }
      threw = now;
      leave();
      front = s.key; // and try again
      push({ x: n * PATIENCE.throw, y: PATIENCE.lift, z: c * PATIENCE.throw });
      sound('lionGrowl', at(s), 0.85, 60);
      useGameStore.getState().triggerCameraShake?.(1.6);
      say('secret.gate.turned');
    },
    changed(s, n, here) {
      if (!here || n < OPEN) return;
      sound('lionPurr', at(s), 1, 40);
      if (sees(s)) useGameStore.setState({ missionCard: { id: 'secret.gate.won', at: worldNow() } });
    },
    asked: (s, n, by, step) => (n < OPEN && step === 'through' && away(by, s) < 14 ? last('gate') : null),
  };
  const at = (s: Statue) => ({ ...fromStatue(s, { x: 0, z: LIONS.z } satisfies Flat), y: s.y + 3 });
  return { ...run, /** How far through this player is, and how long ago they were thrown out of here. */ through: (key: string) => (whose === key ? through : 0), threw: () => worldNow() - threw };
}
