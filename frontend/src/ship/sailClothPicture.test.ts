import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ghostSails, sailSuit } from './sailClothPicture.ts';

/** A canvas that holds one grey picture, and counts what is put on it. */
function canvases() {
  const put = vi.fn();
  const ctx = new Proxy({ getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }), putImageData: put }, { get: (t, k) => Reflect.get(t, k) ?? (() => {}), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
  return put;
}
afterEach(() => vi.unstubAllGlobals());

it('new sails are painted over many frames, and worn once they are done', () => {
  const put = canvases(), picture = new THREE.Texture();
  expect(sailSuit(picture, 0), 'her own are there at once').toBe(picture);
  let frames = 0, worn = null;
  while (!worn && frames < 2000) { worn = sailSuit(picture, 2); frames++; }
  expect(frames).toBeGreaterThan(40);
  expect(frames, 'and it is a matter of a second').toBeLessThan(150);
  expect(sailSuit(picture, 2)).toBe(worn);
  expect(put).toHaveBeenCalledTimes(1);

  const ghost = ghostSails(picture);
  for (frames = 1; !ghost.more() && frames < 2000;) frames++;
  expect(frames).toBeGreaterThan(40);
  expect((ghost.cloth.image as { width: number }).width, 'the cloth is the whole picture now').toBe(1024);
});
