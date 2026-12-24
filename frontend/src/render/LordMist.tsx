// LordMist.tsx: the red mist a blood lord walks in (night/eliteLook.ts): a handful of large soft puffs that drift about its feet, one draw a lord. They
// fade out near the eye, so a lord in your face is not behind a fog. It lifts as the lord falls: the puffs are sized in the view, so a dissolving body
// would draw them together into one bright ball.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  uniform, attribute, varying, uv, vec2, vec3, vec4, float, sin, cos, length, distance, dot, smoothstep, positionGeometry, modelViewMatrix, cameraProjectionMatrix,
} from 'three/tsl';
import type { Mob } from '../ecs/entity.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { PlacedByItself } from './moteMaterial.ts';
import { MOTE_NEAR } from './motePresence.ts';

const PUFFS = 24;
const SWAY_M = 1.6;
const RING_M = 1.1; // how far out a puff's own place lies; its sway carries it further
const LOW_M = -0.42;
const FEET_M = 0.5, SCALE = 0.62; // a mob's origin over the ground (night/eliteLook.ts), and what the puffs are scaled by
const HIGH_M = 0.2;
const PUFF_M = 4.6;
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

/** One lord's: its puffs in the lord's own frame, each a soft round dot turned to the eye. */
function makeMist() {
  const time = uniform(0), opacity = uniform(OPACITY);
  const phase = attribute('aPhase', 'vec4');
  const at = time.mul(phase.y);
  const place = attribute('aSeed', 'vec3').add(vec3(sin(at.add(phase.z)).mul(SWAY_M), 0, cos(at.mul(0.7).add(phase.z)).mul(SWAY_M * 0.6)));
  const mv = modelViewMatrix.mul(vec4(place, 1));
  const swell = sin(time.mul(phase.w.add(0.6)).add(phase.w.mul(9))).mul(0.45).add(0.55);
  const seen = varying(vec2(swell, smoothstep(MOTE_NEAR[0], MOTE_NEAR[1], length(mv.xyz))), 'vMist');
  // They thin out down to the ground, which would cut them off in straight lines.
  const corner = positionGeometry.mul(phase.w.mul(0.8).add(0.6).mul(PUFF_M)), up = modelViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  const high = varying(place.y.add(dot(up, corner).div(dot(up, up))).add(FEET_M / SCALE), 'vHigh');
  const material = new PlacedByItself({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  material.vertexNode = cameraProjectionMatrix.mul(vec4(mv.xyz.add(corner), mv.w));
  const soft = float(1).sub(smoothstep(0, 0.5, distance(uv(), vec2(0.5))));
  material.colorNode = vec4(vec3(COLOR.r, COLOR.g, COLOR.b).mul(seen.x.add(1.1)), soft.mul(soft).mul(opacity).mul(seen.y).mul(smoothstep(0, 0.7, high)).mul(seen.x.mul(0.4).add(0.6)));
  material.name = 'lord mist';
  return { material, time, opacity };
}

export function LordMist({ entity }: { entity: Pick<Mob, 'dyingUntil'> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { material, time, opacity } = useMemo(makeMist, []);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    const g = mesh.current!.geometry;
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 4));
  }, []);
  useFrame((_, frameDelta) => {
    time.value = worldNow() / 1000;
    if (entity.dyingUntil) opacity.value *= Math.exp(-LIFTS * worldDelta(frameDelta));
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, PUFFS]} scale={SCALE} frustumCulled={false} renderOrder={2} material={material}>
      <planeGeometry args={[0.5, 0.5]} />
    </instancedMesh>
  );
}
