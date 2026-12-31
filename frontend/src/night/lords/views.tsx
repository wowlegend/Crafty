// views.tsx: the lords in the world (world/Terrain.tsx LordSlot): tonight's in the fire, whoever stands, the stones of those that fell, and the lamps of
// one who wears a lord's gift.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { lampsAt } from '../../arms/lordGifts.ts';
import { wornPower } from '../../game/relics.ts';
import { worldNow } from '../../game/worldClock.ts';
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { FireWorld } from '../fireViews.tsx';
import { Fighters } from './Gear.tsx';
import { glowOf, haloPicture } from './looks.ts';
import { Stones } from './StonesView.tsx';
import { Vision } from './Vision.tsx';

/** The Borrowed Lamps about whoever wears them: those that still burn. */
function OwnLamps() {
  const worn = useGameStore((s) => wornPower(s, 'lamps') > 0 && s.isAlive !== false);
  return worn ? <Circling /> : null;
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function Circling() {
  const ref = useRef<THREE.InstancedMesh>(null), [geometry, material] = useMemo(() => [new THREE.PlaneGeometry(1, 1), glowOf(haloPicture(), '#A98BFF', 2.2)] as const, []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const p = me(), now = worldNow();
    let n = 0;
    lampsAt.forEach((at, i) => {
      const lit = Math.min(1, Math.max(0, (now - at) / 400));
      if (!lit) return;
      const a = now / 1300 + (i / lampsAt.length) * Math.PI * 2;
      mesh.setMatrixAt(n++, _m.compose(_p.set(p.x + Math.cos(a) * 1.05, p.y - 0.35 + Math.sin(now / 500 + i) * 0.1, p.z + Math.sin(a) * 1.05), camera.quaternion, _s.setScalar(0.42 * lit)));
    });
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geometry, material, 3]} frustumCulled={false} renderOrder={5} />;
}

export const LordWorld = () => <><Vision /><Stones /><Fighters /><OwnLamps /><FireWorld /></>;
