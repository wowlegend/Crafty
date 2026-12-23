// What the ending stands on. The treasure's: the giant asleep in its bay as the sun comes up and the chest open on the sand
// (scripts/art/ending/bay.py draws it, wide and tall). The dragon's: the frontier the title is painted on.
import { Sparks } from '../title/Flame.jsx';
import { TitleBackdrop } from '../title/TitleBackdrop.jsx';

const BAY = { wide: '/ending/bay-wide.webp', tall: '/ending/bay-tall.webp' } as const;
/** The media query of a tall page, as ending.css has it. */
const TALL = '(max-aspect-ratio: 1/1)';

export function EndingPicture({ tale }: { tale: 'treasure' | 'dragon' }) {
  return (
    <div className="ending-picture" data-tale={tale} aria-hidden>
      {tale === 'treasure' ? (
        <picture>
          <source media={TALL} srcSet={BAY.tall} />
          <img className="ending-paint" src={BAY.wide} alt="" draggable={false} fetchPriority="high" />
        </picture>
      ) : <TitleBackdrop className="ending-paint" style={undefined} />}
      <div className="ending-glow" />
      <Sparks n={16} rise={300} spread={150} className="ending-sparks" style={undefined} />
      <div className="ending-dawn" />
    </div>
  );
}

/** Have the page's picture in the browser's cache before it is shown. */
export function preloadPicture(): void {
  new Image().src = window.matchMedia?.(TALL).matches ? BAY.tall : BAY.wide;
}
