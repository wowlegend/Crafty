import { m } from 'framer-motion';
import { useGameStore } from '../store/useGameStore.jsx';

const EDGE = { position: 'fixed', inset: 0, pointerEvents: 'none' } as const;

/** Where the last blow came from: a red glow at that edge of the screen (store.lastHitDir.angle: 0 the top, +pi/2 the right,
 *  +/-pi the bottom), gone in under a second. Its centre is put on the screen's edge from the angle, so no shape of screen
 *  bends it. */
export default function DamageDirection() {
  const hit = useGameStore((s) => s.lastHitDir);
  if (hit?.angle == null) return null;
  const x = 50 + 50 * Math.sin(hit.angle);
  const y = 50 - 50 * Math.cos(hit.angle);
  return (
    <m.div key={hit.t} data-testid="hit-from" className="hud-edge" initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} transition={{ duration: 0.8, ease: 'easeOut' }}
      style={{ ...EDGE, zIndex: 38, background: `radial-gradient(46% 46% at ${x}% ${y}%, rgb(232 58 40 / 0.72), rgb(214 40 30 / 0.24) 46%, transparent 74%)` }} />
  );
}

/** A blow from nowhere in particular too (a fall, a burn): the whole edge flinches, by how hard it was. */
export function DamageFlash() {
  const on = useGameStore((s) => s.damageFlash);
  if (!on) return null;
  const hard = Math.min(1, useGameStore.getState().screenShake || 0);
  return (
    <m.div data-testid="hit-flash" className="hud-edge" initial={{ opacity: 0.8 }} animate={{ opacity: 0 }} transition={{ duration: 0.3 }}
      style={{ ...EDGE, zIndex: 40, background: `radial-gradient(74% 74% at 50% 50%, transparent 62%, rgb(214 40 30 / ${(0.2 + 0.4 * hard).toFixed(2)}))` }} />
  );
}
