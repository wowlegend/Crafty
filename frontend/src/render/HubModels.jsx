// HubModels.jsx: the village at the Hearth, drawn. The models (scripts/art/build-building.py) load once and are set out
// by render/villageGeometry.js into three meshes: the houses and everything that stands about, the paving, and a simple
// version of the houses for a player far off. With them come the walls, the fire, its sparks and the chimneys' smoke.
// One lazy chunk with three's GLTFLoader (HubRender). A model that fails leaves only its own place empty.
//
// COST near: 2 draws (about 150,000 triangles), 5 with the fire and the smoke; the houses again into the sun's shadow.
// Past FAR_M: one draw of 9,000 triangles.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { surfaceBlockAt } from '../world/climate.js';
import { HEARTH_Y } from '../world/homeAnchor.js';
import { HUB_FIRE, HUB_BUILDINGS } from '../world/hubLayout.js';
import { loadPlace } from './placeModels.js';
import { makePlaceMaterial, hearthFireMaterials } from './placeMaterial.js';
import { hearthGlowRef } from './hearthGlow.js';
import { buildVillage, villageWalls } from './villageGeometry.js';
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

/** A teardrop 1 high standing on its fat end, u round it and v up it. */
function flameGeometry() {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const v = i / 14;
    pts.push(new THREE.Vector2(0.5 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.52)), 0.8) * (1 - 0.35 * v) + 0.0005, v));
  }
  return new THREE.LatheGeometry(pts, 22);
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
    return { flame, outer: kit.flame(0), heart: kit.flame(1), sparks: puffGeometry(at, 22), sparkMat: kit.embers(), puffs: smoke.length ? puffGeometry(smoke, 13) : null, puffMat: kit.smoke() };
  }, [smoke]);
  useEffect(() => () => { for (const x of Object.values(made)) x?.dispose?.(); }, [made]);
  const tongue = useRef(null);
  useFrame(() => { if (tongue.current) tongue.current.visible = hearthGlowRef.current > 0.02; });
  return (
    <>
      <group ref={tongue} position={[HUB_FIRE.x, PAD_TOP + 0.38, HUB_FIRE.z]}>
        <mesh name="hearth-flame" geometry={made.flame} material={made.outer} scale={[1.75, 2.35, 1.75]} frustumCulled={false} />
        {made.heart && <mesh geometry={made.flame} material={made.heart} scale={[1.05, 1.45, 1.05]} frustumCulled={false} />}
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
      setVillage(v);
      markShadowWorldChanged();
    });
    return () => { live = false; };
  }, [load, paint]);
  useEffect(() => {
    if (!village) return undefined;
    const walls = villageWalls(ground, PAD_TOP).map((w) => world.createCollider(rapier.ColliderDesc.cuboid(...w.half).setTranslation(w.p.x, w.p.y, w.p.z).setRotation(w.q)));
    return () => {
      for (const c of walls) if (c.isValid()) world.removeCollider(c, false);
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
