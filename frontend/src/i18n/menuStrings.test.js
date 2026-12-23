import { describe, it, expect } from 'vitest';
import { MENU_STRINGS } from './menuStrings.js';
import { ITEMS } from '../data/items.js';
import { BLOCK_TYPES } from '../world/Blocks.js';

describe('the names of things', () => {
  it('every item and block has one in Chinese, or a Chinese bag shows English among the rest', () => {
    const zh = MENU_STRINGS['zh-CN'];
    const keys = [...Object.values(ITEMS).map((d) => d.name), ...Object.keys(BLOCK_TYPES)];
    expect(keys.length).toBeGreaterThan(60);
    expect(keys.filter((k) => !/^\p{Script=Han}+$/u.test(zh[`item.${k}`] ?? ''))).toEqual([]);
  });
});
