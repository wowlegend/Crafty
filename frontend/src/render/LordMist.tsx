// LordMist.tsx — the red mist a blood lord walks in (night/eliteLook.js): a handful of large soft puffs that drift about
// its feet. They are the light motes' own material (render/moteMaterial.js, with its node twin), so this costs one draw a
// lord and no program, and they fade out near the eye as the motes do, so a lord in your face is not behind a fog. It lifts
// as the lord falls: the puffs are sized in the view, so a dissolving body would draw them together into one bright ball.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import { makeSeededRandom } from '../devtest/captureMode.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { makeMoteMaterial } from './moteMaterial.js';

const PUFFS = 24;
const RING_M = 1.1; // how far out a puff's own place lies; its sway (MOTE_SWAY_AMP) carries it further
const LOW_M = -0.42; // the ground, from a mob's origin
const HIGH_M = 0.2;
const OPACITY = 0.2;
const LIFTS = 5; // a second
const COLOR = new THREE.Color('#ff1020').multiplyScalar(0.34);

const [seeds, phases] = (() => {
  const rnd = makeSeededRandom('lord-mist');
  const s = new Float32Array(PUFFS * 3), p = new Float32Array(PUFFS * 4);
  for (let i = 0; i < PUFFS; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * RING_M;
    s.set([Math.cos(a) * r, LOW_M + rnd() * (HIGH_M - LOW_M), Math.sin(a) * r], i * 3);
    p.set([0, 0.25 + rnd() * 0.35, rnd() * Math.PI * 2, rnd()], i * 4); // no rise: it lies on the ground
  }
  return [s, p];
})();

export function LordMist({ entity }: { entity: Pick<Mob, 'dyingUntil'> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => {
    const m = makeMoteMaterial();
    m.uniforms.uColor.value.copy(COLOR);
    m.uniforms.uScale.value = 4.6;
    m.uniforms.uOpacity.value = OPACITY;
    return m;
  }, []);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    const g = mesh.current!.geometry;
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 4));
  }, []);
  useFrame((_, frameDelta) => {
    const u = material.uniforms;
    u.uTime.value = worldNow() / 1000;
    if (entity.dyingUntil) u.uOpacity.value *= Math.exp(-LIFTS * worldDelta(frameDelta));
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, PUFFS]} scale={0.62} frustumCulled={false} renderOrder={2} material={material}>
      <planeGeometry args={[0.5, 0.5]} />
    </instancedMesh>
  );
}
