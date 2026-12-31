// HeroWindow.tsx: the window in the bag's page through which the hero is seen, standing where they stand in the world and turned to whoever plays them
// (game/faceView.ts). A drag, an arrow or the right stick turns them about. Where there can be no such picture, in the saddle or under water, their portrait stands in it.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type PointerEvent } from 'react';
import { askFace, faceIsOn, onFace, spinFace, wakeFace } from '../../game/faceView.ts';
import { HEROES, useOwnHero } from '../../game/heroes.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import { FACES } from './HeroPicker.tsx';

/** A drag across the window turns them this far round. */
const TURN = Math.PI * 1.5, KEY_TURN = 0.3, PAD_TURN = 0.004;

export function HeroWindow() {
  const t = useT(), { id } = HEROES[useOwnHero((s) => s.hero)], seen = useSyncExternalStore(onFace, faceIsOn, faceIsOn);
  const box = useRef<HTMLDivElement>(null), worn = useGameStore((s) => s.equipment);
  useEffect(wakeFace, [worn, id]); // they shift into a new weapon's stance
  useLayoutEffect(() => {
    const el = box.current!, root = document.documentElement;
    const measure = () => {
      // Where it is laid out, and not where the page's own opening has it for a moment.
      const w = el.offsetWidth, h = el.offsetHeight;
      let left = 0, top = 0;
      for (let e: Element | null = el; e instanceof HTMLElement; e = e.offsetParent) { left += e.offsetLeft; top += e.offsetTop; }
      if (!w || !h) return;
      askFace({ x: left / innerWidth, y: top / innerHeight, w: w / innerWidth, h: h / innerHeight });
      for (const [k, v] of [['x', left + w / 2], ['y', top + h / 2], ['w', w], ['h', h]] as const) root.style.setProperty(`--face-${k}`, `${Math.round(v)}px`);
    };
    measure();
    window.addEventListener('resize', measure);
    const pad = (e: Event) => spinFace((e as CustomEvent<number>).detail * PAD_TURN);
    el.addEventListener('pad-turn', pad);
    return () => { el.removeEventListener('pad-turn', pad); window.removeEventListener('resize', measure); askFace(null); for (const k of ['x', 'y', 'w', 'h']) root.style.removeProperty(`--face-${k}`); };
  }, []);
  const drag = (e: PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) spinFace((e.movementX / Math.max(1, e.currentTarget.clientWidth)) * TURN); };
  return (
    <div ref={box} className="hero-window" data-testid="hero-window" data-seen={seen} role="img" aria-label={t(`hero.${id}` as Line)} data-pad-turn tabIndex={0}
      onKeyDown={(e) => { const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (way) { e.preventDefault(); spinFace(way * KEY_TURN); } }}
      onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* an ended pointer cannot be captured: its lift ends the turning */ } wakeFace(); }} onPointerMove={drag}>
      {!seen && <img src={FACES[`../heroes/${id}.webp`]} alt="" draggable={false} />}
    </div>
  );
}
