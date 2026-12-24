// HubModels.tsx: the village at the Hearth, drawn. The models (scripts/art/build-building.py) load once and are set out
// by render/villageGeometry.ts: each house, everything that stands about, the paving, and a simple version of the houses
// for a player far off. With them come the walls, the fire, its sparks and the chimneys' smoke.
// One lazy chunk with three's GLTFLoader (HubRender). A model that fails leaves only its own place empty.
//
// COST near: 9 draws (about 150,000 triangles) of which only what is in view is drawn, 12 with the fire and the smoke; the
// houses again into the sun's shadow.
// Past FAR_M: one draw of about 5,600 triangles.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { surfaceBlockAt } from '../world/climate.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { HUB_FIRE, HUB_BUILDINGS, WATCHTOWER } from '../world/hubLayout.ts';
import { HUB_LANES } from '../world/hubDressing.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { turn } from '../utils/turns.ts';
import { loadPlace } from './placeModels.ts';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point, Triple } from '../types/place.ts';
import type { createGroundIndex } from '../world/groundIndex.ts';
import { makePlaceMaterial, hearthFireMaterials } from './placeMaterial.ts';
import { hearthGlowRef } from './hearthGlow.ts';
import { buildVillage, villageColumns, villageRoofs, villageWalls, WALL_FOOT_M, WALL_TOP_M, type Models } from './villageGeometry.ts';
import { modelCollider, wallCollider, inWall, inStone } from '../world/structureColliders.ts';
import { me } from '../net/players.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';

const FILES = import.meta.glob<string>('./models/building-*.glb', { query: '?url', import: 'default', eager: true });
/** @internal The model file of each kind, for its test. */
export const BUILDING_MODEL_URLS = Object.freeze(Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.match(/building-(\w+)\.glb$/)![1], url])));

/** The square's stone top: a cell at y covers [y, y + 1). */
export const PAD_TOP = HEARTH_Y + 1;
/** Past this the houses are drawn simply. */
const FAR_M = 150;

/** The drawn ground at (x, z): a column's height lies at its middle and the surface half a cell over it; the mesh sags
 *  a few centimetres under that. */
const ground = (x: number, z: number) => surfaceBlockAt(x - 0.5, z - 0.5).groundY + 0.45;

/** Every kind's meshes, a prop under its own name; a file that failed is left out. */
export async function loadVillageModels(load: (url: string) => ReturnType<typeof loadPlace> = loadPlace): Promise<Models> {
  const out: Models = {};
  await Promise.all(Object.entries(BUILDING_MODEL_URLS).map(async ([kind, url]) => {
    try {
      const parts = await load(url);
      if (kind === 'props') for (const [name, g] of Object.entries(parts)) out[name] = { near: g };
      else if (kind !== 'chest') out[kind] = parts; // render/Chests.tsx has its own
    } catch (err) {
      console.warn(`[hub] ${kind} did not load`, err);
    }
  }));
  return out;
}

// The fire's sheets of flame about its middle: [x, z, metres across, metres high, how bright].
const FLAMES = [[0, 0, 1.7, 2.2, 0.9], [0.26, 0.14, 1.15, 1.45, 0.75], [-0.28, 0.1, 1.1, 1.55, 0.75], [0.04, -0.3, 1.2, 1.35, 0.7], [-0.1, 0.3, 0.95, 1.05, 0.7], [0.36, -0.12, 0.8, 0.95, 0.65]];
/** They as one geometry: a quad each (render/hearthFireNode.ts flameMaterial). */
function flameGeometry() {
  const g = puffGeometry(FLAMES.map(([x, z]) => ({ p: new THREE.Vector3(HUB_FIRE.x + x, PAD_TOP + 0.24, HUB_FIRE.z + z), size: 1 })), 1);
  FLAMES.forEach(([, , wide, high, bright], i: number) => g.getAttribute('aPuff').array.set([i * 0.37, wide, high, bright], i * 4));
  return g;
}
/** Under WebGL, a plain teardrop. */
const plainFlame = () => new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i: number) => new THREE.Vector2(0.75 * Math.pow(Math.sin(Math.PI * Math.pow(i / 13, 0.48)), 0.85) * (1 - 0.45 * i / 13) + 0.0005, (i / 13) * 2)), 14)
  .translate(HUB_FIRE.x, PAD_TOP + 0.38, HUB_FIRE.z);

/** `n` quads for the smoke or the sparks: from each of `mouths` in turn. */
interface Mouth { p: THREE.Vector3; size: number }
function puffGeometry(mouths: readonly Mouth[], each: number) {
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

function Fire({ smoke }: { smoke: readonly Mouth[] }) {
  const made = useMemo(() => {
    const kit = hearthFireMaterials();
    if (!kit) return { flame: plainFlame(), flameMat: new THREE.MeshBasicMaterial({ color: '#FF8A2A', toneMapped: false }) };
    const at = [{ p: new THREE.Vector3(HUB_FIRE.x, PAD_TOP + 0.5, HUB_FIRE.z), size: 1 }];
    return { flame: flameGeometry(), flameMat: kit.flame(), sparks: puffGeometry(at, 30), sparkMat: kit.embers(), puffs: smoke.length ? puffGeometry(smoke, 22) : null, puffMat: kit.smoke() };
  }, [smoke]);
  useEffect(() => () => { for (const x of Object.values(made)) x?.dispose?.(); }, [made]);
  const tongue = useRef<THREE.Mesh>(null);
  useFrame(() => { if (tongue.current) tongue.current.visible = hearthGlowRef.current > 0.02; });
  return (
    <>
      <mesh ref={tongue} name="hearth-flame" geometry={made.flame} material={made.flameMat} renderOrder={2} />
      {made.sparks && <mesh name="hearth-sparks" geometry={made.sparks} material={made.sparkMat} />}
      {made.puffs && <mesh name="village-smoke" geometry={made.puffs} material={made.puffMat} renderOrder={3} />}
    </>
  );
}

const villageParts = (v: ReturnType<typeof buildVillage>) => [v.about, v.floor, v.far, ...v.houses.map(({ geometry }) => geometry)];

/** `index`: the ground as monsters read it (world/groundIndex.ts). */
type Village = ReturnType<typeof buildVillage> & { tower?: THREE.BufferGeometry; roofs: THREE.BufferGeometry | null };
export default function HubModels({ index, load = loadVillageModels }: { index?: Pick<ReturnType<typeof createGroundIndex>, 'setWalls'> | null; load?: () => Promise<Models> }) {
  const [village, setVillage] = useState<Village | null>(null);
  const [ways, setWays] = useState<THREE.BufferGeometry | null>(null);
  const { world, rapier } = useRapier();
  const paint = useMemo(() => makePlaceMaterial({ lamps: true }), []), stands = useMemo(() => makePlaceMaterial({ lamps: true, opens: true }), []);
  const near = useRef<THREE.Group>(null), far = useRef<THREE.Mesh>(null);
  useEffect(() => {
    let live = true;
    load().then(async (models) => {
      await turn();
      if (!live) return;
      const v = buildVillage(models, ground, PAD_TOP);
      await turn();
      const roofs = villageRoofs(models, ground, PAD_TOP);
      for (const g of villageParts(v)) paint.prepare(g);
      await turn();
      if (!live) return;
      setVillage({ ...v, tower: models.watchtower?.solid, roofs });
      markShadowWorldChanged();
    });
    return () => { live = false; };
  }, [load, paint]);
  useEffect(() => {
    if (!village) return undefined;
    const { tower, roofs } = village, at: Triple = [WATCHTOWER.x, WATCHTOWER.y, WATCHTOWER.z];
    // Each waits for a player it would close on.
    let waiting = villageWalls(ground, PAD_TOP).map((w) => ({ in: (p: Point) => inWall(w, p), make: () => wallCollider(world, rapier, w) }));
    if (tower) waiting.push({ in: (p: Point) => inStone(tower, at, 0, p), make: () => modelCollider(world, rapier, tower, at, 0, true) });
    if (roofs) waiting.push({ in: () => false, make: () => modelCollider(world, rapier, roofs, [0, 0, 0], 0, true) });
    index?.setWalls(villageColumns(ground, PAD_TOP), PAD_TOP + WALL_FOOT_M, PAD_TOP + WALL_TOP_M);
    const walls: RAPIER.Collider[] = [];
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
      for (const g of villageParts(village)) g.dispose();
    };
  }, [village, world, rapier, index]);
  // The ways lie on the land as it is drawn, so they wait for its chunks.
  useEffect(() => {
    if (!village) return undefined;
    let made: THREE.BufferGeometry | null = null;
    const lay = () => {
      const level = useGameStore.getState().getMobGroundLevel;
      if (!level || !HUB_LANES.every(({ way }) => way.every(([x, z]) => Number.isFinite(level(x, z))))) return;
      clearInterval(timer);
      made = paint.prepare(village.ways((x: number, z: number) => { const y = level(x, z); return y !== null && Number.isFinite(y) ? y : ground(x, z); }));
      setWays(made);
    };
    const timer = setInterval(lay, 400);
    lay();
    return () => { clearInterval(timer); setWays(null); made?.dispose(); };
  }, [village, paint]);
  useEffect(() => () => { paint.material.dispose(); stands.material.dispose(); }, [paint, stands]);
  useFrame(({ camera }) => {
    if (!near.current || !far.current) return;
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
        {village.houses.map(({ kind, geometry }) => <mesh key={kind} name={`village-${kind}`} geometry={geometry} material={stands.material} userData={wear} castShadow receiveShadow />)}
        <mesh name="village-about" geometry={village.about} material={stands.material} userData={wear} castShadow receiveShadow />
        <mesh name="village-floor" geometry={village.floor} material={paint.material} userData={wear} receiveShadow />
        {ways && <mesh name="village-ways" geometry={ways} material={paint.material} userData={wear} receiveShadow />}
        <Fire smoke={village.smoke} />
      </group>
      <mesh ref={far} name="village-far" geometry={village.far} material={paint.material} userData={wear} visible={false} />
    </group>
  );
}
