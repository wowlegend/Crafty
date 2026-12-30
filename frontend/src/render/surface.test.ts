import { afterEach, expect, it, vi } from 'vitest';
import { fakeDevice } from '../../tests/_support/fakeCard.js';
import { packWith } from './packer.ts';
import { installPictureLoader } from './pictureLoader.ts';
import { onPlaceSurfaces, placeSurfaces } from './placeSurfaces.ts';
import { photograph, surfacesHere } from './surface.ts';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// three draws a picture that has not come as black, and nobody asked for one again: a hall met in a tunnel was black for the rest of the visit.
it('stone whose photograph is lost on a bad line stands plain, and wears it once the line is back', async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  let line = false;
  const answer = { ok: true, blob: async () => new Blob([]) }, side = { width: 4, height: 4, close() {}, data: new Uint8ClampedArray(4 * 40 * 4) };
  vi.stubGlobal('fetch', async () => { if (!line) throw new TypeError('no line'); return answer; });
  vi.stubGlobal('createImageBitmap', async () => ({ ...side }));
  installPictureLoader();
  const rock = [photograph('rock.color', true), photograph('rock.normal', false)], walls = vi.fn();
  let here = false;
  void surfacesHere(['rock']).then(() => { here = true; });
  onPlaceSurfaces(walls);
  await vi.advanceTimersByTimeAsync(40_000);
  expect(here, 'the hall is put up all the same').toBe(true);
  for (const { value } of rock) expect([value.version > 0, [...(value.image as { data: Uint8Array }).data].every((v) => v > 100)], 'a texel of its own').toEqual([true, true]);
  line = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(rock.map(({ value }) => (value.image as { width: number }).width)).toEqual([4, 4]);
  expect(walls).toHaveBeenCalledTimes(1);
  expect((placeSurfaces.color.image as { width: number }).width).toBe(4);
});

it('on a card its photographs lie packed, the same way up as they were unpacked', async () => {
  const { device } = fakeDevice(), laid = vi.spyOn(device.queue, 'copyExternalImageToTexture');
  vi.stubGlobal('navigator', { gpu: {} });
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob([]) }));
  vi.stubGlobal('createImageBitmap', async () => ({ width: 512, height: 512, close() {} }));
  packWith({ backend: { device } } as never);
  await surfacesHere(['marble']);
  const all = [photograph('marble.color', true), photograph('marble.normal', false)].map(({ value }) => (value as unknown as { mipmaps: { data: Uint8Array }[] }).mipmaps.reduce((n, m) => n + m.data.length, 0));
  expect(Math.max(...all), 'plain they are 1.4 MB').toBeLessThan(400_000);
  expect((laid.mock.calls as unknown as [{ flipY: boolean }][]).map(([from]) => from.flipY)).toEqual([true, true]);
});

it('a photograph that a card short of memory never packed stays plain, not black', async () => {
  const { device } = fakeDevice(), buffer = device.createBuffer;
  device.createBuffer = (d: { size: number }) => Object.assign(buffer(d), { getMappedRange: () => new ArrayBuffer(d.size) });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('navigator', { gpu: {} });
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob([]) }));
  const picture = { width: 512, height: 512, close: vi.fn() };
  vi.stubGlobal('createImageBitmap', async () => picture);
  vi.resetModules();
  (await import('./packer.ts')).packWith({ backend: { device } } as never);
  (await import('./pictureLoader.ts')).installPictureLoader();
  const { photograph: shown, surfacesHere: here } = await import('./surface.ts');
  await here(['wood']);
  expect([shown('wood.color', true).value.image === picture as never, picture.close.mock.calls.length]).toEqual([true, 0]);
});
