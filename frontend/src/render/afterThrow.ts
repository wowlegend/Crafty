// afterThrow.ts: a draw that throws leaves three in the middle of its frame, and it never got out. Every pass sets the renderer up for itself and puts it back when it is done:
// thrown out of, it left it drawing into one of its own targets, and the screen was black from then on. And how deep three stands in renders within renders is counted up on
// the way in and down on the way out: one step deeper is another place to it, where nothing was ever drawn, and the world stayed out of the picture for as long as something threw
// with every frame. A shadow map thrown out of left the whole scene painted as shadows are, black. So whoever has a frame drawn puts three back as it stood before.
import { RendererUtils, type Renderer, type RenderPipeline, type Scene } from 'three/webgpu';

const INSIDE = ['_callDepth', '_currentRenderContext', '_currentRenderBundle', '_currentRenderObjectFunction', '_handleObjectFunction'] as const;
type Inside = Record<(typeof INSIDE)[number], unknown>;
type State = ReturnType<typeof RendererUtils.saveRendererState>;
let state: State | undefined, sceneState: ReturnType<typeof RendererUtils.saveSceneState> | undefined;

/** Has `pipeline` draw a frame of `scene`. Where that throws, its renderer stands again as it did, and the next frame is drawn as if nothing had been. */
export function drawWhole(pipeline: Pick<RenderPipeline, 'render'>, scene: Scene) {
  const { renderer } = pipeline as unknown as { renderer: Renderer }, three = renderer as unknown as Inside, was = INSIDE.map((k) => three[k]), xr = renderer.xr.enabled;
  const before = state = RendererUtils.saveRendererState(renderer, state), looks = sceneState = RendererUtils.saveSceneState(scene, sceneState), lights = (renderer.lighting as unknown as { _cache?: unknown[] })._cache, lit = lights?.length ?? 0;
  let whole = false;
  try { pipeline.render(); whole = true; } finally {
    if (!whole) {
      INSIDE.forEach((k, i) => { three[k] = was[i]; });
      RendererUtils.restoreRendererState(renderer, before);
      RendererUtils.restoreSceneState(scene, looks);
      if (lights) lights.length = lit;
      renderer.xr.enabled = xr;
    }
  }
}
