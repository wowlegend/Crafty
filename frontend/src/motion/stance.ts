// stance.ts: where the joints of a body lie as its model stands.
import type { Object3D } from 'three';

const stances = new WeakMap<Object3D, ReadonlyMap<string, readonly number[]>>();
/** Every joint of `root` by its name, from its parent, metres: read once, so ask before anything has posed it. A second life in the same body
 *  (motion/life.ts), begun as its weapon changes, finds it in the middle of a step. */
export function stanceOf(root: Object3D): ReadonlyMap<string, readonly number[]> {
  let at = stances.get(root);
  if (!at) {
    const read = new Map<string, readonly number[]>();
    root.traverse((o) => { if (!read.has(o.name)) read.set(o.name, o.position.toArray()); });
    stances.set(root, at = read);
  }
  return at;
}
