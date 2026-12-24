// The picture the title stands on, and what a player waits on when they start before their world is drawn: the meadow by
// day, with the three heroes and the storm pup before the broken mountain, taken in the game itself (scripts/art/title/title.tsx).
// One picture for a wide screen and one for a tall, each framed for where the
// wordmark and the list stand (firelight.css turns at the same shape). index.html asks for the one that fits before any
// script runs; until it is here a picture of a few dots, carried in this file, holds its colours.
// On the title it comes alive once it stands there and all behind it is built (living.ts, utils/turns.ts atRest), so it takes nothing from it, and holds still from the press on Start: a phone set it up as
// its player left it, a second in which nothing else moved. Alive, leaves, clouds and gold move over it, from the still itself on.
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/useGameStore.tsx';
import wide from './meadow-wide.avif';
import tall from './meadow-tall.avif';
import { DOTS } from './meadowDots.ts';
import { atRest } from '../../utils/turns.ts';

const leaving = () => useGameStore.getState().gameStarted;
const TALLER = '(max-aspect-ratio: 1/1)';

/** The still, moved. It is asked for after everything the title needs, and leaves the still where it cannot run. */
function Alive() {
  const canvas = useRef<HTMLCanvasElement>(null!);
  const [up, setUp] = useState(false);
  const [turns, setTurns] = useState(0);
  useEffect(() => {
    const left = new AbortController();
    const still = canvas.current.parentElement!.querySelector('img')!;
    const wake = async () => {
      await still.decode();
      await atRest(left.signal);
      const [{ living }, { WIDE, TALL }] = await Promise.all([import('./living.ts'), import('./meadowShots.ts')]);
      if (left.signal.aborted || leaving()) return;
      const shape = matchMedia(TALLER), turned = () => { setUp(false); setTurns((n) => n + 1); };
      shape.addEventListener('change', turned, { signal: left.signal });
      const stop = await living(canvas.current, shape.matches ? TALL : WIDE, () => { if (!left.signal.aborted) setUp(true); }, () => { if (!left.signal.aborted) setUp(false); }, leaving);
      if (left.signal.aborted) stop(); else left.signal.addEventListener('abort', stop);
    };
    wake().catch(() => {});
    return () => left.abort();
  }, [turns]);
  // a canvas whose drawing was given back cannot draw again, so a turned screen gets a new one
  return <canvas key={turns} ref={canvas} className="meadow-alive" data-up={up || undefined} />;
}

export function TitleBackdrop({ className = '', style, alive = false }: { className?: string; style?: CSSProperties; alive?: boolean }) {
  const calm = useGameStore((s) => s.reducedMotion);
  return (
    <div className={`meadow ${className}`} style={style} aria-hidden>
      <div className="meadow-land">
        <picture>
          <source media={TALLER} srcSet={tall} />
          <img src={wide} alt="" draggable={false} decoding="async" style={{ backgroundImage: `url(${DOTS})` }} />
        </picture>
        {alive && !calm && <Alive />}
      </div>
    </div>
  );
}
