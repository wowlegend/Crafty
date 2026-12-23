// The photographed ground's layers, in the order scripts/art/bake-ground.py lays them. Data only: the worker that cuts the
// pictures and the shader that reads them share it.
interface Layer { name: string; /** metres a repeat */ tile: number; /** how deep its relief reads */ bump: number }
export const LAYER_ROWS: readonly Layer[] = [
  { name: 'turf', tile: 1.3, bump: 0.7 },
  { name: 'litter', tile: 1.9, bump: 1.1 },
  { name: 'dirt', tile: 1.9, bump: 1.1 },
  { name: 'path', tile: 1.5, bump: 1.3 },
  { name: 'cliff', tile: 4.2, bump: 1.6 },
  { name: 'crag', tile: 3.4, bump: 1.5 },
  { name: 'moss', tile: 1.1, bump: 0.8 },
  { name: 'sand', tile: 2.3, bump: 0.42 },
  { name: 'dune', tile: 2.2, bump: 0.75 },
  { name: 'snow', tile: 2.6, bump: 0.8 },
  { name: 'gravel', tile: 2.1, bump: 1.3 },
  { name: 'paving', tile: 2, bump: 1.2 },
  { name: 'wall', tile: 2, bump: 1.2 },
];
export const GROUND_LAYERS = LAYER_ROWS.length;
/** Texels a side of a layer. */
export const GROUND_TEXELS = 512;
export type LayerName = 'turf' | 'litter' | 'dirt' | 'path' | 'cliff' | 'crag' | 'moss' | 'sand' | 'dune' | 'snow' | 'gravel' | 'paving' | 'wall';
export const LAYER = Object.fromEntries(LAYER_ROWS.map((l, i) => [l.name, i])) as Record<LayerName, number>;
