import { expect, it } from 'vitest';
import { measureIn } from '../_support/fontWidths.ts';
import { BOONS, BOON_IDS, boonWords } from '../../src/missions/rift/boons.ts';
import { FACE, lines } from '../../src/missions/rift/lines.ts';
import { WORDS } from '../../src/missions/rift/words.ts';

// The fonts a power's words are written in (scene.tsx writing), read out of the files the page loads.
const wide = measureIn(['alegreya-sans-700', 'puhuiti-core', 'puhuiti-rest'], FACE.px);

it('writes all of every power on its stone, in both languages', () => {
  const off: string[] = [];
  for (const table of Object.values(WORDS) as Record<string, string>[]) for (const id of BOON_IDS) for (let n = 1; n <= BOONS[id].max; n++) {
    const [key, vars] = boonWords(id, n), text = table[key].replace('{n}', String(vars.n)), out = lines(wide, text, FACE.wide);
    expect(out.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''));
    if (out.length > FACE.lines || out.some((l) => wide(l) > FACE.wide)) off.push(`${key} ${n}: ${out.join(' / ')}`);
    expect(out.filter((l) => /^[，。]/.test(l))).toEqual([]);
  }
  expect(off).toEqual([]);
  expect(wide('每 11 秒，')).toBeGreaterThan(150); // the ruler itself: three Chinese signs and a number
});
