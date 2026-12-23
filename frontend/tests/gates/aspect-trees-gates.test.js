import { describe, it, expect } from 'vitest';
import { ASPECT_TREES } from '../../src/game/talentTree.js';

describe('aspect-trees panel gates', () => {
  it('there are 4 aspect trees with the canonical aspects', () => {
    expect(ASPECT_TREES.map((t) => t.aspect)).toEqual(['voidhand', 'wildheart', 'soulbind', 'elemancer']);
  });
});
