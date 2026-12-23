// The power button under a thumb. A tap throws the last element, a hold and a lift its great spell; a flick picks another on the way
// (up fire, left frost, right storm, down void) and the press goes on with that one. The full fire beside it wakes the Heart.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import '../../theme/fightPad.css';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.js';
import { GameMethods } from '../../GameMethods.ts';
import { Icon } from '../primitives/index.ts';
import { ELEMENTS, ELEMENT_LOOK, type ElementId } from '../powers/roster.ts';
import { THUMB_CLUSTER } from '../thumbCluster.js';
import { FLICK, flicked } from './fightPad.ts';

/** Under this the flick may still come: a throw waits for it, and past it the first element goes. */
const PICK_MS = 90;

export function PowerPad({ live }: { live: boolean }) {
  const t = useT();
  const [el, setEl] = useState<ElementId>('fire');
  const [picking, setPicking] = useState(false);
  // A full fire wakes the Heart, and in the beast's body the same button leaves it.
  const full = useGameStore((s) => (s.ember ?? 0) >= 100 || s.beastFormActive);
  const press = useRef<{ id: number; x: number; y: number; el: ElementId; sent: boolean; timer: number } | null>(null);
  const send = () => {
    const p = press.current;
    if (!p || p.sent) return;
    p.sent = true;
    GameMethods.powers?.press(ELEMENTS.indexOf(p.el));
  };
  const drop = (id?: number) => {
    const p = press.current;
    if (!p || (id !== undefined && p.id !== id)) return;
    clearTimeout(p.timer);
    send();
    GameMethods.powers?.release(ELEMENTS.indexOf(p.el));
    press.current = null;
    setPicking(false);
  };
  // A press ends however its control goes away: a panel, death, the page left.
  useEffect(() => {
    const lose = () => { if (press.current) { clearTimeout(press.current.timer); press.current = null; GameMethods.powers?.releaseAll(); setPicking(false); } };
    if (!live) lose();
    for (const gone of ['blur', 'pagehide']) window.addEventListener(gone, lose);
    return () => { for (const gone of ['blur', 'pagehide']) window.removeEventListener(gone, lose); };
  }, [live]);
  if (!live) return null;
  const end = (e: PointerEvent) => drop(e.pointerId);
  const at: CSSProperties = THUMB_CLUSTER.cast;
  return (
    <>
      <div className="fight-pad" data-picking={picking || undefined} aria-hidden>
        {picking && (
          <div className="fp-rose" style={at}>
            {ELEMENTS.map((e) => { const [x, y] = FLICK[e]; return <span key={e} className="fp-petal" data-lit={e === el} data-open style={{ '--tone': ELEMENT_LOOK[e].tone, '--x': x, '--y': y } as CSSProperties}><Icon name={ELEMENT_LOOK[e].icon} size={34} /></span>; })}
          </div>
        )}
        <div className="fp fp-power" data-testid="pad-power" data-held={picking || undefined} style={{ ...at, '--tone': ELEMENT_LOOK[el].tone } as CSSProperties}><Icon name={ELEMENT_LOOK[el].icon} size={40} /></div>
        {full && <div className="fp fp-awaken" style={THUMB_CLUSTER.awaken}><Icon name="ember" size={46} /></div>}
      </div>
      <button type="button" data-touch-btn data-testid="touch-power" aria-label={t('a11y.cast')} style={{ position: 'absolute', opacity: 0, touchAction: 'none', pointerEvents: 'auto', ...at }}
        onPointerDown={(e) => {
          if (press.current) return;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* an ended pointer cannot be captured: its lift ends the press */ }
          press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, el, sent: false, timer: window.setTimeout(send, PICK_MS) };
          setPicking(true);
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p?.id !== e.pointerId) return;
          const want = flicked(e.clientX - p.x, e.clientY - p.y);
          if (!want || want === p.el) return;
          clearTimeout(p.timer);
          if (p.sent) GameMethods.powers?.release(ELEMENTS.indexOf(p.el));
          Object.assign(p, { el: want, sent: false });
          setEl(want);
          send();
        }}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onContextMenu={(e) => e.preventDefault()} />
      {full && <button type="button" data-touch-btn data-testid="touch-awaken" aria-label={t('a11y.awaken')} style={{ position: 'absolute', opacity: 0, pointerEvents: 'auto', ...THUMB_CLUSTER.awaken }} onPointerDown={() => GameMethods.powers?.awaken()} />}
    </>
  );
}
