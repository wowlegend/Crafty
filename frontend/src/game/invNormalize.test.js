import { describe, it, expect } from 'vitest';
import { normalizeInventoryKeys } from './invNormalize.js';

const FIRE_CRYSTAL = '\u{1F525} Crystal'; // fire-emoji-prefixed "Crystal" -> normalizes to "Crystal"

describe('normalizeInventoryKeys', () => {
  it('merges quantities when an emoji key collides with its clean twin', () => {
    const out = normalizeInventoryKeys({ blocks: { [FIRE_CRYSTAL]: 2, Crystal: 3 } });
    expect(out.blocks).toEqual({ Crystal: 5 }); // 2 + 3, no double-key, no drop
  });

  it('passes through a null / non-object inventory unchanged', () => {
    expect(normalizeInventoryKeys(null)).toBeNull();
    expect(normalizeInventoryKeys(42)).toBe(42);
    expect(normalizeInventoryKeys(undefined)).toBeUndefined();
  });

  it('preserves a non-object section as-is and normalizes the rest', () => {
    const out = normalizeInventoryKeys({ blocks: null, tools: { [FIRE_CRYSTAL]: 1, Crystal: 1 } });
    expect(out.blocks).toBeNull();
    expect(out.tools).toEqual({ Crystal: 2 });
  });
});
