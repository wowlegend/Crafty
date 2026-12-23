// The guard under a thumb while a foe is near: held it blocks, raised just before the blow lands it parries.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import '../../theme/fightPad.css';
import { playerFight } from '../../fight/playerFight.ts';
import { useT } from '../../i18n/i18n.ts';
import { Icon } from '../primitives/index.ts';
import { THUMB_CLUSTER } from '../thumbCluster.ts';
import { useFoeNear } from './fightNow.ts';

export function GuardPad({ live }: { live: boolean }) {
  const t = useT(), foe = useFoeNear();
  const finger = useRef<number | null>(null);
  const [held, setHeld] = useState(false);
  const drop = () => { if (finger.current === null) return; finger.current = null; playerFight.guard(false); setHeld(false); };
  // It comes down however its control goes away: a panel, death, the page left.
  useEffect(() => {
    if (!live) drop();
    for (const gone of ['blur', 'pagehide']) window.addEventListener(gone, drop);
    return () => { for (const gone of ['blur', 'pagehide']) window.removeEventListener(gone, drop); };
  }, [live]);
  useEffect(() => () => { if (finger.current !== null) playerFight.guard(false); }, []);
  // A wave or a film that takes the hero off their feet lets go of the guard: the thumb is still down, so it goes up again after.
  useEffect(() => {
    if (!held) return undefined;
    const again = window.setInterval(() => playerFight.guard(true), 100);
    return () => clearInterval(again);
  }, [held]);
  if (!live || (!foe && !held)) return null; // the last foe falls, and the thumb is still down
  const end = (e: PointerEvent) => { if (e.pointerId === finger.current) drop(); };
  return (
    <>
      <div className="fight-pad" aria-hidden>
        <div className="fp fp-guard" data-testid="pad-guard" data-held={held || undefined} style={THUMB_CLUSTER.guard}><Icon name="shield" size={34} /></div>
      </div>
      <button type="button" data-touch-btn data-testid="touch-guard" aria-label={t('a11y.guard')} style={{ position: 'absolute', opacity: 0, touchAction: 'none', pointerEvents: 'auto', ...THUMB_CLUSTER.guard }}
        onPointerDown={(e) => {
          if (finger.current !== null) return;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* an ended pointer cannot be captured: its lift ends the press */ }
          finger.current = e.pointerId;
          playerFight.guard(true);
          setHeld(true);
        }}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onContextMenu={(e) => e.preventDefault()} />
    </>
  );
}
