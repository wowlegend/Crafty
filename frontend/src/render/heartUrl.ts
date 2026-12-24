// heartUrl.ts: the address a giant of ore's body is asked for by (render/oreheart.ts): the golem's own file, and which ore it is to be made of.
export type HeartOre = 'iron' | 'gold' | 'diamond';
const ORES: readonly string[] = ['iron', 'gold', 'diamond'] satisfies HeartOre[];
const HASH = '#heart-';
export const heartUrl = (golem: string, ore: string) => `${golem}${HASH}${ore}`;
/** The golem's own file, of that address. */
export const golemOfUrl = (url: string) => url.slice(0, url.indexOf(HASH));
/** The ore of a body's address, or null for any other body. */
export function heartOfUrl(url: string): HeartOre | null {
  const ore = url.includes(HASH) ? url.slice(url.indexOf(HASH) + HASH.length) : '';
  return ORES.includes(ore) ? ore as HeartOre : null;
}
