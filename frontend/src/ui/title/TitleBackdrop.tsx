// The picture the title stands on, and what a player waits on when they start before their world is drawn: the meadow by
// day, with the frost wolf and the mended giant. One picture for a wide screen and one for a tall, each framed for where the
// wordmark and the list stand (firelight.css turns at the same shape). index.html asks for the one that fits before any
// script runs; until it is here a picture of a few dots, carried in this file, holds its colours.
// On the title it comes alive once it stands there (living.ts): leaves, clouds and gold move over it, from the still itself on.
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import wide from './meadow-wide.avif';
import tall from './meadow-tall.avif';
import { DOTS } from './meadowDots.ts';

const TALLER = '(max-aspect-ratio: 1/1)';

/** The still, moved. It is asked for after everything the title needs, and leaves the still where it cannot run. */
function Alive() {
  const canvas = useRef<HTMLCanvasElement>(null!);
  const [up, setUp] = useState(false);
  const [turns, setTurns] = useState(0);
  useEffect(() => {
    let gone = false, stop: (() => void) | undefined;
    const still = canvas.current.parentElement!.querySelector('img')!;
    const wake = async () => {
      await still.decode();
      const [{ living }, { WIDE, TALL }] = await Promise.all([import('./living.ts'), import('./meadowShots.ts')]);
      if (gone) return;
      const shape = matchMedia(TALLER), turned = () => { setUp(false); setTurns((n) => n + 1); };
      shape.addEventListener('change', turned, { once: true });
      stop = () => shape.removeEventListener('change', turned);
      const alive = await living(canvas.current, shape.matches ? TALL : WIDE, () => { if (!gone) setUp(true); });
      if (gone) alive.stop(); else stop = () => { shape.removeEventListener('change', turned); alive.stop(); };
    };
    wake().catch(() => {});
    return () => { gone = true; stop?.(); };
  }, [turns]);
  // a canvas whose drawing was given back cannot draw again, so a turned screen gets a new one
  return <canvas key={turns} ref={canvas} className="meadow-alive" data-up={up || undefined} />;
}

export function TitleBackdrop({ className = '', style, alive = false }: { className?: string; style?: CSSProperties; alive?: boolean }) {
  return (
    <div className={`meadow ${className}`} style={style} aria-hidden>
      <div className="meadow-land">
        <picture>
          <source media={TALLER} srcSet={tall} />
          <img src={wide} alt="" draggable={false} decoding="async" style={{ backgroundImage: `url(${DOTS})` }} />
        </picture>
        {alive && !document.documentElement.hasAttribute('data-calm') && <Alive />}
      </div>
    </div>
  );
}
