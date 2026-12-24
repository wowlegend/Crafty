import { Flame, Sparks } from './Flame.tsx';

// The CRAFTY wordmark (scripts/assets/wordmark.py draws it): carved letters under a night sky, the light the fire throws on
// them as a second picture whose strength breathes, and the fire itself, which stands in for the bar of the A. The
// percentages are where the script says the fire stands in the picture. The shadow is the stone's alone: round all of it, it was blurred anew for every
// flicker of the flame.
export function Wordmark({ className }: { className?: string }) {
  return (
    <h1 className={`relative select-none ${className || ''}`} style={{ aspectRatio: '1240 / 393' }}>
      <span className="sr-only">{'Crafty'}</span>
      <img src="/brand/wordmark-stone.webp" alt="" className="absolute inset-0 w-full h-full" style={{ filter: 'drop-shadow(0 6px 18px rgb(4 10 14 / 0.55))' }} draggable={false} fetchPriority="high" />
      <img src="/brand/wordmark-fire.webp" alt="" className="absolute inset-0 w-full h-full fire-breath" draggable={false} />
      <div className="absolute" style={{ left: '39.4%', width: '6.8%', bottom: '29.5%', height: '31%' }}>
        <div className="absolute fire-breath" style={{ inset: '-130% -190%', background: 'radial-gradient(closest-side, rgb(255 190 110 / 0.42), rgb(255 190 120 / 0.1) 55%, transparent)' }} />
        <Flame className="absolute inset-0 w-full h-full" />
        <Sparks className="absolute inset-0" rise={190} spread={70} />
      </div>
    </h1>
  );
}
