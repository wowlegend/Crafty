// spoilsViews.tsx — how the spoils of a blood moon look (night/spoils.ts): the coins, all of them in one draw,
// and a lord's crate, tumbling out, squashing as it lands, then rattling under a red-gold beam until it is walked over.
// Every pose is read off the pickup's own age, which runs on the world's clock.
import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LootDrop } from '../ecs/entity.ts';
import { CrateModel } from '../render/CrateModel.tsx';
import { coinsQuery } from './spoils.ts';
import { MAX_XP_ORBS } from '../game/xpOrbStepper.js';

const _coin = new THREE.Object3D();
_coin.rotation.order = 'YXZ';

/** A struck coin: a raised rim round a sunken face, a cube's face stood on its corner in the middle, both sides alike. */
function coinGeometry() {
  const profile: [number, number][] = [[0, 0.013], [0.115, 0.013], [0.128, 0.027], [0.158, 0.027], [0.17, 0.014], [0.17, -0.014], [0.158, -0.027], [0.128, -0.027], [0.115, -0.013], [0, -0.013]];
  const face = new THREE.LatheGeometry(profile.reverse().map(([x, y]) => new THREE.Vector2(x, y)), 20).toNonIndexed();
  const mark = new THREE.CylinderGeometry(0.066, 0.078, 0.05, 4).toNonIndexed();
  for (const g of [face, mark]) {
    g.computeVertexNormals();
    const pos = g.getAttribute('position'), rgb = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      (g === mark || r > 0.12 ? STRUCK : SUNK).toArray(rgb, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  }
  return mergeGeometries([face, mark]);
}
const STRUCK = new THREE.Color('#FFD84A'), SUNK = new THREE.Color('#F09A14');

export function CoinField() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { geometry, material } = useMemo(() => ({
    geometry: coinGeometry(),
    material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.3, emissive: '#7A4A00', emissiveIntensity: 0.7 }),
  }), []);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const coins = coinsQuery.entities, n = Math.min(coins.length, MAX_XP_ORBS);
    mesh.visible = n > 0;
    if (!n) return;
    for (let i = 0; i < n; i++) {
      const c = coins[i];
      _coin.position.copy(c.position);
      _coin.position.y += 0.12;
      _coin.rotation.set(Math.PI / 2, c.spin + c.age * 9, 0);
      _coin.updateMatrix();
      mesh.setMatrixAt(i, _coin.matrix);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geometry, material, MAX_XP_ORBS]} visible={false} frustumCulled={false} />;
}

const CRATE_SCALE = 1.2; // the crate stands clear of the tall grass
const MIDDLE = 0.35 * CRATE_SCALE;
const BEAM_M = 9, HALO_M = 1.7;
const POP_S = 1.05; // about how long it is in the air: it lands as it comes upright
const LAND_S = 0.32;
const RATTLE_EVERY_S = 2.4, RATTLE_S = 0.4;

/** A light that dies toward its far end, as vertex colours: `bright(t)` along `axis` of the geometry, 0 to 1. */
function faded(geometry: THREE.BufferGeometry, colour: string, bright: (x: number, y: number) => number) {
  const pos = geometry.getAttribute('position'), c = new THREE.Color(colour), rgb = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const b = bright(pos.getX(i), pos.getY(i));
    rgb[i * 3] = c.r * b; rgb[i * 3 + 1] = c.g * b; rgb[i * 3 + 2] = c.b * b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}
/** The beam (a hot core in a red sleeve) and the glow behind the crate, one geometry each and one material. */
const makeLights = () => ({
  core: faded(new THREE.CylinderGeometry(0.05, 0.09, BEAM_M, 10, 12, true).translate(0, BEAM_M / 2, 0), '#FFC45A', (x, y) => (1 - y / BEAM_M) ** 1.6),
  sleeve: faded(new THREE.CylinderGeometry(0.42, 0.26, BEAM_M, 14, 12, true).translate(0, BEAM_M / 2, 0), '#FF3A1C', (x, y) => 0.42 * (1 - y / BEAM_M) ** 1.3),
  halo: faded(new THREE.RingGeometry(0.01, HALO_M, 28, 6), '#FF6A26', (x, y) => 0.7 * Math.max(0, 1 - Math.hypot(x, y) / HALO_M) ** 2),
  material: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
});
let lights: ReturnType<typeof makeLights> | null = null;
const beamLights = () => (lights ??= makeLights());

export const CrateDropRender = memo(({ entity }: { entity: LootDrop }) => {
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null), beam = useRef<THREE.Group>(null), halo = useRef<THREE.Mesh>(null);
  const l = useMemo(beamLights, []);
  const glow = useMemo(() => l.material.clone(), [l]);
  useEffect(() => () => glow.dispose(), [glow]);
  useFrame(({ camera }) => {
    const b = body.current;
    if (!root.current || !b || !beam.current || !halo.current) return;
    root.current.position.copy(entity.position);
    const since = entity.landedAt === undefined ? -1 : entity.age - entity.landedAt;
    b.position.set(0, 0, 0);
    b.scale.setScalar(CRATE_SCALE);
    if (since < 0) {
      const k = Math.min(1, entity.age / POP_S), turn = (1 - (1 - k) ** 1.7) * Math.PI * 2;
      // It turns about its middle, not its foot.
      b.rotation.set(turn, 0, 0);
      b.position.set(0, MIDDLE - Math.cos(turn) * MIDDLE, -Math.sin(turn) * MIDDLE);
    } else {
      const squash = since < LAND_S ? Math.sin((since / LAND_S) * Math.PI) * 0.26 * (1 - since / LAND_S) : 0;
      b.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6).multiplyScalar(CRATE_SCALE);
      const into = since % RATTLE_EVERY_S - (RATTLE_EVERY_S - RATTLE_S);
      const shake = into > 0 ? Math.sin((into / RATTLE_S) * Math.PI) : 0;
      b.rotation.set(0, 0, Math.sin(since * 46) * 0.055 * shake);
      b.position.y = Math.abs(Math.sin(since * 23)) * 0.045 * shake;
    }
    const lit = since < 0 ? 0 : Math.min(1, since / 0.35);
    beam.current.visible = lit > 0;
    beam.current.scale.set(1, 1 - (1 - lit) ** 3 || 0.001, 1);
    // The halo faces the eye from behind the crate, so the ground's slope never cuts it.
    halo.current.quaternion.copy(camera.quaternion);
    halo.current.position.copy(entity.position).sub(camera.position).setY(0).normalize().multiplyScalar(0.5).setY(0.45);
    glow.opacity = lit * (0.86 + 0.14 * Math.sin(entity.age * 3.1));
  });
  return (
    <group ref={root}>
      <group rotation={[0, (entity.spin ?? 0) + Math.PI, 0]}><group ref={body} scale={CRATE_SCALE}><CrateModel /></group></group>
      <group ref={beam} visible={false}>
        <mesh geometry={l.core} material={glow} />
        <mesh geometry={l.sleeve} material={glow} />
        <mesh ref={halo} geometry={l.halo} material={glow} />
      </group>
    </group>
  );
});
