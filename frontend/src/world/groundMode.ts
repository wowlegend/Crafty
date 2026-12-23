// groundMode.ts — which ground the world is drawn with (World W2): 'cubes', every cell a voxel cube, or 'smooth',
// natural ground as one continuous surface (Kevin chose "Smooth land"). Smooth is the default; `?ground=cubes` keeps
// the cube world for a comparison or a save that needs it. The terrain worker is told once, in its init message.

export const GROUND_SMOOTH = 'smooth';
export const GROUND_CUBES = 'cubes';
export type Ground = typeof GROUND_SMOOTH | typeof GROUND_CUBES;

/** PURE. 'cubes' only for the exact `ground=cubes` parameter, else 'smooth'. */
export function parseGroundParam(search: unknown): Ground {
  if (typeof search !== 'string') return GROUND_SMOOTH;
  return new URLSearchParams(search).get('ground') === GROUND_CUBES ? GROUND_CUBES : GROUND_SMOOTH;
}

/** The page's ground. */
export function groundMode(): Ground {
  return typeof location === 'undefined' ? GROUND_SMOOTH : parseGroundParam(location.search);
}
