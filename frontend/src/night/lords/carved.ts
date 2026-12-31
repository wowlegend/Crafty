// carved.ts: what a lord carries that is matter and not light, cut in the forge (scripts/art/forge/arms/lord_gear.py): an old king's face in stone, shards of a
// gilded mirror, a broken sun, a claw round what was stolen, torn earth, dark lanterns. Each is written by hand every frame from the lord's own fields (Gear.tsx).
import * as THREE from 'three';
import type { Mob } from '../../ecs/entity.ts';
import { castOf, LIGHT } from '../../powers/elements.ts';
import { heldParts, HELD_GLOW, heldSky, type HeldParts } from '../../render/heldLook.ts';
import gearUrl from '../../render/models/lord-gear.glb?url';
import { glowOf, haloPicture, mirrorGlass, tetherLight } from './looks.ts';
import { SIGNS } from './signs.ts';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), _white = new THREE.Color('#ffffff');
export const ease = (v: number, to: number, k: number) => v + (to - v) * k;

/** What a worn thing is told each frame: the body, its size as drawn, how tall it stands over its foot, how far its sides and its front are from its middle, and the time. */
export interface Told { readonly e: Mob; size: number; tall: number; wide: number; front: number; now: number; dt: number; camera: THREE.Camera }
export interface Worn { readonly root: THREE.Object3D; step(t: Told): void; dispose(): void }

export { gearUrl };
/** Fetch it while the lord is still a shape in the fire, so that it stands armed. */
export const fetchGear = () => import('../../render/handModel.tsx').then((kit) => kit.loadHeldModel(gearUrl)).catch(() => {});

/** The forge's file as this lord wears it: its materials are its own, its shapes the file's. */
export type Carved = HeldParts;
export const carve = (gltf: Parameters<typeof heldParts>[0]): Carved => heldParts(gltf, { floor: 0.24, sky: heldSky() });
export const uncarve = (c: Carved) => { for (const p of c.parts) p.material.dispose(); };

const partsOf = (c: Carved, node: string) => c.parts.filter((p) => p.node === node);
/** One of the file's things as a mesh of its own. */
function thing(c: Carved, node: string) {
  const g = new THREE.Group();
  for (const p of partsOf(c, node)) { const m = new THREE.Mesh(p.geometry, p.material); m.castShadow = m.receiveShadow = p.kind === 'paint'; g.add(m); }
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
    step({ e, tall, wide, now, dt }) {
      open = ease(open, e.missionOpen ? 1 : 0, 1 - Math.exp(-dt * (e.missionOpen ? 7 : 2.4)));
      cracked.value = open;
      for (let i = 0; i < N; i++) {
        const a = now / 1700 + (i / N) * Math.PI * 2, r = wide * (1.08 + 0.9 * open), y = tall * 0.52 * (1 - open) + 0.12 * open + Math.sin(now / 700 + i * 1.9) * 0.12 * (1 - open);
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
    step({ e, tall, front, now, dt }) {
      if (e.missionOpen && !open) at0 = now - 1; // no nought: it would begin again every frame
      open = e.missionOpen ? Math.min(1, (now - at0) / 640) : Math.max(0, open - dt * 1.6);
      const down = open * open, k = Math.max(1.7, tall * 0.94) / 0.80, breath = 1 + 0.02 * Math.sin(now / 900), z = front * 1.02 + 0.30, low = 0.372 * k + 0.05;
      pieces.forEach(({ mesh, at: [x, y, own], turn }, i) => {
        const bob = Math.sin(now / 760 + i * 1.3) * 0.02 * k * 0.3 * (1 - down);
        mesh.position.set(x * k * (breath + 0.35 * down), ease(low + y * k * breath + bob, 0.05 * k, down), z + own * k + (0.35 + 0.5 * ((i * 0.37) % 1)) * down * k * 0.4);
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

/** Clods that go round its feet, roots and all; and while it is under, the ground thrown up over it, coming. */
export function earth(c: Carved): Worn {
  const ROUND = 12, HEAP = 12, N = ROUND + HEAP, kinds = [0, 1, 2].map((i) => many(c, `clod-${i}`, N / 3)), root = new THREE.Group();
  root.add(...kinds.flat());
  let under = 0;
  return {
    root,
    step({ e, wide, now, dt }) {
      const dug = e.missionGone === 'dug';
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

/** `n` dark lanterns in one draw. */
export const lanterns = (c: Carved, n: number) => many(c, 'lamp', n);
