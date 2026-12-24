import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { installLetGo } from '../../src/render/letGo.ts';
import { installPictureLoader } from '../../src/render/pictureLoader.ts';
import { loadGiantBody } from '../../src/missions/giant/body.ts';
import { whenDrawn } from '../_support/whenLoaded.js';

class Unpacked { width = 4; height = 4; shut = false; close() { this.shut = true; } }
/** As a browser's: nothing but a picture can be drawn on it. */
const canvas = () => ({ width: 0, height: 0, getContext: () => ({
  drawImage(what: unknown) { if (!(what instanceof Unpacked) || what.shut) throw new TypeError('no picture'); },
  getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4).fill(200) }),
}) });
afterEach(() => vi.unstubAllGlobals());

it('a rematch puts its coat on a giant that has been drawn, and keeps no second copy of it', async () => {
  vi.stubGlobal('document', { createElement: canvas });
  vi.stubGlobal('createImageBitmap', async () => new Unpacked());
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(`src/missions/giant/model/${basename(url).split('?')[0]}`)));
  const was = THREE.TextureLoader.prototype.load;
  installPictureLoader();
  const giant = await loadGiantBody().finally(() => { THREE.TextureLoader.prototype.load = was; });
  const shell = (giant.root.getObjectByName('giant-chitin') as THREE.Mesh).material as THREE.MeshStandardMaterial, coral = shell.map;
  const card = () => {
    const has = new Set<THREE.Texture>(), it = { updateTexture(t: THREE.Texture, _o: object) { has.add(t); } };
    installLetGo(it);
    return { has, draw() { for (const t of [shell.map, shell.aoMap, shell.emissiveMap]) if (t && !has.has(t)) it.updateTexture(t, {}); } };
  };
  const first = card(), wear = async (tier: number) => {
    const before = shell.map;
    await whenDrawn(() => shell.map !== before, () => { giant.tier(tier); first.draw(); });
    first.draw();
    return shell.map!;
  };
  first.draw();
  expect((await wear(1)).image).toEqual({ data: null, width: 4, height: 4 });
  await wear(3);
  expect(shell.emissiveMap, 'embers in its cracks').not.toBeNull();
  const second = card();
  await whenDrawn(() => second.has.has(shell.map!) && second.has.has(shell.emissiveMap!), second.draw);
  expect(await wear(0)).toBe(coral);
});
