import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { streamRapier, bakeBlockTexels } from '../../vite.config.js';
import { TEXTURE_LAYER_COUNT, TILE_TEXELS } from '../../src/world/materialGrammar.js';
import { loadBlockTexels } from '../../src/world/blockTexels.js';
import { bakedTexels, keepTexels, packTexels, unpackTexels } from '../../src/world/texelFile.ts';
import { sharedVoxelTextures } from '../../src/world/blockTextures.ts';
import { paintBlockTexels } from '../../src/world/proceduralTextures.js';

// What a build prepares so the page does not have to: Rapier's WebAssembly as a file of its own, and the block textures
// painted. The build plugins' own handlers run here on the files they read in a build. Sited in tests/scripts/ with the
// service worker's, for the same reason: it reads a package's file to run a build step over it, and asserts on the result.

afterEach(() => vi.unstubAllGlobals());

describe("Rapier's WebAssembly streams from its own file", () => {
  const id = fileURLToPath(new URL('../../node_modules/@dimforge/rapier3d-compat/rapier.mjs', import.meta.url));
  const source = readFileSync(id, 'utf8');
  const { filter, handler } = streamRapier().transform;

  it('the shipped script holds none of the base64, and hands its loader the module compiled from the file, asked for again when the line drops it', async () => {
    expect(filter.id.some((re) => re.test(id))).toBe(true);
    const { code } = handler(source, id);
    expect(source.length, 'control: the package as published carries the WebAssembly').toBeGreaterThan(2_000_000);
    expect(code.length).toBeLessThan(200_000);
    expect(code).not.toMatch(/AGFzb/);
    const url = /^import (\w+) from "([^"]+)\?url";/.exec(code);
    const wasm = readFileSync(url[2]);
    expect(WebAssembly.validate(wasm)).toBe(true);
    const [, start, name] = /^import .*\n(const (\w+) = .*)\n/.exec(code);
    // The one call that took the decoded bytes takes the compiled module.
    expect(code.split(name).length - 1 - code.split(url[1]).length + 1, 'declared, given a catch, and used once').toBe(3);
    let asks = 0;
    const line = async (address) => { asks += 1; if (asks < 3) throw new TypeError('the line dropped it'); return address; };
    const compiled = new Function('fetch', 'WebAssembly', 'setTimeout', url[1], `${start}\nreturn ${name};`)(line, { compileStreaming: async (file) => `compiled ${await file}` }, (go) => go(), 'rapier.wasm');
    expect(await compiled).toBe('compiled rapier.wasm');
    expect(asks).toBe(3);
  });

  it("starts Rapier as its script runs, under the key <Physics> waits on", async () => {
    const react = fileURLToPath(new URL('../../node_modules/@react-three/rapier/dist/react-three-rapier.esm.js', import.meta.url));
    const published = readFileSync(react, 'utf8');
    expect(filter.id.some((re) => re.test(react))).toBe(true);
    const { code } = handler(published, react);
    const asked = /\bsuspend\((.+)\);/.exec(published)[1];
    expect(code.trimEnd().endsWith(`(${asked});`), `the last line starts ${asked}`).toBe(true);
    expect(() => handler(published.replace('suspend(importRapier', 'use(importRapier'), react)).toThrow(/stream-rapier/);
  });

  it('a Rapier that no longer carries its WebAssembly this way fails the build', () => {
    expect(() => handler(source.replace('AGFzb', 'AGFzc'), id)).toThrow(/stream-rapier/);
    expect(() => handler(source.replace('AGFzbQEAAAAB6', 'AGFzbQEAAAAB7'), id), 'other bytes than the file beside it').toThrow(/stream-rapier/);
  });
});

describe('the block textures are painted by the build', () => {
  const painted = paintBlockTexels();

  it('packs to less and unpacks to the same bytes', () => {
    const packed = packTexels(painted, TILE_TEXELS, TEXTURE_LAYER_COUNT);
    expect(packed.length).toBeLessThan(painted.length * 0.8);
    expect(Buffer.from(unpackTexels(packed, TILE_TEXELS)).equals(Buffer.from(painted))).toBe(true);
    const mixed = painted.slice();
    mixed[TILE_TEXELS * TILE_TEXELS * 4 + 3] = 7;
    expect(() => packTexels(mixed, TILE_TEXELS, TEXTURE_LAYER_COUNT), 'an alpha the packing cannot keep').toThrow(/more than one alpha/);
    expect(() => unpackTexels(packed.subarray(1), TILE_TEXELS)).toThrow(/no whole number/);
  });

  it('a page takes the baked texels where they arrive, and paints the same ones where they do not', async () => {
    let asset;
    const code = await bakeBlockTexels().load.handler.call({ emitFile: (f) => { asset = f; return 'ref'; } });
    expect(code).toContain('ROLLUP_FILE_URL_ref');
    expect(Buffer.from(unpackTexels(inflateRawSync(asset.source), TILE_TEXELS)).equals(Buffer.from(painted))).toBe(true);

    const same = (why) => { expect(Buffer.from(bakedTexels()).equals(Buffer.from(painted)), why).toBe(true); keepTexels(null); };
    await loadBlockTexels(null);
    same('nothing was baked');
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
    await loadBlockTexels('/assets/block-texels.bin');
    same('a fetch that failed');
    vi.stubGlobal('fetch', async () => new Response('<!doctype html>', { status: 200 }));
    await loadBlockTexels('/assets/block-texels.bin');
    same('one that brought something else');

    vi.stubGlobal('fetch', async () => new Response(asset.source, { status: 200 }));
    await loadBlockTexels('/assets/block-texels.bin');
    expect(bakedTexels()).not.toBeNull();
    expect(sharedVoxelTextures().image.data, 'the game draws from the baked texels').toBe(bakedTexels());
    expect(Buffer.from(bakedTexels()).equals(Buffer.from(painted))).toBe(true);
  });
});
