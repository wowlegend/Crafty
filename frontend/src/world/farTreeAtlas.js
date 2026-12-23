import { MeshBasicNodeMaterial, RenderTarget } from 'three/webgpu';
import { attribute, texture, uv, vec3, vec4, int, mix, sqrt, step } from 'three/tsl';
import * as THREE from 'three';
import { PLANTED_KINDS } from './treeKinds.js';
import { FAR_SHAPES } from './farTrees.js';
import { leafTexture } from '../render/trees/treeGeometry.js';

// Pictures of the forest's own grown trees (render/trees/growTree.js), for the ones too far off to draw as leaves: each
// kind in FAR_SHAPES shapes seen from four sides, level and from above, its colour in one sheet and in another the way its
// leaves face and how much sky they see. They are drawn once from the very arrays the near trees are, so a change to a tree
// is a change to its far self with nothing to keep in step. WebGPU path only.

export const ATLAS_SIDES = 4;
/** The heights a tree is seen from, radians over the ground. */
export const ATLAS_LIFTS = Object.freeze([0.03, 0.7]);
export const ATLAS_COLUMNS = FAR_SHAPES * ATLAS_LIFTS.length * ATLAS_SIDES;
/** The kinds with pictures: every one but the great trees, which the near forest draws at any distance. */
export const ATLAS_KINDS = PLANTED_KINDS.filter((k) => k !== 'great');
/** A picture's half width in the tree's own radii: a margin keeps neighbours out of each other's coarser mips. */
const MARGIN = 1.05;

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4();

/** A grown tree's arrays as a plain geometry: the vertex layout is render/trees/treeGeometry.js treeGeometry's. */
function geometryOf(grown) {
  const g = new THREE.BufferGeometry();
  const place = new THREE.InterleavedBuffer(grown.place, 5), look = new THREE.InterleavedBuffer(grown.look, 16);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(place, 3, 0));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(place, 2, 3));
  g.setAttribute('facing', new THREE.InterleavedBufferAttribute(look, 4, 0, true));
  g.setAttribute('tint', new THREE.InterleavedBufferAttribute(look, 4, 4, true));
  g.setAttribute('skin', new THREE.InterleavedBufferAttribute(look, 4, 12, true));
  g.setIndex(new THREE.BufferAttribute(grown.index, 1));
  return g;
}

/** A crown's mean linear colour, as the leaves' vertices carry it. */
function crownTone(grown) {
  const sum = [0, 0, 0];
  let n = 0;
  for (let o = 0; o < grown.look.length; o += 16) {
    if (grown.look[o + 13] < 128) continue;
    const seen = grown.look[o + 7] / 255;
    for (let c = 0; c < 3; c++) sum[c] += (grown.look[o + 4 + c] / 255) ** 2 * seen;
    n += seen;
  }
  return n ? sum.map((v) => v / n) : [0.2, 0.3, 0.1];
}

/**
 * The two sheets, `size` texels a picture. `shapes` maps `${kind}-${shape}` to growTree's answer and `layers` is the painted
 * layers' mip levels (both from render/trees/treeModels.worker.js). Returns { colour (its square root; alpha the
 * silhouette), shape (facing; alpha the sky seen), bounds: a Vector2 for each kind's shapes in turn (the picture's middle
 * over the foot, its half width), tones: { kind: a crown's mean linear colour } }.
 */
export function bakeTreeAtlas(renderer, shapes, layers, size) {
  const rows = ATLAS_KINDS.length;
  const make = () => {
    const rt = new RenderTarget(ATLAS_COLUMNS * size, rows * size, { depthBuffer: true, type: THREE.UnsignedByteType, samples: 0 });
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    rt.texture.magFilter = THREE.LinearFilter;
    rt.texture.generateMipmaps = true;
    return rt;
  };
  const camera = new THREE.OrthographicCamera(0, ATLAS_COLUMNS, rows, 0, -20, 20);
  const leaves = leafTexture(layers), trash = [leaves];
  const quad = new THREE.PlaneGeometry(1, 1);
  trash.push(quad);
  const scenes = { colour: new THREE.Scene(), shape: new THREE.Scene() };
  const bounds = [], tones = {};

  // The tree material's own paint (render/trees/treeNodeMaterial.js), less what each tree adds of its own.
  const tint = attribute('tint', 'vec4'), skin = attribute('skin', 'vec4'), leaf = step(0.5, skin.y);
  const texel = texture(leaves, uv()).depth(int(skin.x.mul(255).add(0.5)));
  const c = tint.rgb.mul(tint.rgb), v = texel.r.sub(0.5).mul(2), h = texel.g.sub(0.5).mul(2);
  const paint = mix(
    c.mul(v.mul(0.95).add(1.04)).mul(vec3(1).add(vec3(0.09, 0, -0.1).mul(h))),
    c.mul(v.mul(0.62).add(1)).mul(vec3(1).add(vec3(0.15, 0.03, -0.14).mul(h))), leaf,
  );
  const cut = texel.a.greaterThan(0.5).or(leaf.lessThan(0.5));
  const paints = { colour: vec4(sqrt(paint.max(0)), 1), shape: vec4(attribute('facing', 'vec4').xyz, tint.a) };
  const flat = (colorNode, maskNode = null) => {
    const m = new MeshBasicNodeMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, fog: false });
    m.colorNode = colorNode;
    m.maskNode = maskNode;
    trash.push(m);
    return m;
  };
  const treePaint = { colour: flat(paints.colour, cut), shape: flat(paints.shape, cut) };

  ATLAS_KINDS.forEach((kind, row) => {
    for (let s = 0; s < FAR_SHAPES; s++) {
      const grown = shapes.get(`${kind}-${s}`);
      if (!grown) { bounds.push(new THREE.Vector2(1, 1)); continue; }
      const half = Math.hypot(grown.height / 2, grown.reach) * MARGIN, middle = grown.height / 2;
      bounds.push(new THREE.Vector2(middle, half));
      const tone = crownTone(grown);
      if (s === 0) tones[kind] = tone;
      const geometry = geometryOf(grown);
      trash.push(geometry);
      // Behind each picture its own crown's colour at no opacity, so a leaf's edge never mixes with black in a coarser mip.
      const grounds = { colour: flat(vec4(...tone.map((x) => Math.sqrt(x * 0.8)), 0)), shape: flat(vec4(0.5, 0.75, 0.5, 0.6)) };
      for (const [name, scene] of Object.entries(scenes)) {
        const n = ATLAS_LIFTS.length * ATLAS_SIDES;
        const back = new THREE.InstancedMesh(quad, grounds[name], n), tree = new THREE.InstancedMesh(geometry, treePaint[name], n);
        for (let i = 0; i < n; i++) {
          const x = s * n + i + 0.5, y = row + 0.5, side = ((i % ATLAS_SIDES) / ATLAS_SIDES) * Math.PI * 2;
          // Turned so that the eye's side faces +z, tipped so that the eye looks down on it, then set in its square.
          _m.makeTranslation(0, -middle, 0).premultiply(_r.makeRotationY(-side)).premultiply(_r.makeRotationX(ATLAS_LIFTS[Math.floor(i / ATLAS_SIDES)]));
          _m.premultiply(_r.makeScale(0.5 / half, 0.5 / half, 0.5 / half)).premultiply(_r.makeTranslation(x, y, 0));
          tree.setMatrixAt(i, _m);
          back.setMatrixAt(i, _m.makeTranslation(x, y, -10));
        }
        for (const mesh of [back, tree]) { mesh.frustumCulled = false; scene.add(mesh); trash.push(mesh); }
      }
    }
  });

  const out = { colour: make(), shape: make(), bounds, tones };
  const before = { target: renderer.getRenderTarget(), mrt: renderer.getMRT(), autoClear: renderer.autoClear, shadows: renderer.shadowMap.enabled, tone: renderer.toneMapping };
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
    renderer.toneMapping = before.tone;
    for (const t of trash) t.dispose();
  }
  return out;
}
