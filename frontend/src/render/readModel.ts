// readModel.ts: a model's file, fetched, then unpacked in a frame of its own (utils/turns.ts). three's GLTFLoader rides here, so only lazily loaded
// modules import this one.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { takeAhead } from './fetchAhead.ts';
import { MeshoptDecoder } from './modelDecoder.ts';
import './evenWeights.ts';
import { turn, type Rank } from '../utils/turns.ts';
import type { Kept } from './keptPictures.ts';
import type { StandIn } from './packPictures.ts';

/** Unpacks a file that has come in a frame of its own. */
class Reader extends GLTFLoader {
  readonly place: (() => Promise<unknown>) | undefined;
  readonly rank: Rank | undefined;
  constructor(place?: () => Promise<unknown>, rank?: Rank) { super(); this.place = place; this.rank = rank; }
  override parse(...file: Parameters<GLTFLoader['parse']>) { (this.place?.() ?? Promise.resolve()).then(() => turn(this.rank)).then(() => super.parse(...file)).catch((error) => file[3]?.(error)); }
}
interface Parser {
  json: { images: { bufferView?: number; mimeType?: string }[] }; sourceCache: Record<number, Promise<THREE.Texture> | undefined>;
  getDependency(kind: 'bufferView', i: number): Promise<ArrayBuffer>;
  loadImageSource(i: number, loader: THREE.Loader): Promise<THREE.Texture>;
}
/** A picture inside a model's file goes to the browser as it lies there. three gives it an address first and fetches it from that: three more steps, each
 *  behind whatever holds the page, and while the land loads that was four seconds of a hero's wait. One that is `kept` packed is not unpacked at all. */
function picturesAtOnce(parser: Parser, kept?: Kept) {
  const usual = parser.loadImageSource;
  parser.loadImageSource = function (i, loader) {
    const { bufferView, mimeType } = this.json.images[i]!;
    if (bufferView === undefined || this.sourceCache[i] || !(loader as { isImageBitmapLoader?: boolean }).isImageBitmapLoader) return usual.call(this, i, loader);
    const texture = (image: ImageBitmap | StandIn) => { const t = new THREE.Texture(image); t.needsUpdate = true; Object.assign(t.userData, { mimeType, lies: i }); return t; }, was = kept?.pictures[i];
    if (was) return this.sourceCache[i] = Promise.resolve(texture({ width: was.steps[0]![0], height: was.steps[0]![1], kept: was }));
    return this.sourceCache[i] = this.getDependency('bufferView', bufferView)
      .then((bytes) => createImageBitmap(new Blob([bytes], { type: mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .then(texture);
  };
  return { name: 'pictures at once' };
}
/** What reads the game's models: they are packed with EXT_meshopt_compression. */
export const modelReader = (place?: () => Promise<unknown>, rank?: Rank, kept?: Kept) => new Reader(place, rank).setMeshoptDecoder(MeshoptDecoder).register((parser) => picturesAtOnce(parser as unknown as Parser, kept));
/** `place`: waited for between the file's coming and its unpacking, for a body's. */
export async function readModel(url: string, place?: () => Promise<unknown>, rank?: Rank, kept?: Kept): Promise<GLTF> {
  const reader = modelReader(place, rank, kept), early = await takeAhead(url);
  return early ? reader.parseAsync(early, THREE.LoaderUtils.extractUrlBase(url)) : reader.loadAsync(url);
}
