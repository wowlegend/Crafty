// stagedDraws.ts — something seen for the first time in play joins the picture a few frames late instead of stopping it.
// Inside the first draw of an object three writes its shader, has the browser compile it and builds its pipeline: 40 to 90
// milliseconds for a new kind of material, and a landmark or a mission's site brings several. Here a frame builds what fits
// its budget, the rest stays out of this frame, and a pipeline compiles off the page. What has been drawn once is never held
// back, so nothing that stands on the screen blinks.
//
// The world's first frame is staged too. It shows the ground, the water and the sky, whatever they cost, and what stands on
// them follows, nearest first: built in one go, the game answered nothing for a second after the ground was there.

/** Milliseconds of a frame that may go to building what it has never drawn. One object is built whatever it costs. */
export const BUILD_MS = 4;
/** The same while the world's first pieces are still coming in. */
export const OPENING_MS = 12;
/** A slow machine gives a part of its long frames instead, or its world would take minutes to stand. */
const SHARE = 0.25, SHARE_MAX_MS = 250;

/** What the first frame shows, by the mesh's name. */
export const BACKDROP: ReadonlySet<string> = new Set(['land', 'far-field', 'far-horizon', 'water', 'sky']);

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
type Draw = [object: { name: string, geometry: { drawRange: object } }, material: object, scene: object, camera: { isOrthographicCamera?: boolean }, lights: object, group: object | null, clipping: object, pass?: string];

/** The renderers that stage already: the post chain is built again for a new sun, on the same renderer. */
const staging = new WeakMap<StagedRenderer, () => void>();

/**
 * Holds back new objects of `scenes` from now on. Call the result once before each frame.
 */
export function stageDraws(renderer: StagedRenderer, scenes: object[], now = () => performance.now()): () => void {
  const already = staging.get(renderer);
  if (already) return already;
  const direct = renderer._renderObjectDirect;
  const staged = new WeakSet(scenes);
  const drawn = new WeakMap<object, WeakSet<object>>(); // by where it draws: the world's target, each shadow map
  let left = 0, last = -Infinity;
  let opening = false; // from the first sight of the ground until a frame leaves nothing out
  let held = false, unseen = false; // this frame left something out; something the player looks at
  let shadowsWait = false, landStands = false;
  renderer._renderObjectDirect = function drawOrStage(...draw) {
    const [object, material, scene, camera, lights, group, clipping, pass] = draw;
    if (staged.has(scene) && this._currentRenderBundle === null) {
      let here = drawn.get(this._currentRenderContext);
      if (!here) drawn.set(this._currentRenderContext, here = new WeakSet());
      if (!here.has(object)) {
        // The shadow maps are drawn before the world: what is still missing from the world is built first.
        const shadow = camera.isOrthographicCamera === true;
        const backdrop = !shadow && BACKDROP.has(object.name);
        if (shadow ? left <= 0 || shadowsWait || (object.name === 'land' && !landStands) : left <= 0 && !backdrop) {
          held = true;
          if (!shadow) unseen = true;
          return;
        }
        if (backdrop && object.name === 'land') landStands = opening = held = true;
        const o = this._objects.get(object, material, scene, camera, lights, this._currentRenderContext, clipping, pass);
        if (!backdrop && !this._pipelines.get(o).pipeline) {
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
  };
  const next = () => {
    const at = now();
    if (!held) opening = false;
    shadowsWait = unseen;
    left = Math.max(opening ? OPENING_MS : BUILD_MS, last === -Infinity ? 0 : Math.min((at - last) * SHARE, SHARE_MAX_MS));
    last = at;
    held = unseen = false;
  };
  staging.set(renderer, next);
  return next;
}
