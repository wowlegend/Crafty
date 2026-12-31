// shapes.ts: a geometry from plain lists of numbers.
import * as THREE from 'three';

interface Lists { position: ArrayLike<number>; normal?: ArrayLike<number>; uv?: ArrayLike<number>; /** Three numbers a corner, or four with how solid it is. */ color?: ArrayLike<number> }
/** With no `index` every three corners are a face of their own. */
export function shapeOf({ position, normal, uv, color }: Lists, index?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), set = (name: string, list: ArrayLike<number> | undefined, n: number) => { if (list) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n)); };
  set('position', position, 3); set('normal', normal, 3); set('uv', uv, 2); set('color', color, ((color?.length ?? 0) / position.length) * 3);
  if (index) g.setIndex(index);
  return g;
}
