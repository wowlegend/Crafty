// Lair.ts — the place where the Shadow Dragon waits, as it is seen from near enough to walk into. From afar it is the landmark's
// simple model (render/LandmarkModels.tsx), which also has its walls, and until this is made its full one.
import * as THREE from 'three';
import type { Glass, Lair, Shape } from './make.ts';
import LairWorker from './lair.worker.ts?worker';
import { surface, surfacesHere } from '../surface.ts';
import { untilItComes } from '../../utils/askAgain.ts';
import { sureWorker } from '../../utils/sureWorker.ts';
import { HEART } from './crown.ts';
import { FLOOR_M, type Picture } from './fields.ts';
import { glass, heartstone, lava } from './stuffs.ts';

const work = () => new Promise<Lair>((done) => {
  const here = () => untilItComes(() => import('./make.ts')).then(({ make }) => done(make()));
  if (typeof Worker === 'undefined') { void here(); return; }
  const w = sureWorker(() => new LairWorker());
  w.onmessage = ({ data }: MessageEvent<Lair>) => { w.terminate(); done(data); };
  w.onerror = () => { w.terminate(); void here(); };
});

function picture({ data, w, h }: Picture, { near = false, tiles = false } = {}) {
  const t = new THREE.DataTexture(data, w, h, data.length === w * h ? THREE.RedFormat : THREE.RGBAFormat);
  t.minFilter = near ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
  t.magFilter = near ? THREE.NearestFilter : THREE.LinearFilter;
  t.generateMipmaps = !near;
  t.anisotropy = near ? 1 : 4;
  if (tiles) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
function geometry(of: Record<string, THREE.BufferAttribute>, index?: Uint32Array) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(of)) g.setAttribute(name, a);
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
const cutGlass = ({ position, normal, facet, vein }: Glass) => geometry({ position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 4, true), facet: new THREE.BufferAttribute(facet, 2), vein: new THREE.BufferAttribute(vein, 4) });
const grown = ({ position, normal, color, index }: Shape) => geometry({ position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 3), color: new THREE.BufferAttribute(color, 3) }, index);

/** Everything that stands there, in the landmark's own frame, and how to be rid of it. */
async function build() {
  const [l] = await Promise.all([work(), surfacesHere(['rock', 'marble', 'metal', 'bark'])]);
  const pictures = [picture(l.veins), picture(l.flakes, { tiles: true }), picture(l.split), picture(l.plates, { near: true })];
  const own = [glass(pictures[0], pictures[1]), lava(pictures[2], pictures[3]), heartstone()];
  // The floor in small pieces, a little over the land.
  const floor = new THREE.RingGeometry(0.01, FLOOR_M / 2 - 0.5, 56, 14).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
  const parts: [name: string, shape: THREE.BufferGeometry, stuff: THREE.Material][] = [
    ['glass', cutGlass(l.glass), own[0]], ['floor', floor, own[1]], ['heart', cutGlass(l.heart), own[2]],
    ['bones', grown(l.bones), surface('marble', { color: '#C9B79C', shaded: true, rough: 0.75, tile: 3.4 })],
    ['chains', grown(l.chains), surface('metal', { color: '#6E625C', shaded: true, rough: 0.62, metal: 0.7 })],
    ['snags', grown(l.snags), surface('bark', { color: '#1E191C', shaded: true })],
  ];
  const group = new THREE.Group();
  group.name = 'lair';
  for (const [name, shape, stuff] of parts) {
    const mesh = new THREE.Mesh(shape, stuff);
    mesh.name = `lair-${name}`;
    mesh.receiveShadow = name !== 'heart';
    mesh.castShadow = name !== 'heart' && name !== 'floor';
    if (name === 'heart') mesh.position.set(...HEART);
    if (name === 'floor') mesh.renderOrder = -0.5; // after the sky, and before the land it covers, which then costs nothing
    group.add(mesh);
  }
  // Half of what it is made of stays for the whole visit, so the card lets go of each mesh only when that itself says so.
  const away = () => { group.removeFromParent(); for (const m of group.children as THREE.Mesh[]) m.dispose(); for (const [, shape] of parts) shape.dispose(); for (const m of own) m.dispose(); for (const t of pictures) t.dispose(); };
  return { group, away, seen: false };
}

let made: ReturnType<typeof build> | null = null, asked = false, stands: Awaited<ReturnType<typeof build>> | null = null;
/** It, made the first time anyone asks. */
export const lair = () => (made ??= build());
/** How long the old model stays while the card builds what the new one is drawn with, ms. */
const SETTLES_MS = 1500;
/** Puts the lair where its landmark is while somebody is within `near` metres, and lets go of it once they are far. True once it is
 *  there to be seen in the landmark's stead; `changed` is called when that may have become so. */
export function lairStands(into: THREE.Group, landmark: THREE.Object3D, dist: number, near: number, changed: () => void) {
  if (dist > near * 2 && stands) { stands.away(); stands = made = null; asked = false; }
  if (dist < near && !asked) void ((asked = true), lair()).then(async (l) => {
    stands = l;
    changed();
    await new Promise((done) => { setTimeout(done, SETTLES_MS); });
    l.seen = true;
    changed();
  });
  if (!stands) return false;
  if (dist >= near) { stands.group.removeFromParent(); return false; }
  stands.group.position.copy(landmark.position);
  stands.group.rotation.y = landmark.rotation.y;
  if (stands.group.parent !== into) into.add(stands.group);
  return stands.seen;
}
