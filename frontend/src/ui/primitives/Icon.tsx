// Icon: the game's own set, drawn for it (glyphs.js), in the colour of the text around it. Each glyph is cut in planes lit
// from the fire's side: tone 1 is the text's colour, 2 and 3 the same colour turned away from the light.
import type { ComponentProps } from 'react';
import { GLYPHS, ALIAS, type Glyph } from './glyphs.ts';

/** Every picture there is, by its own name or by another it answers to. */
export type IconName = keyof typeof GLYPHS | keyof typeof ALIAS;

const TONE = [0, 1, 0.56, 0.3];

/** A glyph as a picture, from whichever set it is in. */
export function Drawn({ glyph, size = 20, className, ...props }: ComponentProps<'svg'> & { glyph: Glyph; size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} fill="currentColor" fillRule="evenodd" aria-hidden {...props}>
      {glyph.map(([d, tone]) => <path key={d} d={d} opacity={TONE[tone]} />)}
    </svg>
  );
}

export function Icon({ name, ...props }: Omit<ComponentProps<'svg'>, 'name'> & { name: IconName; size?: number }) {
  const glyph = name in GLYPHS ? GLYPHS[name as keyof typeof GLYPHS] : GLYPHS[ALIAS[name as keyof typeof ALIAS]];
  return glyph ? <Drawn glyph={glyph} {...props} /> : null;
}
