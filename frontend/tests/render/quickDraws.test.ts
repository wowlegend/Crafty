import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { installQuickDraws, type QuickRenderer } from '../../src/render/quickDraws.ts';

// A renderer of three's shape with one shader: a uniform for the object's place, one for the material's strength. It counts
// what goes to the card and how often a draw went through three. The real one runs under every play spec.
function fake() {
  const data = new WeakMap<object, Record<string, unknown>>();
  const get = (k: object) => { let d = data.get(k); if (!d) data.set(k, d = {}); return d; };
  const log = { sent: [] as number[][], drawn: [] as number[][], laid: [] as number[], three: 0, bound: 0 };
  const frame = { renderId: 1, object: null as THREE.Object3D | null, material: null as { strength: number } | null };
  const run = { updateNode: (n: { update(f: object): void }) => n.update(frame), updateBeforeNode: () => {}, updateAfterNode: () => {} };
  const own = { updateType: 'object', version: 0 };
  const place = { value: null as unknown }, strength = { value: 0 };
  const updateNodes = [
    { updateReference() { return frame.object; }, update() { place.value = frame.object!.matrixWorld; }, getUpdateType: () => 'object' },
    { updateReference() { return frame.material; }, update() { strength.value = frame.material!.strength; }, getUpdateType: () => 'object' },
  ];
  const built = { updateNodes, updateBeforeNodes: [], updateAfterNodes: [], nodeAttributes: [] };
  const objects = new Map<object, object>();
  const renderer = {
    contextNode: { id: 1, version: 0 },
    info: { update() {} },
    _currentRenderContext: { occlusionQueryCount: 0, stencil: false }, _currentRenderBundle: null, _currentSourceMaterial: null,
    _renderObjectDirect() { throw new Error('three drew it alone'); },
    backend: {
      get, has: () => true, draw() { log.three += 1; },
      updateBinding(b: { buffer: Float32Array }) { log.sent.push([...b.buffer]); },
      utils: { getSampleCountRenderContext: () => 1, getCurrentColorSpace: () => '', getCurrentColorFormats: () => [], getCurrentDepthStencilFormat: () => '' },
    },
    _nodes: { nodeFrame: Object.assign(frame, run), updateBefore() {}, updateForRender(o: { object: THREE.Object3D, material: never }) { frame.object = o.object; frame.material = o.material; for (const n of updateNodes) n.update(); }, updateAfter() {}, getCacheKey: () => 1 },
    _geometries: { updateForRender() {}, attributes: { has: () => true, get, disposeVersion: 0 } },
    _bindings: { updateForRender(o: { getBindings(): { bindings: { uniforms: unknown[] }[] }[] }) { void o; }, _update() {} },
    _pipelines: { updateForRender() {}, isReady: () => true },
    _textures: { updateTexture: () => 0 },
    _objects: {
      get(object: THREE.Mesh, material: THREE.Material) {
        const key = object; let o = objects.get(key) as { geometry: unknown, material: unknown } | undefined;
        if (o && o.geometry === object.geometry && o.material === material) return o;
        const uniforms = [{ offset: 0, isMatrix4Uniform: true, nodeUniform: { node: place, type: 'mat4' } }, { offset: 16, isNumberUniform: true, nodeUniform: { node: strength, type: 'float' } }];
        const groups = [{ bindings: [{ groupNode: own, isUniformBuffer: true, isUniformsGroup: true, uniforms, values: Array(20).fill(0), buffer: new Float32Array(20) }] }];
        const pipeline = {};
        get(pipeline).pipeline = { of: material }; get(groups[0]!).group = {};
        const { position } = object.geometry.attributes;
        get(position!).buffer = {}; get(object.geometry.index!).buffer = {};
        o = { object, material, geometry: object.geometry, pipeline, clippingContextCacheKey: '', onDispose() {}, attributesId: { position: 1 }, getNodeBuilderState: () => built, getBindings: () => groups, getAttributes: () => [position], getVertexBuffers: () => [position], getIndex: () => object.geometry.index, getIndirect: () => null, getDrawParameters: () => ({ vertexCount: object.geometry.index!.count, firstVertex: 0, instanceCount: (object as THREE.InstancedMesh).count ?? 1 }) } as never;
        objects.set(key, o!);
        return o;
      },
    },
  };
  get(renderer._currentRenderContext).currentPass = { setPipeline() {}, setBindGroup() { log.bound += 1; }, setIndexBuffer() {}, setVertexBuffer(_: number, __: object, from = 0) { log.laid.push(from); }, draw() {}, drawIndexed(...a: number[]) { log.drawn.push(a); } };
  get(renderer._currentRenderContext).currentSets = { pipeline: null, bindingGroups: [], index: null, attributes: [] };
  installQuickDraws(renderer as unknown as QuickRenderer);
  const scene = {}, camera = new THREE.PerspectiveCamera(), lights = {};
  const draw = (mesh: THREE.Mesh) => { frame.renderId += 1; mesh.updateMatrixWorld(); log.sent.length = log.drawn.length = log.laid.length = log.three = 0; (renderer as unknown as QuickRenderer)._renderObjectDirect(mesh as never, mesh.material as never, scene, camera, lights, null, null, null); return { three: log.three, sent: log.sent.length, drawn: log.drawn.length }; };
  return { draw, log, recordOf: (mesh: THREE.Mesh) => objects.get(mesh) as { onDispose(): void } };
}
const thing = () => new THREE.Mesh(new THREE.BoxGeometry(), Object.assign(new THREE.MeshBasicMaterial(), { strength: 1 }));

describe('a draw that was worked out once', () => {
  it('is drawn from its card, and only what moved goes to the card', () => {
    const { draw, log } = fake(), mesh = thing();
    expect(draw(mesh)).toEqual({ three: 1, sent: 0, drawn: 0 });
    draw(mesh);
    expect(draw(mesh)).toEqual({ three: 0, sent: 0, drawn: 1 });
    mesh.position.x = 5;
    expect(draw(mesh)).toEqual({ three: 0, sent: 1, drawn: 1 });
    mesh.position.x = 6;
    draw(mesh);
    expect(log.sent[0]!.slice(12, 17)).toEqual([6, 0, 0, 1, 1]);
    Object.assign(mesh.material, { strength: 0.5 });
    draw(mesh);
    expect(log.sent[0]![16]).toBe(0.5);
  });

  it('goes through three again when its shape, its material or its state is another', () => {
    const { draw } = fake(), mesh = thing();
    const settled = () => { draw(mesh); expect(draw(mesh).three).toBe(0); };
    settled();
    mesh.geometry = new THREE.BoxGeometry(2);
    expect(draw(mesh).three, 'another geometry').toBe(1);
    settled();
    (mesh.material as THREE.Material).depthWrite = false;
    expect(draw(mesh).three, 'its material writes no depth now').toBe(1);
    settled();
    (mesh.material as THREE.Material).needsUpdate = true;
    expect(draw(mesh).three, 'a new version of its material').toBe(1);
    settled();
    mesh.scale.x = -1;
    expect(draw(mesh).three, 'mirrored: its faces turn the other way').toBe(1);
    settled();
    mesh.receiveShadow = !mesh.receiveShadow;
    expect(draw(mesh).three).toBe(1);
  });

  // Each time it was worked out anew, what three calls to let its record go was wrapped round the last: none of them was ever let go.
  it('worked out anew a thousand times, leaves nothing hanging on three\'s record', () => {
    const { draw, recordOf } = fake(), mesh = thing(), again = () => { mesh.receiveShadow = !mesh.receiveShadow; expect(draw(mesh).three).toBe(1); };
    draw(mesh);
    const letGo = recordOf(mesh).onDispose;
    for (let i = 0; i < 1000; i++) again();
    expect(recordOf(mesh).onDispose).toBe(letGo);
    expect(draw(mesh).three).toBe(0);
    letGo();
    expect(draw(mesh).three, 'three let its record go').toBe(1);
  });

  // The Ghost Blades relic and the Rift's boons together made ten blades for a mesh of six: such a draw is an error to the card, which then draws nothing at all of the picture.
  it('is never asked for more copies than the mesh has places for, the first time or from its card', () => {
    const { draw, log } = fake(), { geometry, material } = thing(), mesh = new THREE.InstancedMesh(geometry, material, 6);
    mesh.count = 10;
    draw(mesh);
    expect(mesh.count, 'as three draws it').toBe(6);
    mesh.count = 10;
    draw(mesh);
    expect(log.drawn[0]![1]).toBe(6);
    mesh.count = 2;
    draw(mesh);
    expect(log.drawn[0]![1]).toBe(2);
  });

  it('draws the pieces a mesh lists, each with its own places', () => {
    const { draw, log } = fake(), mesh = Object.assign(thing(), { pieces: { count: 2, list: new Uint32Array([6, 3, 0, 0, 0, 12, 1, 6, 40, 3]) } });
    draw(mesh);
    expect(draw(mesh).three).toBe(0);
    expect(log.drawn).toEqual([[6, 3, 0, 0, 0], [12, 1, 6, 40, 3]]);
  });
  // An M1 lent out by GitHub drew every tree past a pool's 65,536th corner from the corners of others.
  it('never counts a corner from far off: the buffers are laid where a far piece starts, and back again', () => {
    const { draw, log } = fake(), mesh = Object.assign(thing(), { pieces: { count: 4, list: new Uint32Array([6, 1, 0, 9000, 0, 6, 1, 6, 70000, 1, 6, 1, 12, 71000, 2, 6, 1, 18, 100, 3]) } });
    draw(mesh);
    draw(mesh);
    const stride = 3 * 4;
    expect(log.drawn).toEqual([[6, 1, 0, 9000, 0], [6, 1, 6, 0, 1], [6, 1, 12, 1000, 2], [6, 1, 18, 0, 3]]);
    expect(log.laid.slice(-3)).toEqual([70000 * stride, 100 * stride, 0]);
  });
});
