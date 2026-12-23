// HubModels.jsx: the village at the Hearth, drawn. The models (scripts/art/build-building.py) load once and are set out
// by render/villageGeometry.js into three meshes: the houses and everything that stands about, the paving, and a simple
// version of the houses for a player far off. With them come the walls, the fire, its sparks and the chimneys' smoke.
// One lazy chunk with three's GLTFLoader (HubRender). A model that fails leaves only its own place empty.
//
// COST near: 2 draws (about 150,000 triangles), 5 with the fire and the smoke; the houses again into the sun's shadow.
// Past FAR_M: one draw of about 5,600 triangles.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surfaceBlockAt } from '../world/climate.js';
import { HEARTH_Y } from '../world/homeAnchor.js';
import { HUB_FIRE, HUB_BUILDINGS, WATCHTOWER } from '../world/hubLayout.js';
import { loadPlace } from './placeModels.js';
import { makePlaceMaterial, hearthFireMaterials } from './placeMaterial.js';
import { hearthGlowRef } from './hearthGlow.js';
import { buildVillage, villageWalls } from './villageGeometry.js';
import { modelCollider, wallCollider, inWall, inStone } from '../world/structureColliders.js';
import { isCaptureMode } from '../devtest/captureMode';
import { me } from '../net/players.js';
import { markShadowWorldChanged } from './shadowSchedule.js';

const FILES = import.meta.glob('./models/building-*.glb', { query: '?url', import: 'default', eager: true });
/** @internal The model file of each kind, for its test. */
export const BUILDING_MODEL_URLS = Object.freeze(Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.match(/building-(\w+)\.glb$/)[1], url])));

/** The square's stone top: a cell at y covers [y, y + 1). */
export const PAD_TOP = HEARTH_Y + 1;
/** Past this the houses are drawn simply. */
const FAR_M = 150;

/** The drawn ground at (x, z): a column's height lies at its middle and the surface half a cell over it; the mesh sags
 *  a few centimetres under that. */
const ground = (x, z) => surfaceBlockAt(x - 0.5, z - 0.5).groundY + 0.45;

/** Every kind's meshes, { kind: { near, far? } }, a prop under its own name; a file that failed is left out. */
export async function loadVillageModels(load = loadPlace) {
  const out = {};
  await Promise.all(Object.entries(BUILDING_MODEL_URLS).map(async ([kind, url]) => {
    try {
      const parts = await load(url);
      if (kind === 'props') for (const [name, g] of Object.entries(parts)) out[name] = { near: g };
      else out[kind] = parts;
    } catch (err) {
      console.warn(`[hub] ${kind} did not load`, err);
    }
  }));
  return out;
}

// Where the fire's tongues stand on its bed: [x, z, size, time], the tall one in the middle.
const TONGUES = [[0, 0, 1, 0], [0.30, 0.10, 0.66, 1.9], [-0.27, 0.16, 0.6, 3.7], [0.05, -0.31, 0.63, 5.2], [-0.16, -0.2, 0.74, 7.7], [0.17, 0.29, 0.52, 9.1]];
/** The fire's tongues in one geometry: teardrops 1 high standing on their fat ends, u round each and v up it. */
function flameGeometry() {
  const pts = [];
  for (let i = 0; i <= 13; i++) {
    const v = i / 13;
    pts.push(new THREE.Vector2(0.36 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.48)), 0.85) * (1 - 0.45 * v) + 0.0005, v));
  }
  const one = new THREE.LatheGeometry(pts, 16);
  const n = one.getAttribute('position').count;
  return mergeGeometries(TONGUES.map((t) => {
    const g = one.clone();
    g.setAttribute('tongue', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => t[i % 4]), 4));
    return g;
  }));
}

/** `n` quads for the smoke or the sparks: from each of `mouths` ([{ p, size }]) in turn. */
function puffGeometry(mouths, each) {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  g.setAttribute('normal', quad.getAttribute('normal'));
  const n = mouths.length * each;
  const base = new Float32Array(n * 3), puff = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const m = mouths[Math.floor(i / each)];
    m.p.toArray(base, i * 3);
    puff.set([((i % each) + 0.4 * ((i * 0.618) % 1)) / each, m.size, (i * 0.618) % 1, 0], i * 4);
  }
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3));
  g.setAttribute('aPuff', new THREE.InstancedBufferAttribute(puff, 4));
  g.instanceCount = n;
  const box = new THREE.Box3().setFromPoints(mouths.map((m) => m.p)).expandByScalar(16);
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}

function Fire({ smoke }) {
  const made = useMemo(() => {
    const kit = hearthFireMaterials();
    const flame = flameGeometry();
    if (!kit) return { flame, outer: new THREE.MeshBasicMaterial({ color: '#FF8A2A', toneMapped: false }) };
    const at = [{ p: new THREE.Vector3(HUB_FIRE.x, PAD_TOP + 0.5, HUB_FIRE.z), size: 1 }];
    return { flame, outer: kit.flame(0), heart: kit.flame(1), sparks: puffGeometry(at, 22), sparkMat: kit.embers(), puffs: smoke.length ? puffGeometry(smoke, 22) : null, puffMat: kit.smoke() };
  }, [smoke]);
  useEffect(() => () => { for (const x of Object.values(made)) x?.dispose?.(); }, [made]);
  const tongue = useRef(null);
  useFrame(() => { if (tongue.current) tongue.current.visible = hearthGlowRef.current > 0.02; });
  return (
    <>
      <group ref={tongue} position={[HUB_FIRE.x, PAD_TOP + 0.38, HUB_FIRE.z]}>
        <mesh name="hearth-flame" geometry={made.flame} material={made.outer} scale={[1.9, 2.5, 1.9]} frustumCulled={false} />
        {made.heart && <mesh geometry={made.flame} material={made.heart} scale={[1.25, 1.55, 1.25]} frustumCulled={false} />}
      </group>
      {made.sparks && <mesh name="hearth-sparks" geometry={made.sparks} material={made.sparkMat} />}
      {made.puffs && <mesh name="village-smoke" geometry={made.puffs} material={made.puffMat} renderOrder={3} />}
    </>
  );
}

export default function HubModels({ load = loadVillageModels }) {
  const [village, setVillage] = useState(null);
  const { world, rapier } = useRapier();
  const paint = useMemo(() => makePlaceMaterial({ lamps: true }), []);
  const near = useRef(null), far = useRef(null);
  useEffect(() => {
    let live = true;
    load().then((models) => {
      if (!live) return;
      const v = buildVillage(models, ground, PAD_TOP);
      for (const g of [v.near, v.floor, v.far]) paint.prepare(g);
      setVillage({ ...v, tower: models.watchtower?.solid });
      markShadowWorldChanged();
    });
    return () => { live = false; };
  }, [load, paint]);
  useEffect(() => {
    if (!village) return undefined;
    const { tower } = village, at = [WATCHTOWER.x, WATCHTOWER.y, WATCHTOWER.z];
    // Each waits for a player it would close on.
    let waiting = isCaptureMode() ? [] : villageWalls(ground, PAD_TOP).map((w) => ({ in: (p) => inWall(w, p), make: () => wallCollider(world, rapier, w) }));
    if (tower && !isCaptureMode()) waiting.push({ in: (p) => inStone(tower, at, 0, p), make: () => modelCollider(world, rapier, tower, at, 0) });
    const walls = [];
    const close = () => {
      const p = me();
      waiting = waiting.filter((w) => w.in(p) || !walls.push(w.make()));
      if (waiting.length === 0) clearInterval(timer);
    };
    const timer = setInterval(close, 250);
    close();
    return () => {
      clearInterval(timer);
      for (const c of walls) if (world.getCollider(c.handle)) world.removeCollider(c, false);
      village.near.dispose(); village.floor.dispose(); village.far.dispose();
    };
  }, [village, world, rapier]);
  useEffect(() => () => paint.material.dispose(), [paint]);
  useFrame(({ camera }) => {
    if (!near.current) return;
    const away = Math.hypot(camera.position.x, camera.position.z) > FAR_M;
    near.current.visible = !away;
    far.current.visible = away;
  });
  if (!village) return null;
  // The village grows its own moss and never a drift: it is lived in.
  const wear = { moss: '#76914C', mossAmount: 0.62, snow: 0, sand: 0 };
  return (
    <group name={`village-${HUB_BUILDINGS.length}`}>
      <group ref={near}>
        <mesh name="village" geometry={village.near} material={paint.material} userData={wear} castShadow receiveShadow />
        <mesh name="village-floor" geometry={village.floor} material={paint.material} userData={wear} receiveShadow />
        <Fire smoke={village.smoke} />
      </group>
      <mesh ref={far} name="village-far" geometry={village.far} material={paint.material} userData={wear} visible={false} />
    </group>
  );
}
