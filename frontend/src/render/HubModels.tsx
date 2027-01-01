// HubModels.tsx: the village at the Hearth, drawn. The models (scripts/art/build-building.py) load once and a worker lays
// them out (render/villageLaid.ts): each house, everything that stands about, the paving, and a simple version of the houses
// for a player far off. With them come the walls, the fire, its sparks and the chimneys' smoke.
// One lazy chunk (HubRender). A model that fails leaves only its own place empty.
//
// COST near: 9 draws (about 150,000 triangles) of which only what is in view is drawn, 12 with the fire and the smoke; the
// houses again into the sun's shadow.
// Past FAR_M: one draw of about 5,600 triangles.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { HUB_FIRE, HUB_BUILDINGS } from '../world/hubLayout.ts';
import { HUB_LANES } from '../world/hubDressing.ts';
import { lawOf } from '../world/law.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { laidWays, readyVillage } from './placeModels.ts';
import { SMALL } from './small.ts';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { createGroundIndex } from '../world/groundIndex.ts';
import { createPlaceNodeMaterial } from './placeNodeMaterial.ts';
import { hearthFireNodes } from './hearthFireNode.ts';
import { hearthGlowRef, villageLamps } from './hearthGlow.ts';
import { paintLampGround } from './lampLight.ts';
import { fireLight, villageLights } from './villageLaid.ts';
import { streetLamps, type StreetLamp } from './wetStreet.ts';
import { drawFor, landDrawn as ground, PAD_TOP, steppingStones, villageColumns, villageSmoke, villageSolids, villageThings, type Thing } from './villageGeometry.ts';
import { setRoofs } from './groundMapNode.ts';
import { me } from '../net/players.ts';
import { meetVillage, wakesHere } from './firstVillage.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';
import { meanwhile } from './stagedDraws.ts';

const FILES = import.meta.glob<string>('./models/building-*.glb', { query: '?url', import: 'default', eager: true });
/** @internal The model file of each kind, for its test. */
export const BUILDING_MODEL_URLS = Object.freeze(Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.match(/building-(\w+)\.glb$/)![1], url])));

/** Past this the houses are drawn simply. */
const FAR_M = 150;

/** The village's models, begun with this module where the player wakes at home: a worker has them ready while the land is being made. */
const ready = () => { const { chest: _, ...urls } = BUILDING_MODEL_URLS; return readyVillage(urls, SMALL); }; // drops/Chests.tsx has the chest
let early = wakesHere() ? ready() : undefined;
const villageModels = () => { const one = early ?? ready(); early = undefined; return one; };

// The fire's sheets of flame about its middle: [x, z, metres across, metres high, how bright].
const FLAMES = [[0, 0, 1.7, 2.2, 0.9], [0.26, 0.14, 1.15, 1.45, 0.75], [-0.28, 0.1, 1.1, 1.55, 0.75], [0.04, -0.3, 1.2, 1.35, 0.7], [-0.1, 0.3, 0.95, 1.05, 0.7], [0.36, -0.12, 0.8, 0.95, 0.65]];
/** They as one geometry: a quad each (render/hearthFireNode.ts). */
function flameGeometry() {
  const g = puffGeometry(FLAMES.map(([x, z]) => ({ p: new THREE.Vector3(HUB_FIRE.x + x, PAD_TOP + 0.24, HUB_FIRE.z + z), size: 1 })), 1);
  FLAMES.forEach(([, , wide, high, bright], i: number) => g.getAttribute('aPuff').array.set([i * 0.37, wide, high, bright], i * 4));
  return g;
}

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
    const { flame, embers, smoke: rising } = hearthFireNodes;
    const at = [{ p: new THREE.Vector3(HUB_FIRE.x, PAD_TOP + 0.5, HUB_FIRE.z), size: 1 }];
    return { flame: flameGeometry(), flameMat: flame(), sparks: puffGeometry(at, 30), sparkMat: embers(), puffs: smoke.length ? puffGeometry(smoke, 22) : null, puffMat: rising() };
  }, [smoke]);
  useEffect(() => () => { for (const x of Object.values(made)) x?.dispose?.(); }, [made]);
  const tongue = useRef<THREE.Mesh>(null);
  useFrame(() => { if (tongue.current) tongue.current.visible = hearthGlowRef.current > 0.02; });
  return (
    <>
      <mesh ref={tongue} name="hearth-flame" geometry={made.flame} material={made.flameMat} renderOrder={2} />
      <mesh name="hearth-sparks" geometry={made.sparks} material={made.sparkMat} />
      {made.puffs && <mesh name="village-smoke" geometry={made.puffs} material={made.puffMat} renderOrder={3} />}
    </>
  );
}

type Village = Awaited<ReturnType<ReturnType<typeof readyVillage>>> & { things: Thing[]; smoke: Mouth[]; lights: StreetLamp[] };
/** How a village light burns this frame, 0 to 1: placeNodeMaterial.ts burnsAt, for one light. */
const burning = ({ p }: StreetLamp) => (Math.hypot(p.x - HUB_FIRE.x, p.z - HUB_FIRE.z) < villageLamps.front ? villageLamps.to : 1 - villageLamps.to);
const villageParts = (v: Village) => [v.about, v.floor, v.far, ...v.houses.map(({ geometry }) => geometry)];

/** `index`: the ground as monsters read it (world/groundIndex.ts). */
export default function HubModels({ index }: { index?: Pick<ReturnType<typeof createGroundIndex>, 'setWalls'> | null }) {
  const [village, setVillage] = useState<Village | null>(null);
  const [ways, setWays] = useState<THREE.BufferGeometry | null>(null), winter = useGameStore((s) => lawOf(s.worldSeed) === 'winter');
  const { world, rapier } = useRapier();
  const paint = useMemo(() => createPlaceNodeMaterial({ lamps: true }), []), stands = useMemo(() => meanwhile(createPlaceNodeMaterial({ lamps: true, opens: true }), paint), [paint]);
  const near = useRef<THREE.Group>(null), far = useRef<THREE.Mesh>(null);
  useEffect(() => {
    let live = true;
    const things = villageThings(ground, PAD_TOP);
    void villageModels()(things, PAD_TOP).then((laid) => {
      if (!live) return;
      const lamps = villageLights(things), fire = fireLight(PAD_TOP);
      paintLampGround(lamps, fire, ground, PAD_TOP);
      setVillage({ ...laid, things, smoke: villageSmoke(things), lights: [...lamps, fire] });
      markShadowWorldChanged();
    });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!village) return undefined;
    // Each waits for a player it would close on, but not for one held over it until it is there (player/place.ts).
    let waiting = villageSolids(world, rapier, village, ground, PAD_TOP);
    index?.setWalls(...villageColumns());
    setRoofs(village.roofs?.getAttribute('position').array);
    const walls: RAPIER.Collider[] = [];
    const close = () => {
      const p = me(), held = useGameStore.getState().resumeSpawn?.stood;
      waiting = waiting.filter((w) => (!held && w.in(p)) || !walls.push(w.make()));
      if (waiting.length === 0) clearInterval(timer);
    };
    const timer = setInterval(close, 250);
    close();
    return () => {
      clearInterval(timer);
      setRoofs(null);
      for (const c of walls) if (world.getCollider(c.handle)) world.removeCollider(c, false);
      for (const g of villageParts(village)) g.dispose();
    };
  }, [village, world, rapier, index]);
  useEffect(() => {
    if (!village) return undefined;
    const taken = steppingStones(village.things, village.floor);
    taken(useGameStore.getState().worldBlocks);
    return useGameStore.subscribe((s, was) => { if (s.worldBlocks !== was.worldBlocks) taken(s.worldBlocks); });
  }, [village]);
  // The ways lie on the land as it is drawn, so they wait for its chunks.
  useEffect(() => {
    if (!village) return undefined;
    let made: THREE.BufferGeometry | null = null, live = true;
    const lay = () => {
      const level = useGameStore.getState().getMobGroundLevel;
      if (!level || !HUB_LANES.every(({ way }) => way.every(([x, z]) => Number.isFinite(level(x, z))))) return;
      clearInterval(timer);
      void laidWays(village.things, (x, z) => { const y = level(x, z); return y !== null && Number.isFinite(y) ? y : ground(x, z); }, PAD_TOP).then((laid) => { if (live) setWays(made = laid); else laid.dispose(); });
    };
    const timer = setInterval(lay, 400);
    lay();
    return () => { live = false; clearInterval(timer); setWays(null); made?.dispose(); };
  }, [village]);
  useEffect(() => () => { paint.dispose(); stands.dispose(); }, [paint, stands]);
  useFrame(({ camera }) => {
    if (!near.current || !far.current) return;
    meetVillage(near.current);
    const away = Math.hypot(camera.position.x, camera.position.z) > FAR_M;
    near.current.visible = !away;
    far.current.visible = away;
    if (away || !village) return;
    streetLamps(village.lights, camera, burning);
    for (const { geometry } of village.houses) drawFor(geometry, geometry.boundingSphere!.center.distanceTo(camera.position) - geometry.boundingSphere!.radius);
    for (const g of [village.about, village.floor]) drawFor(g, g.boundingSphere!.center.distanceTo(camera.position) - g.boundingSphere!.radius);
  });
  if (!village) return null;
  // The village grows its own moss and never a drift: it is lived in.
  // Where winter never ends (world/law.ts) its roofs lie deep in snow, and the square is trodden half bare.
  const wear = { moss: '#76914C', mossAmount: winter ? 0.2 : 0.62, snow: winter ? 0.97 : 0, sand: 0 }, trodden = { ...wear, snow: wear.snow * 0.55 };
  return (
    <group name={`village-${HUB_BUILDINGS.length}`}>
      <group ref={near}>
        {village.houses.map(({ kind, geometry }) => <mesh key={kind} name={`village-${kind}`} geometry={geometry} material={stands} userData={wear} castShadow receiveShadow />)}
        <mesh name="village-about" geometry={village.about} material={stands} userData={wear} castShadow receiveShadow />
        <mesh name="village-floor" geometry={village.floor} material={paint} userData={trodden} receiveShadow />
        {ways && <mesh name="village-ways" geometry={ways} material={paint} userData={trodden} receiveShadow />}
        <Fire smoke={village.smoke} />
      </group>
      <mesh ref={far} name="village-far" geometry={village.far} material={paint} userData={wear} visible={false} />
    </group>
  );
}
