// What the ending stands on. The treasure's: the whole world mended, the giant asleep in its bay with gold in its healed cracks
// and a coral tree where its crystals were, the chest open on the sand (scripts/art/ending/bay.py draws it, wide and tall).
// The dragon's: the frontier the title is painted on.
import { Sparks } from '../title/Flame.jsx';
import { TitleBackdrop } from '../title/TitleBackdrop.jsx';

const BAY = { wide: '/ending/bay-wide.webp', tall: '/ending/bay-tall.webp' } as const;
/** The media query of a tall page, as ending.css has it. */
const TALL = '(max-aspect-ratio: 1/1)';

/** One of `n` things adrift, the same ones every visit: from where, how far, how big, how long. */
function drift(i: number, kind: 'leaf' | 'mote'): React.CSSProperties {
  const r = (k: number) => { const a = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return a - Math.floor(a); };
  const leaf = kind === 'leaf';
  return {
    '--s': `${leaf ? 6 + r(0) * 9 : 2 + r(0) * 2.5}px`, '--t': `${leaf ? 10 + r(1) * 8 : 7 + r(1) * 6}s`, '--d': `${-r(2) * 18}s`,
    '--x': `${leaf ? (r(3) - 0.5) * 9 : (r(3) - 0.5) * 52}vmin`, '--y': `${leaf ? (r(4) - 0.5) * 7 : (r(4) - 0.5) * 14}vmin`,
    '--dx': `${leaf ? -(14 + r(5) * 62) : (r(5) - 0.5) * 12}vmin`, '--dy': `${leaf ? 16 + r(6) * 30 : -(14 + r(6) * 22)}vmin`,
  } as React.CSSProperties;
}

function Adrift() {
  return (
    <div className="ending-adrift">
      {Array.from({ length: 14 }, (_, i) => <i key={i} className="ending-mote" style={drift(i, 'mote')} />)}
      {Array.from({ length: 12 }, (_, i) => <i key={i} className="ending-leaf" style={drift(i, 'leaf')} />)}
    </div>
  );
}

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
      {tale === 'treasure' ? <Adrift /> : <Sparks n={16} rise={300} spread={150} className="ending-sparks" style={undefined} />}
      <div className="ending-dawn" />
    </div>
  );
}

/** Have the page's picture in the browser's cache before it is shown. */
export function preloadPicture(): void {
  new Image().src = window.matchMedia?.(TALL).matches ? BAY.tall : BAY.wide;
}
