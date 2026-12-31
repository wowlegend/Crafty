// looks.ts: what the lords' views are drawn with: a body made of embers for the one the fire shows, sheets of flame, panes of mirror, light, and the
// signs as pictures. Written once in TSL (render/hearthFireNode.ts is the manner), made at the first use and kept for the visit.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, dot, float, max, mix, mx_noise_float, normalView, normalize, positionGeometry, positionViewDirection, positionWorld, pow, sin, smoothstep, time, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { heldSky } from '../../render/heldLook.ts';
import { PaintedTexture } from '../../render/paintedTexture.ts';
import { SIGNS } from './signs.ts';
import type { Nature } from './rules.ts';

const lightOnly = { transparent: true, depthWrite: false, fog: false, toneMapped: true, blending: THREE.AdditiveBlending } as const;

/**
 * A body as the fire shows it: a shape of coal with the light on its edges and embers climbing through it, so that it reads against a white cloud as it does at night. `form` is how much of it there
 * is, 0 to 1: under a half it is tatters nobody could put a name to. `foot` and `high`: where it stands and how tall, metres of the world.
 */
export function emberBody() {
  const form = uniform(0), foot = uniform(0), high = uniform(2.5), tint = uniform(new THREE.Color('#FFB04A'));
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true, alphaTest: 0.06, fog: false, side: THREE.FrontSide });
  const body = Fn(() => {
    const up = clamp(positionWorld.y.sub(foot).div(high), 0, 1).toVar();
    const turned = float(1).sub(abs(dot(normalize(normalView), positionViewDirection))).toVar();
    const climbs = mx_noise_float(positionWorld.mul(vec3(3.1, 2.1, 3.1)).sub(vec3(0, time.mul(1.5), 0))).mul(0.5).add(0.5).toVar();
    const fine = mx_noise_float(positionWorld.mul(vec3(9, 6, 9)).sub(vec3(0, time.mul(3.1), 0))).mul(0.5).add(0.5).toVar();
    const there = smoothstep(0.0, 0.16, form.mul(1.35).sub(climbs.mul(0.75)).sub(fine.mul(0.22)).sub(up.mul(0.12))).toVar();
    const edge = pow(turned, 2.1).toVar();
    const veins = smoothstep(0.56, 0.74, climbs.mul(0.6).add(fine.mul(0.45))).toVar();
    const ember = vec3(1.0, 0.16, 0.02), gold = vec3(2.3, 1.15, 0.28), white = vec3(3.0, 2.3, 1.1);
    const c = mix(mix(ember, gold, smoothstep(0.1, 0.75, edge.add(veins.mul(0.35)))), white, smoothstep(0.72, 1.0, edge)).mul(mix(vec3(1), tint, 0.4));
    const lit = edge.mul(0.95).add(veins.mul(0.55)).add(0.05);
    // Out of the flames below, and gone to sparks at the top.
    const whole = there.mul(smoothstep(0.0, 0.26, up)).mul(float(1).sub(smoothstep(0.96, 1.08, up).mul(0.5)));
    return vec4(vec3(0.05, 0.014, 0.012).add(c.mul(lit)), whole);
  })();
  m.colorNode = body.rgb;
  m.opacityNode = body.a;
  return { material: m, form, foot, high, tint };
}
export type EmberBody = ReturnType<typeof emberBody>;

/** A sheet of flame on a quad that faces the eye. `cold` turns it to rime, 0 to 1; `aOwn` is each one's own time. */
export function flameSheets() {
  const cold = uniform(0), strong = uniform(1), hot = uniform(new THREE.Color('#FF7A22'));
  const m = new MeshBasicNodeMaterial({ ...lightOnly, side: THREE.DoubleSide });
  m.colorNode = Fn(() => {
    const p = uv().toVar(), own = attribute('aOwn', 'float'), t = time.mul(1.4).add(own.mul(17)).toVar();
    const x = p.x.sub(0.5).mul(2).toVar(), y = p.y.toVar();
    x.addAssign(mx_noise_float(vec2(x.mul(1.4).add(own.mul(9)), y.mul(1.8).sub(t))).mul(y).mul(0.75));
    const belly = mix(float(0.6), float(0.05), smoothstep(0.05, 1, y));
    const tear = mx_noise_float(vec2(x.mul(3.2).add(own.mul(3)), y.mul(2.3).sub(t.mul(1.9)))).mul(0.5).add(0.5);
    const heat = float(1).sub(abs(x).div(belly.add(0.02))).add(tear.sub(0.5).mul(mix(float(0.7), float(2.2), y))).sub(y.mul(0.45)).toVar();
    const a = smoothstep(0.0, 0.5, heat).mul(smoothstep(0, 0.1, y)).mul(float(1).sub(smoothstep(0.85, 1, y)));
    const fire = mix(hot.mul(0.9), vec3(2.6, 1.6, 0.6), smoothstep(0.4, 1.0, heat)), rime = mix(vec3(0.12, 0.5, 1.0), vec3(1.3, 2.0, 2.4), smoothstep(0.4, 1.0, heat));
    return vec4(mix(fire, rime, cold).mul(a).mul(strong), 1);
  })();
  return { material: m, cold, strong, hot };
}

/** The glass of a mirror: silver that shows the sky as the player's own steel does (render/heldLook.ts), with a light that slides over it as it turns, for it is no
 *  common one. Cracked, it goes dull, and white lines run through it. */
export function mirrorGlass() {
  const cracked = uniform(0);
  const m = new MeshStandardNodeMaterial({ color: '#DCEBF5', metalness: 1, roughness: 0.05, envMap: heldSky(), envMapIntensity: 1.35 });
  m.emissiveNode = Fn(() => {
    const n = normalize(normalView), facing = abs(dot(n, positionViewDirection)).toVar(), p = positionGeometry; // the shard's own: an instance moves positionLocal
    const slides = n.x.mul(3.4).add(n.y.mul(2.2)).add(p.y.mul(6)).add(p.x.mul(9)).add(time.mul(0.55));
    const band = pow(abs(sin(slides)), 14), thin = pow(abs(sin(slides.mul(2.7).add(1.3))), 40);
    const lines = smoothstep(0.035, 0.0, abs(mx_noise_float(p.mul(vec3(11, 11, 3))))).add(smoothstep(0.02, 0.0, abs(mx_noise_float(p.mul(vec3(26, 26, 5)).add(4))))).mul(cracked);
    const rim = pow(float(1).sub(facing), 3).mul(0.5);
    return vec3(0.42, 0.85, 1.0).mul(rim).add(vec3(0.75, 1.1, 1.3).mul(band.mul(0.42).add(thin.mul(0.7)))).mul(mix(float(1), float(0.15), cracked)).add(vec3(1.3, 1.7, 1.9).mul(lines));
  })();
  m.roughnessNode = mix(float(0.05), float(0.42), cracked);
  return { material: m, cracked };
}

/** A shaft of light down a unit cylinder's side, brightest along its middle, with something running up it. */
export function tetherLight(hex: string) {
  const m = new MeshBasicNodeMaterial({ ...lightOnly, side: THREE.DoubleSide }), c = new THREE.Color(hex);
  m.colorNode = Fn(() => {
    const runs = pow(max(0, sin(uv().y.mul(26).sub(time.mul(9)))), 3).mul(1.5).add(0.45);
    return vec4(vec3(c.r, c.g, c.b).mul(0.85).mul(runs), 1);
  })();
  return m;
}
/** A seam of light on a disc, for what is about to come apart. */
export function seamLight(hex: string) {
  const m = new MeshBasicNodeMaterial({ ...lightOnly, side: THREE.DoubleSide }), c = new THREE.Color(hex);
  m.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2).toVar(), r = p.length(), torn = mx_noise_float(vec3(p.mul(3.2), time.mul(0.9))).mul(0.22);
    const a = smoothstep(0.13, 0.0, abs(r.add(torn).sub(0.72))).add(smoothstep(0.9, 0.2, r).mul(0.10));
    return vec4(vec3(c.r, c.g, c.b).mul(2.1).mul(a), 1);
  })();
  return m;
}

const pictures = new Map<string, PaintedTexture>();
/** A nature's sign, white on nothing, soft at its edge. */
export function signPicture(n: Nature): PaintedTexture {
  let p = pictures.get(n);
  if (p) return p;
  pictures.set(n, (p = new PaintedTexture(128, 128)));
  const c = p.ctx;
  if (c && typeof Path2D !== 'undefined') {
    c.translate(16, 16); c.scale(4, 4);
    c.fillStyle = '#FFFFFF'; c.shadowColor = '#FFFFFF'; c.shadowBlur = 9;
    c.fill(new Path2D(SIGNS[n].d), 'evenodd');
  }
  p.take();
  return p;
}
/** A round light, whole in the middle and nothing at its edge. */
export function haloPicture(): PaintedTexture {
  let p = pictures.get('halo');
  if (p) return p;
  pictures.set('halo', (p = new PaintedTexture(64, 64)));
  const c = p.ctx;
  if (c) {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(255,255,255,0.75)'); g.addColorStop(0.55, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  }
  p.take();
  return p;
}
/** Light with a picture, laid over what is behind it. */
export const glowOf = (map: THREE.Texture, hex: string, gain = 1.6) => new THREE.MeshBasicMaterial({ map, ...lightOnly, side: THREE.DoubleSide, color: new THREE.Color(hex).multiplyScalar(gain) });
