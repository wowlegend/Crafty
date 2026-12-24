import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { installLetGo, letGo, pictureCopy } from '../render/letGo.ts';
import { ghostSails, sailSuit } from './sailClothPicture.ts';

class Unpacked { width = 1024; height = 1024; shut = false; close() { this.shut = true; } }
const sails = () => { const t = new THREE.Texture(new Unpacked() as never); t.needsUpdate = true; return t; };

/** A canvas that holds one grey picture, and counts what is put on it. */
function canvases() {
  const put = vi.fn();
  // As a browser's: nothing but a picture can be drawn.
  const drawImage = (what: unknown) => { if (!(what instanceof Unpacked) || what.shut) throw new TypeError('no picture'); };
  const ctx = new Proxy({ drawImage, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }), putImageData: put }, { get: (t, k) => Reflect.get(t, k) ?? (() => {}), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
  return put;
}
afterEach(() => vi.unstubAllGlobals());

it('new sails are painted over many frames, and worn once they are done', () => {
  const put = canvases(), picture = sails();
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

it('sails the card has taken are read again to be painted in other colours, and no copy stays', async () => {
  canvases();
  const picture = sails(), read: Unpacked[] = [];
  letGo(picture, pictureCopy(picture, async () => { const p = new Unpacked(); read.push(p); return p; }));
  const card = { updateTexture(_t: THREE.Texture, _o: object) {} };
  installLetGo(card);
  card.updateTexture(picture, {});
  expect(sailSuit(picture, 1), 'they are away, so she keeps the ones she has').toBeNull();
  const ghost = ghostSails(picture);
  ghost.more();
  await Promise.resolve();
  let worn = null;
  for (let i = 0; i < 2000 && !(worn && ghost.more()); i++) { worn = sailSuit(picture, 1); await null; }
  expect((worn!.image as { width: number }).width).toBe(1024);
  expect((ghost.cloth.image as { width: number }).width).toBe(1024);
  expect(read.map((p) => p.shut)).toEqual([true, true]);
});
