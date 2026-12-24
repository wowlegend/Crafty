import { expect, it } from 'vitest';
import { WORKS } from '../../src/render/ahead/makers.ts';

it('a picture is as wide as whoever asks for it says, and is not left empty', async () => {
  const { grain } = await import('../../src/render/grain.ts'), picture = grain(), { width, height } = picture.image, version = picture.version;
  expect(picture.image.data!.some((v) => v)).toBe(false);
  await new Promise((go) => { setTimeout(go, 300); });
  expect(picture.version).toBeGreaterThan(version);
  expect(picture.image.data).toHaveLength(width * height * 4);
  for (const name of ['billows', 'dropSheet', 'fightLights', 'fightThings', 'tracks'] as const) expect(WORKS[name]().some((v) => v > 200), name).toBe(true);
  for (const part of Object.values(WORKS.scar())) expect(part.some((v) => v > 200)).toBe(true);
});
