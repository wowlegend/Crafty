// beam.ts: the light in the Mirror Shrine as light in a hall is: white in its middle, soft to its edge, with the dust of the place going through it, and a burst
// where it meets a glass. One cylinder a straight run, one ball a turn, for as many as there are (scene.tsx lays them).
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, abs, attribute, cameraViewMatrix, clamp, float, mix, normalView, normalize, positionView, positionWorld, pow, smoothstep, sqrt, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clock } from '../../render/molten.ts';
import { fbm } from '../../render/grain.ts';

/** How far the soft of it reaches from its middle, and the burst at a glass, m. */
export const BEAM_M = 0.3, FLARE_M = 0.5;
const GOLD = vec3(1, 0.74, 0.34), WHITE = vec3(1, 0.96, 0.84);

const added = (name: string) => { const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); m.name = name; return m; };
/** 1 where the skin looks at the eye, which is its middle, and 0 at its rim. */
const middle = () => abs(normalize(normalView).dot(normalize(positionView)));

export function beamLook() {
  const m = added('mirror beam');
  m.colorNode = Fn(() => {
    // How near its middle the eye looks through it, whichever way it runs from the eye.
    const sight = normalize(positionView), slant = cameraViewMatrix.transformDirection(varying(attribute('along', 'vec3'), 'vAlongBeam')).dot(sight);
    const face = clamp(abs(normalize(normalView).dot(sight)).div(sqrt(float(1).sub(slant.mul(slant)).max(0.02))), 0, 1).toVar(), p = varying(positionWorld, 'vBeam');
    const slow = fbm(vec2(p.x.add(p.z).mul(0.8).sub(clock.mul(0.13)), p.y.mul(1.4).add(clock.mul(0.05)))), fine = fbm(vec2(p.x.sub(p.z).mul(3.4).add(clock.mul(0.2)), p.y.mul(3.4).sub(clock.mul(0.09))));
    const soft = pow(face, 3).mul(slow.mul(0.9).add(fine.mul(0.5)).add(0.05)), core = smoothstep(0.982, 1, face), motes = smoothstep(0.7, 0.8, fine).mul(pow(face, 2));
    return vec4(GOLD.mul(soft.mul(1.1)).add(WHITE.mul(core.mul(2.1).add(motes.mul(0.8)))), 1);
  })();
  return m;
}

export function flareLook() {
  const m = added('mirror flare');
  m.colorNode = Fn(() => {
    const face = middle().toVar(), flick = fbm(vec2(clock.mul(1.7), positionWorld.x.mul(0.4))).mul(0.3).add(0.85);
    return vec4(mix(GOLD, WHITE, pow(face, 6)).mul(pow(face, 5).mul(1.1).add(pow(face, 40).mul(2))).mul(flick).mul(float(0.9)), 1);
  })();
  return m;
}

/** `n` of them, each one long along Z and one wide from its middle; the way each runs in the world is its `along`. */
export const beamShape = (n: number) => new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateX(Math.PI / 2).setAttribute('along', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
