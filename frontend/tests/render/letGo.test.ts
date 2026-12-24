import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { canDraw, comingBack, dataCopy, installLetGo, letGo, parkedCopy, pictureCopy } from '../../src/render/letGo.ts';
import { foliageLayers, foliageTextures } from '../../src/render/trees/foliage.ts';
import { atlasLeaves } from '../../src/world/farTreeAtlas.ts';
import { whenDrawn } from '../_support/whenLoaded.js';

const reads = vi.hoisted(() => ({ leaves: 0 }));
vi.mock('../../src/render/trees/treeModels.worker.ts?worker', () => ({ default: class {
  onmessage: ((e: unknown) => void) | null = null;
  postMessage() {
    reads.leaves += 1;
    const levels = () => [512, 256, 128].map((size) => ({ width: size, height: size, data: new Uint8Array(4) }));
    setImmediate(() => this.onmessage?.({ data: { layers: { detail: levels(), relief: levels() } } }));
  }
  terminate() {}
} }));
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

/** A card that keeps the bytes it was given, and asks for what it has not got, as three's does by `version`. */
function card() {
  const has = new Map<THREE.Texture, unknown>(), seen = new Map<THREE.Texture, number>();
  const backend = { updateTexture: vi.fn((t: THREE.Texture) => { has.set(t, structuredClone(t.mipmaps?.[0] ?? t.image)); }) };
  installLetGo(backend);
  return { has, draw(t: THREE.Texture) { if (seen.get(t) !== t.version) { seen.set(t, t.version); backend.updateTexture(t, {}); } } };
}

describe('a picture is held once', () => {
  it('goes from the page when the card has it, and comes back for another card', async () => {
    const t = new THREE.DataArrayTexture(new Uint8Array([1, 2, 3, 4]), 1, 1, 1);
    t.needsUpdate = true;
    const again = vi.fn(async () => [new Uint8Array([1, 2, 3, 4])]);
    letGo(t, dataCopy([t.image], again));
    const first = card();
    first.draw(t);
    expect(t.image.data).toBeNull();
    const second = card();
    second.draw(t);
    expect(second.has.has(t)).toBe(false);
    expect(comingBack()).toBe(1);
    expect(await whenDrawn(() => second.has.get(t), () => second.draw(t))).toMatchObject({ data: new Uint8Array([1, 2, 3, 4]) });
    expect(t.image.data).toBeNull();
    expect(again).toHaveBeenCalledTimes(1);
    expect(comingBack()).toBe(0);
  });

  it('closes an unpacked picture, keeps its size, and serves a second texture of it', async () => {
    const make = () => ({ width: 8, height: 4 }), close = vi.fn();
    const t = new THREE.Texture(Object.assign(make(), { close }) as never), twin = t.clone();
    t.needsUpdate = true; twin.needsUpdate = true;
    letGo(t, pictureCopy(t, async () => make()));
    const upload = card();
    upload.has.set(t, null);
    vi.stubGlobal('structuredClone', (x: object) => ({ ...x }));
    upload.draw(t);
    vi.unstubAllGlobals();
    expect(close).toHaveBeenCalledTimes(1);
    expect(t.image).toEqual({ width: 8, height: 4 });
    upload.draw(twin);
    expect(upload.has.has(twin)).toBe(false);
    await whenDrawn(() => upload.has.has(twin), () => upload.draw(twin));
  });

  it('is asked for again when it did not come', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = new THREE.DataArrayTexture(new Uint8Array([1, 2, 3, 4]), 1, 1, 1);
    t.needsUpdate = true;
    const again = vi.fn(async () => [new Uint8Array([1, 2, 3, 4])]).mockRejectedValueOnce(new Error('no line'));
    letGo(t, dataCopy([t.image], again));
    card().draw(t);
    const second = card();
    for (let i = 0; i < 20; i++) { second.draw(t); await null; }
    expect(again, 'not every frame').toHaveBeenCalledTimes(1);
    expect(comingBack(), 'and the others need not wait for it').toBe(0);
    vi.advanceTimersByTime(20_000);
    await whenDrawn(() => second.has.has(t), () => second.draw(t));
    expect(again).toHaveBeenCalledTimes(2);
  });

  it('leaves stay on the far trees when the tier changes, and one read brings both pictures of them back to a new card', async () => {
    const layers = await foliageLayers(), { detail, relief } = foliageTextures(layers, 'high'), first = card();
    first.draw(detail); first.draw(relief);
    expect(canDraw(atlasLeaves(layers, 128))).toBe(true);
    expect(canDraw(atlasLeaves(layers, 96)), 'a tier lower').toBe(true);
    expect(reads.leaves).toBe(1);
    const second = card();
    expect(canDraw(atlasLeaves(layers, 96)), 'a card that has no leaves yet').toBe(false);
    second.draw(detail); second.draw(relief);
    await whenDrawn(() => canDraw(detail) && canDraw(relief), () => {});
    second.draw(detail); second.draw(relief);
    expect([second.has.has(detail), second.has.has(relief), canDraw(detail)]).toEqual([true, true, true]);
    expect(reads.leaves).toBe(2);
  });

  it('gives back what the browser kept', async () => {
    const parts = [{ data: new Uint8Array([9, 8]) }, { data: new Uint8Array([7]) }], copy = parkedCopy(parts);
    copy.drop();
    expect(copy.here()).toBe(false);
    await copy.bring();
    expect(parts.map((p) => [...p.data])).toEqual([[9, 8], [7]]);
    expect(copy.here()).toBe(true);
  });
});
