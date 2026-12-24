import { useEffect, useState } from 'react';
import { m } from 'framer-motion';
import { mayLight } from '../game/flashes.ts';
import { useGameStore } from '../store/useGameStore.jsx';

const EDGE = { position: 'fixed', inset: 0, pointerEvents: 'none' } as const;

/** `told` as it was last when the screen had room for more red: six monsters on their own rests strike twelve times a second, and the one glow
 *  still fading lights it for all of them (game/flashes.ts). `red`: whether it draws any. Each blow is told all the same, by what is too small to
 *  be a flash. */
function useRoom<T>(told: T, red: boolean): T {
  const [seen, see] = useState(told);
  useEffect(() => { if (!red || mayLight('great')) see(told); }, [told, red]);
  return seen;
}

/** Where the last blow came from: a red mark at that edge of the screen (store.lastHitDir.angle: 0 the top, +pi/2 the right,
 *  +/-pi the bottom), and a glow round it where there is room for one, gone in under a second. Its centre is put on the screen's
 *  edge from the angle, so no shape of screen bends it. */
export default function DamageDirection() {
  const last = useGameStore((s) => s.lastHitDir), lit = useRoom(last, last?.angle != null);
  return <>
    {last?.angle != null && <Red key={last.t} told angle={last.angle} />}
    {lit?.angle != null && <Red key={`lit ${lit.t}`} angle={lit.angle} />}
  </>;
}
function Red({ angle, told }: { angle: number; told?: boolean }) {
  const at = `${50 + 50 * Math.sin(angle)}% ${50 - 50 * Math.cos(angle)}%`;
  return (
    <m.div data-testid={told ? 'hit-from' : 'hit-glow'} className="hud-edge" initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} transition={{ duration: 0.8, ease: 'easeOut' }}
      style={{ ...EDGE, zIndex: 38, background: told ? `radial-gradient(13vmin 13vmin at ${at}, rgb(255 78 52 / 0.95), rgb(232 58 40 / 0.6) 45%, transparent)`
        : `radial-gradient(46% 46% at ${at}, rgb(232 58 40 / 0.72), rgb(214 40 30 / 0.24) 46%, transparent 74%)` }} />
  );
}

/** A blow from nowhere in particular too (a fall, a burn): the screen's edge reddens, and flinches whole where there is room, by how hard it was. */
export function DamageFlash() {
  const struck = useGameStore((s) => s.damageFlash), lit = useRoom(struck, struck);
  if (!struck && !lit) return null;
  const hard = Math.min(1, useGameStore.getState().screenShake || 0), fades = { className: 'hud-edge hud-hurt', initial: { opacity: 0.8 }, animate: { opacity: 0 }, transition: { duration: 0.3 } };
  return <>
    {struck && <m.div data-testid="hit-flash" {...fades} style={{ ...EDGE, zIndex: 40, boxShadow: `inset 0 0 1.8vmin 0.5vmin rgb(232 58 40 / ${(0.5 + 0.4 * hard).toFixed(2)})` }} />}
    {lit && <m.div {...fades} style={{ ...EDGE, zIndex: 40, background: `radial-gradient(74% 74% at 50% 50%, transparent 62%, rgb(214 40 30 / ${(0.2 + 0.4 * hard).toFixed(2)}))` }} />}
  </>;
}
