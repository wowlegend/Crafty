// outsideLook.ts: how the outside of the tower is drawn: its honey stone in courses, the turf that hangs over it, and leaves that the sun comes through and the wind moves.
import {
  Fn, abs, attribute, clamp, dot, float, length, mix, mx_noise_float, normalGeometry, normalView, normalize, positionGeometry, positionViewDirection, positionWorld, pow, sin, smoothstep, texture, transformNormalToView, uniform,
  cameraViewMatrix, uv, vec3, vec4, max,
} from 'three/tsl';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { skyFrameRef } from '../../render/mood.ts';
import { windAt, windTime } from '../../render/windNode.ts';
import { laidStone } from './laidStone.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type Look = MeshStandardNodeMaterial & THREE.MeshStandardMaterial;

/** The sun, or the moon: the way to it and its light. */
const key = () => ({
  way: uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.fromArray(skyFrameRef.current.keyDir).normalize()) as N,
  light: uniform(new THREE.Color()).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.keyColor).multiplyScalar(skyFrameRef.current.keyIntensity)) as N,
});

/** Its walls. The colour laid on them (outside.ts honey) was made for a dark photograph. */
export function oldWalls(map: THREE.Texture, relief: THREE.Texture): Look {
  const m = new MeshStandardNodeMaterial({ vertexColors: true, metalness: 0 }), p: N = positionGeometry;
  const { colour, normal, rough } = laidStone({ map, relief, at: p, faces: normalize(normalGeometry), toEye: transformNormalToView as (n: N) => N, course: 0.95, rough: 0.22, worn: 0.085, mixed: 0.6 });
  // A hundred years of rain: darker stains that run the way water ran before the turn, and after it.
  const stain: N = mx_noise_float(vec3(p.x.mul(0.55), p.y.mul(0.09), p.z.mul(0.55))).mul(0.5).add(mx_noise_float(p.mul(0.33)).mul(0.5));
  m.colorNode = colour.mul(vec3(0.52, 0.365, 0.2)).mul(mix(vec3(0.74, 0.74, 0.78), vec3(1.05, 1.02, 0.98), smoothstep(-0.5, 0.2, stain)));
  m.normalNode = normal; m.roughnessNode = rough.add(0.18);
  m.userData.pictures = [map, relief];
  return m as Look;
}

/** The turf, seen from beneath: dark and deep round the tower's foot, where little light comes, and bright toward its rim. */
export function turf(map: THREE.Texture, relief: THREE.Texture): Look {
  const m = new MeshStandardNodeMaterial({ vertexColors: true, metalness: 0, roughness: 0.95 }), p: N = positionGeometry, r: N = length(p.xz);
  const broad: N = mx_noise_float(p.xz.mul(0.21)), near: N = mx_noise_float(p.xz.mul(1.15).add(4)), blades: N = mx_noise_float(p.xz.mul(7.5));
  const deep: N = smoothstep(10.5, 21, r).mul(0.72).add(0.28), photo: N = (texture(map, uv().div(2.6)) as N).rgb;
  const green: N = mix(vec3(0.3, 0.46, 0.2), vec3(0.62, 0.74, 0.26), smoothstep(-0.35, 0.45, broad.add(near.mul(0.5))));
  m.colorNode = photo.mul(green).mul(blades.mul(0.9).add(near.mul(0.35)).add(0.85)).mul(deep);
  m.normalNode = Fn(() => {
    const b: N = (texture(relief, uv().div(2.6)) as N).xyz.mul(2).sub(1), n: N = normalize(normalGeometry);
    return normalize(transformNormalToView(n.add(vec3(b.x.add(near.mul(0.9)), 0, b.y.add(blades.mul(0.8))).mul(0.9))));
  })();
  m.userData.pictures = [map, relief];
  return m as Look;
}

/** Leaves, vines and the grass that hangs from the turf. */
export function leaves(): Look {
  const m = new MeshStandardNodeMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62 }), { way, light } = key(), p: N = positionGeometry;
  m.positionNode = Fn(() => {
    // Each hand's breadth goes its own way, the free air's more than what lies on a wall.
    const at: N = p.toVar(), w: N = windAt(positionWorld.xz), phase: N = p.x.mul(0.9).add(p.z.mul(1.3)), free: N = smoothstep(11, 21, length(p.xz)).mul(0.13).add(0.035);
    at.x.addAssign(sin(windTime.mul(1.7).add(phase).add(p.y.mul(0.6))).mul(free).mul(w.z));
    at.z.addAssign(sin(windTime.mul(2.3).add(phase.mul(1.7)).add(p.y.mul(0.8))).mul(free).mul(w.z));
    return at;
  })();
  const own: N = attribute<'vec3'>('color', 'vec3'), sun: N = cameraViewMatrix.mul(vec4(way, 0)).xyz, back: N = max(dot(normalView, sun).negate(), 0), toward: N = pow(max(dot(positionViewDirection.negate(), sun), 0), 3);
  m.emissiveNode = own.mul(vec3(1.2, 1.4, 0.55)).mul(light).mul(back.mul(0.16).add(toward.mul(0.2))).mul(clamp(abs(way.y).mul(3), 0, 1)).mul(float(0.9));
  return m as Look;
}
