// country.ts — the open country as one thing that can be left out of the picture: its land far off, its sky and sea, its grass,
// woods and landmarks. In a room without a view all of it was still drawn, behind the walls, and it is most of a frame.
import type { Object3D, Scene } from 'three';
import { seesNoWayOut } from '../world/caves/eyeLight.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';

/** What it is made of, by the names the game gives its parts. The land near by stays: rooms are dug in it. */
const PARTS = /^(sky|sun|sward|cover|cover-shadows|forest|water|water-underside|depths|ship|lookout-kite|village-\d+|(grass|far|landmark)-.*)$/;
const LOOK_AGAIN = 90;
const kept = new Map<Object3D, number>();
let left = false, frames = 0;

function leave(root: Object3D) {
  root.traverse((o) => { if (!kept.has(o)) { kept.set(o, o.layers.mask); o.layers.mask = 0; } });
}
function look(root: Object3D, inside: Object3D | null) {
  if (root === inside) return;
  if (PARTS.test(root.name)) leave(root); else for (const c of root.children) look(c, inside);
}
/** Every frame: whether the country is left out. What is on no layer is not drawn, whoever else shows and hides it by `visible`. `inside` is never looked into. */
export function leaveCountryOut(scene: Scene, out: boolean, inside: Object3D | null = null) {
  if (out) {
    if (!left || ++frames >= LOOK_AGAIN) { frames = 0; look(scene, inside); } // parts of it come while nobody can see them
  } else if (left) {
    for (const [o, mask] of kept) o.layers.mask = mask;
    kept.clear();
    markShadowWorldChanged(); // its shadows were left out too
  }
  left = out;
}
/** Whether no sky is seen from here, nor what the sun does under it: in a room without a view, or deep in a cave. */
export const noSky = () => left || seesNoWayOut();
