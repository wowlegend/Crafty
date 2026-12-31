import { expect, it, vi } from 'vitest';
import type { DataTexture } from 'three';
import { WORKS } from '../../src/render/ahead/makers.ts';
import { installLetGo } from '../../src/render/letGo.ts';
import { whenDrawn } from '../_support/whenLoaded.js';

it('a picture is as wide as whoever asks for it says, and is not left empty', async () => {
  const { grain } = await import('../../src/render/grain.ts'), picture = grain(), { width, height } = picture.image, version = picture.version;
  expect(picture.image.data!.some((v) => v)).toBe(false);
  await new Promise((go) => { setTimeout(go, 300); });
  expect(picture.version).toBeGreaterThan(version);
  expect(picture.image.data).toHaveLength(width * height * 4);
  for (const name of ['billows', 'dropSheet', 'fightLights', 'fightThings', 'tracks'] as const) expect(WORKS[name]().some((v) => v > 200), name).toBe(true);
  for (const part of Object.values(WORKS.scar())) expect(part.some((v) => v > 200)).toBe(true);
});

it('a picture that was painted is on the card alone, and painted again for another', async () => {
  const { painted } = await import('../../src/render/ahead/ahead.ts'), { FEET, SIDE } = await import('../../src/render/ahead/tracksSheet.ts'), own = WORKS.tracks(), paints = vi.spyOn(WORKS, 'tracks');
  /** A card, drawing a texture until it holds what was painted. */
  const card = () => { const has: { px?: Uint8Array } = {}, backend = { updateTexture(t: object) { const { data } = (t as DataTexture).image; if (data?.some((v) => v)) has.px = data.slice() as Uint8Array; } }; installLetGo(backend); return { has, backend }; };
  const t = painted('tracks', SIDE * FEET.length, SIDE);
  for (let k = 1; k <= 2; k++) {
    const { has, backend } = card();
    expect(await whenDrawn(() => has.px, () => backend.updateTexture(t))).toEqual(own);
    expect(t.image.data, 'the page holds it no more').toBeNull();
    expect(paints).toHaveBeenCalledTimes(k);
  }
});
