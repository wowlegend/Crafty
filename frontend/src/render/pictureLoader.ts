import * as THREE from 'three';
import { askAgain } from '../utils/askAgain.ts';
import { letGo, pictureCopy } from './letGo.ts';

/**
 * Pictures that are ready before they are wanted. three's TextureLoader hands over an <img>, and the browser unpacks it
 * inside the first draw that uses it, on the page's own thread: 25 to 50 milliseconds for each picture of 1024 pixels,
 * wherever the player happens to be. An ImageBitmap is unpacked beside the page as it arrives. For WebGPU alone: WebGL
 * takes no notice of `flipY` on a bitmap.
 */
export function installPictureLoader() {
  THREE.TextureLoader.prototype.load = function load(url: string, onLoad?: (t: THREE.Texture<HTMLImageElement>) => void, _onProgress?: unknown, onError?: (e: unknown) => void) {
    const texture = new THREE.Texture<HTMLImageElement>(), { manager } = this;
    const from = manager.resolveURL(this.path + url);
    manager.itemStart(from);
    void (async () => {
      try {
        const picture = () => askAgain(async () => {
          const answer = await fetch(from);
          if (!answer.ok) throw new Error(`${from}: ${answer.status}`);
          return createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        });
        texture.image = await picture() as never;
        letGo(texture, pictureCopy(texture, picture));
        texture.needsUpdate = true;
        onLoad?.(texture);
      } catch (e) {
        manager.itemError(from);
        onError?.(e);
      } finally { manager.itemEnd(from); }
    })();
    return texture;
  };
}
