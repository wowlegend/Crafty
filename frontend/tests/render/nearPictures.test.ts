import { expect, it, vi } from 'vitest';
import { CompressedTexture, RGBA_ASTC_4x4_Format } from 'three';
import { installLetGo, letGo, parkedCopy } from '../../src/render/letGo.ts';
import { mayGoSmall, wantPictures } from '../../src/render/nearPictures.ts';
import { whenDrawn } from '../_support/whenLoaded.js';

// A villager whose pictures did not come back would stand there as a blur for good.
vi.useFakeTimers({ toFake: ['setInterval', 'setTimeout'] }); // one clock for both: the look round is started once

/** A graphics card that says how wide the picture it was given is, and whether every step of it was there. */
const card = { given: null as [number, boolean] | null, updateTexture(t: CompressedTexture) { card.given = [(t.image as { width: number }).width, t.mipmaps!.every((m) => m.data?.byteLength)]; } };
installLetGo(card as never);

function body() {
  const steps = [256, 128, 64].map((n) => ({ width: n, height: n, data: new Uint8Array(n * n) }));
  const picture = new CompressedTexture(steps, 256, 256, RGBA_ASTC_4x4_Format), copy = parkedCopy(steps), model = {};
  letGo(picture, copy);
  mayGoSmall(model, picture, copy);
  /** What the card is given when the body is drawn. */
  const drawn = () => { card.given = null; card.updateTexture(picture); return card.given; };
  /** The same, once the card is given the whole picture. */
  const whole = () => { const now = drawn(); return now?.[0] === 256 && now; };
  return { model, drawn, whole, copy };
}

it('a body nobody is near has small pictures, and whole ones again when somebody comes', async () => {
  const { model, drawn, whole } = body(), never = body();
  expect(drawn()).toEqual([256, true]);
  never.drawn();
  wantPictures(model);
  vi.advanceTimersByTime(15_000);
  wantPictures(model);
  vi.advanceTimersByTime(15_000);
  expect(drawn()).toBeNull(); // still whole: what it had is on the card, and gone from the page
  vi.advanceTimersByTime(30_000);
  expect(drawn()).toEqual([128, true]);
  wantPictures(model);
  expect(await whenDrawn(whole, async () => {})).toEqual([256, true]);
  await never.copy.bring();
  expect(never.drawn(), 'one that is never asked for stays whole').toEqual([256, true]);
});

it('one that could not come back is asked for again, and not in every frame', async () => {
  const { model, drawn, whole, copy } = body(), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  drawn();
  wantPictures(model);
  vi.advanceTimersByTime(30_000);
  const bring = vi.spyOn(copy, 'bring').mockRejectedValueOnce(new Error('gone'));
  wantPictures(model);
  await whenDrawn(() => warn.mock.calls, async () => {});
  for (let i = 0; i < 20; i++) wantPictures(model);
  expect(bring).toHaveBeenCalledTimes(1);
  expect(drawn()).toEqual([128, true]);
  vi.advanceTimersByTime(11_000);
  wantPictures(model);
  expect(await whenDrawn(whole, async () => {})).toEqual([256, true]);
});
