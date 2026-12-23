import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, uv, vec2, vec3, vec4, float, sin, cos, fract, floor, dot, mix, max, clamp, smoothstep, abs, length, normalize,
  positionGeometry, positionLocal, positionViewDirection, cameraPosition, normalView, modelWorldMatrix, cameraViewMatrix, cameraProjectionMatrix, time,
} from 'three/tsl';
import * as THREE from 'three';
import { skyFrameRef, sunDirRef } from './mood.js';
import { windAt } from './windNode.js';
import { hearthGlowRef } from './hearthGlow.js';

// The Hearth's fire (WebGPU only; render/webgpuRenderer.js installs it): a flame that is a painted shape, not a spray of
// sprites, the embers that leave it, the smoke of every chimney in the village, which is how home is seen from
// far off, and the landmarks' lights on the skyline (render/LandmarkModels.jsx).

const flame = uniform(1).onFrameUpdate(() => hearthGlowRef.current);
const sunY = uniform(1).onFrameUpdate(() => sunDirRef.current.y);
const skyTone = uniform(new THREE.Color()).onFrameUpdate((_, n) => { const f = skyFrameRef.current; n.value.copy(f.skyMid).lerp(f.keyColor, 0.35); });

const h2 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const n2 = Fn(([p]) => {
  const i = floor(p);
  const f = fract(p);
  const w = f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(h2(i), h2(i.add(vec2(1, 0))), w.x), mix(h2(i.add(vec2(0, 1))), h2(i.add(vec2(1, 1))), w.x), w.y);
});

/** The flame's material, for HubModels flameGeometry: tongues, each a teardrop 1 high and about 0.5 across, with where
 *  it stands, how big it is and its own time in `tongue`. `shell` 0 is the outer flame and 1 the hot heart inside it. */
function flameMaterial(shell = 0) {
  const p = positionGeometry;
  const tongue = attribute('tongue', 'vec4'); // x, z, size, time
  const t = time.mul(1.35).add(shell * 3.1).add(tongue.w);
  const y = p.y;
  const place = modelWorldMatrix.element(3).xz;
  const w = windAt(place);
  // It licks: bends more toward its tip, in two swings of different length, and leans down the wind.
  const bendX = sin(t.mul(2.3).sub(y.mul(5.5))).mul(0.10).add(sin(t.mul(4.1).sub(y.mul(9))).mul(0.05));
  const bendZ = cos(t.mul(1.9).sub(y.mul(4.7)).add(1.3)).mul(0.10).add(sin(t.mul(3.7).sub(y.mul(8)).add(2)).mul(0.05));
  const around = attribute('uv', 'vec2').x.mul(Math.PI * 2);
  const lobes = sin(around.mul(3).add(t.mul(1.7)).add(y.mul(3))).mul(0.13).add(sin(around.mul(5).sub(t.mul(2.6)).add(y.mul(6))).mul(0.08)).mul(smoothstep(0.02, 0.5, y));
  const tall = sin(t.mul(3.1)).mul(0.05).add(sin(t.mul(5.3)).mul(0.03)).add(1);
  const m = new MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: true });
  const size = tongue.z;
  // The small tongues lean in to the tall one, and each leaps in its own time.
  const leap = sin(t.mul(2.7)).mul(0.16).add(sin(t.mul(4.9)).mul(0.08)).mul(float(1.15).sub(size)).mul(1.6).add(1);
  m.positionNode = vec3(
    p.x.mul(lobes.add(1)).add(bendX.add(w.x.mul(w.z).mul(0.35)).mul(y)).mul(size).add(tongue.x.mul(float(1).sub(y.mul(0.55)))),
    y.mul(tall).mul(leap).mul(size).mul(mix(float(0.35), float(1), flame)),
    p.z.mul(lobes.add(1)).add(bendZ.add(w.y.mul(w.z).mul(0.35)).mul(y)).mul(size).add(tongue.y.mul(float(1).sub(y.mul(0.55)))),
  );
  const vUv = varying(uv(), 'vFlameUv');
  const seed = varying(tongue.w, 'vTongue');
  const lick = n2(vec2(vUv.x.mul(7).add(seed), vUv.y.mul(2.6).sub(t.mul(1.9)))).mul(0.6).add(n2(vec2(vUv.x.mul(15), vUv.y.mul(5).sub(t.mul(3.1)))).mul(0.38));
  const facing = abs(dot(normalize(normalView), positionViewDirection));
  const heat = facing.mul(0.75).add(0.25).mul(float(1.12).sub(vUv.y)).add(lick.sub(0.5).mul(0.85)).add(shell ? 0.28 : 0);
  const red = vec3(1.15, 0.16, 0.03), orange = vec3(1.5, 0.42, 0.05), gold = vec3(1.85, 0.95, 0.16), white = vec3(2.2, 1.65, 0.62);
  const col = mix(mix(mix(red, orange, smoothstep(0.2, 0.34, heat)), gold, smoothstep(0.46, 0.6, heat)), white, smoothstep(0.92, 1.1, heat));
  const alive = smoothstep(0.02, 0.1, flame);
  m.colorNode = vec4(col, 1);
  m.opacityNode = heat.sub(vUv.y.mul(lick).mul(0.62)).sub(0.13).mul(14).clamp(0, 1).mul(alive);
  m.alphaTest = 0.5;
  m.name = 'hearth flame (node)';
  return m;
}

class Billboard extends MeshBasicNodeMaterial {
  setupPosition() { return positionLocal; }
}
/** A quad at `centre` (world), `size` metres across, turned by `spin`, facing the camera. */
const billboard = (centre, size, spin) => {
  const q = positionGeometry.xy;
  const c = cos(spin), s = sin(spin);
  const corner = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).mul(size);
  const mv = cameraViewMatrix.mul(vec4(centre, 1));
  return cameraProjectionMatrix.mul(vec4(mv.xy.add(corner), mv.zw));
};

/** Chimney smoke: `aBase` (world, vec3) the mouth, `aPuff` (phase, size, turn, 0). One instanced draw for the village. */
function smokeMaterial() {
  const base = attribute('aBase', 'vec3');
  const puff = attribute('aPuff', 'vec4');
  const life = fract(time.mul(0.062).add(puff.x));
  const w = windAt(base.xz);
  const drift = life.mul(life).mul(7).add(life.mul(1.6));
  const centre = base.add(vec3(
    w.x.mul(w.z.mul(1.6).add(0.35)).mul(drift).add(sin(life.mul(9).add(puff.z.mul(6))).mul(0.32).mul(life)),
    life.mul(8.5).add(life.mul(1.0).oneMinus().mul(life).mul(3)),
    w.y.mul(w.z.mul(1.6).add(0.35)).mul(drift).add(cos(life.mul(7).add(puff.z.mul(9))).mul(0.32).mul(life)),
  ));
  const m = new Billboard({ transparent: true, depthWrite: false, fog: true });
  m.vertexNode = billboard(centre, life.mul(2.9).add(0.95).mul(puff.y), puff.z.mul(6.28).add(life.mul(1.4)));
  const vLife = varying(life, 'vSmokeLife');
  const q = uv().sub(0.5).mul(2);
  const d = length(q);
  const body = n2(uv().mul(3.2).add(varying(puff.z, 'vSmokeTurn').mul(17)));
  const soft = float(1).sub(smoothstep(0.25, 1, d.add(body.sub(0.5).mul(0.75))));
  const day = smoothstep(-0.05, 0.25, sunY);
  const tone = mix(vec3(0.10, 0.12, 0.2), mix(vec3(0.62, 0.63, 0.68), vec3(1.0, 0.96, 0.9), uv().y), day).mul(mix(vec3(1), skyTone.mul(1.5), 0.35));
  m.colorNode = vec4(tone, 1);
  m.opacityNode = soft.mul(smoothstep(0, 0.12, vLife)).mul(float(1).sub(vLife).pow(1.4)).mul(0.36);
  m.name = 'smoke (node)';
  return m;
}

/** Sparks from the fire: the same two attributes, rising quickly and going out. */
function emberMaterial() {
  const base = attribute('aBase', 'vec3');
  const puff = attribute('aPuff', 'vec4');
  const life = fract(time.mul(puff.y.mul(0.16).add(0.22)).add(puff.x));
  const a = puff.z.mul(6.283);
  const w = windAt(base.xz);
  const swirl = sin(life.mul(8).add(a.mul(3))).mul(0.3);
  const centre = base.add(vec3(cos(a).mul(life.mul(0.8).add(0.18)).add(swirl).add(w.x.mul(w.z).mul(life).mul(2.4)), life.mul(3.6).add(0.4), sin(a).mul(life.mul(0.8).add(0.18)).sub(swirl).add(w.y.mul(w.z).mul(life).mul(2.4))));
  const m = new Billboard({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  m.vertexNode = billboard(centre, float(0.055).mul(float(1.2).sub(life)), 0.785);
  const vLife = varying(life, 'vEmberLife');
  const glow = clamp(float(1).sub(max(abs(uv().x.sub(0.5)), abs(uv().y.sub(0.5))).mul(2)), 0, 1);
  m.colorNode = vec4(mix(vec3(6, 2.6, 0.6), vec3(3, 0.5, 0.1), vLife), 1);
  m.opacityNode = glow.mul(float(1).sub(vLife)).mul(smoothstep(0, 0.08, vLife)).mul(smoothstep(0.05, 0.3, flame));
  m.name = 'embers (node)';
  return m;
}

/**
 * The landmarks' lights from afar: `aBase` the light (world, vec3), `aPuff` (colour rgb, how bright by day). By night each
 * burns at the same size in the eye however far off, so the skyline has lamps on it to walk to; near by, the model's own
 * glow takes over and this fades.
 */
function starMaterial() {
  const base = attribute('aBase', 'vec3');
  const tint = attribute('aPuff', 'vec4');
  const away = length(base.sub(cameraPosition));
  const dark = float(1).sub(smoothstep(-0.06, 0.14, sunY));
  const m = new Billboard({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  // Stood a little toward the eye, so the stone that holds a light does not hide it.
  const front = base.add(normalize(cameraPosition.sub(base)).mul(14));
  const pulse = sin(time.mul(0.9).add(base.x.mul(0.37))).mul(0.08).add(1);
  m.vertexNode = billboard(front, away.mul(0.05).mul(pulse), float(0));
  const vTint = varying(tint.xyz, 'vStarTint');
  const vOn = varying(max(dark, tint.w).mul(smoothstep(90, 260, away)).mul(float(1).sub(smoothstep(2000, 2400, away))), 'vStarOn');
  const q = uv().sub(0.5).mul(2);
  const d = length(q);
  const core = float(1).sub(smoothstep(0.03, 0.12, d));
  const halo = max(float(1).sub(d), 0).pow(3).mul(0.32);
  // Four faint rays, as a lamp has through wet lashes.
  const rays = max(float(1).sub(abs(q.x.mul(q.y)).mul(90)), 0).mul(max(float(1).sub(d), 0).pow(2)).mul(0.22);
  m.colorNode = vec4(mix(vTint, vec3(1), core.mul(0.6)).mul(core.mul(3).add(halo).add(rays)), 1);
  m.opacityNode = vOn;
  m.name = 'landmark lights (node)';
  return m;
}

export const hearthFireNodes = Object.freeze({ flame: flameMaterial, smoke: smokeMaterial, embers: emberMaterial, star: starMaterial });
