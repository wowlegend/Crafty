// debrisColour.ts: the colour a broken block's chips are of, by its block.

const COLOURS: Partial<Record<number, string>> = {
  1: '#567c35', // grass
  2: '#976d4d', // dirt
  3: '#707070', // stone
  4: '#c2b280', // sand
  5: '#ffffff', // snow
  6: '#5d4037', // wood
  7: '#2e7d32', // leaves
  8: '#2e7d32', // cactus
  9: '#3f76e4', // water
  10: '#2f2f2f', // coal ore
  11: '#d8af93', // iron ore
  12: '#fcee4b', // gold ore
  13: '#4fd0e7', // diamond ore
  14: '#7f7f7f', // cobblestone
  15: '#f0f8ff', // glass
  16: '#f2a93b', // a lantern, in its flame's amber
  17: '#9ebeb2', // tidestone
  18: '#bc625c', // crusted stone
};
/** The hex colour of block `b`'s chips. */
export const debrisColour = (b: number) => COLOURS[b] ?? '#ffffff';
