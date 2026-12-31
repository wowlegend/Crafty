// quickDraws.ts — three works out every draw from the beginning in every frame: which shader, which pipeline, which of its
// uniforms and textures may have changed, all of it through maps of maps. On a crowded night that was 35 microseconds for
// each of 330 draws, more than half of the game's script. Here the first draw of a thing goes through three as before, and
// what three found is kept on a card: its pipeline, its bind groups, its buffers, where each of its own uniforms goes. From
// then on a draw reads the card, sends the numbers that moved and draws. Anything a card did not count on (a new geometry,
// another material version, a texture replaced, a light added) sends that draw through three again and writes a new card.
//
// The nodes' own update functions still run for every object, in three's order, so a material that computes a uniform for
// each object works as it does without this.
import { poolsLieOn, type Pieces } from './pieces.ts';
import { Node, type BufferAttribute, type BufferGeometry, type Camera, type Material, type Object3D, type Texture } from 'three/webgpu';

/* What this reads of three's renderer (r188). Its own types leave these private. */
interface Frame { renderId: number; renderer: object; scene: object | null; object: object | null; camera: object | null; material: object | null; compute: object | null; updateNode(n: UpdateNode): void; updateBeforeNode(n: UpdateNode): void; updateAfterNode(n: UpdateNode): void }
interface UpdateNode { isUniformGroup?: boolean; property?: string; object?: object | null; material?: object | null; isMaterialReferenceNode?: boolean; updateReference(f: Frame): unknown; update(f: Frame): unknown; getUpdateType(f: Frame): string; getUpdateBeforeType(f: Frame): string }
interface BuilderState { updateNodes: UpdateNode[]; updateBeforeNodes: UpdateNode[]; updateAfterNodes: UpdateNode[]; nodeAttributes: { node?: { attribute?: object, getObjectAttribute(o: object): BufferAttribute } | null }[] }
interface GroupNode { version: number; updateType: string }
interface Uniform { offset: number; nodeUniform?: { node: { value: unknown }, type: string }; isNumberUniform?: boolean; isVector2Uniform?: boolean; isVector3Uniform?: boolean; isVector4Uniform?: boolean; isColorUniform?: boolean; isMatrix3Uniform?: boolean; isMatrix4Uniform?: boolean }
interface Binding {
  groupNode: GroupNode; update(): boolean;
  isUniformBuffer?: boolean; isUniformsGroup?: boolean; uniforms?: Uniform[]; values?: number[]; buffer?: Float32Array; updateByType?(u: Uniform): boolean;
  isStorageBuffer?: boolean; attribute?: BufferAttribute;
  isSampledTexture?: boolean; isSampler?: boolean; store?: boolean; updateRanges?: unknown[]; textureNode?: { value: Texture }; texture?: Texture | null; _texture?: Texture | null; version?: number; generation?: number | null;
}
interface BindGroup { bindings: Binding[] }
interface GpuPass { setPipeline(p: object): void; setBindGroup(i: number, g: object): void; setIndexBuffer(b: object, f: string): void; setVertexBuffer(i: number, b: object, from?: number): void; drawIndexed(n: number, instances: number, first: number, base: number, firstInstance: number): void; draw(n: number, instances: number, first: number, firstInstance: number): void }
interface Sets { pipeline: object | null; bindingGroups: (object | null)[]; index: object | null; attributes: (object | null)[] }
interface PassData { currentPass: GpuPass; currentSets: Sets }
interface Drawn { vertexCount: number; firstVertex: number; instanceCount: number }
interface Clipping { cacheKey: string }
interface RenderObject {
  object: Mesh; material: Material; geometry: BufferGeometry; camera: Camera; drawRange: object; group: object | null; pipeline: object; bundle: object | null;
  clippingContextCacheKey: string; onDispose: () => void; attributesId: Record<string, unknown>;
  getNodeBuilderState(): BuilderState; getBindings(): BindGroup[]; getAttributes(): BufferAttribute[]; getVertexBuffers(): BufferAttribute[];
  getIndex(): BufferAttribute | null; getIndirect(): object | null; getDrawParameters(): Drawn | null;
}
type Mesh = Object3D & { geometry: BufferGeometry & { indirect?: object | null }; /** Told once the picture itself has it: its program may be seconds behind it. */ awaited?: (() => void) | null; material?: unknown; isBatchedMesh?: boolean; isInstancedMesh?: boolean; count?: number; instanceMatrix?: BufferAttribute; occlusionTest?: boolean; pieces?: Pieces; castsOnly?: boolean };
interface Context { occlusionQueryCount: number; stencil: boolean }
interface Backend {
  get(key: object): any; has(key: object): boolean; draw(o: RenderObject, info: object): void; updateBinding(b: Binding): void;
  utils: { getSampleCountRenderContext(c: Context): number; getCurrentColorSpace(c: Context): string; getCurrentColorFormats(c: Context): string[]; getCurrentDepthStencilFormat(c: Context): string };
}
export interface QuickRenderer {
  backend: Backend; contextNode: { id: number, version: number };
  info: { update(o: object, n: number, instances: number): void };
  _currentRenderContext: Context; _currentRenderBundle: object | null; _currentSourceMaterial: Material | null;
  _renderObjectDirect(...draw: Draw): void;
  _objects: { get(object: object, material: object, scene: object, camera: object, lights: object, context: object, clipping: object | null, pass?: string | null): RenderObject };
  _nodes: { nodeFrame: Frame; updateBefore(o: RenderObject): void; updateForRender(o: RenderObject): void; updateAfter(o: RenderObject): void; getCacheKey(scene: object, lights: object): number };
  _geometries: { updateForRender(o: RenderObject): void; attributes: { has(a: object): boolean, delete(a: object): void, get(a: object): { version: number }, disposeVersion: number } };
  _bindings: { updateForRender(o: RenderObject): void; _update(g: BindGroup, all: BindGroup[]): void };
  _pipelines: { updateForRender(o: RenderObject): void; isReady(o: RenderObject): boolean };
  _textures: { updateTexture(t: Texture): number };
}
type Draw = [object: Mesh, material: Material, scene: object, camera: Camera & { isArrayCamera?: boolean }, lights: object, group: object | null, clipping: Clipping | null, pass?: string | null];

/** An Apple M1 lent out by GitHub loses count where a draw's first vertex and its index come to 65,536: a pool that had grown past that drew every later tree
 *  from the corners of others. So a piece never counts from further off than this: the buffers are laid from where it starts instead. Every shape has fewer corners
 *  than what is left. */
const NEAR_BASE = 32768;
const DYNAMIC = 35048; // DynamicDrawUsage: three sends these again in every render, changed or not

/** The parts of a material that choose its pipeline. three compares them for every draw; one look per render is enough. */
const STATE = ['version', 'blending', 'premultipliedAlpha', 'blendSrc', 'blendDst', 'blendEquation', 'blendSrcAlpha', 'blendDstAlpha', 'blendEquationAlpha',
  'colorWrite', 'depthWrite', 'depthTest', 'depthFunc', 'stencilWrite', 'stencilFunc', 'stencilFail', 'stencilZFail', 'stencilZPass', 'stencilFuncMask', 'stencilWriteMask',
  'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'alphaToCoverage'] as const;

class MaterialState {
  renderId = -1;
  /** Counts the changes seen, so a card can tell whether it was written before one. */
  age = 0;
  readonly seen: unknown[] = STATE.map(() => undefined);
  readonly material: Record<string, unknown>;
  constructor(material: Material) { this.material = material as unknown as Record<string, unknown>; }
  look(renderId: number) {
    if (this.renderId === renderId) return;
    this.renderId = renderId;
    const { seen, material } = this;
    for (let i = 0; i < STATE.length; i++) {
      const now = material[STATE[i]!];
      if (seen[i] !== now) { seen[i] = now; this.age++; }
    }
  }
}

/** One render's target and lights, looked at once a render. */
class PassState {
  renderId = -1;
  age = 0;
  key = '';
  data: PassData | null = null;
}

/** The updates that three runs once a render for everything that shares a shader. */
class SharedUpdates {
  renderId = -1;
  readonly nodes: UpdateNode[];
  /** Values read from one thing for every object: the sun's shadow bias, say. three reads them again for each. */
  readonly fixed: UpdateNode[];
  constructor(nodes: UpdateNode[], fixed: UpdateNode[] = []) { this.nodes = nodes; this.fixed = fixed; }
}

// A float is written as it is, whatever the shader calls it; a whole number needs three's own view of the bytes.
const WHOLE = /^(u?int|bool|[iub]vec\d|[iub]mat\d)$/;
const NUMBER = 0, VEC2 = 1, VEC3 = 2, VEC4 = 3, COLOUR = 4, MAT3 = 5, MAT4 = 6, OTHER = 7;
interface Slot { kind: number; offset: number; node: { value: any }; uniform: Uniform }
class OwnUniforms {
  readonly binding: Binding;
  readonly values: number[];
  readonly buffer: Float32Array;
  readonly slots: Slot[] = [];
  constructor(binding: Binding) {
    this.binding = binding;
    this.values = binding.values!;
    this.buffer = binding.buffer!;
    for (const u of binding.uniforms!) {
      const type = u.nodeUniform?.type;
      const kind = !u.nodeUniform || WHOLE.test(type!) ? OTHER : u.isMatrix4Uniform ? MAT4 : u.isMatrix3Uniform ? MAT3 : u.isColorUniform ? COLOUR
        : u.isNumberUniform ? NUMBER : u.isVector2Uniform ? VEC2 : u.isVector3Uniform ? VEC3 : u.isVector4Uniform ? VEC4 : OTHER;
      this.slots.push({ kind, offset: u.offset, node: u.nodeUniform?.node ?? { value: null }, uniform: u });
    }
  }
  /** Copies what moved. Whether anything did. */
  write(): boolean {
    const { slots, values: a, buffer: b } = this;
    let moved = false;
    for (let s = 0; s < slots.length; s++) {
      const { kind, offset: o, node } = slots[s]!;
      const v = node.value;
      switch (kind) {
        case MAT4: {
          const e = v.elements;
          for (let i = 0; i < 16; i++) {
            if (a[o + i] !== e[i]) { b[o + i] = a[o + i] = e[i]; moved = true; }
          }
          break;
        }
        case MAT3: {
          const e = v.elements;
          for (let i = 0, k = o; i < 9; i++, k += i % 3 === 0 ? 2 : 1) {
            if (a[k] !== e[i]) { b[k] = a[k] = e[i]; moved = true; }
          }
          break;
        }
        case NUMBER: if (a[o] !== v) { b[o] = a[o] = v; moved = true; } break;
        case COLOUR: if (a[o] !== v.r || a[o + 1] !== v.g || a[o + 2] !== v.b) { b[o] = a[o] = v.r; b[o + 1] = a[o + 1] = v.g; b[o + 2] = a[o + 2] = v.b; moved = true; } break;
        case VEC2: if (a[o] !== v.x || a[o + 1] !== v.y) { b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; moved = true; } break;
        case VEC3: if (a[o] !== v.x || a[o + 1] !== v.y || a[o + 2] !== v.z) { b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; b[o + 2] = a[o + 2] = v.z; moved = true; } break;
        case VEC4: if (a[o] !== v.x || a[o + 1] !== v.y || a[o + 2] !== v.z || a[o + 3] !== v.w) { b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; b[o + 2] = a[o + 2] = v.z; b[o + 3] = a[o + 3] = v.w; moved = true; } break;
        default: if (this.binding.updateByType!(slots[s]!.uniform)) moved = true;
      }
    }
    return moved;
  }
}

/** A bind group many things share: three brings it up to date once a render. */
class SharedGroup {
  version = -1;
  readonly group: BindGroup;
  readonly node: GroupNode;
  readonly uniforms: OwnUniforms[] = [];
  readonly buffers: Binding[] = [];
  readonly textures: Binding[] = [];
  /** Holds something only three knows how to refresh. */
  readonly odd: boolean;
  constructor(group: BindGroup) {
    this.group = group;
    this.node = group.bindings[0]!.groupNode;
    let odd = false;
    for (const b of group.bindings) {
      if (b.isUniformsGroup) this.uniforms.push(new OwnUniforms(b));
      else if (b.isUniformBuffer) this.buffers.push(b);
      else if (b.isSampledTexture || b.isSampler) this.textures.push(b);
      else odd = true;
    }
    this.odd = odd;
  }
}

/** Whether three has let a record of its own go. */
interface Life { over: boolean }

/** All that a draw of one object, with one material, into one target needs. */
class Card {
  life: Life = { over: false };
  /** Anything about it only three's own backend draws: batches, indirect draws, stencils. */
  plain = true;
  passAge = 0;
  materialAge = 0;
  sourceVersion = 0;
  side = 0;
  transparent = false;
  receiveShadow = false;
  mirrored = false;
  clipKey = '';
  disposeVersion = 0;
  names: string[] = [];
  named: unknown[] = [];
  fromNodes: { node: { getObjectAttribute(o: object): BufferAttribute }, attribute: BufferAttribute }[] = [];
  attributes: BufferAttribute[] = [];
  versions: number[] = [];
  dynamic = false;
  stored = false;
  before: UpdateNode[] = [];
  sharedBefore!: SharedUpdates;
  shared!: SharedUpdates;
  loose: UpdateNode[] = [];
  own: UpdateNode[] = [];
  after: UpdateNode[] = [];
  bindings: BindGroup[] = [];
  sharedGroups: SharedGroup[] = [];
  uniforms: OwnUniforms[] = [];
  buffers: Binding[] = [];
  textures: Binding[] = [];
  groupData: { group: object }[] = [];
  vertexBuffers: BufferAttribute[] = [];
  vertexData: { buffer: object }[] = [];
  index: BufferAttribute | null = null;
  indexData: { buffer: object } | null = null;
  indexFormat = 'uint32';
  pipeline: object | null = null;
  readonly o: RenderObject;
  readonly material: Material;
  readonly source: Material | null;
  readonly context: object;
  readonly lights: object;
  readonly pass: string | null | undefined;
  readonly state: MaterialState;
  constructor(o: RenderObject, material: Material, source: Material | null, context: object, lights: object, pass: string | null | undefined, state: MaterialState) {
    this.o = o; this.material = material; this.source = source; this.context = context; this.lights = lights; this.pass = pass; this.state = state;
  }
}

/** Counts for the measurements: draws that read a card, and that went through three. */
export const quickCounts = { quick: 0, slow: 0 };

export function installQuickDraws(renderer: QuickRenderer) {
  const { backend, _nodes: nodes, _geometries: geometries, _bindings: bindings, _pipelines: pipelines, _textures: textures, _objects: objects } = renderer;
  poolsLieOn(geometries.attributes);
  const cards = new WeakMap<object, Card[]>();
  const lives = new WeakMap<RenderObject, Life>();
  const materials = new WeakMap<object, MaterialState>();
  const passes = new WeakMap<object, WeakMap<object, PassState>>();
  const sharedUpdates = new WeakMap<object, [before: SharedUpdates, updates: SharedUpdates]>();
  const sharedGroups = new WeakMap<object, SharedGroup>();
  const baseReference = (Node.prototype as unknown as UpdateNode).updateReference;

  /** A reference node that three updates for each object though it names the one thing it reads. */
  const readsOneThing = (n: UpdateNode) => typeof n.property === 'string' && n.updateReference !== baseReference && (n.isMaterialReferenceNode ? n.material : n.object) != null;

  const stateOf = (m: Material) => {
    let s = materials.get(m);
    if (!s) materials.set(m, s = new MaterialState(m));
    return s;
  };

  let lastContext: object | null = null, lastLights: object | null = null, lastPass: PassState | null = null;
  function passOf(context: Context, scene: object, lights: object, renderId: number): PassState {
    let p = lastPass;
    if (context !== lastContext || lights !== lastLights || p === null) {
      let byLights = passes.get(context);
      if (!byLights) passes.set(context, byLights = new WeakMap());
      p = byLights.get(lights) ?? null;
      if (!p) byLights.set(lights, p = new PassState());
      lastContext = context; lastLights = lights; lastPass = p;
    }
    if (p.renderId !== renderId) {
      p.renderId = renderId;
      const { utils } = backend, { contextNode } = renderer;
      const key = `${nodes.getCacheKey(scene, lights)},${contextNode.id},${contextNode.version},${utils.getSampleCountRenderContext(context)},${utils.getCurrentColorSpace(context)},${utils.getCurrentColorFormats(context).join()},${utils.getCurrentDepthStencilFormat(context)}`;
      if (key !== p.key) { p.key = key; p.age++; }
      p.data = backend.get(context);
    }
    return p;
  }

  /** What three found for this draw, or null for a draw that has to go through it every time. */
  function write(o: RenderObject, material: Material, source: Material | null, context: Context, lights: object, pass: string | null | undefined, at: PassState): Card | null {
    const { object, geometry } = o;
    const built = o.getNodeBuilderState();
    const pipeline = backend.get(o.pipeline);
    if (pipeline.error === true || !pipeline.pipeline || (material as { wireframe?: boolean }).wireframe === true) return null;
    const card = new Card(o, material, source, context, lights, pass, stateOf(material));
    card.pipeline = pipeline.pipeline;
    card.passAge = at.age;
    card.materialAge = card.state.age;
    card.sourceVersion = source ? source.version : 0;
    card.side = material.side;
    card.transparent = material.transparent;
    card.receiveShadow = object.receiveShadow;
    card.mirrored = object.matrixWorld.determinantAffine() < 0;
    card.clipKey = o.clippingContextCacheKey;
    card.disposeVersion = geometries.attributes.disposeVersion;
    card.plain = !object.isBatchedMesh && !o.getIndirect() && !material.stencilWrite && material.blending !== 5; // CustomBlending

    // What it is made of.
    card.attributes = [...o.getAttributes()];
    for (const name in o.attributesId) { card.names.push(name); card.named.push(geometry.attributes[name]); }
    for (const { node } of built.nodeAttributes) if (node?.attribute) card.fromNodes.push({ node, attribute: node.getObjectAttribute(object) });
    card.index = o.getIndex();
    if (card.index) card.attributes.push(card.index);

    // What has to be worked out before it is drawn, sorted by how often.
    const frame = nodes.nodeFrame;
    let shared = sharedUpdates.get(built);
    if (!shared) {
      const once = (n: UpdateNode, type: string) => type !== 'object' && n.updateReference === baseReference;
      shared = [
        new SharedUpdates(built.updateBeforeNodes.filter((n) => once(n, n.getUpdateBeforeType(frame)))),
        new SharedUpdates(built.updateNodes.filter((n) => once(n, n.getUpdateType(frame))), built.updateNodes.filter(readsOneThing)),
      ];
      sharedUpdates.set(built, shared);
    }
    [card.sharedBefore, card.shared] = shared;
    card.before = built.updateBeforeNodes.filter((n) => !card.sharedBefore.nodes.includes(n));
    card.after = built.updateAfterNodes;
    for (const n of built.updateNodes) {
      // three counts a version for each object's own group and never reads it.
      if (card.shared.nodes.includes(n) || card.shared.fixed.includes(n) || (n.isUniformGroup && n.getUpdateType(frame) === 'object')) continue;
      (n.getUpdateType(frame) === 'object' ? card.own : card.loose).push(n);
    }

    // Where its numbers and pictures go.
    card.bindings = o.getBindings();
    for (const group of card.bindings) {
      card.groupData.push(backend.get(group));
      if (group.bindings[0]!.groupNode.updateType !== 'object') {
        let g = sharedGroups.get(group);
        if (!g) sharedGroups.set(group, g = new SharedGroup(group));
        card.sharedGroups.push(g);
        continue;
      }
      for (const b of group.bindings) {
        if (b.isUniformsGroup) card.uniforms.push(new OwnUniforms(b));
        else if (b.isUniformBuffer) card.buffers.push(b);
        else if (b.isStorageBuffer) { card.attributes.push(b.attribute!); card.stored = true; }
        else if (b.isSampledTexture || b.isSampler) {
          if (b.store || (b.texture as { isStorageTexture?: boolean } | null)?.isStorageTexture || (b.texture && backend.get(b.texture).externalTexture !== undefined)) return null;
          card.textures.push(b);
        } else return null;
      }
    }
    card.attributes = card.attributes.map((a) => (a as { isInterleavedBufferAttribute?: boolean, data?: BufferAttribute }).isInterleavedBufferAttribute ? (a as unknown as { data: BufferAttribute }).data : a);
    for (const a of card.attributes) {
      if (a.usage === DYNAMIC) card.dynamic = true;
      card.versions.push(a.version);
    }
    card.vertexBuffers = o.getVertexBuffers();
    for (const v of card.vertexBuffers) card.vertexData.push(backend.get(v));
    if (card.index) {
      card.indexData = backend.get(card.index);
      card.indexFormat = card.index.array instanceof Uint16Array ? 'uint16' : 'uint32';
    }
    // Once for a record of three's, however often its card is written: one wrapped round the last for each would keep them all.
    let life = lives.get(o);
    if (!life) {
      const mine = { over: false }, forget = o.onDispose;
      lives.set(o, life = mine);
      o.onDispose = () => { mine.over = true; forget(); };
    }
    card.life = life;
    return card;
  }

  /** Whether the card still says what three would find. */
  function holds(card: Card, object: Mesh, material: Material, scene: object, clipping: Clipping | null, at: PassState, renderId: number): boolean {
    if (card.life.over || card.passAge !== at.age || card.side !== material.side || card.transparent !== material.transparent || card.receiveShadow !== object.receiveShadow) return false;
    const { state, o } = card;
    state.look(renderId);
    if (state.age !== card.materialAge) return false;
    if (card.source !== null && card.source.version !== card.sourceVersion) return false;
    if (clipping !== null && clipping.cacheKey !== card.clipKey) return false;
    const { geometry } = object;
    if (geometry !== o.geometry || geometry.index !== card.index) return false;
    const { names, named, fromNodes } = card;
    for (let i = 0; i < names.length; i++) if (geometry.attributes[names[i]!] !== named[i]) return false;
    for (let i = 0; i < fromNodes.length; i++) if (fromNodes[i]!.node.getObjectAttribute(object) !== fromNodes[i]!.attribute) return false;
    if (object.matrixWorld.determinantAffine() < 0 !== card.mirrored) return false;
    const { attributes } = geometries;
    if (card.disposeVersion !== attributes.disposeVersion) {
      for (const a of card.attributes) if (!attributes.has(a)) return false;
      card.disposeVersion = attributes.disposeVersion;
    }
    return true;
  }

  function runShared(updates: SharedUpdates, frame: Frame, before: boolean) {
    const { renderId } = frame;
    if (updates.renderId === renderId) return;
    updates.renderId = renderId;
    const { nodes: list } = updates;
    for (let i = 0; i < list.length; i++) before ? frame.updateBeforeNode(list[i]!) : frame.updateNode(list[i]!);
    for (const n of updates.fixed) { n.updateReference(frame); n.update(frame); }
  }

  function aim(frame: Frame, object: object, material: object, scene: object, camera: object) {
    frame.renderer = renderer; frame.scene = scene; frame.object = object; frame.camera = camera; frame.material = material; frame.compute = null;
  }

  /** Whether part of an array is asked for alone: three sends just that part. */
  function rangesIn(buffers: Binding[]): boolean {
    for (let i = 0; i < buffers.length; i++) if (buffers[i]!.updateRanges!.length > 0) return true;
    return false;
  }

  /** Whether the bind group still holds the right pictures. */
  function pictures(list: Binding[]): boolean {
    for (let i = 0; i < list.length; i++) {
      const b = list[i]!;
      const t = b.textureNode!.value;
      if (t !== b._texture) return false;
      if (t.version === b.version) continue;
      // The same picture with new contents, as a skeleton's bones are every frame: send it, and the bind group stands.
      if (!b.isSampledTexture || t.version === 0 || b.generation !== textures.updateTexture(t)) return false;
      b.version = t.version;
    }
    return true;
  }

  function numbers({ uniforms, buffers }: { uniforms: OwnUniforms[], buffers: Binding[] }) {
    for (let i = 0; i < uniforms.length; i++) if (uniforms[i]!.write()) backend.updateBinding(uniforms[i]!.binding);
    for (let i = 0; i < buffers.length; i++) backend.updateBinding(buffers[i]!);
  }

  function draw(card: Card, object: Mesh, material: Material, scene: object, camera: Camera, group: object | null, at: PassState) {
    const { o } = card;
    o.camera = camera;
    o.drawRange = object.geometry.drawRange;
    o.group = group;
    const frame = nodes.nodeFrame;

    // Something here may draw a picture of its own first, a shadow map for one: then aim the frame at this object again.
    aim(frame, object, material, scene, camera);
    runShared(card.sharedBefore, frame, true);
    for (let i = 0; i < card.before.length; i++) {
      aim(frame, object, material, scene, camera);
      frame.updateBeforeNode(card.before[i]!);
    }
    aim(frame, object, material, scene, camera);

    // Its shape.
    const { attributes, versions } = card;
    let sent = !card.dynamic;
    for (let i = 0; i < attributes.length; i++) if (attributes[i]!.version !== versions[i]) { versions[i] = attributes[i]!.version; sent = false; }

    // Its numbers.
    if (!sent) geometries.updateForRender(o);
    runShared(card.shared, frame, false);
    for (let i = 0; i < card.loose.length; i++) frame.updateNode(card.loose[i]!);
    for (let i = 0; i < card.own.length; i++) {
      const n = card.own[i]!;
      n.updateReference(frame);
      n.update(frame);
    }

    let whole = !sent && card.stored; // a storage buffer among them goes up with the bindings
    if (!whole) whole = rangesIn(card.buffers) || !pictures(card.textures);
    if (whole) bindings.updateForRender(o);
    else {
      for (let i = 0; i < card.sharedGroups.length; i++) {
        const g = card.sharedGroups[i]!;
        if (g.version === g.node.version) continue;
        g.version = g.node.version;
        if (g.odd || rangesIn(g.buffers) || !pictures(g.textures)) { bindings._update(g.group, card.bindings); continue; }
        numbers(g);
      }
      numbers(card);
    }

    if (card.plain) send(card, object, at);
    else backend.draw(o, renderer.info);
    for (let i = 0; i < card.after.length; i++) {
      aim(frame, object, material, scene, camera);
      frame.updateAfterNode(card.after[i]!);
    }
  }

  /** Vertex `base` of a pool is the first there is for the pieces that follow. */
  function lay(card: Card, gpu: GpuPass, sets: Sets, base: number) {
    const { vertexBuffers } = card;
    for (let i = 0; i < vertexBuffers.length; i++) {
      const v = vertexBuffers[i] as BufferAttribute & { stride?: number; isInstancedInterleavedBuffer?: boolean; isInstancedBufferAttribute?: boolean };
      if (v.isInstancedInterleavedBuffer || v.isInstancedBufferAttribute) continue;
      gpu.setVertexBuffer(i, card.vertexData[i]!.buffer, base * (v.stride ?? v.itemSize) * v.array.BYTES_PER_ELEMENT);
      sets.attributes[i] = v;
    }
    return base;
  }

  function send(card: Card, object: Mesh, at: PassState) {
    const { o } = card;
    const { pieces } = object;
    const p = pieces ? null : o.getDrawParameters();
    if (pieces ? pieces.count === 0 : p === null) return;
    const { currentPass: gpu, currentSets: sets } = at.data!;
    if (sets.pipeline !== card.pipeline) { gpu.setPipeline(card.pipeline!); sets.pipeline = card.pipeline; }
    const { groupData, vertexBuffers, index } = card;
    for (let i = 0; i < groupData.length; i++) {
      const g = groupData[i]!.group;
      if (sets.bindingGroups[i] !== g) { gpu.setBindGroup(i, g); sets.bindingGroups[i] = g; }
    }
    if (index !== null && sets.index !== index) { gpu.setIndexBuffer(card.indexData!.buffer, card.indexFormat); sets.index = index; }
    for (let i = 0; i < vertexBuffers.length; i++) {
      const v = vertexBuffers[i]!;
      if (sets.attributes[i] !== v) { gpu.setVertexBuffer(i, card.vertexData[i]!.buffer); sets.attributes[i] = v; }
    }
    if (pieces) {
      const { list } = pieces;
      let from = 0;
      for (let i = 0, end = pieces.count * 5; i < end; i += 5) {
        const base = list[i + 3]!;
        if (base < from || base - from > NEAR_BASE) from = lay(card, gpu, sets, base);
        gpu.drawIndexed(list[i]!, list[i + 1]!, list[i + 2]!, base - from, list[i + 4]!);
        renderer.info.update(object, list[i]!, list[i + 1]!);
      }
      if (from > 0) lay(card, gpu, sets, 0);
      return;
    }
    if (p === null) return;
    if (index !== null) gpu.drawIndexed(p.vertexCount, p.instanceCount, p.firstVertex, 0, 0);
    else gpu.draw(p.vertexCount, p.instanceCount, p.firstVertex, 0);
    renderer.info.update(object, p.vertexCount, p.instanceCount);
  }

  const direct = renderer._renderObjectDirect;
  renderer._renderObjectDirect = function quickDraw(object, material, scene, camera, lights, group, clipping, pass) {
    if (object.castsOnly && renderer._currentSourceMaterial === null) return; // in the sun's maps three draws a material of its own in this one's place
    // Asked for one copy more than a mesh has places for, the card draws nothing of the whole picture (WebGPU: the pass is invalid).
    if (object.isInstancedMesh && object.count! > object.instanceMatrix!.count) object.count = object.instanceMatrix!.count;
    const context = renderer._currentRenderContext;
    if (renderer._currentRenderBundle !== null || camera.isArrayCamera || context.occlusionQueryCount > 0) { direct.call(this, object, material, scene, camera, lights, group, clipping, pass); return; }
    const { renderId } = nodes.nodeFrame;
    const source = renderer._currentSourceMaterial;
    const at = passOf(context, scene, lights, renderId);
    let mine = cards.get(object);
    let slot = -1;
    if (mine) {
      for (let i = 0; i < mine.length; i++) {
        const c = mine[i]!;
        if (c.context === context && c.material === material && c.source === source && c.lights === lights && c.pass === pass) { slot = i; break; }
      }
      if (slot >= 0) {
        const card = mine[slot]!;
        if (holds(card, object, material, scene, clipping, at, renderId)) { quickCounts.quick++; draw(card, object, material, scene, camera, group, at); return; }
      }
    }

    // Through three. It is told to look at everything: a card may have sent numbers that three does not know of.
    quickCounts.slow++;
    const o = objects.get(object, material, scene, camera, lights, context, clipping, pass);
    o.drawRange = object.geometry.drawRange;
    o.group = group;
    nodes.updateBefore(o);
    geometries.updateForRender(o);
    nodes.updateForRender(o);
    bindings.updateForRender(o);
    pipelines.updateForRender(o);
    if (!pipelines.isReady(o)) return;
    if (object.awaited && material === object.material) { // not in a shadow, which wears another
      const tell = object.awaited; object.awaited = null; tell(); }
    backend.draw(o, renderer.info);
    nodes.updateAfter(o);

    stateOf(material).look(renderId);
    const card = write(o, material, source, context, lights, pass, at);
    if (slot >= 0) mine!.splice(slot, 1);
    if (card) {
      if (!mine) cards.set(object, mine = []);
      for (let i = mine.length - 1; i >= 0; i--) if (mine[i]!.life.over) mine.splice(i, 1);
      mine.push(card);
      if (object.pieces && card.plain) send(card, object, at); // three drew none of them
    }
  };
}
