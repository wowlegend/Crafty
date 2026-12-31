import { attribute, float, max, mix, smoothstep, uniform, vec3, vec4, mrt } from 'three/tsl';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { Float, Vec3 } from '../types/nodes.ts';
import type { SkyFrame } from './mood.ts';
import type { skyWeather } from './skyWeather.ts';

// rainbow.ts: after a storm, while the land is still wet and the sun is out again, a bow stands over against the sun, and a fainter one round it with its
// colours turned about. It is a band of a great sphere round the eye, so it costs what it covers and stands before the far hills and behind the near ones.

const smooth = THREE.MathUtils.smoothstep;
/** How clear it stands, 0 to 1: as the ground dries it goes. */
export function bowAt(w: Pick<typeof skyWeather, 'wetness' | 'storm' | 'deck' | 'rain' | 'cold' | 'dust' | 'fog'>, sunHigh: number, boss = 0) {
  return smooth(w.wetness, 0.1, 0.45) * (1 - smooth(Math.max(w.storm, w.deck, w.rain * 0.8), 0.3, 0.75)) * smooth(sunHigh, 0.015, 0.11) * (1 - w.cold) * (1 - Math.min(1, w.dust * 2)) * (1 - Math.min(1, w.fog)) * (1 - Math.min(1, Math.max(0, boss)));
}

/** Degrees from the point over against the sun: the bow's violet and red, and those of the one round it. */
const VIOLET = 39.6, RED = 43.2, OUTER_RED = 50.4, OUTER_VIOLET = 55.6;
/** The real one hardly rises over the land at noon. This one always stands as it does with the sun no higher than this, or lower than that: radians. */
const HIGHEST = 0.27, LOWEST = 0.02;
/** How far off it stands, metres. */
const AWAY = 420;

function band() {
  const from = 30, to = 58, across = 14, along = 120, at = new Float32Array((across + 1) * (along + 1) * 3), deg = new Float32Array((across + 1) * (along + 1)), index: number[] = [];
  for (let i = 0, p = 0; i <= across; i++) for (let k = 0; k <= along; k++, p++) {
    const a = from + ((to - from) * i) / across, r = THREE.MathUtils.degToRad(a), round = (k / along) * Math.PI * 2;
    at.set([Math.sin(r) * Math.cos(round) * AWAY, Math.sin(r) * Math.sin(round) * AWAY, Math.cos(r) * AWAY], p * 3); deg[p] = a;
    if (i < across && k < along) { const o = i * (along + 1) + k, up = o + along + 1; index.push(o, up, o + 1, o + 1, up, up + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('deg', new THREE.BufferAttribute(deg, 1)); g.setIndex(index);
  return g;
}
const bump = (x: Float, at: number, wide: number) => { const d = x.sub(at).div(wide); return d.mul(d).negate().exp(); };
/** The light of a bow's `t`, 0 its violet and 1 its red. */
const spectrum = (t: Float) => vec3(bump(t, 0.86, 0.25).add(bump(t, 0.02, 0.12).mul(0.4)), bump(t, 0.55, 0.22).mul(0.85), bump(t, 0.2, 0.2)).mul(smoothstep(-0.25, 0.05, t)).mul(smoothstep(1.3, 0.95, t)) as Vec3;

const shown = uniform(0), tint = uniform(new THREE.Color());
export class Rainbow {
  mesh: THREE.Mesh;
  constructor() {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const deg = attribute('deg', 'float') as Float, near = spectrum(deg.sub(VIOLET).div(RED - VIOLET) as Float), far = spectrum(float(OUTER_VIOLET).sub(deg).div(OUTER_VIOLET - OUTER_RED) as Float);
    // Laid over what is behind it and not added to it, or its red would be pink on a blue sky. Within it the sky is a little lighter.
    const within = smoothstep(30, VIOLET, deg).mul(smoothstep(RED, VIOLET, deg)).mul(0.07).toVar(), light = near.add(far.mul(0.36)).toVar(), most = max(max(light.x, light.y), light.z).toVar();
    m.colorNode = vec4(mix(vec3(1), light.div(max(most, 0.01)), most.div(most.add(within).add(0.001))).mul(tint as unknown as Vec3), most.mul(0.42).add(within).mul(shown));
    m.mrtNode = mrt({ velocity: vec4(0) }); // it goes with the eye, as the sky does
    m.name = 'rainbow';
    this.mesh = new THREE.Mesh(band(), m);
    Object.assign(this.mesh, { name: 'rainbow', frustumCulled: false, visible: false, renderOrder: 0.5 });
  }
  update(eye: THREE.Vector3, f: Pick<SkyFrame, 'sunDir' | 'sunColor' | 'daylight'>, much: number) {
    this.mesh.visible = much > 0.01;
    if (!this.mesh.visible) return;
    const [x, y, z] = f.sunDir, high = Math.min(HIGHEST, Math.max(LOWEST, Math.asin(Math.min(1, Math.max(-1, y))))), flat = Math.cos(high) / (Math.hypot(x, z) || 1);
    this.mesh.position.copy(eye);
    this.mesh.lookAt(eye.x - x * flat, eye.y - Math.sin(high), eye.z - z * flat); // its axis is +z
    shown.value = much; tint.value.copy(f.sunColor).multiplyScalar(1.3 * f.daylight);
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
