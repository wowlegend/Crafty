// readModel.ts: a model's file, fetched, then unpacked in a frame of its own (utils/turns.ts). three's GLTFLoader rides here, so only lazily loaded
// modules import this one.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { takeAhead } from './fetchAhead.ts';
import { MeshoptDecoder } from './modelDecoder.ts';
import { turn, type Rank } from '../utils/turns.ts';

/** Unpacks a file that has come in a frame of its own. */
class Reader extends GLTFLoader {
  readonly place: (() => Promise<unknown>) | undefined;
  readonly rank: Rank | undefined;
  constructor(place?: () => Promise<unknown>, rank?: Rank) { super(); this.place = place; this.rank = rank; }
  override parse(...file: Parameters<GLTFLoader['parse']>) { (this.place?.() ?? Promise.resolve()).then(() => turn(this.rank)).then(() => super.parse(...file)).catch((error) => file[3]?.(error)); }
}
/** What reads the game's models: they are packed with EXT_meshopt_compression. */
export const modelReader = (place?: () => Promise<unknown>, rank?: Rank) => new Reader(place, rank).setMeshoptDecoder(MeshoptDecoder);
/** `place`: waited for between the file's coming and its unpacking, for a body's. */
export async function readModel(url: string, place?: () => Promise<unknown>, rank?: Rank): Promise<GLTF> {
  const reader = modelReader(place, rank), early = await takeAhead(url);
  return early ? reader.parseAsync(early, THREE.LoaderUtils.extractUrlBase(url)) : reader.loadAsync(url);
}

/** `size` numbers a vertex out of `a`, as it means them: a byte that stands for a fraction is that fraction. A village has a hundred thousand
 *  corners, and three's getComponent takes seven times as long over them. */
export function numbersOf(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size = a.itemSize): Float32Array<ArrayBuffer> {
  const laced = 'data' in a, from = laced ? a.data.array : a.array, stride = laced ? a.data.stride : a.itemSize, first = laced ? a.offset : 0;
  const signed = from instanceof Int8Array || from instanceof Int16Array;
  const by = a.normalized ? 1 / (2 ** (from.BYTES_PER_ELEMENT * 8 - (signed ? 1 : 0)) - 1) : 1;
  const out = new Float32Array(a.count * size);
  for (let i = 0, o = 0; i < a.count; i++) for (let k = 0, at = first + i * stride; k < size; k++, o++, at++) out[o] = from[at] * by;
  if (a.normalized && signed) for (let o = 0; o < out.length; o++) if (out[o] < -1) out[o] = -1;
  return out;
}
