// stagedDraws.ts — something seen for the first time in play joins the picture a few frames late instead of stopping it.
// Inside the first draw of an object three writes its shader, has the browser compile it and builds its pipeline: 40 to 90
// milliseconds for a new kind of material, and a landmark or a mission's site brings several. Here a frame builds what fits
// its budget, the rest stays out of this frame, and a pipeline compiles off the page. What has been drawn once is never held
// back, so nothing that stands on the screen blinks.

/** Milliseconds of a frame that may go to building what it has never drawn. One object is built whatever it costs. */
export const BUILD_MS = 4;

/** three's renderer, as far as this reaches into it. */
export interface StagedRenderer {
  _renderObjectDirect(...draw: Draw): void;
  _currentRenderContext: object;
  _currentRenderBundle: object | null;
  _objects: { get(object: object, material: object, scene: object, camera: object, lights: object, context: object, clipping: object, pass?: string): RenderObject };
  _nodes: { updateBefore(o: RenderObject): void; updateForRender(o: RenderObject): void };
  _geometries: { updateForRender(o: RenderObject): void };
  _bindings: { updateForRender(o: RenderObject): void };
  _pipelines: { get(o: RenderObject): { pipeline?: object }; getForRender(o: RenderObject, promises: Promise<unknown>[]): void };
}
interface RenderObject { drawRange?: object; group?: object | null }
type Draw = [object: { geometry: { drawRange: object } }, material: object, scene: object, camera: object, lights: object, group: object | null, clipping: object, pass?: string];

/** The renderers that stage already, and how to let one draw a whole frame. */
const staging = new WeakMap<StagedRenderer, { next: () => void; whole: () => void; over: () => void }>();

/** Stages `renderer` again after its own drawing was put back. Its next frame is whole: nothing is on the card yet. */
export function restage(renderer: StagedRenderer) {
  const already = staging.get(renderer);
  already?.over();
  already?.whole();
}

/**
 * Holds back new objects of `scenes` from now on. Call the result once before each frame of play; a frame it was not called
 * for (a warm-up behind the title, a first frame) builds everything it meets. A post chain that takes another's place draws
 * into targets of its own, where nothing was drawn yet, so its first frame is whole too: held back, the world would go out.
 */
export function stageDraws(renderer: StagedRenderer, scenes: object[], now = () => performance.now()): () => void {
  const already = staging.get(renderer);
  if (already) { already.whole(); return already.next; }
  let direct = renderer._renderObjectDirect;
  const staged = new WeakSet(scenes);
  const drawn = new WeakMap<object, WeakSet<object>>(); // by where it draws: the world's target, each shadow map
  let left = Infinity;
  function drawOrStage(this: StagedRenderer, ...draw: Draw) {
    const [object, material, scene, camera, lights, group, clipping, pass] = draw;
    if (staged.has(scene) && this._currentRenderBundle === null) {
      let here = drawn.get(this._currentRenderContext);
      if (!here) drawn.set(this._currentRenderContext, here = new WeakSet());
      if (!here.has(object)) {
        if (left <= 0) return;
        const o = this._objects.get(object, material, scene, camera, lights, this._currentRenderContext, clipping, pass);
        if (left !== Infinity && !this._pipelines.get(o).pipeline) {
          const from = now();
          o.drawRange = object.geometry.drawRange;
          o.group = group;
          this._nodes.updateBefore(o);
          this._geometries.updateForRender(o);
          this._nodes.updateForRender(o);
          this._bindings.updateForRender(o);
          // With a list to put its promise in, three compiles off the page, and skips the draw until that is done.
          this._pipelines.getForRender(o, []);
          left -= now() - from;
        }
        here.add(object);
      }
    }
    direct.apply(this, draw);
  }
  const over = () => { direct = renderer._renderObjectDirect; renderer._renderObjectDirect = drawOrStage; };
  over();
  const next = () => { left = BUILD_MS; };
  staging.set(renderer, { next, whole: () => { left = Infinity; }, over });
  return next;
}
