// The ship in the face of the wave that never fell (world/standingWave.ts): she was climbing it when it froze, her keel in the ice, her bow to the crest and her sails full of a
// wind that has gone. Her model comes when somebody is near enough to see her; she is posed once, and then as still as the rest.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PooledLight } from '../render/lightPool.tsx';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { CAUGHT, onWaveAt, STRUCK } from '../world/standingWave.ts';
import { waveHere } from '../world/standingWaveHere.ts';
import { preloadShip } from './ShipBody.tsx';
import { makeShip } from './shipModel.ts';

/** So much larger than the hero's own, how far her waterline is out of the ice, and from how far off she is seen, metres. */
const LARGE = 1.45, UP = 0.9, SEEN = 620;
const SAILING = { set: 1, fill: 0.95, side: 0.5, wheel: 0.4, rudder: 0.3, gunYaw: 0, gunPitch: 0, recoil: 0, night: 0.9 } as const;

/** How she lies in the wave's own frame. */
function berth() {
  const p = new THREE.Vector3(...onWaveAt(CAUGHT.a, CAUGHT.v)), ahead = new THREE.Vector3(...onWaveAt(CAUGHT.a, CAUGHT.v - 0.6)).sub(p).normalize(), up = new THREE.Vector3(1, 0, 0).cross(ahead).normalize();
  ahead.applyAxisAngle(up, CAUGHT.off); up.applyAxisAngle(ahead, CAUGHT.heel);
  const aft = ahead.clone().negate(), turned = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, aft), up, aft));
  return { position: p.addScaledVector(up, UP), quaternion: turned };
}

/** Before the gold in its broken face. */
const glow = (() => { const [x, y, z] = onWaveAt(STRUCK.a, STRUCK.v); return [x, y, z + 7] as [number, number, number]; })();

export function CaughtShip() {
  const group = useRef<THREE.Group>(null), at = useMemo(berth, []), [asked, setAsked] = useState(false), [ship, setShip] = useState<ReturnType<typeof makeShip> | null>(null);
  useEffect(() => {
    if (!asked) return;
    let gone = false, made: ReturnType<typeof makeShip> | null = null;
    preloadShip().then((a) => { if (gone) return; made = makeShip(a); made.pose(SAILING, 7.3); setShip(made); }).catch((err) => console.warn('the ship in the wave did not load', err));
    return () => { gone = true; made?.dispose(); };
  }, [asked]);
  useFrame(({ camera }) => {
    const g = group.current, w = waveHere(), near = w !== null && Math.hypot(camera.position.x - w.x, camera.position.z - w.z) < SEEN;
    if (!g) return;
    g.visible = near;
    if (!w || !near) return;
    g.position.set(w.x, SEA_LEVEL, w.z); g.rotation.y = Math.atan2(w.fx, w.fz);
    if (!asked) setAsked(true);
  });
  return (
    <group ref={group} name="caught-ship" visible={false}>
      {ship && <primitive object={ship.group} position={at.position} quaternion={at.quaternion} scale={LARGE} />}
      {ship && <group position={at.position} quaternion={at.quaternion}><PooledLight position={[0, 7.5, 11]} color="#ffb258" intensity={16} distance={26} decay={1.7} /></group>}
      {ship && <PooledLight position={glow} color="#ffb23e" intensity={42} distance={52} decay={1.5} />}
    </group>
  );
}
