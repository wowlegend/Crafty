import {
  Fn, attribute, varying, uniform, vec2, vec3, vec4, float, sin, fract, floor, dot, mix, max, min, clamp, smoothstep, abs,
  cross, sign, normalize, positionGeometry, positionLocal, positionView, normalLocal, normalView, modelWorldMatrix,
  cameraPosition, faceDirection, dFdx, dFdy, time, step,
} from 'three/tsl';
import * as THREE from 'three';
import { HazedStandardNodeMaterial, landGradeNode, cloudShadeNode } from './landNodes.js';
import { skyFrameRef, sunDirRef, cloudCoverRef, moodRef } from './mood.js';
import { windAt } from './windNode.js';
import { hearthGlowRef } from './hearthGlow.js';

// The built places' look (the landmarks and the Hearth; scripts/art/placekit.py paints the models). The vertex colour
// holds the paint and the baked shade; this adds what a vertex every half metre cannot: the brush's patches and grain, so
// a wall is never flat up close; moss, snow or sand on what faces up, by the land it stands in; a soft unevenness in the
// light; the glow of what gives light, by night or once relit; and the wind in cloth and leaves. WebGPU only
// (render/webgpuRenderer.js installs it).

const hash3 = (p) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
const noise3 = Fn(([p]) => {
  const i = floor(p);
  const f = fract(p);
  const w = f.mul(f).mul(f.mul(-2).add(3));
  const x0 = mix(mix(hash3(i), hash3(i.add(vec3(1, 0, 0))), w.x), mix(hash3(i.add(vec3(0, 1, 0))), hash3(i.add(vec3(1, 1, 0))), w.x), w.y);
  const x1 = mix(mix(hash3(i.add(vec3(0, 0, 1))), hash3(i.add(vec3(1, 0, 1))), w.x), mix(hash3(i.add(vec3(0, 1, 1))), hash3(i.add(vec3(1, 1, 1))), w.x), w.y);
  return mix(x0, x1, w.z).mul(2).sub(1);
});

const COLD = new THREE.Color('#A9C4E4');
const SNOW = new THREE.Color('#E9EFF7');
const SAND = new THREE.Color('#E2C48C');
const LAMP = new THREE.Color('#FFA24A');
const FIRE = new THREE.Color('#FF8A34');

const skyHorizon = uniform(new THREE.Color()).onFrameUpdate((_, n) => { n.value.copy(skyFrameRef.current.skyHorizon); });
const sunDir = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, n) => { n.value.copy(sunDirRef.current); });
const keyColour = uniform(new THREE.Color()).onFrameUpdate((_, n) => { const f = skyFrameRef.current; n.value.copy(f.keyColor).multiplyScalar(f.keyIntensity); });
const keyDir = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, n) => { n.value.fromArray(skyFrameRef.current.keyDir).normalize(); });
const cover = uniform(1).onFrameUpdate(() => cloudCoverRef.current);
const mood = uniform(0).onFrameUpdate(() => moodRef.current);
/** How dark it is, 0 by day to 1 once the sun is down: what turns the night lights on. */
const night = float(1).sub(smoothstep(-0.06, 0.16, sunDir.y));

/** The Hearth's flame, 0 cold to 1 full: how far its light lies on the village. */
const hearthGlow = uniform(1).onFrameUpdate(() => hearthGlowRef.current);

const own = (name, fallback) => uniform(fallback).onObjectUpdate(({ object }) => object.userData[name] ?? fallback);
const ownColour = (name, fallback) => uniform(new THREE.Color(fallback)).onObjectUpdate(({ object }, n) => { n.value.set(object.userData[name] ?? fallback); });

/**
 * A node material for a built place. Each object sets, in userData: `fade` (1 solid, 0 gone; drawn only by a `fading`
 * material), `lit` (0 a sleeping light, 1 relit), `moss` (colour), `mossAmount`, `snow`, `sand` (shares). `lamps` true
 * reads the `lamp` attribute: the lanterns' and the fire's light lying on the walls (HubModels bakes it).
 */
export function createPlaceNodeMaterial({ fading = false, lamps = false, side = THREE.FrontSide } = {}) {
  const lit = own('lit', 0);
  const mossAmount = own('mossAmount', 0);
  const snow = own('snow', 0);
  const sand = own('sand', 0);
  const moss = ownColour('moss', '#7F9E45');

  const paint = varying(attribute('color', 'vec4'), 'vPaint');
  const fx = varying(attribute('fx', 'vec4'), 'vFx');
  const rest = varying(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz, 'vRest');
  const up = varying(modelNormalMatrixUp(), 'vUp');
  const height = varying(positionGeometry.y, 'vHeight');

  // WIND. What hangs or grows leans down the wind and shivers on it; what floats (a relit light) breathes.
  const aFx = attribute('fx', 'vec4');
  const worldRest = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
  const w = windAt(worldRest.xz);
  const k = aFx.z;
  const phase = worldRest.x.mul(1.3).add(worldRest.z.mul(1.7)).add(worldRest.y.mul(1.1));
  const flutter = sin(time.mul(5.2).sub(phase)).mul(0.55).add(sin(time.mul(8.3).sub(phase.mul(1.9))).mul(0.3));
  const lean = w.xy.mul(w.z).mul(k).mul(k).mul(1.5);
  const across = vec2(w.y.negate(), w.x).mul(flutter).mul(w.z).mul(k).mul(0.42);
  const push = vec3(lean.x.add(across.x), flutter.mul(k).mul(w.z).mul(0.12).add(w.z.mul(k).mul(k).mul(0.35)), lean.y.add(across.y));
  const floats = step(0.9, aFx.w).mul(sin(time.mul(0.8).add(worldRest.x)).mul(0.22));
  // Into the model's own frame: a place is only ever turned about Y and never scaled.
  const c = modelWorldMatrix.element(0).x;
  const s = modelWorldMatrix.element(0).z.negate();
  const local = vec3(push.x.mul(c).sub(push.z.mul(s)), push.y.add(floats), push.x.mul(s).add(push.z.mul(c)));

  const far = varying(positionView.z.negate(), 'vFar');

  const surface = Fn(() => {
    const p = rest;
    const near = float(1).sub(smoothstep(24, 70, far)).toVar();
    const mid = float(1).sub(smoothstep(160, 420, far)).toVar();
    const stone = fx.x;
    const glow = fx.y;
    const broad = noise3(p.mul(0.33)).toVar();
    const brush = noise3(p.mul(vec3(1.5, 0.9, 1.5)).add(broad.mul(1.5))).mul(mid).toVar();
    const grain = noise3(p.mul(5.5)).mul(near).toVar();
    const col = paint.rgb.mul(paint.rgb).toVar();
    // Patches: value and a lean toward warm or cool, wide ones and brush-wide ones.
    const v = broad.mul(0.12).add(brush.mul(0.11)).add(grain.mul(0.07));
    col.mulAssign(v.add(1));
    col.mulAssign(mix(vec3(1), vec3(1.06, 1.0, 0.9), clamp(broad.add(brush.mul(0.5)), 0, 1)));
    col.mulAssign(mix(vec3(1), vec3(0.92, 0.99, 1.07), clamp(broad.negate().sub(brush.mul(0.4)), 0, 1)));
    // Rain has drawn dark and pale down the old stone.
    const run = noise3(vec3(p.x.mul(1.1), p.y.mul(0.12), p.z.mul(1.1)).add(7)).mul(mid);
    col.mulAssign(float(1).sub(smoothstep(0.1, 0.7, run).mul(0.2).mul(stone).mul(float(1).sub(abs(up)))));
    // Lichen: pale and ochre spots, close to.
    const spot = smoothstep(0.42, 0.62, noise3(p.mul(2.3).add(31))).mul(mid).mul(stone);
    col.assign(mix(col, vec3(0.62, 0.58, 0.38), spot.mul(0.22)));
    // MOSS on what faces up and in the damp near the ground; its edge is the brush's.
    const edge = broad.mul(0.55).add(brush.mul(0.4)).add(grain.mul(0.18));
    const damp = float(1).sub(smoothstep(0.4, 7, height));
    const m = smoothstep(0.4, 0.78, up.mul(0.56).add(damp.mul(0.36)).add(edge.mul(0.8)).add(mossAmount.sub(1).mul(0.35))).mul(stone).mul(min(mossAmount, 1));
    const green = mix(moss.mul(vec3(0.55, 0.74, 0.7)), moss.mul(vec3(1.12, 1.08, 0.9)), smoothstep(-0.6, 0.7, brush.add(grain.mul(0.6)))).mul(mix(vec3(0.62, 0.78, 0.72), vec3(1), paint.a));
    col.assign(mix(col, green, m.mul(0.88)));
    // SAND in every lap, SNOW on every ledge.
    const lap = smoothstep(0.5, 0.72, up.add(edge.mul(0.3)).add(damp.mul(0.25)));
    col.assign(mix(col, vec3(SAND.r, SAND.g, SAND.b).mul(brush.mul(0.12).add(0.95)), lap.mul(sand).mul(0.85)));
    const cap = smoothstep(0.34, 0.5, up.add(edge.mul(0.28)).add(damp.mul(0.1)));
    col.assign(mix(col, vec3(SNOW.r, SNOW.g, SNOW.b).mul(mix(vec3(0.72, 0.82, 1), vec3(1), paint.a)), cap.mul(snow)));
    // An inlay by day is amber glass in its groove, not a painted line.
    col.assign(mix(col, paint.rgb.mul(paint.rgb).mul(mix(vec3(0.62, 0.42, 0.3), vec3(1), night)), smoothstep(0.05, 0.3, glow)));
    return landGradeNode(col, mood);
  })();

  // What gives light: always, as the Hearth burns, by night, or once relit (fx.w: 0, a quarter, a half, 1).
  const glowing = Fn(() => {
    const glow = fx.y;
    const own = paint.rgb.mul(paint.rgb);
    const whenNight = float(1).sub(clamp(abs(fx.w.sub(0.5)).mul(8), 0, 1));
    const whenLit = clamp(fx.w.sub(0.75).mul(8), 0, 1);
    const always = float(1).sub(clamp(fx.w.mul(8), 0, 1)).add(float(1).sub(clamp(abs(fx.w.sub(0.25)).mul(8), 0, 1)).mul(hearthGlow));
    const breath = sin(time.mul(1.3).add(rest.x.mul(0.2))).mul(0.12).add(1);
    const e = own.mul(always.mul(3.4).add(whenNight.mul(mix(float(0.16), float(3.0), night)))).toVar();
    e.addAssign(mix(vec3(COLD.r, COLD.g, COLD.b).mul(mix(float(0.55), float(1.7), night)), own.mul(5.5), lit).mul(whenLit));
    e.mulAssign(glow.mul(breath));
    // Light through a leaf or a cloth with the sun behind it.
    const thin = clamp(fx.z.mul(6), 0, 1).mul(float(1).sub(clamp(glow.mul(8), 0, 1)));
    const back = max(dot(normalize(rest.sub(cameraPosition)), keyDir), 0);
    e.addAssign(own.mul(keyColour).mul(thin).mul(back.mul(back).mul(0.22).add(0.05)));
    if (lamps) {
      const lamp = varying(attribute('lamp', 'vec2'), 'vLamp');
      const flick = sin(time.mul(7.1)).mul(0.05).add(sin(time.mul(11.7)).mul(0.04)).add(1);
      const dark = night.mul(0.94).add(0.06);
      e.addAssign(surface.mul(vec3(LAMP.r, LAMP.g, LAMP.b).mul(lamp.x).mul(dark).add(vec3(FIRE.r, FIRE.g, FIRE.b).mul(lamp.y).mul(flick).mul(hearthGlow).mul(night.mul(0.8).add(0.2)))));
    }
    return e;
  })();

  // The hand's unevenness: the patches push the normal about a little, so light breaks over a wall as over plaster.
  const bumped = Fn(() => {
    const p = rest;
    const near = float(1).sub(smoothstep(18, 60, far));
    const mid = float(1).sub(smoothstep(90, 260, far));
    const h = noise3(p.mul(1.7).add(3)).mul(0.055).mul(mid).add(noise3(p.mul(6.1)).mul(0.012).mul(near)).mul(fx.x.mul(0.75).add(0.25)).toVar();
    const dpx = dFdx(positionView).toVar();
    const dpy = dFdy(positionView).toVar();
    const hx = dFdx(h).toVar();
    const hy = dFdy(h).toVar();
    const n = normalize(normalView).toVar();
    const r1 = cross(dpy, n);
    const r2 = cross(n, dpx);
    const det = dot(dpx, r1).mul(faceDirection);
    const grad = sign(det).mul(hx.mul(r1).add(hy.mul(r2)));
    return normalize(abs(det).mul(n).sub(grad));
  })();

  const material = new HazedStandardNodeMaterial({ roughness: 0.94, metalness: 0, side, vertexColors: false }, skyHorizon);
  material.positionNode = positionLocal.add(local);
  material.colorNode = vec4(surface, 1);
  material.emissiveNode = glowing;
  material.normalNode = bumped;
  material.aoNode = mix(float(0.55), float(1), paint.a);
  const shade = cloudShadeNode(rest, sunDir, time, cover);
  material.receivedShadowNode = Fn(([shadow]) => shadow.mul(shade));
  if (fading) {
    material.alphaHash = true;
    material.opacityNode = own('fade', 1);
  }
  material.name = 'place (node)';
  return material;
}

/** How far a surface faces up, in the world. */
function modelNormalMatrixUp() {
  return normalize(modelWorldMatrix.mul(vec4(normalLocal, 0)).xyz).y;
}
