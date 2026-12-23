// onePass.ts — three draws a see-through thing with two sides twice, its far faces and then its near ones, with a shader built
// for each. That puts the faces of a glass bowl in the right order. Mist, sparks, trails, smoke and words write no depth and
// have one face to a line of sight, or add up to the same whichever comes first: once is enough.
import { DoubleSide, type Material } from 'three';

interface Drawing { renderObject(object: object, scene: object, camera: object, geometry: object, material: Material, ...rest: unknown[]): void }

export function drawInOnePass(renderer: Drawing) {
  const was = renderer.renderObject;
  renderer.renderObject = function renderObject(object, scene, camera, geometry, material, ...rest) {
    if (material.transparent && !material.depthWrite && material.side === DoubleSide) material.forceSinglePass = true;
    was.call(this, object, scene, camera, geometry, material, ...rest);
  };
}
