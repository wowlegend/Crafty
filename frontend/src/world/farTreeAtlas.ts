import { MeshBasicNodeMaterial, RenderTarget, type Node, type TextureNode, type WebGPURenderer } from 'three/webgpu';
import { attribute, texture, uv, vec4, int, mix, sqrt, step } from 'three/tsl';
import * as THREE from 'three';
import { PLANTED_KINDS, type PlantedKind } from './treeKinds.ts';
import { FAR_SHAPES } from './farTrees.ts';
import { packDrawn } from '../render/packPictures.ts';
import { buildAhead } from '../render/buildAhead.ts';
import { foliageTextures, type FoliageLayers } from '../render/trees/foliage.ts';
import { leafPaint, barkPaint } from '../render/trees/treeNodeMaterial.js';
import type { growTree } from '../render/trees/growTree.js';
import type { Rgb } from './biomeTable.ts';

// Pictures of the forest's own grown trees (render/trees/growTree.js), for the ones too far off to draw as leaves: each
// kind in FAR_SHAPES shapes seen from four sides, level and from above, its colour in one sheet and in another the way its
// leaves face and how much sky they see. They are drawn once from the very arrays the near trees are, so a change to a tree
// is a change to its far self with nothing to keep in step. WebGPU path only.

export const ATLAS_SIDES = 4;
/** The heights a tree is seen from, radians over the ground. */
export const ATLAS_LIFTS = [0.03, 0.7] as const;
export const ATLAS_COLUMNS = FAR_SHAPES * ATLAS_LIFTS.length * ATLAS_SIDES;
type AtlasKind = Exclude<PlantedKind, 'great'>;
/** The kinds with pictures: every one but the great trees, which the near forest draws at any distance. */
export const ATLAS_KINDS: readonly AtlasKind[] = PLANTED_KINDS.filter((k) => k !== 'great');
/** A picture's half width in the tree's own radii: a margin keeps neighbours out of each other's coarser mips. */
const MARGIN = 1.05;

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4();

export type GrownTree = ReturnType<typeof growTree>;
/** `colour` is its square root, alpha the silhouette; `shape` the facing, alpha the sky seen; `bounds` for each kind's shapes
 *  in turn the picture's middle over the foot and its half width; `tones` a crown's mean linear colour. */
export interface TreeAtlas { colour: Sheet; shape: Sheet; bounds: THREE.Vector2[]; tones: Partial<Record<AtlasKind, Rgb>> }

/** One of them. It is seen as it was drawn until it is packed, which takes a quarter of the memory. */
export interface Sheet { picture: TextureNode<'vec4'>; dispose(): void }
function sheetOf(renderer: WebGPURenderer, drawn: RenderTarget): Sheet {
  let worn: { dispose(): void } | null = drawn;
  const picture = texture(drawn.texture);
  packDrawn(renderer, drawn.texture).then((packed) => {
    if (!packed) return;
    if (!worn) { packed.dispose(); return; }
    picture.value = packed;
    drawn.dispose();
    worn = packed;
  }, (error) => console.error('The far trees stay plain:', error));
  return { picture, dispose() { worn?.dispose(); worn = null; } };
}

/** A grown tree's arrays as a plain geometry: the vertex layout is render/trees/treeGeometry.js treeGeometry's. */
function geometryOf(grown: GrownTree) {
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
function crownTone(grown: GrownTree): Rgb {
  const sum: Rgb = [0, 0, 0];
  let n = 0;
  for (let o = 0; o < grown.look.length; o += 16) {
    if (grown.look[o + 13] < 128) continue;
    const seen = grown.look[o + 7] / 255;
    for (let c = 0; c < 3; c++) sum[c] += (grown.look[o + 4 + c] / 255) ** 2 * seen;
    n += seen;
  }
  return n ? [sum[0] / n, sum[1] / n, sum[2] / n] : [0.2, 0.3, 0.1];
}

/** The leaves that sheets of `size` are drawn with. */
export const atlasLeaves = (layers: FoliageLayers, size: number) => foliageTextures(layers, size >= 128 ? 'high' : 'med').detail;

/**
 * The two sheets, `size` texels a picture. `shapes` maps `${kind}-${shape}` to growTree's answer and `layers` is the two
 * arrays' mip levels (render/trees/foliage.ts). Its four programs are built off the page first: drawn at once, they held the picture still.
 */
export async function bakeTreeAtlas(renderer: WebGPURenderer, shapes: ReadonlyMap<string, GrownTree>, layers: FoliageLayers, size: number): Promise<TreeAtlas> {
  const rows = ATLAS_KINDS.length;
  const depth = new THREE.DepthTexture(ATLAS_COLUMNS * size, rows * size); // both are drawn with it, and nothing reads it after
  const make = () => {
    const rt = new RenderTarget(ATLAS_COLUMNS * size, rows * size, { depthTexture: depth, type: THREE.UnsignedByteType, samples: 0 });
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    rt.texture.magFilter = THREE.LinearFilter;
    rt.texture.generateMipmaps = true;
    return rt;
  };
  const camera = new THREE.OrthographicCamera(0, ATLAS_COLUMNS, rows, 0, -20, 20);
  const leaves = atlasLeaves(layers, size), trash: { dispose(): void }[] = [depth];
  const quad = new THREE.PlaneGeometry(1, 1);
  trash.push(quad);
  const scenes = { colour: new THREE.Scene(), shape: new THREE.Scene() };
  const bounds: THREE.Vector2[] = [], tones: TreeAtlas['tones'] = {};

  // The tree material's own paint (render/trees/treeNodeMaterial.js), less what each tree adds of its own.
  const tint = attribute('tint', 'vec4'), skin = attribute('skin', 'vec4'), leaf = step(0.5, skin.y);
  const texel = texture(leaves, uv()).depth(int(skin.x.mul(255).add(0.5)));
  const c = tint.rgb.mul(tint.rgb);
  const paint = mix(barkPaint(c, texel), leafPaint(c, texel), leaf);
  const cut = texel.a.greaterThan(0.5).or(leaf.lessThan(0.5));
  const paints = { colour: vec4(sqrt(paint.max(0)), 1), shape: vec4(attribute('facing', 'vec4').xyz, tint.a) };
  const flat = (colorNode: Node<'vec4'>, maskNode: Node<'bool'> | null = null) => {
    const m = new MeshBasicNodeMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, fog: false });
    m.colorNode = colorNode;
    m.maskNode = maskNode;
    trash.push(m);
    return m;
  };
  const treePaint = { colour: flat(paints.colour, cut), shape: flat(paints.shape, cut) };
  // Behind each picture its own crown's colour at no opacity, so a leaf's edge never mixes with black in a coarser mip. All
  // of them in one draw: a colour written into a material is a program of its own for the browser to compile, one a shape.
  const n = ATLAS_LIFTS.length * ATLAS_SIDES, behind = new Float32Array(rows * FAR_SHAPES * n * 3), grounds: THREE.Matrix4[] = [];
  const ground = { colour: flat(vec4(attribute('tone', 'vec3'), 0)), shape: flat(vec4(0.5, 0.75, 0.5, 0.6)) };

  const put = (name: 'colour' | 'shape', mesh: THREE.InstancedMesh) => { mesh.frustumCulled = false; scenes[name].add(mesh); trash.push(mesh); };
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
      const trees = { colour: new THREE.InstancedMesh(geometry, treePaint.colour, n), shape: new THREE.InstancedMesh(geometry, treePaint.shape, n) };
      for (let i = 0; i < n; i++) {
        const x = s * n + i + 0.5, y = row + 0.5, side = ((i % ATLAS_SIDES) / ATLAS_SIDES) * Math.PI * 2;
        // Turned so that the eye's side faces +z, tipped so that the eye looks down on it, then set in its square.
        _m.makeTranslation(0, -middle, 0).premultiply(_r.makeRotationY(-side)).premultiply(_r.makeRotationX(ATLAS_LIFTS[Math.floor(i / ATLAS_SIDES)]));
        _m.premultiply(_r.makeScale(0.5 / half, 0.5 / half, 0.5 / half)).premultiply(_r.makeTranslation(x, y, 0));
        for (const mesh of [trees.colour, trees.shape]) mesh.setMatrixAt(i, _m);
        behind.set(tone.map((v) => Math.sqrt(v * 0.8)), grounds.length * 3);
        grounds.push(new THREE.Matrix4().makeTranslation(x, y, -10));
      }
      put('colour', trees.colour);
      put('shape', trees.shape);
    }
  });
  quad.setAttribute('tone', new THREE.InstancedBufferAttribute(behind, 3));
  for (const name of ['colour', 'shape'] as const) {
    const back = new THREE.InstancedMesh(quad, ground[name], grounds.length);
    grounds.forEach((at, i) => back.setMatrixAt(i, at));
    put(name, back);
  }

  const out = { colour: make(), shape: make() };
  const draw = () => {
    const before = { target: renderer.getRenderTarget(), mrt: renderer.getMRT(), autoClear: renderer.autoClear, shadows: renderer.shadowMap.enabled, tone: renderer.toneMapping };
    try {
      renderer.setMRT(null);
      renderer.autoClear = true;
      renderer.shadowMap.enabled = false;
      renderer.toneMapping = THREE.NoToneMapping;
      for (const name of ['colour', 'shape'] as const) {
        renderer.setRenderTarget(out[name]);
        renderer.render(scenes[name], camera);
      }
    } finally {
      renderer.setRenderTarget(before.target);
      renderer.setMRT(before.mrt);
      renderer.autoClear = before.autoClear;
      renderer.shadowMap.enabled = before.shadows;
      renderer.toneMapping = before.tone;
    }
  };
  try { await buildAhead(renderer, draw); draw(); } finally { for (const t of trash) t.dispose(); }
  return { colour: sheetOf(renderer, out.colour), shape: sheetOf(renderer, out.shape), bounds, tones };
}
