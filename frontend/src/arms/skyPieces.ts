// skyPieces.ts: how what is called down looks (arms/cataclysm.ts): a burning rock that leaves a molten pit, a thundercloud of smoke with light going about in it, and a
// hole in the world, with what it has torn up going round it ever faster and its light bent over it. Hidden until they are called; of two rocks or holes at once the last is seen.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Discard, Fn, If, abs, clamp, cos, float, length, mix, normalView, normalize, positionGeometry, positionView, pow, sin, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { lavaLook, own, rockLook, rockShape, trailLook, trailShape } from '../render/molten.ts';
import { fbm } from '../render/grain.ts';
import { PREMULTIPLIED } from '../render/hazardMarkMaterial.ts';
import { makeFire } from '../render/puffFire.tsx';
import { makeLightRequest } from '../render/lightPool.tsx';
import { makeWarmUp } from '../render/warmUp.ts';
import type { Point, Triple } from '../types/place.ts';
import { DECAL_LIFT, placeDecal } from '../dragon/marks.ts';
import type { sky } from './cataclysm.ts';
import { mayFlash, mayLightHere } from '../net/gentle.ts';

/** How much greater the rock is than one the dragon throws, how wide a pit it leaves, and for how long that glows, ms. */
const ROCK = 3.1, PIT_M = 3.4, PIT_MS = 2600;
/** The greatest rune calls three, one after another: as many pits glow, and as many clouds hang, of so many puffs each. */
const MOST = 3, CLOUD = 58;
/** No rock leaves a pit this far over the ground, m: one that meets the dragon in the air. */
const ALOFT_M = 1.5;
/** From one light in a storm's cloud to the next, s, and up to as much again. */
const GLOWS_S = 0.45;
/** What it comes along: from behind the one who called it, steeply. */
const WAY = new THREE.Vector3(-11, -30, 8).normalize();
const VIOLET: Triple = [0.42, 0.13, 1], BOLT: Triple = [0.42, 0.62, 1.5];

/** The disc about the hole: what it has torn up, wound tighter the nearer, white where it is fastest and brighter on the side that comes toward the eye. */
function discLook() {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED, side: THREE.DoubleSide });
  m.colorNode = Fn(() => {
    const at = positionGeometry.xy, r = length(at).toVar(), k = clamp(r.sub(0.78).div(1.82), 0, 1).toVar(), turn = own('spin', 0).mul(float(7).div(r.mul(r).add(0.5))).add(r.mul(-1.4)).toVar();
    const c = cos(turn), s = sin(turn), p = vec2(at.x.mul(c).sub(at.y.mul(s)), at.x.mul(s).add(at.y.mul(c)));
    const n = fbm(p.mul(1.5)).mul(0.65).add(fbm(p.mul(4.2).add(3.1)).mul(0.35)).toVar(), near = at.x.div(r).mul(0.45).add(1);
    const heat = clamp(pow(k.oneMinus(), 1.3).mul(n.mul(1.9).sub(0.25)).mul(near), 0, 1).toVar(), a = smoothstep(0.03, 0.3, heat).mul(smoothstep(0, 0.05, k)).toVar();
    If(a.lessThan(0.01), () => { Discard(); });
    return vec4(mix(mix(vec3(0.16, 0.02, 0.6), vec3(0.75, 0.25, 2), smoothstep(0.1, 0.5, heat)), vec3(2.6, 1.9, 2.8), smoothstep(0.55, 1, heat)).mul(a), a.mul(0.75));
  })();
  m.name = 'hole disc';
  return m;
}
/** The light bent round it: brightest just outside the black, and over the top of it the far side of the disc. */
function bentLook() {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED, side: THREE.DoubleSide });
  m.colorNode = Fn(() => {
    const r = length(positionGeometry.xy).toVar(), n = fbm(vec2(positionGeometry.x.mul(1.7).add(own('spin', 0).mul(1.3)), positionGeometry.y.mul(1.7))), thin = smoothstep(0.69, 0.73, r).mul(smoothstep(0.73, 0.84, r).oneMinus());
    const wide = smoothstep(0.7, 0.76, r).mul(pow(clamp(float(1.5).sub(r).div(0.78), 0, 1), 2.4)).mul(n.mul(1.1).add(0.1)), a = clamp(thin.add(wide), 0, 1);
    return vec4(mix(vec3(0.5, 0.16, 1.7), vec3(2.4, 1.8, 2.8), thin).mul(a), a.mul(0.5));
  })();
  m.name = 'hole light';
  return m;
}
/** Its black, soft at the very edge. */
function blackLook() {
  const m = new MeshBasicNodeMaterial({ fog: false });
  m.colorNode = Fn(() => vec4(vec3(0.3, 0.08, 0.8).mul(pow(float(1).sub(abs(normalize(normalView).dot(normalize(positionView)))), 5)).mul(0.5), 1))();
  m.name = 'hole black';
  return m;
}

/** `others`: whatever else may be called on in a moment, and is to be ready with these. */
export function makeSkyPieces(others: readonly THREE.Mesh[] = []) {
  const root = new THREE.Group(), fire = makeFire(300, MOST * CLOUD);
  const add = <T extends THREE.Object3D>(o: T, order = 0) => { o.visible = false; o.traverse((m) => { m.frustumCulled = false; }); o.renderOrder = order; root.add(o); return o; };
  const meteor = new THREE.Group(), rock = new THREE.Mesh(rockShape(), rockLook()), trail = new THREE.Mesh(trailShape(), trailLook());
  trail.renderOrder = 3;
  meteor.add(rock, trail);
  meteor.scale.setScalar(ROCK);
  meteor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), WAY);
  const lava = lavaLook(), pits = Array.from({ length: MOST }, () => {
    const mesh = add(new THREE.Mesh(new THREE.RingGeometry(0, 1, 40, 8), lava), 1);
    Object.assign(mesh.userData, { rimmed: 0, hot: 0, spread: 1 });
    return { mesh, struck: 0, lit: false, at: new THREE.Vector3() };
  });
  const hole = new THREE.Group(), disc = new THREE.Mesh(new THREE.RingGeometry(0.78, 2.6, 80, 5), discLook()), bent = new THREE.Mesh(new THREE.RingGeometry(0.66, 1.5, 64, 3), bentLook());
  disc.rotation.set(-Math.PI / 2 + 0.3, 0.16, 0);
  disc.renderOrder = 4; bent.renderOrder = 3;
  hole.add(new THREE.Mesh(new THREE.SphereGeometry(0.72, 32, 20), blackLook()), bent, disc);
  add(meteor); add(hole);
  // Each once too small to see, until their programs are built: the rock is down in half a second, and the first one fell unseen.
  const first = add(new THREE.Group()), warm = makeWarmUp();
  for (const m of [rock, trail, pits[0]!.mesh, disc, bent, hole.children[0] as THREE.Mesh, ...others]) { const small = new THREE.Mesh(m.geometry, m.material); small.frustumCulled = false; first.add(small); }
  first.scale.setScalar(1e-4);
  const rnd = (v: number) => (Math.random() - 0.5) * 2 * v;
  type Called = (typeof sky)[number];
  /** The rocks on their way, and when each storm's cloud lights up next, on the world's clock. */
  const falling = new Set<Called>(), clouded = new WeakMap<Called, number>();
  let dug = 0;
  /** Whether this light of `c`'s may come up: it asks as all that flashes does, a friend's as theirs. */
  const may = (c: Called, whose: 'own' | 'glint', at: Point, r: number) => !!(c.theirs === undefined ? mayLightHere(whose, at, r) : mayFlash(at, r));

  function lands(c: Called, now: number, groundAt: ((x: number, z: number) => number | null) | null | undefined) {
    const { x, y, z } = c, lit = may(c, 'own', c, 3.4);
    if (!groundAt || Math.abs((groundAt(x, z) ?? Infinity) - y) < ALOFT_M) {
      const pit = pits[dug]!;
      dug = (dug + 1) % MOST;
      pit.struck = now; pit.lit = lit; pit.at.set(x, y, z);
      placeDecal(pit.mesh, { shape: 'disc', x, z, radius: PIT_M }, y + DECAL_LIFT, groundAt);
      pit.mesh.position.y -= DECAL_LIFT - 0.1;
      pit.mesh.userData.roll = Math.random() * 30;
    }
    if (lit) fire.burst(x, y + 0.6, z, 34, 15, 3.4, 0.75);
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283, c = Math.cos(a), s = Math.sin(a); fire.spark(x + c, y + 0.9, z + s, c * 13, 1, s * 13, 3, 1.5, 'dust', 0.4); }
    fire.burst(x, y + 1.5, z, 12, 5, 4.6, 2.4, 'smoke', 1.8);
    fire.burst(x, y + 0.8, z, 50, 15, 0.16, 1.5, 'ember', -9);
  }
  function falls(c: Point & { u: number }, dt: number) {
    const u = c.u * c.u, { x, y, z } = meteor.position.set(c.x + 11 * (1 - u), c.y + 30 * (1 - u), c.z - 8 * (1 - u));
    rock.rotation.x += dt * 4; rock.rotation.y += dt * 2.6;
    for (let n = Math.random() + dt * 120; n >= 1; n--) {
      const back = 2 + Math.random() * 7, px = x - WAY.x * back, py = y - WAY.y * back, pz = z - WAY.z * back;
      if (Math.random() < 0.45) fire.spark(px + rnd(0.8), py, pz + rnd(0.8), rnd(1.5), rnd(1), rnd(1.5), 3.6, 1.8, 'smoke', 1);
      else fire.spark(px, py, pz, WAY.x * 9 + rnd(3), WAY.y * 9, WAY.z * 9 + rnd(3), 2.4, 0.5);
      fire.spark(px, py, pz, rnd(6), rnd(4), rnd(6), 0.15, 1.2, 'ember', -5);
    }
  }
  /** The whole cloud is thrown up as it comes, to hang for as long as the storm does (`ms`), and light goes about in it. */
  function storms(c: Called, now: number) {
    if (!clouded.has(c)) {
      clouded.set(c, now + 200);
      for (let i = 0; i < CLOUD; i++) {
        const a = i * 2.4, r = 7.4 * Math.sqrt((i + 0.5) / CLOUD), px = Math.cos(a) * r, pz = Math.sin(a) * r;
        const up = rnd(1.3), dark = 0.13 + 0.13 * (up / 1.3 * 0.5 + 0.5) * (0.6 + 0.8 * Math.random()); // its belly is the darkest of it
        fire.spark(c.x + px, c.y + 13.6 + up + (7.4 - r) * 0.16, c.z + pz, -pz * 0.5, 0, px * 0.5, 4 + Math.random() * 2.4, 5.4 + Math.random() * 0.6, 'cloud', 0, [dark, dark * 1.05, dark * 1.45]);
      }
    }
    if (c.u >= 0.93 || now < clouded.get(c)!) return;
    clouded.set(c, now + 1000 * GLOWS_S * (1 + Math.random()));
    const a = Math.random() * 6.283, r = Math.random() * 6, at = { x: c.x + Math.cos(a) * r, y: c.y + 13 + rnd(0.8), z: c.z + Math.sin(a) * r };
    if (may(c, 'glint', at, 2.5)) for (let i = 0; i < 3; i++) fire.spark(at.x + rnd(2), at.y, at.z + rnd(2), rnd(9), 0, rnd(9), 5, 0.22, 'flame', 0, BOLT); // one light in the smoke, of some breadth
  }
  function draws(c: Point & { u: number }, dt: number, camera: THREE.Camera) {
    const size = (0.5 + 1.1 * Math.min(1, c.u * 5)) * (c.u > 0.92 ? (1 - c.u) * 12.5 : 1);
    hole.position.set(c.x, c.y + 1.9, c.z);
    hole.scale.setScalar(Math.max(0.001, size));
    disc.userData.spin = bent.userData.spin = (disc.userData.spin ?? 0) + dt * (1 + 2 * c.u);
    bent.quaternion.copy(camera.quaternion);
    for (let n = Math.random() + dt * 110; n >= 1; n--) {
      const a = Math.random() * 6.283, r = 3.5 + Math.random() * 3.5, cs = Math.cos(a), s = Math.sin(a), v = r * 2.6, h = rnd(1.2);
      fire.spark(c.x + cs * r, c.y + 1.9 + h, c.z + s * r, (-cs - s * 0.7) * v, -h * 2, (-s + cs * 0.7) * v, 0.9, 0.34, 'flame', 0, VIOLET);
      if (Math.random() < 0.4) fire.spark(c.x + cs * r * 1.3, c.y + 0.3, c.z + s * r * 1.3, -cs * v, 1.6, -s * v, 0.1, 0.5, 'ember', 3, VIOLET);
    }
  }

  // What is up lights the land about it: the nearest to done is the brightest.
  const light = { ...makeLightRequest(), anchor: new THREE.Object3D() };
  const lit = (color: string, intensity: number, distance: number, x: number, y: number, z: number) => { light.color.set(color); light.intensity = intensity; light.distance = distance; light.anchor.position.set(x, y, z); };

  return {
    root, fire, light,
    /** One frame: `all`, what is called down now. */
    step(all: typeof sky, now: number, dt: number, camera: THREE.Camera, groundAt?: ((x: number, z: number) => number | null) | null) {
      meteor.visible = hole.visible = false;
      light.intensity = 0;
      first.visible = warm();
      if (first.visible) first.position.copy(camera.position);
      for (const c of all) {
        if (c.kind === 'burning') { meteor.visible = true; falling.add(c); falls(c, dt); lit('#ff7a2c', 14, 26, meteor.position.x, meteor.position.y, meteor.position.z); }
        else if (c.kind === 'conductive') storms(c, now);
        else if (c.kind === 'resonant') { hole.visible = true; draws(c, dt, camera); lit('#9a5cff', 9 * hole.scale.x, 15, c.x, c.y + 2.4, c.z); }
      }
      // One that is called no more is down; or, where its way was not at an end, it went with the world it was called in.
      for (const c of falling) if (!all.includes(c)) { falling.delete(c); if (c.u >= 1) lands(c, now, groundAt); }
      for (const pit of pits) {
        const left = pit.struck ? 1 - (now - pit.struck) / PIT_MS : 0;
        pit.mesh.visible = left > 0;
        pit.mesh.userData.hot = left * left;
        if (left > 0 && pit.lit && !falling.size && 16 * left * left > light.intensity) lit('#ff6a1e', 16 * left * left, 16, pit.at.x, pit.at.y + 1.4, pit.at.z);
      }
    },
  };
}
