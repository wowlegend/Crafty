// LandmarkModels.tsx: the landmarks, drawn: one mesh to a landmark in sight, all on one material, so that a turn of the camera
// costs what it shows (some 12 draws). A kind's file loads the first time one comes into sight; near, the full model is drawn
// and is a wall, far the simple one. Over the last of its reach a landmark grows from nothing: dithered out, it is a column of
// black specks against the sky. The list is remade when the player crosses a REBUILD_M cell, never on a frame.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { farWaits } from './farWaits.ts';
import { getClimateSeed } from '../world/climate.ts';
import { greatOnesFound, landmarksInSight, type Mark } from '../world/landmarkField.ts';
import { nearestShrine } from '../world/shrines.ts';
import { LANDMARK_DESIGNS, LANDMARK_WEAR, placedLandmarksVersion, type LandmarkKind } from '../world/landmarkDesigns.ts';
import { loadPlace } from './placeModels.ts';
import { untilItComes } from '../utils/askAgain.ts';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Triple } from '../types/place.ts';
import type { GameState } from '../store/gameState.ts';
import { modelCollider, bodyInStone } from '../world/structureColliders.ts';
import { me } from '../net/players.ts';
import { worldHears } from '../net/role.ts';
import { createPlaceNodeMaterial } from './placeNodeMaterial.ts';
import { lairStands } from './lair/Lair.ts';
import { isRuin, leavesFromAfar, ruinShape, ruinsHere, type RuinHere } from './trees/ruinsHere.ts';
import { hearthFireNodes } from './hearthFireNode.ts';
import { worldNow } from '../game/worldClock.ts';
import { springStone } from './hotspringLook.ts';
import { HotSprings } from './HotSprings.tsx';
import { springHere, springShapes } from './hotspringShape.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';
import { skyFrameRef } from './mood.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';

const FILES = import.meta.glob<string>('./models/landmark-*.glb', { query: '?url', import: 'default', eager: true });

const REBUILD_M = 8;
/** Nearer than this one is fetched at once, and a dozen more on the skyline, over a megabyte, after a phone's first blow. */
const AT_ONCE_M = 400;
const GUIDE_CHUNKS = 16;
/** Within this of a landmark's furthest wall it is solid: past the ground the player's own physics reads. */
const SOLID_M = 60;
/** How long the gold takes to rise through a shrine as it wakes. */
const MENDS_MS = 4200;
/** Half how wide the cut stone is that holds a landmark's star (placeNodeMaterial.ts `star`). */
const HEART_R: Partial<Record<LandmarkKind, number>> = { shrine: 1.35, spire: 2.2 };
/** Those whose walls are laid in courses (placeNodeMaterial.ts `laid` and `axis`; the numbers are scripts/art/build-landmark.py's). */
const COURSES: Partial<Record<LandmarkKind, { laid: readonly number[]; axis?: readonly number[] }>> = {
  beacon: { laid: [15, 18] }, spire: { laid: [18, -20], axis: [0, -13.5, 9.5, -4] }, bridge: { laid: [-1, -20] }, guardian: { laid: [-2, 3.4] },
};
/** The light of the nearest lantern that hangs by a road (`waypost`): so far it reaches, and so far off it still counts, metres. */
const LANTERN_M = 17, LANTERN_FROM_M = 60;
/** Past this a landmark's shadow falls nowhere the sun's maps cover. */
const SHADOW_M = 170;
/** Within this what grows on one is real trees and ivy (trees/ruins.ts), and past it the simple leaves it was made with. */
const GREEN_M = 1000;

interface Parts { near: THREE.BufferGeometry; far: THREE.BufferGeometry; solid: THREE.BufferGeometry; /** The simple one without its leaves, where real ones grow in their stead (the near one is made without). */ bare?: THREE.BufferGeometry }
const WOOD = 0, NO_PICTURE = 15;
/** A simple model without what grows on it: its leaves, which wear no photograph and move in the wind, and the trunk and roots they stood on. */
function bareStone(g: THREE.BufferGeometry) {
  const fx = g.getAttribute('fx').array, from = g.index!.array, kept: number[] = [], out = new THREE.BufferGeometry();
  for (let i = 0; i < from.length; i += 3) {
    const layer = fx[from[i] * 4] % 16;
    if (layer !== WOOD && !(layer === NO_PICTURE && fx[from[i] * 4 + 2] > 0)) kept.push(from[i], from[i + 1], from[i + 2]);
  }
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setIndex(kept);
  out.boundingSphere = g.boundingSphere;
  return out;
}
/** A crystal that hangs in the air gives its own light at any hour (`fx.w` 0, placeNodeMaterial.ts): the bronze that an inlay in old stone is by day made a black lump of it. */
function wakes(g: THREE.BufferGeometry, [x, y, z]: Triple) {
  const p = g.getAttribute('position'), fx = g.getAttribute('fx').array;
  for (let i = 0; i < p.count; i++) if (fx[i * 4 + 1] > 0 && Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) < 5) { fx[i * 4 + 3] = 0; fx[i * 4 + 1] *= 0.5; } // its facets still show
}
/** Each kind's geometries, asked for until they come: null while they load. */
function createLibrary(onLoad: () => void) {
  const kinds = new Map<LandmarkKind, { parts: Parts | null }>();
  return {
    asked: (kind: LandmarkKind) => kinds.has(kind),
    get(kind: LandmarkKind) {
      let k = kinds.get(kind);
      if (!k) {
        const made: { parts: Parts | null } = { parts: null };
        k = made;
        kinds.set(kind, made);
        const file = FILES[`./models/landmark-${kind}.glb`];
        // A warm spring is made of numbers and has no file.
        (kind === 'hotspring' ? springShapes() : file ? untilItComes(() => loadPlace(file)) : Promise.reject(new Error('no model file')))
          .then(({ near, far, solid }) => {
            if (!near || !far || !solid) throw new Error('a mesh of it is missing');
            if (kind === 'loft') for (const g of [near, far]) wakes(g, LANDMARK_DESIGNS.loft.star as Triple);
            made.parts = { near, far, solid, ...(isRuin(kind) ? { bare: bareStone(far) } : {}) };
            onLoad();
          })
          .catch((err) => console.warn(`[landmarks] ${kind} did not load`, err));
      }
      return k.parts;
    },
    dispose() {
      for (const { parts } of kinds.values()) if (parts) for (const g of [parts.near, parts.far, parts.solid, parts.bare]) g?.dispose();
      kinds.clear();
    },
  };
}

const STARS = 64;
const COLD = [0.55, 0.78, 1.0], EMBER = [1.0, 0.62, 0.22], VIOLET = [0.72, 0.25, 1.0];
/** The far lights' quads: one instanced draw, its instances written when the list is remade. */
function createStars() {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  for (const name of ['position', 'uv', 'normal']) g.setAttribute(name, quad.getAttribute(name));
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(STARS * 3), 3));
  g.setAttribute('aPuff', new THREE.InstancedBufferAttribute(new Float32Array(STARS * 4), 4));
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, hearthFireNodes.star());
  mesh.name = 'landmark-lights';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}
type Stars = ReturnType<typeof createStars>;
/** A landmark that is a light of the First Kindlers sleeps cold until it is relit; a ruin's marks are ember; the lair's
 *  is its own, and shows by day too. */
function writeStar(stars: Stars, n: number, m: Mark, at: THREE.Vector3) {
  if (n >= STARS) return n;
  const tint = m.kind === 'lair' ? VIOLET : m.lit || LANDMARK_DESIGNS[m.kind].light === null ? EMBER : COLD;
  at.toArray(stars.geometry.getAttribute('aBase').array as Float32Array, n * 3);
  (stars.geometry.getAttribute('aPuff').array as Float32Array).set([tint[0] * m.fade, tint[1] * m.fade, tint[2] * m.fade, m.kind === 'lair' || m.lit ? 0.25 : m.guide ? 0.4 : 0], n * 4);
  return n + 1;
}

const UP = new THREE.Vector3(0, 1, 0);
const star = new THREE.Vector3();

export default function LandmarkModels() {
  const group = useRef<THREE.Group>(null);
  const { world, rapier } = useRapier();
  const state = useMemo(() => {
    const s = {
      solid: createPlaceNodeMaterial({ opens: true }), spring: null as ReturnType<typeof springStone> | null, drawn: new Map<string, THREE.Mesh>(), walls: new Map<string, RAPIER.Collider>(),
      /** A shrine being mended before the player's eyes, and when it began. */
      mending: new Map<THREE.Mesh, number>(),
      key: '', lit: null as GameState['litShrines'] | null, stale: true, green: 0, stars: createStars(), library: createLibrary(() => { s.stale = true; }), lantern: Object.assign(makeLightRequest(), { distance: LANTERN_M, decay: 1.4, lightsHands: false }), hung: false,
    };
    return s;
  }, []);
  useEffect(() => { state.lantern.anchor = new THREE.Object3D(); state.lantern.color.set('#FFB25E'); return registerPooledLight(state.lantern) as () => void; }, [state]);
  useEffect(() => () => {
    for (const c of state.walls.values()) if (world.getCollider(c.handle)) world.removeCollider(c, false);
    state.walls.clear();
    state.library.dispose();
    state.solid.dispose();
    state.spring?.dispose();
    springHere.at = null;
    state.stars.geometry.dispose();
    state.stars.material.dispose();
  }, [state, world]);

  useFrame(() => {
    const g = group.current;
    const { playerPosition: p, litShrines, resumeSpawn } = useGameStore.getState();
    if (!g || !p) return;
    for (const [mesh, since] of state.mending) {
      const k = mesh.userData.mended = Math.min(1, (worldNow() - since) / MENDS_MS);
      if (k === 1) state.mending.delete(mesh);
    }
    // It is lit at dusk, as those of the village are, and its flame is never quite still.
    const dark = state.hung ? 1 - THREE.MathUtils.smoothstep(skyFrameRef.current.sunDir[1], -0.06, 0.16) : 0, t = worldNow() / 1000;
    state.lantern.intensity = dark * 26 * (0.93 + 0.05 * Math.sin(t * 7.1) + 0.04 * Math.sin(t * 12.7 + 1));
    const key = `${Math.floor(p.x / REBUILD_M)},${Math.floor(p.z / REBUILD_M)},${getClimateSeed()},${placedLandmarksVersion()},${farWaits()}`;
    if (!state.stale && state.key === key && state.lit === litShrines && state.green === ruinsHere.drawn.size) return;
    if (!greatOnesFound(p.x, p.z, 3)) return; // those found before stand meanwhile
    state.key = key; state.lit = litShrines; state.stale = false; state.green = ruinsHere.drawn.size;
    const seen = new Set<string>();
    const green: RuinHere[] = [];
    let casters = false;
    let stars = 0;
    // The next shrine still dark is what the player is led to: it stands on the skyline however far, its light awake by day.
    const lit: readonly string[] = litShrines || [];
    const next = worldHears('night.holdShrine') && nearestShrine(p.x, p.z, GUIDE_CHUNKS, lit.length ? (k) => lit.includes(k) : null);
    const guide = next ? `${next.cx}_${next.cz}` : null;
    let spring: Mark | null = null, springM = Infinity, lanternM = LANTERN_FROM_M;
    state.hung = false;
    for (const m of landmarksInSight(p.x, p.z, lit, guide)) {
      m.guide = m.key === guide;
      const dist = Math.hypot(m.x - p.x, m.z - p.z);
      if (dist > AT_ONCE_M && !m.guide && !state.library.asked(m.kind) && farWaits()) continue; // what waits is the fetching: one that stands stays as one walks off
      const parts = state.library.get(m.kind);
      if (!parts) continue;
      const design = LANDMARK_DESIGNS[m.kind];
      seen.add(m.key);
      if (m.kind === 'hotspring' && dist < springM) { spring = m; springM = dist; }
      stars = writeStar(state.stars, stars, m, star.fromArray(design.star).applyAxisAngle(UP, m.yaw).add({ x: m.x, y: m.y, z: m.z }));
      if (m.kind === 'waypost' && dist < lanternM && state.lantern.anchor) { lanternM = dist; state.hung = true; state.lantern.anchor.position.copy(star); state.lantern.anchor.position.y += 0.1; }
      let mesh = state.drawn.get(m.key);
      if (!mesh) {
        const wear = LANDMARK_WEAR[m.biome] ?? LANDMARK_WEAR.plains!;
        mesh = new THREE.Mesh(parts.far, m.kind === 'hotspring' ? state.spring ??= springStone() : state.solid);
        mesh.name = `landmark-${m.kind}`;
        mesh.position.set(m.x, m.y, m.z);
        mesh.rotation.y = m.yaw;
        mesh.receiveShadow = true;
        Object.assign(mesh.userData, COURSES[m.kind], { star: [...design.star, HEART_R[m.kind] ?? 0], moss: wear.moss, mossAmount: wear.amount, snow: wear.snow, sand: wear.sand, leaves: leavesFromAfar(m.kind, m.biome), grown: isRuin(m.kind) ? 1 : 0, torn: m.kind === 'loft' ? 1 : 0 });
        mesh.updateMatrixWorld();
        mesh.matrixAutoUpdate = false;
        state.drawn.set(m.key, mesh);
        g.add(mesh);
      }
      const size = m.fade * (2 - m.fade);
      let { far } = parts;
      if (parts.bare && dist < GREEN_M && isRuin(m.kind)) {
        const shape = ruinShape(m.kind, m.biome);
        green.push({ shape, kind: m.kind, leaf: leavesFromAfar(m.kind, m.biome), x: m.x, y: m.y, z: m.z, yaw: m.yaw, size });
        if (ruinsHere.drawn.has(shape)) far = parts.bare;
      }
      mesh.geometry = dist < design.near ? parts.near : far;
      if (m.kind === 'lair') mesh.visible = !lairStands(g, mesh, dist, design.near, () => { state.stale = true; });
      if (mesh.scale.x !== size) { mesh.scale.setScalar(size); mesh.updateMatrix(); mesh.updateMatrixWorld(true); }
      mesh.userData.lit = m.lit ? 1 : 0;
      // A sleeping shrine is cracked; woken, its stones are mended in gold (mendedGold.ts), before the eyes of who woke it.
      if (m.kind === 'shrine') {
        if (m.lit && mesh.userData.mended === 0) state.mending.set(mesh, worldNow());
        else if (!state.mending.has(mesh)) mesh.userData.mended = m.lit ? 1 : 0;
      }
      const casts = dist < SHADOW_M + design.reach;
      if (casts !== mesh.castShadow || casts) casters = true;
      mesh.castShadow = casts;
      const near = dist < SOLID_M + design.reach;
      const wall = state.walls.get(m.key);
      if (near && !wall) {
        const at: Triple = [m.x, m.y, m.z];
        // A save, or a friend's call, can stand a player inside the stone: it closes once they are out. One who stood on it is held until it is there.
        if (!resumeSpawn?.stood && bodyInStone(parts.solid, at, m.yaw, me())) state.stale = true;
        else state.walls.set(m.key, modelCollider(world, rapier, parts.solid, at, m.yaw, m.kind === 'hotspring' ? 'hill' : 'stone'));
      } else if (!near && wall) {
        if (world.getCollider(wall.handle)) world.removeCollider(wall, false);
        state.walls.delete(m.key);
      }
    }
    for (const [k, mesh] of state.drawn) {
      if (seen.has(k)) continue;
      g.remove(mesh);
      mesh.dispose(); // its stone is every landmark's: only this frees what the card holds for the mesh
      state.drawn.delete(k);
      const wall = state.walls.get(k);
      if (wall && world.getCollider(wall.handle)) world.removeCollider(wall, false);
      state.walls.delete(k);
    }
    springHere.at = spring;
    ruinsHere.tell(green);
    state.stars.geometry.instanceCount = stars;
    for (const name of ['aBase', 'aPuff']) state.stars.geometry.getAttribute(name).needsUpdate = true;
    if (casters) markShadowWorldChanged();
  });
  return <><group ref={group}><primitive object={state.stars} /></group><HotSprings /></>;
}
