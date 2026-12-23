// The picture the title stands on, and what a player waits on when they start before their world is drawn: the meadow by
// day, with the frost wolf and the mended giant. One picture for a wide screen and one for a tall, each framed for where the
// wordmark and the list stand (firelight.css turns at the same shape). index.html asks for the one that fits before any
// script runs; until it is here a picture of a few dots, carried in this file, holds its colours.
import type { CSSProperties } from 'react';
import wide from './meadow-wide.avif';
import tall from './meadow-tall.avif';
import { DOTS } from './meadowDots.ts';

export function TitleBackdrop({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <picture className={`meadow ${className}`} style={style} aria-hidden>
      <source media="(max-aspect-ratio: 1/1)" srcSet={tall} />
      <img src={wide} alt="" draggable={false} decoding="async" style={{ backgroundImage: `url(${DOTS})` }} />
    </picture>
  );
}
