// CrateFilm.tsx: the loot crate itself, shut or flung open, from the frames the forge drew of its model
// (scripts/art/forge/sheet.mjs --film): the crate in daylight, and over it the light inside it, in any colour.
import type { CSSProperties } from 'react';
import filmUrl from '../arms/crate-film.webp?url';
import lightUrl from '../arms/crate-light.webp?url';

const FRAMES = 14;
/** How long the lid takes to fly up. */
export const LID_MS = 460;

export function CrateFilm({ open, light, className = '' }: { open: boolean; light: string; className?: string }) {
  const at = open ? '100% 0' : '0% 0';
  const strip = `${FRAMES * 100}% 100%`;
  // A step a frame, so the strip never slides: the lid's own easing is in the frames.
  const run = `${LID_MS}ms steps(${FRAMES - 1})`;
  const glow = (colour: string, opacity: number): CSSProperties => ({
    backgroundColor: colour, opacity, maskImage: `url(${lightUrl})`, maskMode: 'luminance', maskSize: strip, maskPosition: at, transition: `mask-position ${run}`,
  });
  return (
    <div className={`relative aspect-square ${className}`} aria-hidden="true">
      <i className="absolute inset-0" style={{ backgroundImage: `url(${filmUrl})`, backgroundSize: strip, backgroundPosition: at, transition: `background-position ${run}` }} />
      <i className={`absolute inset-0 ${open ? '' : 'animate-pulse'}`} style={glow(light, 1)} />
      <i className="absolute inset-0 mix-blend-screen" style={glow('#fff', open ? 0.28 : 0)} />
    </div>
  );
}
