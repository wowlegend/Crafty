// spirit.ts: the forest spirit has sat so still for so long that everyone takes it for a tree. It plays with whoever can do
// the same: stand by it and do nothing at all, and its antlers come into leaf. Everything else in this land asks a player to move.
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import { film } from '../shot.ts';
import type { Point } from '../../types/place.ts';
import { eyeAt, fromStatue, OPEN, type Kind, type Shared } from './kind.ts';
import type { Statue } from './statues.ts';

/** How long one must be still, ms, how near, and how far a player may drift and still be standing. */
export const STILL = Object.freeze({ ms: 9000, from: 1500, near: 12, drift: 0.3 });
export const FACE = Object.freeze({ x: 0.39, up: 9.47, z: -7.25 });
const HEAR_M = 18;

export function makeSpirit({ found, ask, last, away, sees, say, sound, once, later }: Shared) {
  let whose = '', since = 0, at: Point = { x: 0, y: 0, z: 0 }, step = 0;
  const stir = () => { since = worldNow(); step = 0; };
  /** How far along this player's stillness is, 0 to 1. */
  const calm = (key: string) => (whose === key ? Math.min(1, Math.max(0, (worldNow() - since - STILL.from) / (STILL.ms - STILL.from))) : 0);
  const run: Kind = {
    kind: 'spirit',
    prizeIn: 4600,
    prize: { rune: 'secret.spirit.rune', coins: 'secret.spirit.coins' },
    tick(s, d) {
      if (found(s.key) >= OPEN || d > STILL.near) { if (whose === s.key) whose = ''; if (d < HEAR_M && found(s.key) < OPEN && once(`${s.key} spirit`)) say('secret.spirit.hint'); return; }
      const p = me();
      if (whose !== s.key) { whose = s.key; at = { x: p.x, y: p.y, z: p.z }; stir(); }
      if (Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > STILL.drift) {
        if (calm(s.key) > 0.3) { say('secret.spirit.moved'); sound('leafSigh', face(s), 0.8, 30); }
        at = { x: p.x, y: p.y, z: p.z };
        stir();
        return;
      }
      const c = calm(s.key), next = Math.floor(c * 4);
      if (next > step) { step = next; sound('leafSigh', face(s), 0.9 + 0.12 * step, 30); }
      if (c >= 1) { ask(s, 'still'); stir(); }
    },
    changed(s, n, here) {
      if (!here || n < OPEN) return;
      sound('spiritHum', face(s), 1, 50);
      if (!sees(s)) return;
      const p = (x: number, up: number, z: number) => ({ ...fromStatue(s, { x, z }), y: s.y + up });
      film([{ from: eyeAt(s, 4.5, 3.4, 5.5), to: eyeAt(s, 1.6, 9.2, 0.6), look: p(0, 8, -8), lookTo: p(0, 10, -8), ms: 4600, title: 'secret.spirit.won' }]);
      later(4400, () => useGameStore.setState({ missionCard: { id: 'secret.spirit.won', at: worldNow() } }));
    },
    asked: (s, n, by, what) => (n < OPEN && what === 'still' && away(by, s) < STILL.near + 4 ? last('spirit') : null),
    /** A spell is hardly sitting still. */
    cast() { if (whose) stir(); },
  };
  const face = (s: Statue) => ({ ...fromStatue(s, FACE), y: s.y + FACE.up });
  return { ...run, calm, stir };
}
