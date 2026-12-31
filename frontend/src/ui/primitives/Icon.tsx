import { useSyncExternalStore, type ComponentProps } from 'react';
import { GLYPHS, ALIAS, type Glyph } from './glyphs.ts';
import type { MORE } from './moreGlyphs.ts';

/** Every picture there is, by its own name or by another it answers to. */
export type IconName = keyof typeof GLYPHS | keyof typeof MORE | keyof typeof ALIAS;
/** Those that are here from the start (glyphs.ts). A title that asks for another shows a gap until the bars have come. */
export type TitleIcon = keyof typeof GLYPHS | { [A in keyof typeof ALIAS]: (typeof ALIAS)[A] extends keyof typeof GLYPHS ? A : never }[keyof typeof ALIAS];

let known: Readonly<Record<string, Glyph | undefined>> = GLYPHS;
const waiting = new Set<() => void>();
const whenMore = (tell: () => void) => { waiting.add(tell); return () => { waiting.delete(tell); }; };
/** More of them have come, and whatever stood without its own is drawn. */
export function bringGlyphs(more: Readonly<Record<string, Glyph>>) {
  known = { ...known, ...more };
  for (const tell of waiting) tell();
}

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
  const glyphs = useSyncExternalStore(whenMore, () => known, () => known), glyph = glyphs[name] ?? glyphs[ALIAS[name as keyof typeof ALIAS]];
  return glyph ? <Drawn glyph={glyph} {...props} /> : null;
}
