// modelDecoder.ts — unpacks the models' meshes in a worker of its own. On the page a body with its far copy and its clips
// took up to a fifth of a second, in the middle of a frame, when its kind first came into view. The unpacker itself is
// WebAssembly and starts with its module, a third of a second on a cold machine: it comes with the first model, not with three.
type Real = typeof import('three/examples/jsm/libs/meshopt_decoder.module.js')['MeshoptDecoder'];

let loading: Promise<Real> | null = null;
const real = () => (loading ??= import('three/examples/jsm/libs/meshopt_decoder.module.js').then(({ MeshoptDecoder }) => {
  if (typeof Worker !== 'undefined') MeshoptDecoder.useWorkers(1);
  return MeshoptDecoder;
}, (error) => { loading = null; throw error; }));

/** What GLTFLoader.setMeshoptDecoder takes: it asks for `supported` and calls decodeGltfBufferAsync, whatever its type wants. */
export const MeshoptDecoder = {
  supported: true,
  decodeGltfBufferAsync: (...args: Parameters<Real['decodeGltfBufferAsync']>) => real().then(async (decoder) => {
    await decoder.ready;
    return decoder.decodeGltfBufferAsync(...args);
  }),
} as unknown as Real;
/** Has it start while the first model's file is still on its way. */
export const unpackerAhead = () => { void real().catch(() => {}); };
