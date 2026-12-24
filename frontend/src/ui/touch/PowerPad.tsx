// The power button under a thumb. A tap throws the last element, a hold and a lift its great spell; a flick picks another on the way
// (up fire, left frost, right storm, down void) and the press goes on with that one. A thumb that holds on turns the view, so a great
// spell is aimed. The full fire beside it wakes the Heart.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import '../../theme/fightPad.css';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.js';
import { GameMethods } from '../../GameMethods.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { getInput } from '../../input/inputState.ts';
import { applyLook } from '../../input/touchMath.ts';
import { ELEMENT_AT } from '../../powers/book.ts';
import { build } from '../../powers/build.ts';
import { notifyDenied } from '../../store/denyToast.ts';
import { Icon } from '../primitives/index.ts';
import { ELEMENTS, ELEMENT_LOOK, type ElementId } from '../powers/roster.ts';
import { THUMB_CLUSTER } from '../thumbCluster.js';
import { FLICK, flicked } from './fightPad.ts';

/** Under this the flick may still come: a throw waits for it, and past it the first element goes. */
const PICK_MS = 90;
/** Past this a press is held, as the spells count it: the flick can no longer come, and the thumb aims. */
const AIM_MS = 240;
const acts = () => isInputLive(useGameStore.getState(), getInput().active);

export function PowerPad({ live }: { live: boolean }) {
  const t = useT();
  const [last, setEl] = useState<ElementId>('fire');
  const el = build.open.includes(last) ? last : 'fire'; // another world may know fewer
  const [held, setHeld] = useState<'picks' | 'aims' | null>(null);
  const picking = held === 'picks';
  // A full fire wakes the Heart, and in the beast's body the same button leaves it.
  const full = useGameStore((s) => (s.ember ?? 0) >= 100 || s.beastFormActive);
  const press = useRef<{ id: number; x: number; y: number; lastX: number; lastY: number; el: ElementId; sent: boolean; timer: number; aim: number; aims: boolean } | null>(null);
  const send = () => {
    const p = press.current;
    if (!p || p.sent) return;
    p.sent = true;
    GameMethods.powers?.press(ELEMENTS.indexOf(p.el));
  };
  const aim = () => { const p = press.current; if (p) { p.aims = true; setHeld('aims'); } };
  const forget = () => { clearTimeout(press.current?.timer); clearTimeout(press.current?.aim); press.current = null; setHeld(null); };
  const drop = (id?: number) => {
    const p = press.current;
    if (!p || (id !== undefined && p.id !== id)) return;
    send();
    GameMethods.powers?.release(ELEMENTS.indexOf(p.el));
    forget();
  };
  // A press ends however its control goes away: a panel, death, the page left.
  useEffect(() => {
    const lose = () => { if (press.current) { forget(); GameMethods.powers?.releaseAll(); } };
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
            {ELEMENTS.map((e) => { const [x, y] = FLICK[e], can = build.open.includes(e); return <span key={e} className="fp-petal" data-testid={`pad-petal-${e}`} data-lit={e === el} data-open={can} style={{ '--tone': ELEMENT_LOOK[e].tone, '--x': x, '--y': y } as CSSProperties}><Icon name={can ? ELEMENT_LOOK[e].icon : 'lock'} size={can ? 34 : 22} /></span>; })}
          </div>
        )}
        <div className="fp fp-power" data-testid="pad-power" data-held={held ? true : undefined} style={{ ...at, '--tone': ELEMENT_LOOK[el].tone } as CSSProperties}><Icon name={ELEMENT_LOOK[el].icon} size={40} /></div>
        {full && <div className="fp fp-awaken" style={THUMB_CLUSTER.awaken}><Icon name="ember" size={46} /></div>}
      </div>
      <button type="button" data-touch-btn data-testid="touch-power" aria-label={t('a11y.cast')} style={{ position: 'absolute', opacity: 0, touchAction: 'none', pointerEvents: 'auto', ...at }}
        onPointerDown={(e) => {
          if (press.current || !acts()) return;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* an ended pointer cannot be captured: its lift ends the press */ }
          press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, el, sent: false, timer: window.setTimeout(send, PICK_MS), aim: window.setTimeout(aim, AIM_MS), aims: false };
          setHeld('picks');
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p?.id !== e.pointerId) return;
          const dx = e.clientX - p.lastX, dy = e.clientY - p.lastY;
          Object.assign(p, { lastX: e.clientX, lastY: e.clientY });
          if (p.aims) {
            const { gameCamera, lookSensitivity } = useGameStore.getState(), turn = gameCamera?.rotation;
            if (turn) { const { yaw, pitch } = applyLook(turn.y, turn.x, dx, dy, lookSensitivity ?? 1); turn.y = yaw; turn.x = pitch; }
            return;
          }
          const want = flicked(e.clientX - p.x, e.clientY - p.y);
          if (!want || want === p.el) return;
          if (!build.open.includes(want)) { notifyDenied('element-shut', String(ELEMENT_AT[want])); return; }
          clearTimeout(p.timer);
          clearTimeout(p.aim);
          if (p.sent) GameMethods.powers?.release(ELEMENTS.indexOf(p.el));
          Object.assign(p, { el: want, sent: false, aim: window.setTimeout(aim, AIM_MS) });
          setEl(want);
          send();
        }}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onContextMenu={(e) => e.preventDefault()} />
      {full && <button type="button" data-touch-btn data-testid="touch-awaken" aria-label={t('a11y.awaken')} style={{ position: 'absolute', opacity: 0, pointerEvents: 'auto', ...THUMB_CLUSTER.awaken }} onPointerDown={() => { if (acts()) GameMethods.powers?.awaken(); }} />}
    </>
  );
}
