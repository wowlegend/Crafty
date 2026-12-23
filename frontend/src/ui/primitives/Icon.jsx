// Icon: the game's own set, drawn for it (glyphs.js), in the colour of the text around it. Each glyph is cut in planes lit
// from the fire's side: tone 1 is the text's colour, 2 and 3 the same colour turned away from the light.
import { GLYPHS, ALIAS } from './glyphs.js';

const TONE = [0, 1, 0.56, 0.3];

export function Icon({ name, size = 20, className, ...props }) {
  const glyph = GLYPHS[name] ?? GLYPHS[ALIAS[name]];
  if (!glyph) return null;
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} fill="currentColor" fillRule="evenodd" aria-hidden {...props}>
      {glyph.map(([d, tone]) => <path key={d} d={d} opacity={TONE[tone]} />)}
    </svg>
  );
}
