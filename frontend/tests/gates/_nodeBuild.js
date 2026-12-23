// Builds a mesh's node material to shader code under node, with no GPU: three's own GLSL node builder (the program
// WebGPURenderer's WebGL 2 backend compiles) and its WGSL node builder (the WebGPU backend's). The renderer is never
// initialised: a builder needs its node library, lighting and settings, which the constructor makes, and a canvas,
// which is stubbed. `_bindings` is left undefined so the builder makes its own bind groups instead of asking the
// uninitialised renderer for shared ones.
import * as W from 'three/webgpu';

const stubCanvas = () => ({ style: {}, width: 1, height: 1, addEventListener() {}, removeEventListener() {} });

/** A WebGPURenderer that can build node materials but never draws: on its WebGL 2 backend, or on its WebGPU one. */
export function buildOnlyRenderer({ webgl, features = [] }) {
  const renderer = new W.WebGPURenderer({ forceWebGL: webgl, canvas: stubCanvas() });
  renderer._bindings = undefined;
  renderer.backend.renderer = renderer; // init() sets it; the WGSL builder asks it for the sample count of a depth read
  // The WGSL builder asks for optional device features (float32-filterable and the like); with no device, a device
  // that has none of them, which is the program the plainest WebGPU adapter would get.
  // `features` names the ones a test's adapter has.
  renderer.hasFeature = (name) => features.includes(name);
  // The one compatibility a lit build asks about is depth-texture compare, which WebGL 2 and WebGPU both have.
  renderer.hasCompatibility = () => true;
  // The game's Canvas has `shadows` on; a light's shadow (and a material's receivedShadowNode) is built only then.
  renderer.shadowMap.enabled = true;
  return renderer;
}

/**
 * Builds `mesh` (with `scene` and its lights) by `Builder` (W.GLSLNodeBuilder or W.WGSLNodeBuilder), for the screen or
 * for a pass's `target` under its `mrt`, under the scene fog `fogNode` when given. Returns the
 * programs, the builder, and every message three's error() and warn() wrote during the build: three reports a node
 * it cannot build through console.error and carries on with a fallback, so an empty list is the build's verdict.
 */
export async function buildNodeMesh(Builder, mesh, scene, camera = new W.PerspectiveCamera(), { features, target = null, mrt = null, fogNode = null } = {}) {
  const renderer = buildOnlyRenderer({ webgl: Builder === W.GLSLNodeBuilder, features });
  // A program built for a pass's own targets (`target`, a render target, and `mrt`, what each of its textures takes).
  if (target) renderer.setRenderTarget(target);
  if (mrt) renderer.setMRT(mrt);
  const logged = [];
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...a) => logged.push(['error', a.map(String).join(' ')]);
  console.warn = (...a) => logged.push(['warn', a.map(String).join(' ')]);
  try {
    const builder = new Builder(mesh, renderer);
    builder.scene = scene;
    builder.camera = camera;
    builder.material = mesh.material;
    // The renderer hands a render object the scene's fog node (NodeManager.getFogNode); a fogged material mixes it in.
    if (fogNode) builder.fogNode = fogNode;
    // The renderer hands a render object the scene's lights from its render list; here, from the scene graph.
    const lights = [];
    scene.traverse((o) => { if (o.isLight) lights.push(o); });
    builder.lightsNode = renderer.lighting.getNode(scene, camera).setLights(lights);
    await builder.build();
    return { vertex: builder.vertexShader, fragment: builder.fragmentShader, builder, logged };
  } finally {
    console.error = origError;
    console.warn = origWarn;
  }
}

/**
 * Every texture a stage of a built program samples: the Texture objects behind the sampled-texture bindings whose
 * names that stage's code uses. Read from the code, because the GLSL builder leaves a binding's stage visibility unset.
 */
export function boundTextures(built, stage) {
  const code = stage === 'vertex' ? built.vertex : built.fragment;
  return built.builder.getBindings()
    .flatMap((group) => group.bindings)
    .filter((b) => b.isSampledTexture && b.texture && new RegExp(`\\b${b.name}\\b`).test(code))
    .map((b) => b.texture);
}

/**
 * The value the built program's material reference to `property` holds when three draws `material` with that program.
 * three shares one program among materials whose cache keys match, and before each draw its NodeFrame points every
 * reference at the drawn material and updates it (updateReference, then update), as here. Undefined when the program
 * has no such reference.
 */
export function referenceValue(built, property, material) {
  const ref = built.builder.updateNodes.find((n) => n.isMaterialReferenceNode && n.property === property);
  if (!ref) return undefined;
  ref.updateReference({ material, object: null });
  ref.update();
  return ref.node.value;
}
