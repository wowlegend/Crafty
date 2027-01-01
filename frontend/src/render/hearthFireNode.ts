import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, uv, vec2, vec3, vec4, float, sin, cos, fract, floor, dot, mix, max, smoothstep, abs, length, normalize,
  positionGeometry, positionLocal, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, time,
} from 'three/tsl';
import * as THREE from 'three';
import { skyFrameRef, sunDirRef } from './mood.ts';
import { windAt } from './windNode.ts';
import { hearthFire } from './fireColour.ts';
import { hueTurned } from './hueTurn.ts';
import { hearthGlowRef, hearthMarksRef } from './hearthGlow.ts';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';

// The Hearth's fire: the flame, the embers that leave it, the smoke of every chimney in the village, which is how home is seen from
// far off, and the landmarks' lights on the skyline (render/LandmarkModels.tsx).

const flame = uniform(1).onFrameUpdate(() => hearthGlowRef.current);
/** The turn of its colours (render/fireColour.ts), over the ramp of a warm fire. */
const turn = uniform(hearthFire.turn);
const sunY = uniform(1).onFrameUpdate(() => sunDirRef.current.y);
const skyTone = uniform(new THREE.Color()).onFrameUpdate((_, n) => { const f = skyFrameRef.current; n.value.copy(f.skyMid).lerp(f.keyColor, 0.35 * Math.min(1, f.keyIntensity)); });

/** The flames it burns with, by how many marks of the dark it has (hearthGlow.ts): each from its torn edge in, over its body and its inner tongues, to its heart. The
 *  wood's own first; then a rim of rose, of violet, a blue fire, and at last one as white as a star. */
const FLAMES = [
  [[1.0, 0.13, 0.015], [2.1, 0.62, 0.07], [3.0, 1.55, 0.32], [3.6, 2.7, 1.15]],
  [[1.0, 0.03, 0.42], [2.3, 0.28, 0.42], [3.1, 1.3, 0.5], [3.6, 2.8, 1.5]],
  [[0.36, 0.05, 1.15], [1.75, 0.2, 0.95], [3.1, 1.15, 0.75], [3.7, 2.9, 1.9]],
  [[0.03, 0.16, 1.2], [0.12, 0.7, 2.3], [0.6, 2.1, 3.1], [2.6, 3.3, 3.5]],
  [[0.3, 0.1, 1.3], [1.1, 0.95, 2.7], [2.7, 2.6, 3.4], [4.0, 3.8, 3.4]],
].map((f) => f.map((c) => new THREE.Vector3(...c)));
const layer = (i: number) => uniform(FLAMES[0][i].clone()).onFrameUpdate((_, n) => { const k = Math.min(FLAMES.length - 1, Math.max(0, hearthMarksRef.current)), a = Math.floor(k); n.value.lerpVectors(FLAMES[a][i], FLAMES[Math.min(FLAMES.length - 1, a + 1)][i], k - a); });
/** What a sheet of flame burns with: its four colours, and how high it stands of its full height, 0 to 1. */
interface Fuel { layers: Vec3[]; turn: Vec3; high: Float; /** Each sheet may be turned to other colours: by so many 64ths of the way round, the whole part of its own time. */ own?: boolean }
const HOME: Fuel = { layers: [0, 1, 2, 3].map(layer), turn: turn as unknown as Vec3, high: flame };
const [, body, tongue] = HOME.layers;
/** What burns on a monster (Burning.tsx): wood, whatever the Hearth burns with. How high it stands is in each sheet's own size. */
const WOOD: Fuel = { layers: FLAMES[0].map((c) => uniform(c.clone()) as unknown as Vec3), turn: vec3(1), high: float(1), own: true };

const h2 = (p: Vec2) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const n2 = Fn(([p]: [Vec2]) => {
  const i = floor(p);
  const f = fract(p);
  const w = f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(h2(i), h2(i.add(vec2(1, 0))), w.x), mix(h2(i.add(vec2(0, 1))), h2(i.add(vec2(1, 1))), w.x), w.y);
});

class Billboard extends MeshBasicNodeMaterial {
  override setupPosition() { return positionLocal; }
}
/** A quad at `centre` (world), `size` metres across, turned by `spin`, facing the camera. */
const billboard = (centre: Vec3, size: Float, spin: Float) => {
  const q = positionGeometry.xy;
  const c = cos(spin), s = sin(spin);
  const corner = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).mul(size);
  const mv = cameraViewMatrix.mul(vec4(centre, 1));
  return cameraProjectionMatrix.mul(vec4(mv.xy.add(corner), mv.zw));
};

/**
 * The fire: `count` sheets of flame standing on their feet and turned to the eye, each from `aBase` (world, its foot) and
 * `aPuff` (its own time, metres across, metres high, how bright). Burning gas has no surface: what is seen is noise climbing
 * through a teardrop, torn from its top, white where it is thickest and gone at its edge. It is laid over what is behind it
 * as light, so the coals and the logs show through its foot.
 */
function flameMaterial({ layers: [edge, body, tongue, heart], turn, high: flame, own: turns }: Fuel = HOME) {
  const base = attribute('aBase', 'vec3');
  const puff = attribute('aPuff', 'vec4');
  const m = new Billboard({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const w = windAt(base.xz);
  const q = positionGeometry.xy; // -0.5 to 0.5
  const up = q.y.add(0.5);
  const toEye = normalize(cameraPosition.xz.sub(base.xz));
  const side = vec2(toEye.y, toEye.x.negate());
  const high = puff.z.mul(mix(float(0.3), float(1), flame));
  const at = base.add(vec3(side.x.mul(q.x).mul(puff.y), up.mul(high), side.y.mul(q.x).mul(puff.y)))
    .add(vec3(w.x, 0, w.y).mul(w.z).mul(up.mul(up)).mul(0.55));
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)));
  const round = floor(puff.x).mul(Math.PI / 32), way = turns ? varying(vec2(cos(round), sin(round)), 'vFlameTurn') as unknown as Vec2 : null;
  const own = varying(puff.x, 'vFlameTime'), bright = varying(puff.w, 'vFlameBright');
  const burn = Fn(() => {
    const p = uv().toVar();
    const t = time.mul(1.15).add(own.mul(17)).toVar();
    const x = p.x.sub(0.5).mul(2).toVar(), y = p.y.toVar();
    // It sways as a whole, and swirls more the higher it has climbed.
    const swirl = n2(vec2(x.mul(1.3).add(own.mul(9)), y.mul(1.7).sub(t.mul(1.25)))).sub(0.5).toVar();
    const curl = n2(vec2(x.mul(3.1).add(own.mul(5)), y.mul(3.4).sub(t.mul(2.3)))).sub(0.5).toVar();
    x.addAssign(swirl.mul(y).mul(1.15).add(curl.mul(y).mul(0.55)));
    const belly = mix(float(0.62), float(0.08), smoothstep(0.08, 1.0, y)).mul(smoothstep(-0.12, 0.12, y));
    const thick = float(1).sub(abs(x).div(belly.add(0.02)));
    // Tongues torn upward.
    const tear = n2(vec2(x.mul(3.4).add(own.mul(3)), y.mul(2.2).sub(t.mul(2.5)))).mul(0.74).add(n2(vec2(x.mul(7), y.mul(4.4).sub(t.mul(4.0)))).mul(0.26)).toVar();
    const heat = thick.add(tear.sub(0.55).mul(mix(float(0.7), float(2.3), y))).sub(y.mul(0.5)).toVar();
    const a = smoothstep(0.0, 0.42, heat).mul(smoothstep(0, 0.08, y)).mul(float(1).sub(smoothstep(0.86, 1, y))).toVar();
    const c = mix(mix(mix(edge, body, smoothstep(0.05, 0.4, heat)), tongue, smoothstep(0.35, 0.78, heat)), heart, smoothstep(0.75, 1.25, heat).mul(float(1).sub(y)));
    // The blue-violet hush at its very foot, where the gas has not caught yet.
    const foot = float(1).sub(smoothstep(0.02, 0.16, y)).mul(0.5);
    const burns = mix(c, vec3(0.9, 0.35, 0.5), foot).toVar() as unknown as Vec3;
    return vec4(turn.mul(way ? hueTurned(burns, way.x, way.y) : burns).mul(a).mul(bright), a.mul(0.62)).mul(smoothstep(0.02, 0.12, flame));
  })();
  m.colorNode = vec4(burn.rgb, 1);
  m.opacityNode = burn.a;
  m.name = 'hearth flame';
  return m;
}
const wildFlame = () => { const m = flameMaterial(WOOD); m.name = 'wild flame'; return m; };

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
  m.opacityNode = soft.mul(smoothstep(0, 0.12, vLife)).mul(float(1).sub(vLife).max(0).pow(1.4)).mul(0.36);
  m.name = 'smoke';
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
  m.vertexNode = billboard(centre, float(0.085).mul(float(1.2).sub(life)), sin(life.mul(9).add(a)).mul(0.7)); // it leans as it whirls
  const vLife = varying(life, 'vEmberLife');
  // A grain of burning wood, longer than it is wide, white at its heart for as long as it is fresh, in a soft light of its own.
  const r = length(uv().sub(0.5).mul(vec2(3.4, 2))).toVar(), heart = smoothstep(0.42, 0.12, r), glow = max(heart, smoothstep(1, 0, r).pow(2).mul(0.5));
  m.colorNode = vec4(turn.mul(mix(tongue.mul(2), body.mul(1.4), vLife)).mul(heart.mul(vLife.oneMinus()).mul(1.6).add(1)), 1);
  m.opacityNode = glow.mul(float(1).sub(vLife)).mul(smoothstep(0, 0.08, vLife)).mul(smoothstep(0.05, 0.3, flame));
  m.name = 'embers';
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
  m.name = 'landmark lights';
  return m;
}

export const hearthFireNodes = Object.freeze({ flame: () => flameMaterial(), wildFlame, smoke: smokeMaterial, embers: emberMaterial, star: starMaterial });
