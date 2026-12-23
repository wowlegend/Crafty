// bloodSpoils.jsx — what falls out of a blood moon's monsters (systems/_npcShared.js): the coins, all of them in one draw,
// and a lord's crate, tumbling out, squashing as it lands, then rattling under a red-gold beam until it is walked over.
// Every pose is read off the pickup's own age, which runs on the world's clock.
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CrateModel } from './CrateModel.jsx';
import { coinsQuery } from '../systems/_npcShared.js';
import { MAX_XP_ORBS } from '../game/xpOrbStepper.js';

const _coin = new THREE.Object3D();
_coin.rotation.order = 'YXZ';

export function CoinField() {
  const ref = useRef(null);
  const [geometry, material] = useMemo(() => [
    new THREE.CylinderGeometry(0.17, 0.17, 0.045, 18),
    new THREE.MeshStandardMaterial({ color: '#FFC02E', roughness: 0.3, metalness: 0.35, emissive: '#B45A00', emissiveIntensity: 0.65 }),
  ], []);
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

const BEAM_M = 9;
const POP_S = 1.05; // about how long it is in the air: it lands as it comes upright
const LAND_S = 0.32;
const RATTLE_EVERY_S = 2.4, RATTLE_S = 0.4;

/** A light that dies toward its far end, as vertex colours: `bright(t)` along `axis` of the geometry, 0 to 1. */
function faded(geometry, colour, bright) {
  const pos = geometry.getAttribute('position'), c = new THREE.Color(colour), rgb = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const b = bright(pos.getX(i), pos.getY(i));
    rgb[i * 3] = c.r * b; rgb[i * 3 + 1] = c.g * b; rgb[i * 3 + 2] = c.b * b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}
let lights = null;
/** The beam (a hot core in a red sleeve) and its pool on the ground, one geometry each and one material. */
const beamLights = () => (lights ??= {
  core: faded(new THREE.CylinderGeometry(0.05, 0.09, BEAM_M, 10, 12, true).translate(0, BEAM_M / 2, 0), '#FFC45A', (x, y) => (1 - y / BEAM_M) ** 1.6),
  sleeve: faded(new THREE.CylinderGeometry(0.42, 0.26, BEAM_M, 14, 12, true).translate(0, BEAM_M / 2, 0), '#FF3A1C', (x, y) => 0.42 * (1 - y / BEAM_M) ** 1.3),
  pool: faded(new THREE.CircleGeometry(1.7, 28), '#FF5A20', (x, y) => (Math.hypot(x, y) < 0.01 ? 0.75 : 0)).rotateX(-Math.PI / 2),
  material: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
});

export const CrateDropRender = React.memo(({ entity }) => {
  const root = useRef(null), body = useRef(null), beam = useRef(null);
  const l = useMemo(beamLights, []);
  const glow = useMemo(() => l.material.clone(), [l]);
  useEffect(() => () => glow.dispose(), [glow]);
  useFrame(() => {
    if (!root.current) return;
    root.current.position.copy(entity.position);
    const b = body.current, since = entity.landedAt === undefined ? -1 : entity.age - entity.landedAt;
    b.position.set(0, 0, 0);
    b.scale.set(1, 1, 1);
    if (since < 0) {
      const k = Math.min(1, entity.age / POP_S), turn = (1 - (1 - k) ** 1.7) * Math.PI * 2;
      // It turns about its middle, not its foot.
      b.rotation.set(turn, 0, 0);
      b.position.set(0, 0.35 - Math.cos(turn) * 0.35, -Math.sin(turn) * 0.35);
    } else {
      const squash = since < LAND_S ? Math.sin((since / LAND_S) * Math.PI) * 0.26 * (1 - since / LAND_S) : 0;
      b.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
      const into = since % RATTLE_EVERY_S - (RATTLE_EVERY_S - RATTLE_S);
      const shake = into > 0 ? Math.sin((into / RATTLE_S) * Math.PI) : 0;
      b.rotation.set(0, 0, Math.sin(since * 46) * 0.055 * shake);
      b.position.y = Math.abs(Math.sin(since * 23)) * 0.045 * shake;
    }
    const lit = since < 0 ? 0 : Math.min(1, since / 0.35);
    beam.current.visible = lit > 0;
    beam.current.scale.set(1, 1 - (1 - lit) ** 3 || 0.001, 1);
    glow.opacity = lit * (0.86 + 0.14 * Math.sin(entity.age * 3.1));
  });
  return (
    <group ref={root}>
      <group rotation={[0, entity.spin + Math.PI, 0]}><group ref={body}><CrateModel /></group></group>
      <group ref={beam} visible={false}>
        <mesh geometry={l.core} material={glow} />
        <mesh geometry={l.sleeve} material={glow} />
        <mesh geometry={l.pool} material={glow} position={[0, 0.05, 0]} />
      </group>
    </group>
  );
});
