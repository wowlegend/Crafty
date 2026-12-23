import { describe, it, expect } from 'vitest';
import { buildAnchor, BUILD_KEEP, BUILD_CLUSTER_M, BUILD_MIN } from './buildMemory.ts';
import { recordPlaced } from '../world/blockRecord.ts';

// THE BUILD ANCHOR (W3-A N7): the siege marches on where the player is building now. Each case builds the store's
// worldBlocks the way the game does (recordPlaced for a place, a 0 for a mine) and reads the anchor.
const STONE = 3;
const wall = (x0, z, n, y = 10) => Array.from({ length: n }, (_, i) => `${x0 + i}_${y}_${z}`);
const near = { nearX: 0, nearZ: 0 };

describe('buildAnchor', () => {
  it('is the centre of the newest build of BUILD_MIN blocks or more, and null below it', () => {
    const blocks = recordPlaced(new Map(), wall(4, 4, BUILD_MIN), STONE);
    expect(buildAnchor(blocks, near)).toEqual({ kind: 'build', x: 4 + BUILD_MIN / 2, z: 4.5 });
    const short = recordPlaced(new Map(), wall(4, 4, BUILD_MIN - 1), STONE);
    expect(buildAnchor(short, near)).toBeNull();
    expect(buildAnchor(new Map(), near)).toBeNull();
  });

  it('reads only the newest build: an older one more than BUILD_CLUSTER_M off is left out', () => {
    let blocks = recordPlaced(new Map(), wall(-20, 0, 8), STONE);
    blocks = recordPlaced(blocks, wall(10, 0, 6), STONE);
    const a = buildAnchor(blocks, near);
    expect(a.x).toBeCloseTo(13);
    expect(Math.abs(a.x - -16) > BUILD_CLUSTER_M).toBe(true);
  });

  it('counts placed blocks only: mined cells, and builds beyond the radius, are not a build', () => {
    let blocks = new Map(wall(0, 0, 12).map((k) => [k, 0]));
    expect(buildAnchor(blocks, near)).toBeNull();
    blocks = recordPlaced(blocks, wall(100, 0, 8), STONE);
    expect(buildAnchor(blocks, near), 'a build 100 m off drew the siege').toBeNull();
    expect(buildAnchor(blocks, { nearX: 100, nearZ: 0 })).not.toBeNull();
  });

  it('keeps the newest BUILD_KEEP placements: older ones beside the newest build no longer weigh on its centre', () => {
    let blocks = recordPlaced(new Map(), wall(12, 20, 8), STONE);
    for (let i = 0; i < BUILD_KEEP; i++) blocks = recordPlaced(blocks, [`${20}_${10 + i}_${20}`], STONE);
    expect(buildAnchor(blocks, { ...near, radius: 60 })).toEqual({ kind: 'build', x: 20.5, z: 20.5 });
  });

  it('a wall raised on ground the player cleared earlier is the newest build, not the older one (the delete in recordPlaced)', () => {
    // Dig a trench at x 0..7 first (mined cells are recorded as 0), then build elsewhere, then wall the trench.
    let blocks = new Map(wall(0, 0, 8).map((k) => [k, 0]));
    blocks = recordPlaced(blocks, wall(0, 20, 8), STONE);
    blocks = recordPlaced(blocks, wall(0, 0, 8), STONE);
    expect(buildAnchor(blocks, near)).toEqual({ kind: 'build', x: 4, z: 0.5 });
  });
});
