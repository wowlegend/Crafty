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
import type { Material, Object3D } from 'three';
import { barsFirst, buildsWhile } from '../utils/turns.ts';
import { ShaderSteps, type Nodes } from './shaderSteps.ts';

/** Milliseconds of a frame that may go to building what it has never drawn. One step of one object's is taken whatever it costs. */
export const BUILD_MS = 4;
/** And how many more to what needs no program written: another piece of the land wants its shape on the card and no more. Behind a shader being written it stood out for
 *  as long as that took, and whoever turned round met a village over a black hole. */
const READY_MS = 4;
/** And how long one shader may take of a frame nobody sees: each rest walks the whole world once more, and Start is pressed meanwhile. */
const UNSEEN_MS = 40;
/** Things a frame nobody sees draws into a single point. */
const TRIES = 3;
/** Programs the browser may be compiling at once, once there is a picture. Each keeps a core busy: handed all sixty of a first visit together, a
 *  phone had none left for the frames. A thing whose program is there already waits for none of them. */
export const COMPILING = 2;

/** three's renderer, as far as this reaches into it. */
export interface StagedRenderer {
  _renderObjectDirect(...draw: Draw): void;
  _currentRenderContext: object;
  readonly backend?: { get(context: object): { currentPass?: { setScissorRect?(x: number, y: number, w: number, h: number): void } } };
  _currentRenderBundle: object | null;
  _currentSourceMaterial: object | null;
  _objects: { get(object: object, material: object, scene: object, camera: object, lights: object, context: object, clipping: object, pass?: string): RenderObject };
  _nodes: Nodes<RenderObject> & { updateBefore(o: RenderObject): void; updateForRender(o: RenderObject): void };
  _geometries: { updateForRender(o: RenderObject): void; deleteNodeAttributes(o: Pick<RenderObject, 'geometry' | 'getAttributes'>): void };
  _bindings: { updateForRender(o: RenderObject): void; deleteForRender(o: RenderObject): void; has(o: RenderObject): boolean };
  _pipelines: {
    programs: { vertex: Map<string, object>; fragment: Map<string, object> }; caches: Map<string, object>; _getRenderCacheKey(o: RenderObject, vertex: object, fragment: object): string;
    get(o: RenderObject): { pipeline?: object }; getForRender(o: RenderObject, promises: Promise<unknown>[]): void;
  };
}
interface RenderObject { initialCacheKey: unknown; material?: unknown; drawRange?: object; group?: object | null; geometry: object; object: object; getAttributes(): object[];
  _nodeBuilderState: { nodeAttributes: { node?: { attribute?: object | null; getObjectAttribute(of: object): object } | null }[] } | null }
type Draw = [object: { geometry: { drawRange: object }; castsOnly?: boolean }, material: object, scene: object, camera: object, lights: object, group: object | null, clipping: object, pass?: string];

/** A material that stands in for `material` until the card has built that one's own program, which it is asked for once nothing else waits: it must look the same
 *  and wear the same shape. For one that does more than the first minute needs, beside another that is there already. */
export function meanwhile<M extends Material>(material: M, stand: Material): M {
  stands.set(material, stand);
  material.name = `later ${material.name}`; // the list of programs asked for ahead goes by the name (scripts/assets/first-programs.mjs)
  return material;
}
const stands = new WeakMap<object, Material>();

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
  /** What the last frame met and has not built yet, or whose program is still compiling. */
  waiting(): ReadonlySet<object>;
}

/** The renderers that stage already, the scenes they hold back, and how to let one draw a whole frame. */
const staging = new WeakMap<StagedRenderer, { stage: Stage; staged: WeakSet<object>; whole: () => void; over: () => void }>();

/** Stages `renderer` again after its own drawing was put back. Its next frame is whole: nothing is on the card yet. */
export function restage(renderer: StagedRenderer) {
  const already = staging.get(renderer);
  already?.over();
  already?.whole();
}

let drawing: Stage | null = null;
/** Whether any of `of`, or of what hangs under it, was met by the last frame and is not in the picture yet. */
export function stillToCome(of: Object3D | null) {
  const line = drawing?.waiting();
  let any = false;
  if (line?.size) of?.traverseVisible((o) => { any ||= line.has(o); });
  return any;
}

const NONE: Passes = new Set();

/** Whether the card has the program of `o`, or is at it for another of its kind. three keeps a kind by its looks, so the answer needs no shader written. */
function hasProgram({ _nodes, _pipelines: made }: StagedRenderer, o: RenderObject) {
  const kind = _nodes.nodeBuilderCache.get(o.initialCacheKey) as { vertexShader: string; fragmentShader: string } | undefined, vertex = kind && made.programs.vertex.get(kind.vertexShader), fragment = kind && made.programs.fragment.get(kind.fragmentShader);
  return !!vertex && !!fragment && made.caches.has(made._getRenderCacheKey(o, vertex, fragment));
}

/**
 * Holds back new objects of `scenes` from now on. Tell the answer what each frame is: a post chain that takes another's place
 * draws into targets of its own, where nothing was drawn yet, so its first frame is whole: held back, the world would go out.
 */
export function stageDraws(renderer: StagedRenderer, scenes: object[], now = () => performance.now()): Stage {
  const already = staging.get(renderer);
  if (already) { for (const scene of scenes) already.staged.add(scene); already.whole(); return already.stage; }
  let direct = renderer._renderObjectDirect;
  const staged = new WeakSet(scenes);
  // By where it draws (the world's target, each shadow map): what was drawn there, and what had no program yet when `asked` stood so.
  // And of what draws by a stand-in: whether the program of its own material is asked for, or there.
  interface Place { drawn: WeakSet<object>; lacked: WeakMap<object, number>; own: WeakMap<object, 'asked' | 'there'>; tried: WeakSet<object> }
  const places = new WeakMap<object, Place>();
  const placeOf = (context: object) => { let here = places.get(context); if (!here) places.set(context, here = { drawn: new WeakSet(), lacked: new WeakMap(), own: new WeakMap(), tried: new WeakSet() }); return here; };
  const missed = new Set<object>(); // stands until the next frame draws: between two frames is when it is asked for
  let compiling = new Map<object, Set<object>>(), asked = 0; // each program with all that waits for it, and how many were ever asked for
  let shaders = new ShaderSteps<RenderObject>();
  let left = Infinity, ready = Infinity, tries = 0, warming = false, told = false, passes = NONE, only: ((object: object) => boolean) | undefined;
  /** Has the card build what `draw` needs, and says who waits for it: nobody where it is there already. */
  function build(of: StagedRenderer, o: RenderObject, [object, , , , , group]: Draw, there?: () => void) {
    const made: Promise<unknown>[] = [];
    o.drawRange = object.geometry.drawRange;
    o.group = group;
    of._nodes.updateBefore(o);
    of._geometries.updateForRender(o);
    of._nodes.updateForRender(o);
    of._bindings.updateForRender(o);
    // With a list to put its promise in, three compiles off the page, and skips the draw until that is done.
    of._pipelines.getForRender(o, made);
    const program = of._pipelines.get(o).pipeline!, card = compiling, done = () => { card.delete(program); };
    for (const one of made) { asked++; card.set(program, new Set()); one.then(done, done); }
    if (there) void Promise.all(made).then(there, () => {});
    return card.get(program);
  }
  /** Draws one that nobody sees yet into a single point, once its program is there. The first time a card draws a thing it fetches its shape, its pictures and
   *  its program: all of the world at once stopped a rented Mac for a second at the first picture. */
  function rehearse(of: StagedRenderer, here: Place, what: object, draw: Draw) {
    const o = of._objects.get(draw[0], draw[1], draw[2], draw[3], draw[4], of._currentRenderContext, draw[6], draw[7]), { pipeline } = of._pipelines.get(o), pass = of.backend?.get(of._currentRenderContext).currentPass;
    if (!pipeline || compiling.has(pipeline) || !pass?.setScissorRect) return;
    here.tried.add(what);
    tries--;
    pass.setScissorRect(0, 0, 1, 1);
    direct.apply(of, draw);
  }
  function drawOrStage(this: StagedRenderer, ...draw: Draw) {
    // There for its shadow alone: in the world's own picture it has no place, and nothing is built for it there or waited for (quickDraws.ts).
    if (draw[0].castsOnly && this._currentSourceMaterial === null) return;
    const stand = stands.get(draw[1]);
    if (stand && staged.has(draw[2])) {
      const { own, drawn } = placeOf(this._currentRenderContext);
      if (own.get(draw[0]) !== 'there') {
        if (!own.has(draw[0]) && drawn.has(draw[0]) && !warming && left > 0 && left !== Infinity && compiling.size === 0 && missed.size === 0) {
          const from = now(), o = this._objects.get(draw[0], draw[1], draw[2], draw[3], draw[4], this._currentRenderContext, draw[6], draw[7]);
          if (shaders.write(this._nodes, o, () => now() - from > left)) {
            own.set(draw[0], 'asked');
            build(this, o, draw, () => { own.set(draw[0], 'there'); });
          }
          left -= now() - from;
        }
        draw[1] = stand;
      }
    }
    const [object, material, scene, camera, lights, , clipping, pass] = draw;
    // One quad draws every full-screen pass in turn: what tells them apart is the material.
    const mine = staged.has(scene), quad = !mine && passes.has(material), must = quad && warming;
    if ((mine || quad) && this._currentRenderBundle === null) {
      if (told) { missed.clear(); told = false; }
      const what = quad ? material : object;
      const here = placeOf(this._currentRenderContext), known = here.drawn.has(what);
      // Out of sight, what was built is looked at again: a step of the tier behind the title brings other lights to all of it.
      if (!known || warming) {
        if (warming && mine && !known && only && !only(object)) return;
        const full = !known && !must && left !== Infinity && !only && (compiling.size >= COMPILING || (!warming && barsFirst())); // then only what needs no program goes on
        const spent = !known && !must && left <= 0;
        if (spent && (warming || ready <= 0)) { missed.add(what); return; }
        if ((spent || full) && here.lacked.get(what) === asked) { missed.add(what); return; }
        const from = now(), o = this._objects.get(object, material, scene, camera, lights, this._currentRenderContext, clipping, pass);
        const over = () => now() - from > (warming ? UNSEEN_MS : left);
        const news = left !== Infinity && !this._pipelines.get(o).pipeline, there = news && !warming && ready > 0 && hasProgram(this, o);
        if (there) {
          build(this, o, draw)?.add(what);
          ready -= now() - from;
        }
        else if (news && spent) { here.lacked.set(what, asked); missed.add(what); ready -= now() - from; return; }
        else if (news && full && !hasProgram(this, o)) {
          // Meanwhile its shader can be written: then the browser has it the moment it is free.
          if (warming || shaders.write(this._nodes, o, over)) here.lacked.set(what, asked);
          missed.add(what); left -= now() - from; return;
        }
        else if (news) {
          // The frame that writes the last of a shader has often had enough by then: what the card needs with it is the next one's.
          if (!must && (left <= 0 || (!this._nodes.get(o).nodeBuilderState && (!shaders.write(this._nodes, o, over) || over())))) { missed.add(what); left -= now() - from; return; }
          build(this, o, draw)?.add(what);
          left -= now() - from;
        }
        else if (warming) this._nodes.updateBefore(o); // the passes it reads, and the lights' shadow maps
        here.drawn.add(what);
      }
      if (warming) {
        if (tries > 0 && !here.tried.has(what)) rehearse(this, here, what, draw);
        return;
      }
    }
    direct.apply(this, draw);
  }
  /** Also after a lost card, and what that was compiling holds no place on the next. */
  const over = () => {
    direct = renderer._renderObjectDirect; renderer._renderObjectDirect = drawOrStage; compiling = new Map(); shaders = new ShaderSteps();
    // three counts whoever uses the buffers that all drawn things share, the camera's numbers among them, when it first draws them, and counts them off as
    // they go. What went while it still stood in line was never counted: counted off all the same, enough of them took those buffers from the rest.
    const { _bindings, _geometries } = renderer, forget = _bindings.deleteForRender, free = _geometries.deleteNodeAttributes;
    _bindings.deleteForRender = (o) => { if (_bindings.has(o)) forget.call(_bindings, o); };
    // Nor has it anything of its shape on the card. Asked for that, three wrote its shader there and then, between two pictures, for a target of one colour,
    // and kept it for all of its kind: a tuft of grass let go while it stood in line took the meadow with it, whose four targets that shader can't draw into.
    // And what a shape no longer has when it goes was taken off it first, because others draw with it too (armour.ts, heroBody.tsx): three took it for its shader's own and freed
    // that as well. The arms the hero sees were drawn from it, and for one thing gone the card drops the pass: whoever had changed their armour saw no world through their own eyes.
    _geometries.deleteNodeAttributes = (o) => {
      const its = (o as RenderObject)._nodeBuilderState?.nodeAttributes.flatMap(({ node }) => (node?.attribute ? [node.getObjectAttribute((o as RenderObject).object)] : []));
      if (its?.length) free.call(_geometries, { geometry: o.geometry, getAttributes: () => its });
    };
  };
  over();
  const begin = (ms: number, quads: Passes, unseen = false, first?: typeof only) => { only = first; left = ms; ready = ms === Infinity ? ms : READY_MS; tries = TRIES; warming = unseen; passes = quads; told = true; };
  const stage: Stage = {
    play: (late = NONE) => begin(BUILD_MS, late),
    warm: (ms, quads, first) => { begin(ms, quads, true, first); missed.clear(); }, // asked for right after, though the frame drew nothing at all
    waiting: () => new Set([...missed, ...[...compiling.values()].flatMap((all) => [...all])]),
  };
  buildsWhile(() => missed.size > 0 || compiling.size > 0);
  drawing = stage;
  staging.set(renderer, { stage, staged, whole: () => begin(Infinity, NONE), over });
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
