// IsleView.tsx: what goes with a ride on the Isleback (isle.ts): its solid back in the physics world, and the threads of light over the land that whoever
// is up there sees.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stepCarriers } from '../../game/movingGround.ts';
import { realDelta, worldDelta, worldNow } from '../../game/worldClock.ts';
import { attachIsle, isle as beast } from '../../world/islebackHere.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import { once } from '../mend/Seal.tsx';
import { light, streak } from '../glows.ts';
import { roll } from '../../utils/maths.ts';
import type { Isle } from './isle.ts';

const TALL = 150, MOST = 24, NEAR_M = 420;
const thread = once(() => mergeGeometries([streak(1, TALL, 1), streak(1, TALL, 1).rotateY(Math.PI / 2)])!);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export function IsleScene({ isle }: { isle: Isle }) {
  const { world, rapier } = useRapier(), body = useRef<ReturnType<typeof attachIsle> | null>(null), threads = useRef<THREE.InstancedMesh>(null);
  const glow = useMemo(() => light('#FFCF78'), []), seen = useMemo(() => ({ k: 0, of: null as ReturnType<Isle['threads']> | null, feet: [] as number[] }), []);
  useEffect(() => { const b = body.current = attachIsle(world as never, rapier as never); return () => { b.remove(); body.current = null; }; }, [world, rapier]);
  useEffect(() => () => glow.dispose(), [glow]);
  useFrame((state, delta) => {
    // The player's loop moves what they stand on; where it returned early (dead, a panel up), this does.
    stepCarriers(state.clock.elapsedTime, worldDelta(delta));
    const { camera } = state, mesh = threads.current, list = isle.threads();
    if (beast.way?.visit.stops && camera.position.distanceTo(beast.place) < NEAR_M) body.current?.want();
    seen.k += ((isle.on() ? 1 : 0) - seen.k) * (1 - Math.exp(-realDelta(delta) * 1.4));
    if (!mesh) return;
    mesh.visible = seen.k > 0.02 && list.length > 0;
    if (!mesh.visible) return;
    if (seen.of !== list) { seen.of = list; seen.feet = list.map((at) => surfaceBlockAt(at.x, at.z).groundY - 2); }
    mesh.count = Math.min(MOST, list.length);
    for (let i = 0; i < mesh.count; i++) {
      const at = list[i]!, far = Math.hypot(at.x - camera.position.x, at.z - camera.position.z), wide = Math.max(1.6, far * 0.012) * (0.85 + 0.15 * Math.sin(worldNow() / 700 + roll(i, 3) * 6));
      mesh.setMatrixAt(i, _m.compose(_p.set(at.x, seen.feet[i]!, at.z), _q, _s.set(wide, 1, wide)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    glow.opacity = 0.85 * seen.k;
  });
  return <instancedMesh ref={threads} args={[thread(), glow, MOST]} frustumCulled={false} renderOrder={5} visible={false} />;
}
