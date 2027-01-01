// Book.tsx: the storybook in the player's hands: a spread where the screen is wide, one page where it is narrow, turned by a press, a swipe or the arrows. A page paints itself the first
// time it is seen (press.ts). `free`: so many pages may be read, and the next lies under a veil with `seal` on it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { PAGE } from '../../book/page.ts';
import { useT } from '../../i18n/i18n.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { Icon } from '../primitives/index.ts';
import { wordsOf, type Press } from './press.ts';
import './book.css';

const SHAPE = PAGE.w / PAGE.h, TURN_MS = 720, SWIPE_PX = 36;
/** The pages that lie open together: a cover lies alone. */
const views = (n: number, spread: boolean): number[][] => (spread ? [[0], ...Array.from({ length: Math.ceil((n - 1) / 2) }, (_, i) => [1 + i * 2, 2 + i * 2].filter((p) => p < n))] : Array.from({ length: n }, (_, i) => [i]));

function Sheet({ press, i, wide, side, calm, veiled = false, children }: { press: Press; i: number; wide: number; side: 'left' | 'right' | null; calm: boolean; veiled?: boolean; children?: ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { at.current?.replaceChildren(press.sheet(i, wide, side, calm || veiled)); }, [press, i, wide, side, calm, veiled]);
  return (
    <div className="book-page" data-side={side ?? 'alone'} data-veiled={veiled || undefined} data-n={i} role="img" aria-label={veiled ? undefined : wordsOf(press.pages[i]!)}>
      <div ref={at} className="book-canvas" />
      {children}
    </div>
  );
}

interface Turn { from: number; to: number }
export function Book({ press, free = Infinity, seal, start = 0, onAt }: { press: Press; free?: number; seal?: ReactNode; start?: number; onAt?: (page: number) => void }) {
  const t = useT(), calm = useGameStore((s) => s.reducedMotion);
  const room = useRef<HTMLDivElement>(null), [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = room.current!, look = new ResizeObserver(() => { const { width, height } = el.getBoundingClientRect(); setSize({ w: width, h: height }); });
    look.observe(el);
    return () => look.disconnect();
  }, []);
  const spread = !!size && size.w / size.h > SHAPE * 1.5, high = size ? Math.min(size.h, size.w / (spread ? SHAPE * 2 : SHAPE)) : 0, wide = Math.floor(high * SHAPE), fine = Math.round(wide * Math.min(2, window.devicePixelRatio || 1));
  const all = views(press.pages.length, spread), last = all.findIndex((v) => v.some((p) => p >= free)), end = last < 0 ? all.length - 1 : last;
  // What is open is told by its first page, so that a phone that is turned on its side stays where it was.
  const [page, setPage] = useState(start), at = Math.min(end, Math.max(0, all.findIndex((v) => v.includes(page))));
  const [turn, setTurn] = useState<Turn | null>(null);

  const go = useCallback((by: 1 | -1) => {
    const to = at + by;
    if (turn || to < 0 || to > end) return;
    useGameStore.getState().playSpatialSound?.('parchment', [0, 0, 0], 0.6, 100);
    setPage(all[to]![0]!);
    onAt?.(all[to]![0]!);
    if (!calm) setTurn({ from: at, to });
  }, [all, at, calm, end, onAt, turn]);
  useEffect(() => { if (!turn) return undefined; const over = setTimeout(setTurn, TURN_MS, null); return () => clearTimeout(over); }, [turn]);
  useEffect(() => { for (const v of [all[at], all[at + 1], all[at + 2]]) for (const p of v ?? []) press.ahead(p); });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = ['ArrowRight', 'PageDown'].includes(e.key) ? 1 : ['ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 0;
      if (!by || (e.target instanceof HTMLElement && e.target.matches('input, textarea'))) return;
      e.preventDefault();
      go(by);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const down = useRef<{ x: number; y: number } | null>(null);
  const press_ = (e: PointerEvent) => { down.current = { x: e.clientX, y: e.clientY }; };
  /** A swipe turns; so does a press on the half that it goes to. */
  const lift = (e: PointerEvent) => {
    const from = down.current, box = room.current?.getBoundingClientRect();
    down.current = null;
    if (!from || !box || (e.target as HTMLElement).closest('button, a')) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    else if (Math.hypot(dx, dy) < 8) go(e.clientX > box.left + box.width / 2 ? 1 : -1);
  };

  const sheet = (i: number | undefined, side: 'left' | 'right' | null) => i !== undefined && (
    <Sheet key={i} press={press} i={i} wide={fine} side={spread ? side : null} calm={calm} veiled={i >= free}>{i >= free && seal}</Sheet>
  );
  const sideOf = (v: readonly number[] | undefined, side: 'left' | 'right') => (v?.[0] === 0 ? (side === 'right' ? 0 : undefined) : v?.[side === 'left' ? 0 : 1]);
  // While a leaf turns, what it uncovers lies under it: on the one side the new page, on the other still the old.
  const before = all[turn ? Math.min(turn.from, turn.to) : at], after = all[turn ? Math.max(turn.from, turn.to) : at], back = !!turn && turn.to < turn.from;
  return (
    <div ref={room} className="book-room" data-testid="book" data-page={page} data-spread={spread || undefined} onPointerDown={press_} onPointerUp={lift} onPointerCancel={() => { down.current = null; }}>
      {wide > 0 && (
        <div className="book" style={{ width: spread ? wide * 2 : wide, height: Math.floor(high) }} data-shut={(spread && !turn && at === 0) || undefined}>
          {spread ? (
            <>
              <div className="book-half">{sheet(sideOf(before, 'left'), 'left')}</div>
              <div className="book-half">{sheet(sideOf(after, 'right'), 'right')}</div>
              {turn && <div className="book-leaf" data-back={back || undefined}><div>{sheet(sideOf(before, 'right'), 'right')}</div><div>{sheet(sideOf(after, 'left'), 'left')}</div></div>}
            </>
          ) : (
            <>
              <div className="book-half">{sheet((turn ? after : all[at])?.[0], null)}</div>
              {turn && <div className="book-leaf" data-back={back || undefined}><div>{sheet(before?.[0], null)}</div></div>}
            </>
          )}
        </div>
      )}
      <button type="button" className="book-turn" data-way="back" disabled={at === 0} aria-label={t('book.back')} data-testid="book-back" onClick={() => go(-1)}><Icon name="chevron" size={26} className="rotate-180" /></button>
      <button type="button" className="book-turn" data-way="on" disabled={at === end} aria-label={t('book.on')} data-testid="book-on" onClick={() => go(1)}><Icon name="chevron" size={26} /></button>
    </div>
  );
}
