// buildAhead.ts: a pass's program is built off the page before the pass is first drawn. Drawn straight away, three has the browser build it on
// the spot, and until that is done the card does nothing else: the sky's clouds alone held a phone's first picture still for half a second.
import type { StagedRenderer } from './stagedDraws.ts';

type Draw = Parameters<StagedRenderer['_renderObjectDirect']>;

/** Has the card build all that `draw` draws, and draws none of it. Once the answer comes `draw` costs no more than its picture. */
export function buildAhead(renderer: object, draw: () => void): Promise<void> {
  const r = renderer as StagedRenderer, direct = r._renderObjectDirect, made: Promise<unknown>[] = [];
  if (!direct) { draw(); return Promise.resolve(); } // a test's stand-in
  r._renderObjectDirect = function build(this: StagedRenderer, ...[object, material, scene, camera, lights, group, clipping, pass]: Draw) {
    const o = this._objects.get(object, material, scene, camera, lights, this._currentRenderContext, clipping, pass);
    o.drawRange = object.geometry.drawRange;
    o.group = group;
    this._nodes.updateBefore(o);
    this._geometries.updateForRender(o);
    this._nodes.updateForRender(o);
    this._bindings.updateForRender(o);
    this._pipelines.getForRender(o, made);
  };
  try { draw(); } finally { r._renderObjectDirect = direct; }
  return Promise.allSettled(made).then(() => {}); // what would not build says so where it is drawn
}
