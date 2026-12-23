// StandsView.tsx: the seven stands behind the great ring (stands.ts) and the small statues that come up on them. Gold runs
// through a stand's stone as its statue comes; once all seven have, a light stands over each for as long as they would hold a fall.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { HOME_RING } from '../../world/hubLayout.ts';
import { LANDMARK_WEAR } from '../../world/landmarkDesigns.ts';
import { loadPlace, type Place } from '../../render/placeModels.ts';
import { makePlaceMaterial } from '../../render/placeMaterial.ts';
import { markShadowWorldChanged } from '../../render/shadowSchedule.ts';
import FILE from '../../render/models/small-statues.glb?url';
import { me } from '../../net/players.ts';
import { Burst } from '../Burst.tsx';
import type { Look } from '../pieces.tsx';
import { ease, mendedSteps, once } from '../mend/Seal.tsx';
import { GOLD, light, patch, smooth, streak } from './glows.ts';
import { COME, SEVEN, STAND, standAt, type Small, type Stands } from './stands.ts';

const DRAWN_M = 90, FOOT = 1.2;
const DUST: Look = { kind: 'rock', color: '#AFA28C', tile: 0.8 };

/** A round stand: a foot in the ground, a waist and a cap, one mesh, its middle on the origin. */
const block = once(() => {
  const line = [[STAND.r, -FOOT], [STAND.r, 0.12], [STAND.r - 0.05, 0.17], [STAND.r - 0.13, 0.2], [STAND.r - 0.13, STAND.h - 0.2], [STAND.r - 0.05, STAND.h - 0.16], [STAND.r - 0.02, STAND.h - 0.13], [STAND.r - 0.02, STAND.h - 0.03], [STAND.r - 0.05, STAND.h], [0, STAND.h]];
  const g = new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 28).toNonIndexed();
  g.computeVertexNormals();
  return g;
});
/** The light over each of the seven: a pool on the cap and two tall lights crossed. */
const over = once(() => mergeGeometries([patch(1.6).rotateX(-Math.PI / 2).translate(0, STAND.h + 0.03, 0), streak(1.3, 2.6, 0.5).translate(0, STAND.h, 0), streak(1.3, 2.6, 0.5).rotateY(Math.PI / 2).translate(0, STAND.h, 0)].map((g) => g.toNonIndexed()))!);

let asked: Promise<{ parts: Place; skin: THREE.Material }> | null = null;
const small = () => asked ??= loadPlace(FILE).then((parts) => {
  const { material, prepare } = makePlaceMaterial();
  for (const g of Object.values(parts)) prepare(g!);
  return { parts, skin: material };
}).catch((err) => { asked = null; throw err; });

function One({ id, at, stands, shape, skin, glow }: { id: Small; at: ReturnType<typeof standAt>; stands: Stands; shape: THREE.BufferGeometry | undefined; skin: THREE.Material | undefined; glow: THREE.Material }) {
  const foot = useRef<THREE.Mesh>(null), figure = useRef<THREE.Mesh>(null), lamp = useRef<THREE.Mesh>(null), stood = useRef(false);
  const [up, setUp] = useState(() => stands.age(id) > 0);
  const wear = LANDMARK_WEAR.meadow ?? LANDMARK_WEAR.plains!;
  useFrame(() => {
    const t = stands.age(id);
    if ((t > 0) !== up) setUp(t > 0);
    if (foot.current) foot.current.userData.mended = t < 0 ? -1 : ease((t - COME.gold) / (COME.over - COME.gold));
    if (lamp.current) lamp.current.visible = (glow as THREE.MeshBasicMaterial).opacity > 0.004;
    const f = figure.current;
    if (!f || (stood.current && t > COME.over)) return;
    f.visible = t > 0;
    if (t <= 0) return;
    const k = smooth(t / COME.rise);
    // Up through the cap, turning to look the right way, and a last small settle.
    f.position.y = STAND.h - 0.03 - (1 - k) * 1.8;
    f.rotation.y = (1 - k) * 2.4;
    f.scale.setScalar(1 + 0.05 * Math.sin(Math.min(1, Math.max(0, (t - COME.rise) / 350)) * Math.PI));
    if (t > COME.over) { stood.current = true; markShadowWorldChanged(); }
  });
  return (
    <group position={[at.x, at.y, at.z]} rotation={[0, at.yaw, 0]}>
      <mesh ref={foot} geometry={block()} material={mendedSteps()} castShadow receiveShadow dispose={null} />
      {up && shape && skin && <mesh ref={figure} name={`small-${id}`} geometry={shape} material={skin} castShadow receiveShadow visible={false} dispose={null} userData={{ moss: wear.moss, mossAmount: 0.35, snow: 0, sand: 0 }} />}
      {up && <mesh ref={lamp} geometry={over()} material={glow} visible={false} dispose={null} renderOrder={5} />}
      <Burst when={() => { const t = stands.age(id); return t > 0 && t < 4000 ? worldNow() - t + 250 : -1; }} n={14} ring={0.42} up={2.4} out={0.9} size={0.07} secs={1.1} look={DUST} position={[0, STAND.h, 0]} />
      <RigidBody key={String(up)} type="fixed" colliders={false}><CylinderCollider args={up ? [0.95, STAND.r - 0.08] : [STAND.h / 2, STAND.r - 0.04]} position={[0, up ? 0.95 : STAND.h / 2, 0]} /></RigidBody>
    </group>
  );
}

export function StandsScene({ stands }: { stands: Stands }) {
  const [near, setNear] = useState(''), [model, setModel] = useState<{ parts: Place; skin: THREE.Material } | null>(null), looked = useRef(0);
  const [glow] = useState(() => light(GOLD, 0));
  useEffect(() => () => glow.dispose(), [glow]);
  useFrame((_, delta) => {
    const night = useGameStore.getState().isDay === false, bright = stands.ready() ? (night ? 0.42 : 0.12) * (0.88 + 0.12 * Math.sin(worldNow() / 900)) : 0;
    glow.opacity += (bright - glow.opacity) * Math.min(1, worldDelta(delta) * 0.8);
    if (looked.current++ % 15) return;
    const p = me(), here = Math.hypot(p.x - HOME_RING.x, p.z - HOME_RING.z) < DRAWN_M ? `${HOME_RING.x},${HOME_RING.y},${HOME_RING.z}` : '';
    if (here !== near) setNear(here);
  });
  const any = useGameStore((s) => !!s.missions?.stands);
  useEffect(() => {
    let live = true;
    if (near && any && !model) small().then((m) => { if (live) setModel(m); }, (err) => console.warn('[stands] the small statues did not load', err));
    return () => { live = false; };
  }, [near, any, model]);
  if (!near) return null;
  return <group key={near}>{stands.places().map((at, i) => <One key={SEVEN[i]} id={SEVEN[i]} at={at} stands={stands} shape={model?.parts[SEVEN[i]]} skin={model?.skin} glow={glow} />)}</group>;
}
