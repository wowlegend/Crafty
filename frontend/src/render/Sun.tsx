import { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { skyFrameRef } from './mood.ts';
import { createSunNodeMaterial } from './SkyLife.tsx';

// The sun as an object: what the light shafts are cast from. It rides the frame's `sunDir` at a fixed distance from the
// camera and hides once it is under the horizon. Its colour is the SUN's, never the key light's, which is the moon's
// from the moment the sun touches the horizon.
//
// The dome paints the sun's face behind the clouds (render/skyDomeNodeMaterial.ts), so this ball sits on a layer the world's camera does not draw:
// only the shafts' own pass sees it, dimmed by the clouds in front of it. It stands past the farthest land, so a ridge a kilometre off still
// blocks its shafts.
const SUN_HIDE_Y = -0.05;
const SHAFTS_ONLY = 31;
const AWAY = 2850;

export const Sun = ({ onReady }: { onReady: (sun: THREE.Mesh) => void }) => {
  const ref = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const _dir = useMemo(() => new THREE.Vector3(), []);
  const material = useMemo(createSunNodeMaterial, []);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.layers.set(SHAFTS_ONLY);
    onReady(ref.current);
  }, [onReady]);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const f = skyFrameRef.current; // the published copy: read, never retained across frames
    _dir.fromArray(f.sunDir);
    mesh.visible = _dir.y > SUN_HIDE_Y;
    mesh.position.copy(camera.position).addScaledVector(_dir, AWAY);
    material.color.copy(f.sunColor);
  });
  return (
    <mesh ref={ref} material={material} frustumCulled={false}>
      <sphereGeometry args={[AWAY * 0.034, 28, 28]} />
    </mesh>
  );
};
