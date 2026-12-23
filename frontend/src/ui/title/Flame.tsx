import type { CSSProperties } from 'react';

/** Where the page puts it. */
interface Placed { className?: string; style?: CSSProperties }

/** The Hearth's fire: three tongues of cut flame, each on its own time (theme/firelight.css `.flame-tongue`). */
export function Flame({ className, style }: Placed) {
  return (
    <svg viewBox="0 0 40 60" className={className} style={{ overflow: 'visible', ...style }} aria-hidden>
      <path className="flame-tongue" fill="#E8641F" d="M20 0 L25 13 L32 9 L33 24 L39 32 L36 48 L28 60 H12 L4 49 L1 33 L8 22 L9 10 L15 16Z" />
      <path className="flame-tongue" fill="#FFA23A" d="M21 17 L25 28 L31 27 L31 43 L25 60 H15 L8 47 L10 33 L15 35Z" />
      <path className="flame-tongue" fill="#FFEAB0" d="M20 34 L24 42 L26 49 L22 60 H17 L13 50Z" />
    </svg>
  );
}

/** The cubes a fire throws up: `n` of them, spread by index so every visit draws the same ones. */
export function Sparks({ n = 14, rise = 260, spread = 90, className, style }: Placed & { n?: number; rise?: number; spread?: number }) {
  return (
    <div className={className} style={{ pointerEvents: 'none', ...style }} aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const a = Math.sin(i * 12.9898) * 43758.5453;
        const r = a - Math.floor(a);
        const s = 2 + (i % 3) * 1.5;
        return <i key={i} className="spark" style={{ left: `${35 + r * 30}%`, width: s, height: s, '--t': `${3 + r * 3.4}s`, '--d': `${-(i * 0.77) % 6}s`,
          '--dx': `${Math.round((r - 0.35) * spread * 2)}px`, '--dy': `${-Math.round(rise * (0.6 + r * 0.6))}px` }} />;
      })}
    </div>
  );
}
