import { MeshLambertNodeMaterial } from 'three/webgpu';
import {
  uniform, uniformArray, attribute, vec2, vec3, vec4, float, sin, cos, fract, mod, dot, length, normalize, mix, select, clamp,
  distance, cameraPosition, positionGeometry, cameraViewMatrix, materialColor, varying, renderGroup,
} from 'three/tsl';
import * as THREE from 'three';
import {
  MEADOW_COLOR, BEND_SLOTS, BEND_RADIUS, BEND_IDLE, BEND_IDLE_Y, CLUMP_MIN, CLUMP_MAX, WIND_DIR, GUST_WAVELENGTH, GUST_SPEED,
  ROOT_SHADE, TIP_SHADE, UP_BEND,
} from './meadowMaterial.js';

// The meadow's material for three's WebGPURenderer: render/meadowMaterial.js's GLSL written as nodes, term for term. Only
// the WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

/** The meadow's density curve (render/meadowShape.js meadowDensity) at distance `d`, `fade` being (layers, near, end). */
const density = (d, fade) => {
  const f = clamp(fade.z.sub(d).div(fade.z.sub(fade.y)), 0, 1);
  return f.mul(f);
};

/**
 * The meadow node material, its uniforms under the classic twin's names in `userData.shader.uniforms`, so the meadow's
 * driver writes either the same way: `time.value`, `meadowFade.value` and the Vector3s of `entityPositions.value`.
 */
export function createMeadowNodeMaterial() {
  const slots = Array.from({ length: BEND_SLOTS }, () => new THREE.Vector3(BEND_IDLE, BEND_IDLE, BEND_IDLE));
  const fadeValue = new THREE.Vector3(1, 0, 1);
  // One value for every chunk's meadow, so one upload a render: three's default group is sent again for each draw.
  const time = uniform(0).setGroup(renderGroup);
  const fade = uniform(fadeValue).setGroup(renderGroup);
  const entities = uniformArray(slots, 'vec3').setGroup(renderGroup);

  const origin = attribute('meadowOrigin', 'vec4');
  const t = attribute('bladeT', 'float');
  const o = origin.xyz;
  const ip = mod(o.xz, 128);
  const h1 = fract(sin(dot(ip, vec2(12.9898, 78.233))).mul(43758.5453));
  const h2 = fract(sin(dot(ip, vec2(39.3468, 11.135))).mul(24634.6345));
  const grow = clamp(density(distance(cameraPosition.xz, o.xz), fade).mul(fade.x).sub(origin.w), 0, 1);
  const clumpH = mix(float(CLUMP_MIN), float(CLUMP_MAX), h2).mul(grow);
  const yaw = h1.mul(6.2831853);
  const cy = cos(yaw), sy = sin(yaw);
  const g = positionGeometry;
  const turned = vec3(g.x.mul(cy).sub(g.z.mul(sy)), g.y, g.x.mul(sy).add(g.z.mul(cy))).mul(clumpH);

  const wdir = normalize(vec2(WIND_DIR[0], WIND_DIR[1]));
  const wave = sin(dot(o.xz, wdir).mul(6.2831853 / GUST_WAVELENGTH).sub(time.mul(GUST_SPEED))).mul(0.5).add(0.5);
  const gust = wave.mul(wave);
  const flutter = sin(time.mul(3.1).add(h1.mul(6.2831853))).mul(0.5).add(sin(time.mul(1.3).add(h2.mul(6.2831853))).mul(0.5));
  const bend = t.mul(t);
  const sway = wdir.mul(gust.mul(0.38).add(0.12)).add(vec2(wdir.y.negate(), wdir.x).mul(flutter.mul(0.08)));

  let push = vec3(0);
  for (let i = 0; i < BEND_SLOTS; i++) {
    const src = entities.element(i);
    const diff = o.sub(src);
    const dist = length(diff);
    const force = float(BEND_RADIUS).sub(dist).div(BEND_RADIUS);
    const dir = select(length(diff.xz).lessThan(0.01), vec2(1, 0), normalize(diff.xz));
    const one = vec3(dir.x.mul(0.7), -0.25, dir.y.mul(0.7)).mul(force.mul(force));
    push = push.add(select(src.y.lessThanEqual(BEND_IDLE_Y).and(dist.lessThan(BEND_RADIUS)), one, vec3(0)));
  }
  const xz = turned.xz.add(sway.mul(clumpH).add(push.xz).mul(bend));
  const y = turned.y.add(push.y.mul(bend).mul(clumpH));

  const material = new MeshLambertNodeMaterial({ color: MEADOW_COLOR, side: THREE.DoubleSide });
  material.positionNode = o.add(vec3(xz.x, y, xz.y));
  const shade = varying(attribute('meadowTint', 'vec3').mul(mix(vec3(...ROOT_SHADE), vec3(...TIP_SHADE), t)));
  material.colorNode = materialColor.mul(shade);
  // The clump's lit normal: the blade's own, turned with it, mixed most of the way to world up.
  const n = attribute('normal', 'vec3');
  const bladeNormal = cameraViewMatrix.mul(vec4(n.x.mul(cy).sub(n.z.mul(sy)), n.y, n.x.mul(sy).add(n.z.mul(cy)), 0)).xyz;
  const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  material.normalNode = normalize(mix(varying(normalize(bladeNormal)), normalize(up), UP_BEND));
  material.userData.shader = { uniforms: { time, entityPositions: { value: slots }, meadowFade: { value: fadeValue } } };
  material.name = 'meadow (node)';
  return material;
}
