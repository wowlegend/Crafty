// ahead.ts: what the picture needs that is made of numbers alone and not fetched: the sheets that sparks, flames, dust and footprints are cut from, the
// models of flowers and stones. All of it was made on the page, in pieces of 20 to 150 ms on a slow machine, as each was first asked for.
import { DataTexture, RGBAFormat } from 'three';
import { works } from '../../utils/works.ts';
import type { WORKS } from './makers.ts';
import AheadWorker from './ahead.worker.ts?worker';
import { dataCopy, letGo } from '../letGo.ts';

export const ahead = works<typeof WORKS>(() => new AheadWorker(), () => import('./makers.ts'));

/** An empty picture. */
export function blank(wide: number, high: number) {
  const t = new DataTexture(new Uint8Array(wide * high * 4), wide, high, RGBAFormat);
  t.needsUpdate = true;
  return t;
}
/** What is in one has come: it stays on the card alone, and is painted `again` for another. */
export function fill(t: DataTexture, data: Uint8Array<ArrayBuffer>, again: () => Promise<Uint8Array<ArrayBuffer>>) {
  t.image.data = data;
  letGo(t, dataCopy([t.image], async () => [await again()]));
  t.needsUpdate = true;
}
/** The names of the works that are one picture. */
type Picture = { [N in keyof typeof WORKS]: ReturnType<(typeof WORKS)[N]> extends Uint8Array ? N : never }[keyof typeof WORKS];
/** A picture that shows nothing until it is painted, some frames later. */
export function painted(name: Picture, wide: number, high: number) {
  const t = blank(wide, high), paint = () => ahead(name, true);
  void paint().then((data) => fill(t, data, paint));
  return t;
}
