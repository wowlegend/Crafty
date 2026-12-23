import { MeshBasicNodeMaterial, RenderTarget } from 'three/webgpu';
import { attribute, positionGeometry, normalGeometry, vec3, vec4, smoothstep, sqrt } from 'three/tsl';
import * as THREE from 'three';
import { TREE_KINDS } from './treeKinds.js';
import { treeBound } from '../render/treeField.js';

// Pictures of the game's own tree models, for the trees too far to draw as models: each kind seen from eight sides, level
// and from above, its colour in one sheet and its shape (the model's own normals, and how high up the crown) in another. They
// are taken from the loaded models once, so a new model is a new far tree with nothing to keep in step. WebGPU path only.

export const ATLAS_SIDES = 8;
/** The two heights a tree is seen from, radians over the ground. */
export const ATLAS_LIFTS = Object.freeze([0.03, 0.72]);
export const ATLAS_COLUMNS = ATLAS_SIDES * ATLAS_LIFTS.length;
/** A picture's half width in bounding radii: a margin keeps neighbours out of each other's coarser mips. */
export const ATLAS_MARGIN = 1.06;

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4();

function meanColour(geometry) {
  const c = geometry.getAttribute('color'), p = geometry.getAttribute('position');
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox, foot = min.y + (max.y - min.y) * 0.45;
  const sum = [0, 0, 0]; let n = 0;
  for (let i = 0; i < p.count; i += 3) {
    if (p.getY(i) < foot) continue;
    sum[0] += c.getX(i); sum[1] += c.getY(i); sum[2] += c.getZ(i); n += 1;
  }
  return n ? sum.map((v) => v / n) : [0.2, 0.3, 0.1];
}

/**
 * The two sheets, `size` texels a picture, from `geometries` (render/TreeField.jsx loadTreeGeometries: { kind: geometry
 * with position, normal and colour }). Returns { colour (its square root, alpha the silhouette), shape (normal, height),
 * bounds: per kind [the sphere's middle over the foot, its radius], means: per kind a crown's mean linear colour }.
 */
export function bakeTreeAtlas(renderer, geometries, size) {
  const rows = TREE_KINDS.length;
  const make = () => {
    const rt = new RenderTarget(ATLAS_COLUMNS * size, rows * size, { depthBuffer: true, type: THREE.UnsignedByteType, generateMipmaps: true, samples: 0 });
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    rt.texture.magFilter = THREE.LinearFilter;
    rt.texture.generateMipmaps = true;
    return rt;
  };
  const camera = new THREE.OrthographicCamera(0, ATLAS_COLUMNS, rows, 0, -20, 20);
  const bounds = [], means = [];
  const scenes = { colour: new THREE.Scene(), shape: new THREE.Scene() };
  const trash = [];
  const quad = new THREE.PlaneGeometry(1, 1);
  trash.push(quad);
  TREE_KINDS.forEach((kind, row) => {
    const geometry = geometries[kind];
    if (!geometry) { bounds.push(new THREE.Vector2(1, 1)); means.push([0.2, 0.3, 0.1]); return; }
    const { cy, r } = treeBound(geometry);
    bounds.push(new THREE.Vector2(cy, r));
    const mean = meanColour(geometry);
    means.push(mean);
    geometry.computeBoundingBox();
    const tall = geometry.boundingBox.max.y, scale = 0.5 / (r * ATLAS_MARGIN);
    const paints = {
      colour: vec4(sqrt(attribute('color', 'vec3')), 1),
      shape: vec4(normalGeometry.mul(0.5).add(0.5), smoothstep(0, tall, positionGeometry.y)),
    };
    // Behind each picture its own mean colour at no opacity, so a leaf's edge never mixes with black in a coarser mip.
    const grounds = { colour: vec4(...mean.map(Math.sqrt), 0), shape: vec4(vec3(0.5, 0.8, 0.5), 0.6) };
    for (const [name, scene] of Object.entries(scenes)) {
      const add = (g, colorNode) => {
        const material = new MeshBasicNodeMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, fog: false });
        material.colorNode = colorNode;
        const mesh = new THREE.InstancedMesh(g, material, ATLAS_COLUMNS);
        mesh.frustumCulled = false;
        trash.push(material, mesh);
        scene.add(mesh);
        return mesh;
      };
      const back = add(quad, grounds[name]), tree = add(geometry, paints[name]);
      for (let i = 0; i < ATLAS_COLUMNS; i++) {
        const side = ((i % ATLAS_SIDES) / ATLAS_SIDES) * Math.PI * 2, lift = ATLAS_LIFTS[Math.floor(i / ATLAS_SIDES)];
        // The model turned so that the eye's side faces +z, tipped so that the eye looks down on it, then set in its square.
        _m.makeScale(scale, scale, scale).multiply(_r.makeRotationX(lift)).multiply(_t.makeRotationY(-side)).multiply(_t.makeTranslation(0, -cy, 0));
        _m.premultiply(_t.makeTranslation(i + 0.5, row + 0.5, 0));
        tree.setMatrixAt(i, _m);
        back.setMatrixAt(i, _m.makeTranslation(i + 0.5, row + 0.5, -10));
      }
    }
  });
  const out = { colour: make(), shape: make(), bounds, means };
  const before = { target: renderer.getRenderTarget(), mrt: renderer.getMRT(), autoClear: renderer.autoClear, shadows: renderer.shadowMap.enabled };
  const tone = renderer.toneMapping;
  try {
    renderer.setMRT(null);
    renderer.autoClear = true;
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.NoToneMapping;
    for (const name of ['colour', 'shape']) {
      renderer.setRenderTarget(out[name]);
      renderer.render(scenes[name], camera);
    }
  } finally {
    renderer.setRenderTarget(before.target);
    renderer.setMRT(before.mrt);
    renderer.autoClear = before.autoClear;
    renderer.shadowMap.enabled = before.shadows;
    renderer.toneMapping = tone;
    for (const t of trash) t.dispose();
  }
  return out;
}
