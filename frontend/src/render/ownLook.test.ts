import { describe, expect, it } from 'vitest';
import { DYE_SPAN, ownLook } from './ownLook.ts';

describe('no two of a kind are quite alike', () => {
  it('gives a wave of husks sizes and clothes of their own, and each the same on every screen', () => {
    const wave = Array.from({ length: 24 }, (_, i) => ownLook('zombie', 500 + i));
    expect(wave.map((l, i) => [l.size, l.dye, ownLook('zombie', 500 + i).size === l.size && ownLook('zombie', 500 + i).dye === l.dye]).every(([, , same]) => same)).toBe(true);
    expect(new Set(wave.map((l) => l.dye)).size).toBeGreaterThan(3);
    expect(Math.max(...wave.map((l) => l.size)) - Math.min(...wave.map((l) => l.size))).toBeGreaterThan(0.06);
    expect(wave.every((l) => l.size > 0.85 && l.size < 1.15)).toBe(true); // its blow still lands where its body is
  });

  it('packs a dye into a number the card holds exactly, none of it cut off', () => {
    for (const type of ['zombie', 'skeleton']) for (let id = 0; id < 60; id++) {
      const { dye } = ownLook(type, id);
      if (!dye) continue;
      expect(Math.fround(dye)).toBe(dye);
      const rgb = [Math.floor(dye / 65536) % 256, Math.floor(dye / 256) % 256, dye % 256];
      expect(Math.max(...rgb)).toBeLessThan(255);
      const light = (0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!) * DYE_SPAN / 255;
      expect(light).toBeGreaterThan(0.9);
    }
  });

  it('leaves a villager and whatever it does not know as they are', () => {
    expect(ownLook('villager', 4)).toEqual({ size: 1, wash: null, dye: 0 });
    expect(ownLook('zombie', undefined)).toEqual({ size: 1, wash: null, dye: 0 });
  });
});
