// carved.ts: what a lord carries that is matter and not light, cut in the forge (scripts/art/forge/arms/lord_gear.py): an old king's face in stone, shards of a
// gilded mirror, a broken sun, a claw round what was stolen, torn earth, dark lanterns. Each is written by hand every frame from the lord's own fields (Gear.tsx).
import * as THREE from 'three';
import type { Mob } from '../../ecs/entity.ts';
import { castOf, LIGHT } from '../../powers/elements.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../../world/homeAnchor.ts';
import { heldParts, HELD_GLOW, heldSky, type HeldParts } from '../../render/heldLook.ts';
import gearUrl from '../../render/models/lord-gear.glb?url';
import moreUrl from '../../render/models/lord-mask.glb?url';
import { glowOf, haloPicture, mirrorGlass, tetherLight } from './looks.ts';
import { SIGNS } from './signs.ts';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), _white = new THREE.Color('#ffffff');
export const ease = (v: number, to: number, k: number) => v + (to - v) * k;

/** What a worn thing is told each frame: the body, its size as drawn, how tall it stands over its foot, how far its sides and its front are from its middle, and the time. */
export interface Told { readonly e: Mob; size: number; tall: number; wide: number; front: number; /** How high it is off the ground, which all of this goes up with. */ lift: number; now: number; dt: number; camera: THREE.Camera }
export interface Worn { readonly root: THREE.Object3D; step(t: Told): void; dispose(): void }

export { gearUrl, moreUrl };
/** Fetch it while the lord is still a shape in the fire, so that it stands armed. */
export const fetchGear = () => import('../../render/handModel.tsx').then((kit) => Promise.all([gearUrl, moreUrl].map(kit.loadHeldModel))).catch(() => {});

/** The forge's files as this lord wears them: the materials are its own, the shapes the files'. */
export type Carved = Pick<HeldParts, 'parts' | 'at'>;
export function carve(...files: Parameters<typeof heldParts>[0][]): Carved {
  const all = files.map((gltf) => heldParts(gltf, { floor: 0.24, sky: heldSky() }));
  return { parts: all.flatMap((c) => c.parts), at: Object.assign({}, ...all.map((c) => c.at)) };
}
export const uncarve = (c: Carved) => { for (const p of c.parts) p.material.dispose(); };

const partsOf = (c: Carved, node: string) => c.parts.filter((p) => p.node === node);
/** One of the file's things as a mesh of its own. */
function thing(c: Carved, node: string) {
  const g = new THREE.Group();
  for (const p of partsOf(c, node)) { const m = new THREE.Mesh(p.geometry, p.material); m.castShadow = m.receiveShadow = p.kind === 'paint'; m.renderOrder = p.order; g.add(m); }
  return g;
}
/** `n` of one of the file's things, in one draw a part. */
function many(c: Carved, node: string, n: number, glass?: THREE.Material) {
  return partsOf(c, node).map((p) => {
    const m = new THREE.InstancedMesh(p.geometry, p.kind === 'glow' && glass ? glass : p.material, n);
    m.frustumCulled = false; m.castShadow = m.receiveShadow = p.kind === 'paint';
    return m;
  });
}
const lay = (meshes: readonly THREE.InstancedMesh[], i: number) => { for (const m of meshes) m.setMatrixAt(i, _m); };
const sent = (meshes: readonly THREE.InstancedMesh[]) => { for (const m of meshes) m.instanceMatrix.needsUpdate = true; };

/** Six shards of a great mirror that go round it, their gilt to one side. Cracked, they fall outward and lie there till it has gathered them up. */
export function mirror(c: Carved): Worn {
  const N = 6, { material, cracked } = mirrorGlass(), kinds = [0, 1, 2].map((i) => many(c, `pane-${i}`, N / 3, material)), root = new THREE.Group();
  root.add(...kinds.flat());
  let open = 0;
  return {
    root,
    step({ e, tall, wide, lift, now, dt }) {
      open = ease(open, e.missionOpen ? 1 : 0, 1 - Math.exp(-dt * (e.missionOpen ? 7 : 2.4)));
      cracked.value = open;
      for (let i = 0; i < N; i++) {
        const a = now / 1700 + (i / N) * Math.PI * 2, r = wide * (1.08 + 0.9 * open), y = tall * 0.52 * (1 - open) + (0.12 - lift) * open + Math.sin(now / 700 + i * 1.9) * 0.12 * (1 - open);
        _q.setFromEuler(_e.set((Math.PI / 2 - 0.1) * open - 0.12 * (1 - open), -a + Math.PI / 2 + 0.22 * Math.sin(now / 1100 + i * 2.3) * (1 - open), 0.14 * Math.sin(now / 900 + i) * (1 - open), 'YXZ'));
        const k = tall * (1.42 - 0.2 * open) * (1 + 0.1 * Math.sin(i * 2.6)), at = a * (1 - open * 0.7) + i * open;
        _m.compose(_p.set(Math.cos(at) * r, y, Math.sin(at) * r), _q, _s.setScalar(k));
        lay(kinds[i % 3], (i / 3) | 0);
      }
      for (const meshes of kinds) sent(meshes);
    },
    dispose() { material.dispose(); for (const m of kinds.flat()) m.dispose(); },
  };
}

/** A king's face held before its own, in the nine pieces it broke into. Opened, they drop where they hung, and the light goes out of them. */
export function stoneFace(c: Carved): Worn {
  const root = new THREE.Group(), pieces = Object.keys(c.at).filter((n) => n.startsWith('mask-')).map((n, i) => ({ mesh: thing(c, n), at: c.at[n], turn: [Math.sin(i * 7.3), Math.sin(i * 4.1 + 1), Math.sin(i * 5.7 + 2)] as const }));
  const eyes = thing(c, 'eyes'), light = partsOf(c, 'eyes')[0], paint = partsOf(c, 'mask-0')[0];
  root.add(eyes, ...pieces.map((p) => p.mesh));
  let open = 0, at0 = 0;
  return {
    root,
    step({ e, tall, front, lift, now, dt }) {
      if (e.missionOpen && !open) at0 = now - 1; // no nought: it would begin again every frame
      open = e.missionOpen ? Math.min(1, (now - at0) / 640) : Math.max(0, open - dt * 1.6);
      const down = open * open, k = Math.max(1.7, tall * 0.94) / 0.80, breath = 1 + 0.02 * Math.sin(now / 900), z = front * 1.02 + 0.30, low = 0.372 * k + 0.05;
      pieces.forEach(({ mesh, at: [x, y, own], turn }, i) => {
        const bob = Math.sin(now / 760 + i * 1.3) * 0.02 * k * 0.3 * (1 - down);
        mesh.position.set(x * k * (breath + 0.35 * down), ease(low + y * k * breath + bob, 0.05 * k - lift, down), z + own * k + (0.35 + 0.5 * ((i * 0.37) % 1)) * down * k * 0.4);
        mesh.rotation.set(-down * (1.35 + 0.3 * turn[0]), down * turn[1] * 0.9 + 0.02 * turn[1] * Math.sin(now / 1100 + i), down * turn[2] * 0.7);
        mesh.scale.setScalar(k);
      });
      eyes.position.set(0, low, z); eyes.scale.setScalar(k * breath); eyes.visible = down < 0.6;
      const burns = (1 - down) * (0.8 + 0.2 * Math.sin(now / 260));
      if (light?.kind === 'glow') light.material.color.setScalar(HELD_GLOW.glow * burns);
      if (paint?.kind === 'paint') paint.material.emissiveIntensity = HELD_GLOW.emissive * (0.12 + 1.1 * burns);
    },
    dispose() { /* the shapes are the file's */ },
  };
}

/** What the king of the road is told each frame (missions/lanterns/volley.ts): how often he has cracked, how far he has drawn breath and how lately he was hurt, 0 to 1. */
export interface KingTold { broken: number; breath: number; hurt: number; now: number; dt: number; /** The ground under him, from his own middle. */ floor: number }
/** At which crack each piece of his face falls: the brow and the chin first, and the eyes last. */
const FALLS_AT = [2, 2, 1, 3, 3, 3, 1, 2, 1];
/** The same king, `tall` metres of him, in the air: at each crack a third of his face goes, and the light behind it shows. */
export function kingFace(c: Carved, tall: number) {
  const root = new THREE.Group(), k = tall / 0.80, pieces = Object.keys(c.at).filter((n) => n.startsWith('mask-')).map((n, i) => ({ mesh: thing(c, n), at: c.at[n]!, i, fell: 0 }));
  const eyes = thing(c, 'eyes'), light = partsOf(c, 'eyes')[0], paint = partsOf(c, 'mask-0')[0];
  root.add(eyes, ...pieces.map((p) => p.mesh));
  return {
    root,
    step({ broken, breath, hurt, now, dt, floor }: KingTold) {
      const shakes = hurt * hurt * 0.16, draws = breath * breath;
      for (const p of pieces) {
        const { mesh, at: [x, y, own], i } = p, goes = broken >= FALLS_AT[i % FALLS_AT.length]!;
        p.fell = goes ? p.fell + dt : 0;
        const f = p.fell, way = Math.sin(i * 7.3), drop = Math.max(floor + 0.2 - y * k, -9.8 * 0.5 * f * f + 1.6 * f), apart = 1 + 0.05 * draws + 0.02 * Math.sin(now / 900 + i) + 0.10 * hurt;
        mesh.position.set(x * k * apart + way * 1.8 * Math.min(f, 1.2) + shakes * Math.sin(now / 17 + i), y * k * apart + drop + 0.05 * Math.sin(now / 760 + i * 1.3), own * k + (f ? 1.4 * Math.min(f, 1.2) : 0.25 * draws));
        mesh.rotation.set(-1.7 * Math.min(f, 0.9), way * 1.2 * Math.min(f, 0.9), Math.sin(i * 5.7) * Math.min(f, 0.9));
        mesh.scale.setScalar(k * Math.max(0.001, 1 - Math.max(0, f - 2.2) * 1.4)); mesh.visible = f < 2.9;
      }
      const burns = broken >= 3 ? 0 : 0.75 + 0.2 * Math.sin(now / 240) + 1.3 * draws + 1.2 * hurt;
      eyes.scale.setScalar(k * (1 + 0.06 * draws)); eyes.visible = burns > 0;
      if (light?.kind === 'glow') light.material.color.setScalar(HELD_GLOW.glow * burns);
      if (paint?.kind === 'paint') paint.material.emissiveIntensity = HELD_GLOW.emissive * (0.12 + 1.1 * burns);
    },
  };
}

/** Clods that go round its feet, roots and all; and while it is under, the ground thrown up over it, coming. */
export function earth(c: Carved): Worn {
  const ROUND = 12, HEAP = 12, N = ROUND + HEAP, kinds = [0, 1, 2].map((i) => many(c, `clod-${i}`, N / 3)), root = new THREE.Group();
  root.add(...kinds.flat());
  let under = 0;
  return {
    root,
    step({ e, wide, lift, now, dt }) {
      const dug = e.missionGone === 'dug';
      root.position.y = -lift; // the earth it came out of stays where it is
      under = ease(under, dug ? 1 : 0, 1 - Math.exp(-dt * 9));
      for (let i = 0; i < N; i++) {
        if (i < ROUND) {
          const a = (now / (dug ? 170 : 950)) * (i % 2 ? 1 : -1) + i * 2.4, r = dug ? 0.9 + (i % 3) * 0.35 : wide * (0.85 + (i % 3) * 0.12), hop = Math.abs(Math.sin(now / (dug ? 90 : 520) + i * 1.7));
          _q.setFromEuler(_e.set(now / 300 + i, i, now / 410));
          _m.compose(_p.set(Math.cos(a) * r, 0.12 + hop * (dug ? 0.75 : 0.62), Math.sin(a) * r), _q, _s.setScalar((2.2 + (i % 4) * 0.9) * (dug ? 1.3 : 1.15)));
        } else {
          // The heap: a ring of five, one of four and three on top, each jolting in its own time.
          const j = i - ROUND, ring = j < 5 ? 0 : j < 9 ? 1 : 2, n = [5, 4, 3][ring], a = (j / n) * Math.PI * 2 + ring, r = [0.86, 0.5, 0.18][ring], jolt = 0.5 + 0.5 * Math.sin(now / 47 + j * 2.1);
          _q.setFromEuler(_e.set(a, j * 1.7 + 0.2 * jolt, 0.4 * jolt));
          _m.compose(_p.set(Math.cos(a) * r, ([0.02, 0.3, 0.56][ring] + 0.1 * jolt) * under - 0.35 * (1 - under), Math.sin(a) * r), _q, _s.setScalar(Math.max(0.001, [6.6, 6, 4.6][ring] * under)));
        }
        lay(kinds[i % 3], (i / 3) | 0);
      }
      for (const meshes of kinds) sent(meshes);
    },
    dispose() { for (const m of kinds.flat()) m.dispose(); },
  };
}

/** A hand's breadth over its shoulder a claw holds what it has stolen, burning in that element's own light; or stands open, waiting. */
export function prize(c: Carved): Worn {
  const material = glowOf(haloPicture(), '#ffffff', 1), core = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })), halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material), root = new THREE.Group();
  const waits = new THREE.Mesh(halo.geometry, glowOf(haloPicture(), SIGNS.thieving.colour, 1.1)), claw = thing(c, 'claw');
  halo.renderOrder = waits.renderOrder = 5;
  root.add(core, halo, waits, claw);
  let have = 0, was = '';
  return {
    root,
    step({ e, tall, wide, now, dt, camera }) {
      const stolen = String(e.missionStolen ?? '');
      if (stolen && stolen !== was) { const l = LIGHT[castOf(stolen)]; material.color.set(l.glow).multiplyScalar(1.5); core.material.color.set(l.glow).lerp(_white, 0.35).multiplyScalar(1.3); }
      was = stolen || was;
      have = ease(have, stolen ? 1 : 0, 1 - Math.exp(-dt * 8));
      root.position.set(wide * 1.25, tall * 0.84 + Math.sin(now / 430) * 0.1, wide * 0.4);
      _q.setFromAxisAngle(UP, -e.rotation).multiply(camera.quaternion);
      halo.quaternion.copy(_q); waits.quaternion.copy(_q);
      const k = Math.max(0.2, tall * 0.1);
      core.scale.setScalar(Math.max(0.001, k * have * (1 + 0.06 * Math.sin(now / 70)))); core.rotation.set(now / 400, now / 300, 0);
      halo.scale.setScalar(Math.max(0.001, k * 6 * have * (1 + 0.12 * Math.sin(now / 90))));
      waits.scale.setScalar(k * 2.6 * (1 - have) + 0.001);
      claw.scale.setScalar(k * (11.5 - 1.6 * have)); claw.rotation.y = now / 1400; claw.position.y = k * 0.2;
    },
    dispose() { material.dispose(); core.geometry.dispose(); core.material.dispose(); halo.geometry.dispose(); (waits.material as THREE.Material).dispose(); },
  };
}

/** Its second life: a broken sun that turns behind its head. As it is spent the sun flies wide and goes out, and it gets up in a shaft of the same light. */
export function spare(c: Carved): Worn {
  const root = new THREE.Group(), sun = thing(c, 'halo'), own = partsOf(c, 'halo'), shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20, 1, true), tetherLight(SIGNS.twice.colour));
  shaft.renderOrder = 5;
  root.add(sun, shaft);
  let rises = 0, left = 1;
  return {
    root,
    step({ e, tall, wide, front, now, dt }) {
      const k = 1 - Math.exp(-dt * 3.4), r = Math.max(wide * 0.95, tall * 0.62) / 0.30, burns = 0.8 + 0.2 * Math.sin(now / 420);
      left = ease(left, e.missionUp ? 0 : 1, k); rises = ease(rises, e.missionGone === 'down' ? 1 : 0, k);
      sun.visible = left > 0.02;
      sun.position.set(0, tall * 0.86 + 1.5 * (1 - left), -front * 0.35); sun.rotation.set(-0.12, 0, now / 2600); sun.scale.setScalar(Math.max(0.001, r * 0.72 * left * (2 - left)));
      for (const p of own) if (p.kind === 'glow') p.material.color.set('#FFD27A').multiplyScalar(HELD_GLOW.glow * burns * left); else if (p.kind === 'paint') p.material.emissiveIntensity = HELD_GLOW.emissive * burns * left;
      shaft.visible = rises > 0.02; shaft.position.y = 3.4 * rises; shaft.scale.set(wide * 0.9 * rises, 7 * rises, wide * 0.9 * rises);
    },
    dispose() { shaft.geometry.dispose(); (shaft.material as THREE.Material).dispose(); },
  };
}

/** The two that stay longest go opposite each other. */
const ROUND_AT = [0, 0.5, 0.25, 0.75];
/** Laughing masks that go round it, as many as it will still come apart into: with each time it does, half of them go with the other half. */
export function faces(c: Carved): Worn {
  const N = 4, meshes = many(c, 'face', N), root = new THREE.Group(), whole = [1, 1, 1, 1];
  root.add(...meshes);
  return {
    root,
    step({ e, tall, wide, now, dt }) {
      const left = 2 * (2 - (Number(e.missionPart) || 0)), k = tall * 0.80;
      for (let i = 0; i < N; i++) {
        const w = whole[i] = ease(whole[i], i < left ? 1 : 0, 1 - Math.exp(-dt * 5)), a = now / 1900 + ROUND_AT[i] * Math.PI * 2, r = wide * (1.12 + 0.8 * (1 - w)), laughs = Math.max(0, Math.sin(now / 1500 + i * 1.6)) ** 8;
        _q.setFromEuler(_e.set(-0.10 + 0.22 * laughs * Math.sin(now / 55), -a + Math.PI / 2, 0.30 * Math.sin(now / 800 + i * 2.1), 'YXZ'));
        _m.compose(_p.set(Math.cos(a) * r, tall * (0.60 + 0.10 * Math.sin(now / 900 + i * 1.7)) + 0.9 * (1 - w), Math.sin(a) * r), _q, _s.setScalar(Math.max(0.001, k * w)));
        lay(meshes, i);
      }
      sent(meshes);
    },
    dispose() { for (const m of meshes) m.dispose(); },
  };
}

const THIRST = new THREE.Color('#2F9BFF'), FED = new THREE.Color('#FF8A2A');
/** The great jar on its back, cold and blue while it is empty. While it drinks, the Hearth's own fire is drawn over in drops and fills it. */
export function jar(c: Carved): Worn {
  const N = 18, root = new THREE.Group(), vessel = new THREE.Group(), fill = thing(c, 'fill'), light = partsOf(c, 'fill')[0];
  const sip = glowOf(haloPicture(), '#FF9A3A', 2.4), drops = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sip, N), halo = glowOf(haloPicture(), SIGNS.thirsting.colour, 1), shine = new THREE.Mesh(drops.geometry, halo);
  drops.frustumCulled = false; drops.renderOrder = shine.renderOrder = 5;
  fill.position.fromArray(c.at.fill);
  vessel.add(thing(c, 'jar'), fill);
  root.add(vessel, drops, shine);
  let drinks = 0, full = 0;
  const at = new THREE.Vector3(), from = new THREE.Vector3();
  return {
    root,
    step({ e, tall, front, now, dt, camera }) {
      drinks = ease(drinks, e.missionDrinks ? 1 : 0, 1 - Math.exp(-dt * 3));
      full = ease(full, 1 - 0.7 ** (Number(e.missionSips) || 0), 1 - Math.exp(-dt * 1.6));
      const k = Math.max(1.5, tall * 0.62) / 0.47, slosh = Math.sin(now / 380) * (0.03 + 0.05 * drinks);
      vessel.scale.setScalar(k); vessel.position.set(0, tall * 0.42, -front * 0.6); vessel.rotation.set(-0.30 + slosh, 0, 0.5 * slosh);
      fill.scale.y = 0.12 + 0.88 * full;
      if (light?.kind === 'glow') light.material.color.copy(THIRST).lerp(FED, Math.min(1, full * 2.2)).multiplyScalar(1.1 + 0.5 * full + 0.15 * Math.sin(now / 160));
      _q.setFromAxisAngle(UP, -e.rotation).multiply(camera.quaternion);
      at.copy(vessel.position); at.y += 0.2 * k;
      shine.position.copy(at); shine.quaternion.copy(_q); shine.scale.setScalar(k * (0.75 + 0.1 * Math.sin(now / (e.missionThirst ? 120 : 380))));
      halo.color.copy(THIRST).lerp(FED, Math.min(1, full * 2.2)).multiplyScalar(0.5 + 0.4 * full);
      drops.visible = drinks > 0.03;
      if (!drops.visible) return;
      // From the fire's top to the jar's mouth, in the body's own turn.
      root.getWorldPosition(from);
      from.set(HEARTH_BRAZIER.x - from.x, HEARTH_Y + 2.6 - from.y, HEARTH_BRAZIER.z - from.z).applyAxisAngle(UP, -e.rotation);
      at.y += 0.24 * k;
      for (let i = 0; i < N; i++) {
        const u = (i / N + now / 1100) % 1, size = (0.62 - 0.34 * u) * drinks;
        _p.lerpVectors(from, at, u); _p.y += Math.sin(u * Math.PI) * 1.2;
        drops.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(size)));
      }
      drops.instanceMatrix.needsUpdate = true;
    },
    dispose() { halo.dispose(); sip.dispose(); drops.geometry.dispose(); drops.dispose(); },
  };
}

/** `n` dark lanterns in one draw. */
export const lanterns = (c: Carved, n: number) => many(c, 'lamp', n);
