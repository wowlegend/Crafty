// stagedDraws.ts — something seen for the first time in play joins the picture a few frames late instead of stopping it.
// Inside the first draw of an object three writes its shader, has the browser compile it and builds its pipeline: 40 to 90
// milliseconds for a new kind of material, and a landmark or a mission's site brings several. Here a frame builds what fits
// its budget, the rest stays out of this frame, and a pipeline compiles off the page. What has been drawn once is never held
// back, so nothing that stands on the screen blinks.
//
// Before there is a picture to join (the title covers the canvas, or Start was pressed early and its painting still stands) a
// frame is a warm one: it builds what it meets the same way, the post chain's own passes too, and draws nothing. Built
// inside the first frame of play, as three does by itself, a rented Mac stood still for four seconds after Start: the browser
// compiled every pipeline one after the other while the page waited to hand over its textures.

/** Milliseconds of a frame that may go to building what it has never drawn. One object is built whatever it costs. */
export const BUILD_MS = 4;
/** Things whose programs the browser may be compiling at once, once there is a picture. Each keeps a core busy: handed all sixty of a first visit
 *  together, a phone had none left for the frames. */
export const COMPILING = 2;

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

/** Which materials are full-screen passes'. */
export interface Passes { has(material: object): boolean }
/** How a renderer draws from its next frame on. */
export interface Stage {
  /** A frame of play: `BUILD_MS` goes to what is new. Until this is first called a frame builds everything it meets. `late`'s full-screen
   *  passes wait like the rest: whoever reads one asks `waiting` first. */
  play(late?: Passes): void;
  /** A frame nobody sees: it builds for `ms`, `quads`' full-screen passes too, and draws nothing of either. With `first` it leaves whatever that
   *  says no to alone, and does not count it as waited for. */
  warm(ms: number, quads: Passes, first?: (object: object) => boolean): void; // the passes whatever they cost: one that waits hides what it reads
  /** What the last frame met and has not built yet, or is still compiling. */
  waiting(): ReadonlySet<object>;
}

/** The renderers that stage already, and how to let one draw a whole frame. */
const staging = new WeakMap<StagedRenderer, { stage: Stage; whole: () => void; over: () => void }>();

/** Stages `renderer` again after its own drawing was put back. Its next frame is whole: nothing is on the card yet. */
export function restage(renderer: StagedRenderer) {
  const already = staging.get(renderer);
  already?.over();
  already?.whole();
}

const NONE: Passes = new Set();

/**
 * Holds back new objects of `scenes` from now on. Tell the answer what each frame is: a post chain that takes another's place
 * draws into targets of its own, where nothing was drawn yet, so its first frame is whole: held back, the world would go out.
 */
export function stageDraws(renderer: StagedRenderer, scenes: object[], now = () => performance.now()): Stage {
  const already = staging.get(renderer);
  if (already) { already.whole(); return already.stage; }
  let direct = renderer._renderObjectDirect;
  const staged = new WeakSet(scenes);
  const drawn = new WeakMap<object, WeakSet<object>>(); // by where it draws: the world's target, each shadow map
  const missed = new Set<object>(), compiling = new Map<object, number>();
  let left = Infinity, warming = false, passes = NONE, only: ((object: object) => boolean) | undefined;
  const compiled = (what: object) => { const n = compiling.get(what)! - 1; if (n > 0) compiling.set(what, n); else compiling.delete(what); };
  function drawOrStage(this: StagedRenderer, ...draw: Draw) {
    const [object, material, scene, camera, lights, group, clipping, pass] = draw;
    // One quad draws every full-screen pass in turn: what tells them apart is the material.
    const mine = staged.has(scene), quad = !mine && passes.has(material), must = quad && warming;
    if ((mine || quad) && this._currentRenderBundle === null) {
      const what = quad ? material : object;
      let here = drawn.get(this._currentRenderContext);
      if (!here) drawn.set(this._currentRenderContext, here = new WeakSet());
      const known = here.has(what);
      // Out of sight, what was built is looked at again: a step of the tier behind the title brings other lights to all of it.
      if (!known || warming) {
        if (warming && mine && !known && only && !only(object)) return;
        if (!known && !must && (left <= 0 || (left !== Infinity && !only && compiling.size >= COMPILING))) { missed.add(what); return; }
        const o = this._objects.get(object, material, scene, camera, lights, this._currentRenderContext, clipping, pass);
        if (left !== Infinity && !this._pipelines.get(o).pipeline) {
          if (left <= 0 && !must) { missed.add(what); return; }
          const from = now(), made: Promise<unknown>[] = [];
          o.drawRange = object.geometry.drawRange;
          o.group = group;
          this._nodes.updateBefore(o);
          this._geometries.updateForRender(o);
          this._nodes.updateForRender(o);
          this._bindings.updateForRender(o);
          // With a list to put its promise in, three compiles off the page, and skips the draw until that is done.
          this._pipelines.getForRender(o, made);
          for (const one of made) { compiling.set(what, (compiling.get(what) ?? 0) + 1); one.then(() => compiled(what), () => compiled(what)); }
          left -= now() - from;
        }
        else if (warming) this._nodes.updateBefore(o); // the passes it reads, and the lights' shadow maps
        here.add(what);
      }
      if (warming) return;
    }
    direct.apply(this, draw);
  }
  const over = () => { direct = renderer._renderObjectDirect; renderer._renderObjectDirect = drawOrStage; };
  over();
  const begin = (ms: number, quads: Passes, unseen = false, first?: typeof only) => { only = first; left = ms; warming = unseen; passes = quads; missed.clear(); };
  const stage: Stage = {
    play: (late = NONE) => begin(BUILD_MS, late),
    warm: (ms, quads, first) => begin(ms, quads, true, first),
    waiting: () => new Set([...missed, ...compiling.keys()]),
  };
  staging.set(renderer, { stage, whole: () => begin(Infinity, NONE), over });
  return stage;
}

/**
 * True once all that `waiting` said when it was first asked is built. What arrived meanwhile may still wait: things come in for
 * as long as a player looks around.
 */
export function untilBuilt(waiting: () => ReadonlySet<object>) {
  let wanted: Set<object> | null = null;
  return () => {
    const now = waiting();
    wanted ??= new Set(now);
    for (const one of wanted) if (!now.has(one)) wanted.delete(one);
    return wanted.size === 0;
  };
}
