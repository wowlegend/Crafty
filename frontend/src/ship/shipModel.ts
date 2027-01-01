// shipModel.ts: the ship as three.js objects, with no React in it: load her once (loadShip), make as many as sail (makeShip),
// and pose one each frame from the plain `look` the game keeps (ShipBody.tsx says what is in it). Her model is
// scripts/art/ship's: one sheet of stuffs for all that is solid, one picture of sails, one of lit glass.
import * as THREE from 'three';
import { numbersOf } from '../render/placeFile.ts';
import { readModel } from '../render/readModel.ts';
import { turn } from '../utils/turns.ts';
import type { Triple } from '../types/place.ts';
import { MAST } from './shipShape.ts';
import { RIG } from './shipRig.ts';
import { gaffAt, gaffTwist, jibClew, makeCloth, moveCloth } from './sailCloth.ts';
import { ghostSails, sailSuit, type Painting } from './sailClothPicture.ts';

/** The file keeps colour as a square root in bytes, so the dark tones do not band; the renderer wants it straight. */
function straightColour(geometry: THREE.BufferGeometry) {
  const c = geometry.getAttribute('color');
  const from = numbersOf(c, 3), out = new Uint16Array(c.count * 4).fill(65535);
  for (let i = 0; i < c.count; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = from[i * 3 + k] ** 2 * 65535;
  geometry.setAttribute('color', new THREE.BufferAttribute(out, 4, true));
}

/** What gold and wet wood mirror: a clear sky over warm timber (a mirrored green sea turns gold to brass), 64 by 32, painted once. The world draws with no environment. */
function skyMirror() {
  const W = 64, H = 32, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
  const low = [1.0, 0.92, 0.8], high = [0.42, 0.58, 0.86], sea = [0.4, 0.31, 0.22], ease = THREE.MathUtils.smoothstep;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const up = Math.sin((y + 0.5) / H * Math.PI - Math.PI / 2), lon = (x + 0.5) / W * Math.PI * 2, o = (y * W + x) * 4;
    const k = ease(up, 0.0, 0.62), cloud = ease(Math.sin(lon * 3 + 1) + Math.sin(lon * 5 + up * 9), 0.6, 1.7) * ease(up, 0.02, 0.2) * ease(-up, -0.7, -0.4);
    const sun = Math.max(0, Math.cos(lon - 2.2) * Math.sqrt(1 - up * up) * 0.62 + up * 0.78) ** 60 * 7;
    for (let i = 0; i < 3; i++) {
      const s = low[i] + (high[i] - low[i]) * k;
      data[o + i] = half(up < 0 ? sea[i] * (1 + 0.5 * up) + low[i] * 0.25 * ease(up, -0.12, 0) : s + (1.15 - s) * cloud * 0.8 + sun * [1, 0.93, 0.8][i]);
    }
    data[o + 3] = half(1);
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  t.name = 'ship-sky';
  return t;
}
const MIRROR = 0.55;
/** The daylight that comes through a sail, on whichever side is in shade. */
const CLOTH_GLOW = 0.21;

export interface Part { geometry: THREE.BufferGeometry; at: Triple }
/** A file of parts written by scripts/art/ship/pack.mjs, by name, in metres. */
export async function loadParts<Name extends string>(url: string): Promise<Record<Name, Part>> {
  const gltf = await readModel(url);
  const geometry = {} as Record<Name, Part>, meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o as THREE.Mesh); });
  for (const o of meshes) {
    await turn();
    // Out of the file's whole steps into metres: every part then takes a plain pivot.
    const s = o.scale.x;
    const at = numbersOf(o.geometry.getAttribute('position'), 3);
    for (let i = 0; i < at.length; i++) at[i]! *= s;
    o.geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    const uv = o.geometry.getAttribute('uv');
    if (uv?.array instanceof Int16Array) {
      const on = numbersOf(uv, 2);
      for (let i = 0; i < on.length; i += 2) { on[i]! /= 1024; on[i + 1]! /= 8192; }
      o.geometry.setAttribute('uv', new THREE.BufferAttribute(on, 2));
    }
    o.geometry.boundingBox = null; o.geometry.computeBoundingSphere();
    straightColour(o.geometry);
    geometry[o.name as Name] = { geometry: o.geometry, at: o.position.toArray() };
  }
  return geometry;
}

/** The meshes of her file, by the names scripts/art/ship/ship.mjs gives them. */
type PartName = 'body' | 'glow' | 'rudder' | 'wheel' | 'gun-yoke' | 'gun-barrel' | 'boom' | 'gaff' | 'line' | 'hoop';
type Parts = Record<PartName, Part>;
/** Load everything she is made of. `urls`: { glb, color, normal, orm, sails, cloth, glass }. */
export async function loadShip(urls: Record<'glb' | 'color' | 'normal' | 'orm' | 'sails' | 'cloth' | 'glass', string>) {
  const tl = new THREE.TextureLoader();
  const picture = async (url: string, colour = false, wrapT = false) => {
    const t = await tl.loadAsync(url);
    t.flipY = false;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = wrapT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    return t;
  };
  const [geometry, color, normal, orm, sails, cloth, glass] = await Promise.all([
    loadParts<PartName>(urls.glb), picture(urls.color, true), picture(urls.normal), picture(urls.orm), picture(urls.sails, true), picture(urls.cloth, false, true), picture(urls.glass, true),
  ]);
  cloth.channel = 1;
  const sky = skyMirror();
  const solid = new THREE.MeshStandardMaterial({ map: color, normalMap: normal, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, vertexColors: true, envMap: sky, envMapIntensity: MIRROR });
  solid.normalScale.set(0.9, 0.9);
  const lit = new THREE.MeshStandardMaterial({ map: glass, emissiveMap: glass, emissive: '#ffffff', emissiveIntensity: 0.6, roughness: 0.25, metalness: 0, envMap: sky, envMapIntensity: MIRROR });
  const canvas = new THREE.MeshStandardMaterial({ map: sails, normalMap: cloth, emissiveMap: sails, emissive: '#fff1d8', emissiveIntensity: CLOTH_GLOW, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  canvas.normalScale.set(0.55, 0.55);
  const dispose = () => {
    for (const { geometry: g } of Object.values(geometry)) g.dispose();
    for (const m of [solid, lit, canvas]) m.dispose();
    for (const t of [color, normal, orm, sails, cloth, glass, sky]) t.dispose();
  };
  const made: Worn & { dispose(): void } = { geometry, solid, lit, canvas, dispose };
  return made;
}

const LINES = 5, HOOPS = 6;
/** A thin line of the shared metre of rope from a to b, written straight into an instance's matrix. */
function stretch(m: THREE.InstancedMesh, i: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) {
  const e = m.instanceMatrix.array, o = i * 16;
  let dx = bx - ax, dy = by - ay, dz = bz - az;
  // any side across it: up and down lines take x, the rest take the level one
  let sx = -dz, sz = dx;
  const s = Math.sqrt(sx * sx + sz * sz);
  if (s < 1e-4) { sx = 1; sz = 0; } else { sx /= s; sz /= s; }
  const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  const cx = -sz * dy / l, cy = (sz * dx - sx * dz) / l, cz = sx * dy / l;
  e[o] = sx * r; e[o + 1] = 0; e[o + 2] = sz * r; e[o + 3] = 0;
  e[o + 4] = dx; e[o + 5] = dy; e[o + 6] = dz; e[o + 7] = 0;
  e[o + 8] = cx * r; e[o + 9] = cy * r; e[o + 10] = cz * r; e[o + 11] = 0;
  e[o + 12] = ax; e[o + 13] = ay; e[o + 14] = az; e[o + 15] = 1;
}

/** What of loadShip's a ship is made of. */
interface Worn { geometry: Parts; solid: THREE.MeshStandardMaterial; lit: THREE.MeshStandardMaterial; canvas: THREE.MeshStandardMaterial }
export type Ghost = Worn & { sails: Painting; dispose(): void };

const CLOTH_PALE = new THREE.Color('#fff1d8'), CLOTH_LIT = new THREE.Color('#ffc65c');
const GHOST = { wood: '#74d8bc', light: '#3fe0a8', cloth: '#8dffdc', lamp: '#b8ffe6' };
/** So many corners are painted before the frame goes on. */
const CORNERS_A_TURN = 6000;
/** A ghost of her: the same timbers in the green of deep water, lit from inside themselves, thinning toward the keel and the
 *  mastheads. How much of her there is lies in each corner's alpha, so both renderers draw it with no shader of their own. It is
 *  another ship's weight, and whoever asks for it lets it go. */
export async function ghostOf(assets: Worn): Promise<Ghost> {
  const geometry = {} as Parts, ease = THREE.MathUtils.smoothstep;
  let painted = 0;
  for (const [name, { geometry: g, at }] of Object.entries(assets.geometry)) {
    const own = g.clone(), p = g.getAttribute('position'), c = g.getAttribute('color'), out = new Uint16Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      if (++painted % CORNERS_A_TURN === 0) await turn();
      const y = p.getY(i) + at[1], z = p.getZ(i) + at[2], grey = 0.3 * c.getX(i) + 0.55 * c.getY(i) + 0.15 * c.getZ(i);
      for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(65535, (grey * 0.75 + c.getComponent(i, k) * 0.25) * 1.25 * 65535);
      out[i * 4 + 3] = 65535 * (0.3 + 0.68 * ease(y, -0.9, 1.6)) * (1 - 0.28 * ease(y, 9, 16)) * (1 - 0.22 * ease(Math.abs(z), 7, 12));
    }
    own.setAttribute('color', new THREE.BufferAttribute(out, 4, true));
    geometry[name as PartName] = { geometry: own, at };
  }
  const thin = { transparent: true, depthWrite: true };
  const solid = assets.solid.clone(); solid.setValues({ ...thin, color: GHOST.wood, emissive: GHOST.light, emissiveMap: assets.solid.map, metalness: 0.4 });
  const lit = assets.lit.clone(); lit.setValues({ ...thin, opacity: 0.95, color: GHOST.lamp, emissive: GHOST.light, map: null, emissiveMap: null });
  const sails = ghostSails(assets.canvas.map!), map = sails.cloth, canvas = assets.canvas.clone(); canvas.setValues({ ...thin, map, emissiveMap: map, emissive: GHOST.cloth, alphaTest: 0.06 });
  return { geometry, solid, lit, canvas, sails, dispose: () => { for (const { geometry: g } of Object.values(geometry)) g.dispose(); map.dispose(); } };
}

/** What `pose` draws: ShipBody.tsx says what each is. */
type Look = Record<'set' | 'fill' | 'side' | 'rudder' | 'wheel' | 'gunYaw' | 'gunPitch' | 'recoil' | 'night', number> & { sails?: number; sky?: number; ghost?: number; sink?: number };
/** One ship: `group` in her own space, `pose(look, seconds)` each frame, `dispose()` for what is hers alone. `ghost`: a ghost of her, hers from then on. `paint`: what her timbers are painted. */
export function makeShip(assets: Worn, { ghost = null, paint }: { ghost?: Ghost | null; paint?: string } = {}) {
  const { geometry: G, ...worn } = ghost ?? assets;
  // A ghost fades by herself, and each ship wears her own sails: those materials are hers alone.
  const canvas = worn.canvas.clone(), solid = ghost || paint ? worn.solid.clone() : worn.solid, lit = ghost ? worn.lit.clone() : worn.lit;
  const group = new THREE.Group();
  group.name = 'pirate-ship';
  if (paint && !ghost) solid.color.set(paint);
  const own: { dispose(): void }[] = ghost ? [canvas, solid, lit, ghost] : paint ? [canvas, solid] : [canvas];
  let suit = 0;
  const mesh = (name: PartName, material = solid, parent: THREE.Object3D = group, at: Triple = G[name].at) => {
    const m = new THREE.Mesh(G[name].geometry, material);
    m.name = `ship-${name}`;
    m.position.fromArray(at);
    m.castShadow = material === solid && !ghost;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const still = [mesh('body'), mesh('glow', lit)];
  for (const m of still) { m.matrixAutoUpdate = false; m.updateMatrix(); }
  const rudder = mesh('rudder'), wheel = mesh('wheel');
  const yoke = mesh('gun-yoke');
  const barrel = mesh('gun-barrel', solid, yoke, [0, 0, 0]);
  barrel.rotation.order = 'YXZ';
  const swing = new THREE.Group();
  swing.position.set(MAST.x, 0, MAST.z);
  group.add(swing);
  mesh('boom', solid, swing, [0, RIG.boom.y, 0]);
  const gaff = mesh('gaff', solid, swing, [0, RIG.gaff.y, 0]);
  gaff.rotation.order = 'YXZ';
  const lines = new THREE.InstancedMesh(G.line.geometry, solid, LINES);
  lines.name = 'ship-lines';
  lines.frustumCulled = false;
  lines.castShadow = !ghost;
  group.add(lines);
  own.push(lines);

  const hoops = new THREE.InstancedMesh(G.hoop.geometry, solid, HOOPS);
  hoops.name = 'ship-hoops';
  hoops.frustumCulled = false;
  hoops.castShadow = hoops.receiveShadow = !ghost;
  for (let i = 0; i < HOOPS; i++) hoops.setMatrixAt(i, new THREE.Matrix4());
  swing.add(hoops);
  own.push(hoops);

  const cloths = (['main', 'jib', 'top', 'flag'] as const).map((kind) => {
    const c = makeCloth(kind), g = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(c.pos, 3), normal = new THREE.BufferAttribute(c.nrm, 3);
    g.setAttribute('position', position); g.setAttribute('normal', normal);
    g.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(c.uv1, 2));
    g.setIndex(new THREE.BufferAttribute(c.index, 1));
    g.boundingSphere = new THREE.Sphere(kind === 'main' ? new THREE.Vector3(0, 9.5, 4) : kind === 'jib' ? new THREE.Vector3(0, 7, -7.5) : kind === 'top' ? new THREE.Vector3(0, 12.8, -2) : new THREE.Vector3(0, 16, 0), kind === 'main' ? 7.5 : 7);
    const m = new THREE.Mesh(g, canvas);
    m.name = `ship-${kind}`;
    // It takes no shadow: a sheet lit from both sides would stripe itself with its own.
    m.castShadow = !ghost;
    (kind === 'main' ? swing : group).add(m);
    own.push(g);
    return { c, position, normal };
  });

  const ga = { y: 0, slope: 0 }, clew = [0, 0, 0];
  const [ringX, ringY, ringZ] = RIG.sheetRing, [jx, jy, jz] = RIG.jib.sheet;
  function pose(look: Readonly<Look>, t: number) {
    const set = look.set, fill = look.fill, side = look.side;
    // Which side the wind presses the cloth to: the boom's side, easing through flat as it crosses.
    const lee = Math.max(-1, Math.min(1, side * 5)) * 0.999;
    rudder.rotation.y = look.rudder;
    wheel.rotation.z = look.wheel;
    yoke.rotation.y = look.gunYaw;
    barrel.rotation.x = look.gunPitch;
    const back = look.recoil * 0.24;
    barrel.position.z = back * Math.cos(look.gunPitch);
    barrel.position.y = -back * Math.sin(look.gunPitch);
    const a = side * RIG.boom.swing + (1 - fill) * set * 0.02 * Math.sin(t * 3.1);
    swing.rotation.y = a;
    gaffAt(set, ga);
    gaff.position.y = ga.y;
    gaff.rotation.set(-ga.slope, gaffTwist(set, fill, lee), 0);
    for (const { c, position, normal } of cloths) {
      moveCloth(c, set, fill, lee, t);
      position.needsUpdate = normal.needsUpdate = true;
    }
    // The rings on the mast ride up and down with the edge of the sail they hold.
    const low = RIG.boom.y + 0.16, lift = ga.y - 0.35 - low;
    for (let i = 0; i < HOOPS; i++) hoops.instanceMatrix.array[i * 16 + 13] = low + Math.max(i * 0.045, lift * (i + 0.5) / HOOPS);
    hoops.instanceMatrix.needsUpdate = true;
    // the lines between what moves and what does not
    const bs = Math.sin(a), bc = Math.cos(a), h = RIG.boom.sheet;
    stretch(lines, 0, ringX, ringY, ringZ, MAST.x + bs * h, RIG.boom.y - 0.26, MAST.z + bc * h, 0.026);
    const ya = a + gaffTwist(set, fill, lee), gs = Math.sin(ya) * Math.cos(ga.slope), gc = Math.cos(ya) * Math.cos(ga.slope), gu = Math.sin(ga.slope);
    for (let i = 0; i < 2; i++) { const l = RIG.gaff.halyards[i]; stretch(lines, 1 + i, MAST.x, RIG.gaff.head + i * 0.35, MAST.z + 0.1, MAST.x + gs * l, ga.y + gu * l + 0.09, MAST.z + gc * l, 0.018); }
    jibClew(set, fill, lee, clew);
    for (let i = 0; i < 2; i++) stretch(lines, 3 + i, clew[0], clew[1], clew[2], i ? jx : -jx, jy, jz, 0.017);
    lines.instanceMatrix.needsUpdate = true;
    // Lamps: low in daylight, warm and breathing at night.
    const up = look.sky ?? 0, n = look.night;
    lit.emissiveIntensity = 0.6 + n * (1.15 + 0.14 * Math.sin(t * 2.3) + 0.08 * Math.sin(t * 7.1));
    solid.envMapIntensity = lit.envMapIntensity = MIRROR * (1 - 0.86 * n);
    // On the air her sails are full of light and not of wind.
    canvas.emissiveIntensity = CLOTH_GLOW * (1 - 0.85 * n) + up * (0.5 + 0.06 * Math.sin(t * 1.7));
    canvas.emissive.copy(CLOTH_PALE).lerp(CLOTH_LIT, up);
    if (!ghost) {
      const sails = (look.sails ?? 0) | 0;
      const cloth = sails === suit ? null : sailSuit(assets.canvas.map!, sails);
      if (cloth) { suit = sails; canvas.map = canvas.emissiveMap = cloth; }
      return;
    }
    ghost.sails.more();
    // A ghost: her light comes and goes along her like breath, brighter by night, and flares as she goes under.
    const here = look.ghost ?? 1, sink = look.sink ?? 0, breath = 1 + 0.14 * Math.sin(t * 1.1) + 0.06 * Math.sin(t * 3.7), flare = 1 + 2.2 * Math.sin(Math.PI * Math.min(1, sink * 1.15)), left = here * (1 - Math.max(0, sink - 0.55) / 0.45);
    solid.opacity = 0.96 * left; canvas.opacity = 0.9 * left; lit.opacity = left;
    solid.emissiveIntensity = (0.32 + 0.42 * n) * breath * flare; canvas.emissiveIntensity = (0.42 + 0.55 * n) * breath * flare; lit.emissiveIntensity = (1.6 + 1.6 * n) * breath * flare;
    solid.envMapIntensity = MIRROR * 0.5 * (1 - 0.8 * n);
    group.visible = left > 0.004;
  }
  const dispose = () => { for (const o of own) o.dispose(); };
  return { group, pose, dispose };
}
