// The block in the hand is the block that is placed: every name resolves to a number that reads back as that name, and
// what the engine cannot place is refused, never turned into another block.
import { describe, it, expect } from 'vitest';
import { BLOCK_ID, BLOCK_ALIAS, UNPLACEABLE, idForBlock, blockForId } from '../../src/world/blockIds.js';
import { BLOCK_TYPES, HOTBAR_BLOCKS } from '../../src/world/Blocks.js';

describe('block names and numbers', () => {
  it('every block that can be placed reads back as itself, or as what its alias names', () => {
    const names = [...Object.keys(BLOCK_ID).filter((n) => n !== 'air' && !UNPLACEABLE.includes(n)), ...Object.keys(BLOCK_ALIAS), ...HOTBAR_BLOCKS];
    for (const name of names) expect(blockForId(idForBlock(name)), name).toBe(BLOCK_ALIAS[name] ?? name);
  });

  it('refuses what cannot be placed', () => {
    for (const name of [...UNPLACEABLE, 'definitely_not_a_block', undefined, '']) expect(idForBlock(name), String(name)).toBeNull();
  });

  it('every name has its block', () => {
    for (const name of [...Object.keys(BLOCK_ID).filter((n) => n !== 'air'), ...Object.keys(BLOCK_ALIAS)]) expect(BLOCK_TYPES, name).toHaveProperty(name);
  });
});
