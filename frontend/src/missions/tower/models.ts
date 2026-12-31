// models.ts — the tower's models, built a piece at a time while the player walks up to it, the big ones from shapes a worker
// has made, so that no one frame stops for them.
import type { BufferGeometry, Group, Material, Mesh, SkinnedMesh } from 'three';
import { buildInside } from './inside.ts';
import { buildOutside } from './outside.ts';
import { buildBars, buildChest, buildDoor, buildGate, buildGlasses, buildPlate, buildRails, buildRing, buildStone, buildThorns } from './parts.ts';
import { buildTortoise } from './tortoise.ts';
import { CLAY, type ClayName } from './makers.ts';
import type { Clay, Lumps } from './clay.ts';
import { helper, type Helper } from '../../utils/helpers.ts';
import { FRONT, GATE, GLASSES, HATCHES } from './plan.ts';
import { giveBack, looks } from './surfaces.ts';
import * as roomLight from './roomLight.ts';
import * as outsideLook from './outsideLook.ts';

Object.assign(looks, roomLight, outsideLook);

const across = ([a, b]: readonly [number, number]) => b - a;
const bars = (h: 'library' | 'works') => () => buildBars({ width: across(HATCHES[h].x), depth: across(HATCHES[h].z) });
/** In the order they are met: the tower from afar, the rooms, then what moves in them. */
const MAKERS = {
  outside: buildOutside,
  up: (made?: Record<string, Clay>) => buildInside('up', made),
  down: (): Group => buildInside('down', undefined, built.up),
  great: (made?: Parameters<typeof buildGlasses>[2]) => buildGlasses(1, true, made)[0],
  glasses: (made?: Parameters<typeof buildGlasses>[2]) => buildGlasses(GLASSES.length, false, made),
  plate: buildPlate, thorns: buildThorns, library: bars('library'), works: bars('works'),
  stone: buildStone, rails: buildRails,
  gate: () => buildGate({ width: GATE.width, height: GATE.height }),
  door: () => buildDoor({ width: across(FRONT.x), height: across(FRONT.n) }),
  chest: buildChest, ring: buildRing, tortoise: buildTortoise,
};
type Makers = typeof MAKERS;
export type Models = { [K in keyof Makers]?: ReturnType<Makers[K]> };
const NAMES = Object.keys(MAKERS) as (keyof Makers)[];

/** The big ones, whose shapes a worker makes: which part each is for. */
const BIG = { outside: 'outside', up: 'inside', great: 'great', glasses: 'glass', thorns: 'thorns', stone: 'stone', chest: 'chest', tortoise: 'tortoise' } as const satisfies { [K in keyof Makers]?: ClayName };

const built: Models = {}, fired: Partial<Record<ClayName, Lumps>> = {};
/** Some of the rooms are built, or asked for. */
let begun = false;
let pieces = 0, kiln: Helper | null = null, cold = typeof Worker === 'undefined';
/** What the worker is making now. */
const asked = new Set<ClayName>();
/** The shapes of a big one, handed over to be built; null while they are being made. */
function clayFor(name: ClayName): Lumps | null {
  const made = fired[name];
  if (made) { delete fired[name]; return made; }
  if (cold) return CLAY[name]() as Lumps;
  if (!asked.has(name)) {
    asked.add(name);
    if (!kiln) {
      kiln = helper('clay');
      kiln.onmessage = ({ data }: MessageEvent<{ name: ClayName; lumps: Lumps }>) => {
        fired[data.name] = data.lumps;
        asked.delete(data.name);
        if (!asked.size) coolDown();
      };
      // With no worker to be had, the page makes them.
      kiln.onerror = () => { cold = true; coolDown(); };
    }
    kiln.postMessage(name);
  }
  return null;
}
function coolDown() { kiln?.terminate(); kiln = null; asked.clear(); }
export const models = (): Models => built;
/** How many have been built so far, those given back too: a scene that has stood fewer has some to stand. */
export const builtSoFar = () => pieces;
/** Build the next piece there is not yet, up to `last` in the order above. False when there is none, or it is still in the
 *  worker's hands. */
export function buildNext(last: keyof Makers = 'tortoise'): boolean {
  for (const name of NAMES.slice(0, NAMES.indexOf(last) + 1)) {
    if (built[name]) continue;
    begun ||= name !== 'outside';
    const big = name in BIG ? clayFor(BIG[name as keyof typeof BIG]) : undefined;
    if (big === null || (name === 'down' && !built.up)) continue;
    (built as Record<string, unknown>)[name] = (MAKERS[name] as (clay?: Lumps) => unknown)(big);
    pieces++;
    return true;
  }
  return false;
}
/** Every part's own group, for the scene to stand in its place. */
export const groupOf = (part: { group: Group } | Group): Group => ('group' in part ? part.group : part);

/** Give the rooms and all that is in them back: 18 MB of shapes in the page and as much on the card, and their pictures. The outside is
 *  seen from everywhere and stays; `buildNext` makes the rest again on the next way there. */
export function letGo() {
  if (!begun || asked.size) return; // what the worker has in hand goes too, once it is here
  begun = false;
  const { outside, ...rooms } = built;
  const kept = new Set<Material>(), gone = new Set<Material>();
  const each = (g: Group, visit: (m: SkinnedMesh<BufferGeometry, Material>) => void) => g.traverse((o) => { if ((o as Mesh).isMesh) visit(o as never); });
  if (outside) each(outside, (m) => { kept.add(m.material); });
  for (const part of Object.values(rooms).flat()) for (const root of 'shade' in part ? [part.group, part.shade] : [groupOf(part)]) {
    root.removeFromParent();
    each(root as Group, (m) => { m.geometry.dispose(); gone.add(m.material); m.skeleton?.dispose(); m.dispose(); });
  }
  giveBack(kept, gone);
  for (const name of NAMES) if (name !== 'outside') delete built[name];
  for (const name of Object.keys(fired) as ClayName[]) delete fired[name];
}
