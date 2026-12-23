// The ground cover of every drawn chunk, as the terrain worker sent it (world/coverTile.ts, world/coverProps.ts):
// world/land.ts sets a chunk's while its mesh is drawn, and render/GroundCover.tsx, loaded later, draws it. Kept
// apart from the drawing so the boot code holds a Map and a counter.
import type { CoverThings } from './coverProps.ts';
import type { CoverTile } from './coverTile.ts';

/** What grows and lies on a chunk's ground. */
export interface Cover { tile: CoverTile; props: CoverThings }

export const loadedCover = {
  chunks: new Map<string, Cover>(),
  version: 0,
  set(key: string, cover: Cover) {
    this.chunks.set(key, cover);
    this.version += 1;
  },
  delete(key: string) {
    if (this.chunks.delete(key)) this.version += 1;
  },
};
