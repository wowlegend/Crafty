import { BRAND } from '../../theme/brand.ts';
import { Flame, Sparks } from './Flame.tsx';
import shade from './wordmark-shade.webp';

// The wordmark (scripts/assets/wordmark.py draws it): carved letters under a night sky, the light the fire throws on them as a second
// picture whose strength breathes, and the fire itself, which burns on the I of FIRE, a brazier. The percentages are where the script
// says the fire stands in the picture. The shadow is a picture too: a blur of the browser's own took it eight programs, just as a new
// player's title came up.
export function Wordmark({ className }: { className?: string }) {
  return (
    <h1 className={`relative select-none ${className || ''}`} style={{ aspectRatio: '960 / 576' }}>
      <span className="sr-only">{BRAND.name}</span>
      <img src={shade} alt="" className="absolute max-w-none" style={{ left: '-10%', top: '-30%', width: '120%', height: '160%' }} draggable={false} />
      <img src="/brand/last-fire-stone.webp" alt="" className="absolute inset-0 w-full h-full" draggable={false} fetchPriority="high" />
      <img src="/brand/last-fire-glow.webp" alt="" className="absolute inset-0 w-full h-full fire-breath" draggable={false} />
      <div className="absolute" style={{ left: '29.6%', width: '12.3%', bottom: '36.2%', height: '32.7%' }}>
        <div className="absolute fire-breath" style={{ inset: '-70% -130%', background: 'radial-gradient(closest-side, rgb(255 190 110 / 0.42), rgb(255 190 120 / 0.1) 55%, transparent)' }} />
        <Flame className="absolute inset-0 w-full h-full" />
        <Sparks className="absolute inset-0" rise={190} spread={70} />
      </div>
    </h1>
  );
}
