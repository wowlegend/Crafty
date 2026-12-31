// veil.ts: what the Veiled wears: a mourning cloth laid over its own back, torn along the hem and sewn with pale eyes. Where a light finds it, it is cloth; in the
// dark nothing is left of it but the eyes, his own two and those of the cloth, opening and shutting where it walks.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, abs, attribute, float, fract, mix, mx_noise_float, normalLocal, normalView, positionLocal, positionViewDirection, pow, sin, smoothstep, step, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Mob } from '../../ecs/entity.ts';
import { characterModel, characterModelUrl } from '../../render/characterModels.ts';
import { ease, type Told, type Worn } from './carved.ts';
import { SIGNS } from './signs.ts';

/** How the cloth is cut: along the back and across it. */
const ALONG = 30, ACROSS = 28;

/** PURE. A cloth over what stands under it: `points` are the body's own (x, y, z, x, y, z...), z ahead. It lies on what is high and hangs from there no steeper than
 *  cloth hangs, a hand off the skin. Leaves the face free. */
export function drape(points: ArrayLike<number>) {
  let x1 = 0, z0 = Infinity, z1 = -Infinity, foot = Infinity, top = -Infinity;
  for (let i = 0; i < points.length; i += 3) { x1 = Math.max(x1, Math.abs(points[i])); foot = Math.min(foot, points[i + 1]); top = Math.max(top, points[i + 1]); z0 = Math.min(z0, points[i + 2]); z1 = Math.max(z1, points[i + 2]); }
  const tall = top - foot, long = z1 - z0, half = x1 * 1.12 + 0.06, from = z0 + long * 0.06, to = z1 - long * 0.2, dx = (half * 2) / ACROSS, dz = (to - from) / ALONG, n = (ALONG + 1) * (ACROSS + 1);
  const at = (r: number, c: number) => r * (ACROSS + 1) + c, high = new Float32Array(n).fill(foot + tall * 0.12);
  for (let i = 0; i < points.length; i += 3) {
    const c = Math.round((points[i] + half) / dx), r = Math.round((points[i + 2] - from) / dz);
    if (r >= 0 && r <= ALONG && c >= 0 && c <= ACROSS) high[at(r, c)] = Math.max(high[at(r, c)], points[i + 1] + tall * 0.06);
  }
  // From every height a cone: the cloth is over them all.
  const y = new Float32Array(n), side = 2.6, down = 1.1;
  for (let r = 0; r <= ALONG; r++) for (let c = 0; c <= ACROSS; c++) {
    let best = -Infinity;
    for (let q = Math.max(0, r - 7); q <= Math.min(ALONG, r + 7); q++) for (let k = Math.max(0, c - 7); k <= Math.min(ACROSS, c + 7); k++) best = Math.max(best, high[at(q, k)] - Math.hypot((k - c) * dx * side, (q - r) * dz * down));
    y[at(r, c)] = best;
  }
  for (let pass = 0; pass < 2; pass++) { // pulled smooth, and never into the skin
    const was = y.slice();
    for (let r = 0; r <= ALONG; r++) for (let c = 0; c <= ACROSS; c++) {
      let sum = 0, w = 0;
      for (let q = -1; q <= 1; q++) for (let k = -1; k <= 1; k++) if (r + q >= 0 && r + q <= ALONG && c + k >= 0 && c + k <= ACROSS) { sum += was[at(r + q, c + k)]; w += 1; }
      y[at(r, c)] = Math.max(sum / w, high[at(r, c)] - tall * 0.01);
    }
  }
  const position = new Float32Array(n * 3), cloth = new Float32Array(n * 2), hangs = new Float32Array(n), hem = new Float32Array(n), index: number[] = [];
  for (let r = 0; r <= ALONG; r++) {
    const run = [0]; // how much cloth lies between here and one side
    for (let c = 1; c <= ACROSS; c++) run.push(run[c - 1] + Math.hypot(dx, y[at(r, c)] - y[at(r, c - 1)]));
    for (let c = 0; c <= ACROSS; c++) {
      const i = at(r, c), ridge = y[at(r, ACROSS / 2)];
      position.set([-half + c * dx, y[i], from + r * dz], i * 3);
      cloth.set([r / ALONG, 0.5 + (run[c] - run[ACROSS / 2]) / (to - from)], i * 2); // as much cloth one way as the other, so that what is sewn on it keeps its shape
      hem[i] = 1 - Math.abs(c / (ACROSS / 2) - 1);
      hangs[i] = Math.min(1, Math.max((ridge - y[i]) / (tall * 0.6), (1 - r / ALONG) ** 3 * 0.8, 0));
      if (r < ALONG && c < ACROSS) index.push(i, i + ACROSS + 1, i + 1, i + 1, i + ACROSS + 1, i + ACROSS + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(cloth, 2));
  g.setAttribute('aHangs', new THREE.BufferAttribute(hangs, 1));
  g.setAttribute('aHem', new THREE.BufferAttribute(hem, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The eyes it is sewn with, [along the back, across it, how large, how it lies], and no two on it open together. */
const SEWN: readonly (readonly [number, number, number, number])[] = [
  [0.82, 0.36, 0.052, 0.4], [0.82, 0.64, 0.052, -0.4], [0.62, 0.27, 0.078, 0.2], [0.63, 0.74, 0.078, -0.2], [0.62, 0.50, 0.062, 1.57], [0.40, 0.36, 0.056, -0.2], [0.42, 0.65, 0.058, 0.3],
  [0.34, 0.15, 0.066, 0.3], [0.33, 0.85, 0.066, -0.3], [0.24, 0.50, 0.054, 1.57], [0.17, 0.30, 0.048, 0.2], [0.16, 0.70, 0.048, -0.1], [0.84, 0.13, 0.044, 0.1], [0.85, 0.88, 0.044, -0.1],
];
const PICTURE = 512;
/** Red: the thread of the eyes. Green: how far over the middle of its eye a point lies, for the lids. Blue: which eye. */
let picture: THREE.Texture | null = null;
function sewn() {
  if (picture) return picture;
  const data = new Uint8Array(PICTURE * PICTURE * 4), put = (i: number, k: number, v: number) => { data[i + k] = Math.max(data[i + k], Math.round(255 * Math.min(1, Math.max(0, v)))); };
  SEWN.forEach(([u, v, size, turn], which) => {
    const c = Math.cos(turn), s = Math.sin(turn), R = size * 1.7, x0 = Math.max(0, Math.floor((u - R) * PICTURE)), y0 = Math.max(0, Math.floor((v - R) * PICTURE)), x1 = Math.min(PICTURE - 1, Math.ceil((u + R) * PICTURE)), y1 = Math.min(PICTURE - 1, Math.ceil((v + R) * PICTURE));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = x / PICTURE - u, q = y / PICTURE - v, a = (q * c + p * s) / size, b = (p * c - q * s) / size; // a: along the eye, b: over it
      const lid = 0.52 * (1 - a * a), i = (y * PICTURE + x) * 4, line = (d: number, w: number) => 1 - Math.min(1, Math.max(0, (Math.abs(d) - w) / 0.03));
      const r = Math.hypot(a, b), inside = Math.abs(a) < 1 && Math.abs(b) < lid;
      let ink = Math.abs(a) < 1.02 ? line(Math.abs(b) - Math.max(0, lid), 0.045) : 0;
      if (inside) ink = Math.max(ink, line(r - 0.36, 0.05), r < 0.15 ? 1 : 0, r < 0.34 && Math.abs(Math.sin(Math.atan2(b, a) * 9)) > 0.75 ? 0.75 : 0);
      for (const k of [-0.62, -0.31, 0, 0.31, 0.62]) if (Math.abs(a - k * (1 + Math.abs(b) * 0.4)) < 0.035 && b > 0.52 * (1 - k * k) && b < 0.52 * (1 - k * k) + 0.30) ink = Math.max(ink, 1); // lashes
      if (r > 1.6) continue;
      put(i, 0, ink); data[i + 1] = Math.round(255 * Math.min(1, Math.abs(b) / 0.85)); data[i + 2] = (which + 1) * 16; // round the eye too, so that far off it is still its own
    }
  });
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const t = new THREE.DataTexture(data, PICTURE, PICTURE, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return (picture = t);
}

/** How the thread shines at a point of the cloth: each eye shuts and opens in its own time. */
const threads = () => {
  const at = texture(sewn(), uv()).toVar(), own = at.b.mul(255 / 16).round(), beat = fract(time.mul(0.11).add(own.mul(0.381)));
  const open = smoothstep(0.02, 0.09, beat).mul(float(1).sub(smoothstep(0.80, 0.86, beat)));
  return at.r.mul(step(at.g, open.mul(1.05)));
};
/** It stirs, most at the hem, as if in water. */
const stirs = () => {
  const hangs = attribute('aHangs', 'float'), p = positionLocal;
  const wave = sin(time.mul(1.7).add(p.z.mul(3.1)).add(p.x.mul(2.3))).mul(0.6).add(sin(time.mul(2.9).sub(p.z.mul(5.3)).add(p.y.mul(4))).mul(0.4));
  return p.add(normalLocal.mul(wave.mul(hangs).mul(0.055))).add(vec3(0, 0, hangs.mul(sin(time.mul(1.1))).mul(0.03)));
};

/** Worn over the body it finds under it, once that is here. */
export function veil(): Worn {
  const root = new THREE.Group(), colour = new THREE.Color(SIGNS.veiled.colour), dark = uniform(0), lit = uniform(1);
  const cloth = new MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92, metalness: 0, alphaTest: 0.5 });
  cloth.positionNode = stirs();
  cloth.colorNode = Fn(() => {
    const p = uv(), weave = mx_noise_float(vec2(p.x.mul(260), p.y.mul(24))).mul(0.5).add(0.5), worn = mx_noise_float(p.mul(9)).mul(0.5).add(0.5);
    return mix(vec3(0.010, 0.008, 0.020), vec3(0.050, 0.036, 0.085), weave.mul(0.5).add(worn.mul(0.5))).add(threads().mul(vec3(0.42, 0.62, 0.55)));
  })();
  // The light of the night along its folds, or it would be a hole in the picture.
  cloth.emissiveNode = threads().mul(vec3(colour.r, colour.g, colour.b)).mul(lit).mul(1.1).add(pow(float(1).sub(abs(normalView.dot(positionViewDirection))), 3).mul(vec3(0.035, 0.03, 0.075)));
  cloth.opacityNode = Fn(() => {
    const p = uv(), hem = attribute('aHem', 'float').toVar(), tail = p.x, rag = mx_noise_float(vec2(p.x.mul(15), p.y.mul(3))).mul(0.13).add(mx_noise_float(vec2(p.x.mul(41), p.y.mul(9))).mul(0.06));
    const whole = step(0.10, hem.add(rag)).mul(step(0.07, tail.add(mx_noise_float(vec2(p.y.mul(17), p.x.mul(3))).mul(0.11))));
    const hole = step(mx_noise_float(p.mul(vec2(13, 19))), float(0.42).add(hem.mul(0.5))); // moths have been at it, more so low down
    return whole.mul(hole);
  })();
  const eyes = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  eyes.positionNode = stirs();
  eyes.colorNode = threads().mul(vec3(colour.r, colour.g, colour.b)).mul(dark).mul(1.6);
  let shape: THREE.BufferGeometry | null = null, sheet: THREE.Mesh | null = null, sight: THREE.Mesh | null = null, seen = 0;
  const wear = (e: Mob) => {
    const model = characterModel(characterModelUrl(e));
    let body: THREE.Mesh | null = null;
    model?.gltf.scene.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !/-(far|glow|crust)$/.test(m.name) && (!body || m.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = m; });
    if (!body) return false;
    model!.gltf.scene.updateMatrixWorld(true);
    (body as THREE.SkinnedMesh).skeleton.update();
    const { position } = (body as THREE.Mesh).geometry.attributes, v = new THREE.Vector3(), points = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) { (body as THREE.Mesh & { getVertexPosition(i: number, v: THREE.Vector3): THREE.Vector3 }).getVertexPosition(i, v).applyMatrix4((body as THREE.Mesh).matrixWorld); v.toArray(points, i * 3); }
    shape = drape(points);
    sheet = new THREE.Mesh(shape, cloth); sheet.castShadow = sheet.receiveShadow = true;
    sight = new THREE.Mesh(shape, eyes); sight.renderOrder = 5;
    sheet.frustumCulled = sight.frustumCulled = false;
    root.add(sheet, sight);
    return true;
  };
  return {
    root,
    step({ e, size, dt }: Told) {
      if (!sheet && !wear(e)) return;
      const gone = !!e.missionGone, hidden = !!e.missionHidden;
      seen = ease(seen, hidden ? 1 : 0, 1 - Math.exp(-dt * 5));
      dark.value = gone ? 0 : seen;
      sheet!.visible = !hidden && !gone; sight!.visible = !gone && seen > 0.01;
      root.scale.setScalar(size); root.position.y = 0.5 * size;
    },
    dispose() { shape?.dispose(); cloth.dispose(); eyes.dispose(); },
  };
}
