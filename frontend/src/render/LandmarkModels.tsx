// LandmarkModels.tsx: the landmarks, drawn. One mesh to a landmark in sight, all of them on one shared material. Over the
// last of its reach a landmark grows from nothing, a few pixels high in the haze: dithered out, it was a column of black
// specks against the sky. So three culls each against the view and a turn of the
// camera costs what it shows. A model's file loads the first time a landmark of its kind comes into sight; the full
// model is drawn near and the simple one far (world/landmarkDesigns.js `near`), and the near ones are walls.
//
// COST: about 40 in sight all round, a dozen of them in view: 12 draws and some 15,000 triangles for the horizon, and
// 4,000 to 19,000 more for each one near; the far lights are one more draw of at most STARS quads. The list is remade when the player crosses a REBUILD_M cell, never on a frame.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { getClimateSeed } from '../world/climate.ts';
import { landmarksInSight } from '../world/landmarkField.ts';
import { nearestShrine } from '../world/shrines.ts';
import { LANDMARK_DESIGNS, LANDMARK_WEAR, placedLandmarksVersion } from '../world/landmarkDesigns.ts';
import { loadPlace } from './placeModels.ts';
import { modelCollider, inStone } from '../world/structureColliders.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { me } from '../net/players.ts';
import { makePlaceMaterial, hearthFireMaterials } from './placeMaterial.ts';
import { worldNow } from '../game/worldClock.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';

const FILES = import.meta.glob('./models/landmark-*.glb', { query: '?url', import: 'default', eager: true });

const REBUILD_M = 8;
const GUIDE_CHUNKS = 16;
/** Within this of a landmark's furthest wall it is solid: past the ground the player's own physics reads. */
const SOLID_M = 60;
/** Past this a landmark's shadow falls nowhere the sun's maps cover. */
/** How long the gold takes to rise through a shrine as it wakes. */
const MENDS_MS = 4200;
const SHADOW_M = 170;

/** One kind's geometries, asked for once: { near, far, solid } or null while they load or if they failed. */
function createLibrary(prepare, onLoad) {
  const kinds = new Map();
  return {
    get(kind) {
      let k = kinds.get(kind);
      if (!k) {
        k = { parts: null };
        kinds.set(kind, k);
        const file = FILES[`./models/landmark-${kind}.glb`];
        (file ? loadPlace(file) : Promise.reject(new Error('no model file')))
          .then((parts) => {
            prepare(parts.near); prepare(parts.far);
            k.parts = parts;
            onLoad();
          })
          .catch((err) => console.warn(`[landmarks] ${kind} did not load`, err));
      }
      return k.parts;
    },
    dispose() {
      for (const { parts } of kinds.values()) if (parts) { parts.near.dispose(); parts.far.dispose(); parts.solid.dispose(); }
      kinds.clear();
    },
  };
}

const STARS = 64;
const COLD = [0.55, 0.78, 1.0], EMBER = [1.0, 0.62, 0.22], VIOLET = [0.72, 0.25, 1.0];
/** The far lights' quads: one instanced draw, its instances written when the list is remade. Null under WebGL. */
function createStars() {
  const kit = hearthFireMaterials();
  if (!kit) return null;
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  for (const name of ['position', 'uv', 'normal']) g.setAttribute(name, quad.getAttribute(name));
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(STARS * 3), 3));
  g.setAttribute('aPuff', new THREE.InstancedBufferAttribute(new Float32Array(STARS * 4), 4));
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, kit.star());
  mesh.name = 'landmark-lights';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}
/** A landmark that is a light of the First Kindlers sleeps cold until it is relit; a ruin's marks are ember; the lair's
 *  is its own, and shows by day too. */
function writeStar(stars, n: number, m, at) {
  if (n >= STARS) return n;
  const tint = m.kind === 'lair' ? VIOLET : m.lit || LANDMARK_DESIGNS[m.kind].light === null || m.kind === 'guardian' ? EMBER : COLD;
  at.toArray(stars.geometry.getAttribute('aBase').array, n * 3);
  stars.geometry.getAttribute('aPuff').array.set([tint[0] * m.fade, tint[1] * m.fade, tint[2] * m.fade, m.kind === 'lair' || m.lit ? 0.25 : m.guide ? 0.4 : 0], n * 4);
  return n + 1;
}

const UP = new THREE.Vector3(0, 1, 0);
const star = new THREE.Vector3();

export default function LandmarkModels() {
  const group = useRef(null);
  const { world, rapier } = useRapier();
  const state = useMemo(() => {
    const solid = makePlaceMaterial();
    const s = { solid: solid.material, drawn: new Map(), walls: new Map(), mending: new Map(), key: '', stale: true };
    s.stars = createStars();
    s.library = createLibrary(solid.prepare, () => { s.stale = true; });
    return s;
  }, []);
  useEffect(() => () => {
    for (const c of state.walls.values()) if (world.getCollider(c.handle)) world.removeCollider(c, false);
    state.walls.clear();
    state.library.dispose();
    state.solid.dispose();
    state.stars?.geometry.dispose();
    state.stars?.material.dispose();
  }, [state, world]);

  useFrame(() => {
    const g = group.current;
    const { playerPosition: p, litShrines } = useGameStore.getState();
    if (!g || !p) return;
    for (const [mesh, since] of state.mending) {
      const k = mesh.userData.mended = Math.min(1, (worldNow() - since) / MENDS_MS);
      if (k === 1) state.mending.delete(mesh);
    }
    const key = `${Math.floor(p.x / REBUILD_M)},${Math.floor(p.z / REBUILD_M)},${getClimateSeed()},${placedLandmarksVersion()}`;
    if (!state.stale && state.key === key && state.lit === litShrines) return;
    state.key = key; state.lit = litShrines; state.stale = false;
    const seen = new Set();
    let casters = false;
    let stars = 0;
    // The next shrine still dark is what the player is led to: it stands on the skyline however far, its light awake by day.
    const lit = litShrines || [];
    const next = nearestShrine(p.x, p.z, GUIDE_CHUNKS, lit.length ? (k) => lit.includes(k) : null);
    const guide = next ? `${next.cx}_${next.cz}` : null;
    for (const m of landmarksInSight(p.x, p.z, lit, guide)) {
      m.guide = m.key === guide;
      const parts = state.library.get(m.kind);
      if (!parts) continue;
      const design = LANDMARK_DESIGNS[m.kind];
      const dist = Math.hypot(m.x - p.x, m.z - p.z);
      seen.add(m.key);
      if (state.stars) stars = writeStar(state.stars, stars, m, star.fromArray(design.star).applyAxisAngle(UP, m.yaw).add({ x: m.x, y: m.y, z: m.z }));
      let mesh = state.drawn.get(m.key);
      if (!mesh) {
        const wear = LANDMARK_WEAR[m.biome] || LANDMARK_WEAR.plains;
        mesh = new THREE.Mesh(parts.far, state.solid);
        mesh.name = `landmark-${m.kind}`;
        mesh.position.set(m.x, m.y, m.z);
        mesh.rotation.y = m.yaw;
        mesh.receiveShadow = true;
        Object.assign(mesh.userData, { moss: wear.moss, mossAmount: wear.amount, snow: wear.snow, sand: wear.sand });
        mesh.updateMatrixWorld();
        mesh.matrixAutoUpdate = false;
        state.drawn.set(m.key, mesh);
        g.add(mesh);
      }
      mesh.geometry = dist < design.near ? parts.near : parts.far;
      const size = m.fade * (2 - m.fade);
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
        const at = [m.x, m.y, m.z];
        // A save, or a friend's call, can stand a player inside the stone: it closes once they are out.
        if (isCaptureMode()) continue;
        if (inStone(parts.solid, at, m.yaw, me())) state.stale = true;
        else state.walls.set(m.key, modelCollider(world, rapier, parts.solid, at, m.yaw));
      } else if (!near && wall) {
        if (world.getCollider(wall.handle)) world.removeCollider(wall, false);
        state.walls.delete(m.key);
      }
    }
    for (const [k, mesh] of state.drawn) {
      if (seen.has(k)) continue;
      g.remove(mesh);
      state.drawn.delete(k);
      const wall = state.walls.get(k);
      if (wall && world.getCollider(wall.handle)) world.removeCollider(wall, false);
      state.walls.delete(k);
    }
    if (state.stars) {
      state.stars.geometry.instanceCount = stars;
      for (const name of ['aBase', 'aPuff']) state.stars.geometry.getAttribute(name).needsUpdate = true;
    }
    if (casters) markShadowWorldChanged();
  });
  return <group ref={group}>{state.stars && <primitive object={state.stars} />}</group>;
}
