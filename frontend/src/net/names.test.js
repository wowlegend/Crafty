import { describe, it, expect } from 'vitest';
import { NAME_WORDS, COLOURS, cleanName, colourHex, nameText, randomName } from './names.js';

describe('the names', () => {
  const { en } = NAME_WORDS;
  const zh = NAME_WORDS['zh-CN'];

  it('has 24 words in each list, none twice, in both languages', () => {
    for (const list of [en.adjectives, en.nouns, zh.adjectives, zh.nouns]) {
      expect(list).toHaveLength(24);
      expect(new Set(list).size).toBe(24);
    }
  });

  it('shows a pair in the player\'s language', () => {
    expect(nameText([0, 1])).toBe('Brave Otter');
    expect(nameText([0, 1], 'zh-CN')).toBe('勇敢的水獭');
    expect(nameText([0, 1], 'fr')).toBe('Brave Otter');
  });

  it('makes a name of anything a friend\'s browser sends', () => {
    expect(cleanName([3, 23])).toEqual([3, 23]);
    for (const bad of [null, undefined, 'Brave Otter', 7, {}, [], [1], [1, 2, 3], [-1, 0], [0, 24], [0.5, 1], [NaN, 0],
      ['1', '2'], ['length', 0], { 0: 1, 1: 2, length: 2 }]) {
      expect(cleanName(bad), JSON.stringify(bad)).toEqual([0, 0]);
      expect(nameText(bad)).toBe('Brave Fox');
    }
    const sent = [2, 2];
    expect(cleanName(sent)).not.toBe(sent);
  });

  it('draws a valid name from any rng, the ends of its range included', () => {
    for (const r of [0, 0.5, 0.999999, 1, NaN]) expect(cleanName(randomName(() => r))).toEqual(randomName(() => r));
    const seen = new Set(Array.from({ length: 400 }, () => randomName().join()));
    expect(seen.size).toBeGreaterThan(100);
  });
});

describe('the player colours', () => {
  it('gives a colour for an index, a colour already in the list, and anything else', () => {
    expect(colourHex(2)).toBe(COLOURS[2]);
    expect(colourHex(COLOURS[5])).toBe(COLOURS[5]);
    for (const bad of [undefined, null, 'length', -1, 8, 1.5, 'red', '#ffffff', {}]) expect(colourHex(bad)).toBe(COLOURS[0]);
  });

  // Machado et al. 2009, severity 1.0, on linear RGB; the distance is in Oklab, where 0.1 is plain at a glance.
  const SIGHT = {
    typical: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  };
  const linear = (hex) => [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const oklab = ([r, g, b]) => {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };

  it.each(Object.entries(SIGHT))('stay apart with %s sight', (_, k) => {
    const seen = COLOURS.map((hex) => {
      const c = linear(hex);
      return oklab([0, 1, 2].map((row) => Math.max(0, k[row * 3] * c[0] + k[row * 3 + 1] * c[1] + k[row * 3 + 2] * c[2])));
    });
    expect(COLOURS).toHaveLength(8);
    seen.forEach((a, i) => seen.slice(0, i).forEach((b, j) => {
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${COLOURS[i]} and ${COLOURS[j]}`).toBeGreaterThan(0.1);
    }));
  });
});
