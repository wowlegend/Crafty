// groundMode.js — which ground the world is drawn with (World W2): 'cubes', every cell a voxel cube, or 'smooth',
// natural ground as one continuous surface (Kevin chose "Smooth land"). Behind `?ground=smooth` until real-GPU eye
// frames and the e2e suite agree; the terrain worker is told once, in its init message.

export const GROUND_SMOOTH = 'smooth';
export const GROUND_CUBES = 'cubes';

/** PURE. 'smooth' only for the exact `ground=smooth` parameter, else 'cubes'. */
export function parseGroundParam(search) {
  if (typeof search !== 'string') return GROUND_CUBES;
  return new URLSearchParams(search).get('ground') === GROUND_SMOOTH ? GROUND_SMOOTH : GROUND_CUBES;
}

/** The page's ground. */
export function groundMode() {
  return typeof location === 'undefined' ? GROUND_CUBES : parseGroundParam(location.search);
}
