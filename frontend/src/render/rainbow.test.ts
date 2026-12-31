import { describe, expect, it } from 'vitest';
import { bowAt } from './rainbow.ts';

describe('the rainbow', () => {
  const after = { wetness: 0.8, storm: 0.08, deck: 0, rain: 0.04, cold: 0, dust: 0, fog: 0.04 };
  it('stands over wet land once the sun is out', () => {
    expect(bowAt(after, 0.4, -1)).toBeGreaterThan(0.8); expect(bowAt(after, 0.4, -1)).toBeLessThanOrEqual(1);
  });
  it('is not there in the storm, on dry land, in the snow, by night or in a boss\'s sky', () => {
    expect(bowAt({ ...after, storm: 1, deck: 0.8, rain: 1 }, 0.4)).toBe(0); expect(bowAt({ ...after, wetness: 0 }, 0.4)).toBe(0);
    expect(bowAt({ ...after, cold: 1 }, 0.4)).toBe(0); expect(bowAt(after, -0.2)).toBe(0); expect(bowAt(after, 0.4, 1)).toBe(0);
  });
});
