// The power button under a thumb. A tap throws the element in hand, a hold its great spell. The elements you have come up round it at the
// press and stay: for as long as the thumb is down, and a good while after a tap. One is taken by a tap on it, or by sliding onto it, and is
// thrown at once, as its own key would. A thumb that goes anywhere else turns the view, so a great spell is aimed. The full fire beside it
// wakes the Heart.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import '../../theme/fightPad.css';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.js';
import { GameMethods } from '../../GameMethods.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { getInput } from '../../input/inputState.ts';
import { onFingerLost } from '../../input/letGo.ts';
import { canPay } from '../../powers/curses.ts';
import { castOf } from '../../powers/elements.ts';
import { useHudMode } from '../hudLayout.ts';
import { Icon } from '../primitives/index.ts';
import { ELEMENTS, ELEMENT_LOOK, SPELL_COST, type ElementId } from '../powers/roster.ts';
import { THUMB_CLUSTER } from '../thumbCluster.js';
import { FANS, REST_PX, petalAt, reaching } from './fightPad.ts';
import { turnBy } from './slideLook.ts';

/** A thumb already on its way to another element by now has not asked for this one. */
const PICK_MS = 90;
/** Sliding, a thumb crosses one to reach the next: it takes the one it lifts from, or stays on this long. */
const ON_IT_MS = 130;
/** How long they stay up once the thumb has gone, with nothing else touched: time to look, choose and come back. */
export const LINGER_MS = 3500;
const acts = () => isInputLive(useGameStore.getState(), getInput().active);

interface Press {
  id: number; x: number; y: number; lastX: number; lastY: number; el: ElementId;
  /** The spell has been asked for; or its time came while the thumb was on its way to another. */
  sent: boolean; due: boolean;
  /** What the thumb is doing: resting, going for an element, or turning the view, and then it goes on doing that. */
  way: 'rests' | 'reaches' | 'aims';
  over: ElementId | null; timer: number; dwell: number;
}

export function PowerPad({ live }: { live: boolean }) {
  const t = useT();
  const open = useGameStore((s) => s.runeBook.open) as readonly ElementId[], cast = useGameStore((s) => castOf(s.activeSpell)) as ElementId;
  const el = open.includes(cast) ? cast : 'fire'; // another world may know fewer
  const lies = useHudMode() === 'short' ? 'beside' : 'under', fan = FANS[lies];
  const [held, setHeld] = useState(false);
  /** The elements round the button: up under the thumb, up after it, or away. */
  const [up, setUp] = useState<'held' | 'after' | null>(null);
  const [over, setOver] = useState<ElementId | null>(null);
  const [aims, setAims] = useState(false);
  // A full fire wakes the Heart, and in the beast's body the same button leaves it: there it does not call for a thumb.
  const beast = useGameStore((s) => s.beastFormActive), full = useGameStore((s) => (s.ember ?? 0) >= 100) || beast;
  /** The mana is short for these: they are dark, as they are over a keyboard's keys. */
  const dry = useGameStore((s) => ELEMENTS.filter((e) => !canPay(s, SPELL_COST[e])).join()).split(',');
  const press = useRef<Press | null>(null);

  const send = () => {
    const p = press.current;
    if (!p || p.sent) return;
    if (p.way === 'reaches') { p.due = true; return; }
    p.sent = true;
    GameMethods.powers?.press(ELEMENTS.indexOf(p.el));
  };
  const forget = () => { const p = press.current; clearTimeout(p?.timer); clearTimeout(p?.dwell); press.current = null; setHeld(false); setOver(null); setAims(false); };
  /** This one: it is thrown, held from now on, and the choice is made. */
  const take = (e: ElementId) => {
    const p = press.current;
    if (!p) return;
    clearTimeout(p.timer);
    clearTimeout(p.dwell);
    if (p.sent && e !== p.el) GameMethods.powers?.releaseAll(); // what the last one was gathering is called off, not thrown
    if (e !== p.el) p.sent = false;
    Object.assign(p, { el: e, way: 'aims', over: null });
    setOver(null);
    setUp(null);
    send();
  };
  const begin = (e: PointerEvent, first: ElementId) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* an ended pointer cannot be captured: its lift ends the press */ }
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, el: first, sent: false, due: false, way: 'rests', over: null, timer: window.setTimeout(send, PICK_MS), dwell: 0 };
    setHeld(true);
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (p?.id !== e.pointerId) return;
    const dx = e.clientX - p.lastX, dy = e.clientY - p.lastY, x = e.clientX - p.x, y = e.clientY - p.y;
    Object.assign(p, { lastX: e.clientX, lastY: e.clientY });
    if (p.way !== 'aims') {
      const to = Math.hypot(x, y) < REST_PX ? null : up === 'held' && reaching(x, y, fan, open);
      p.way = to === null ? 'rests' : to ? 'reaches' : 'aims';
      if (p.way === 'aims') setAims(true);
      if (p.way !== 'reaches' && p.due) send();
      const on = typeof to === 'string' ? to : null;
      if (on !== p.over) {
        p.over = on;
        setOver(on);
        clearTimeout(p.dwell);
        if (on) p.dwell = window.setTimeout(() => take(on), ON_IT_MS);
      }
      return;
    }
    turnBy(dx, dy);
  };
  const end = (e: PointerEvent) => {
    const p = press.current;
    if (p?.id !== e.pointerId) return;
    if (p.over) take(p.over);
    p.way = 'rests';
    send();
    GameMethods.powers?.release(ELEMENTS.indexOf(p.el));
    forget();
    setUp((was) => (was ? 'after' : null));
  };

  // A press ends however its control goes away: a panel, death, the page left, the phone turned.
  useEffect(() => {
    const lose = () => { if (press.current) { forget(); GameMethods.powers?.releaseAll(); } setUp(null); };
    if (!live) lose();
    return onFingerLost(lose);
  }, [live]);
  // Nobody took one: they go with time, or at once with a touch on anything else at this hand. The other thumb only walks.
  useEffect(() => {
    if (up !== 'after') return undefined;
    const away = window.setTimeout(() => setUp(null), LINGER_MS);
    const elsewhere = (e: globalThis.PointerEvent) => {
      const at = e.target as Element | null;
      if (!at?.closest?.('[data-power]') && (at?.closest?.('button') || e.clientX > window.innerWidth / 2)) setUp(null);
    };
    window.addEventListener('pointerdown', elsewhere, true);
    return () => { clearTimeout(away); window.removeEventListener('pointerdown', elsewhere, true); };
  }, [up]);

  if (!live) return null;
  const hand = { onPointerMove: move, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end, onContextMenu: (e: { preventDefault(): void }) => e.preventDefault() };
  const at: CSSProperties = THUMB_CLUSTER.cast, tone = (e: ElementId) => ({ '--tone': ELEMENT_LOOK[e].tone }) as CSSProperties;
  return (
    <>
      <div className="fight-pad" aria-hidden>
        <div className="fp fp-power" data-testid="pad-power" data-element={el} data-held={held || undefined} data-dry={dry.includes(el) || undefined} style={{ ...at, ...tone(el) }}>
          <i key={el} className="fp-took" /><Icon name={ELEMENT_LOOK[el].icon} size={40} />
        </div>
        {full && <div className="fp fp-awaken" data-back={beast || undefined} style={THUMB_CLUSTER.awaken}><Icon name="ember" size={beast ? 30 : 46} /></div>}
      </div>
      <button type="button" data-touch-btn data-power data-testid="touch-power" aria-label={t('a11y.cast')} style={{ position: 'absolute', opacity: 0, touchAction: 'none', pointerEvents: 'auto', ...at }}
        onPointerDown={(e) => {
          if (press.current || !acts()) return;
          begin(e, el);
          if (open.length > 1) setUp('held');
        }} {...hand} />
      {/* Hidden and never taken away: a press that began on one goes on after they have gone, and its lift is still theirs to stop from
          clicking what lies under them (input/touchTap.ts says why). */}
      {open.length > 1 && (
        <div className="fp-fan" data-testid="pad-fan" data-fan={lies} data-up={up ?? undefined} data-aims={aims || undefined}>
          {ELEMENTS.map((e) => open.includes(e) && (
            <button key={e} type="button" data-power className="fp fp-petal" data-testid={`pad-petal-${e}`} data-lit={e === (over ?? el)} data-over={e === over || undefined} data-dry={dry.includes(e) || undefined} style={{ ...petalAt(fan[e]), ...tone(e) }}
              onPointerDown={(ev) => {
                if (!acts()) return;
                if (!press.current) begin(ev, e); // with the thumb still on the button, a second finger may choose
                take(e);
              }} {...hand} onTouchEnd={(ev) => { if (ev.cancelable) ev.preventDefault(); }}>
              <Icon name={ELEMENT_LOOK[e].icon} size={26} /><span>{t(`element.${e}`)}</span>
            </button>
          ))}
        </div>
      )}
      {full && <button type="button" data-touch-btn data-testid="touch-awaken" aria-label={t('a11y.awaken')} style={{ position: 'absolute', opacity: 0, pointerEvents: 'auto', ...THUMB_CLUSTER.awaken }} onPointerDown={() => { if (acts()) GameMethods.powers?.awaken(); }} />}
    </>
  );
}
