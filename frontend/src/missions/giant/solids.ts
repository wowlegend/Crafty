// solids.ts: what stands on the giant's back and stops a player: palms, boulders, driftwood. `x, y, z` is the foot's middle in
// the giant's frame, `r` how wide it is and `h` how tall. Written by scripts/art/giant/build.py with the model, so the two agree.

export interface Solid { kind: 'palm' | 'rock' | 'wood'; x: number; y: number; z: number; r: number; h: number }

export const SOLIDS: readonly Solid[] = [];
