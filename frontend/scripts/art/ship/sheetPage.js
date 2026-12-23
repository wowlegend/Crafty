// The page half of sheet.mjs: the ship's own model code, posed and lit, one cell a shot.
import * as THREE from 'three';
import { sampleMood } from '/src/render/mood.js';
import { loadShip, makeShip } from '/src/ship/shipModel.js';

const LOOK = { set: 1, fill: 1, side: 0.55, wheel: 0.35, rudder: -0.25, gunYaw: 0, gunPitch: 0.08, recoil: 0, night: 0 };
const SHOTS = {
  helm: { eye: [0, 11, 26], at: [0, 4, -4], fov: 58 },
  front: { eye: [15, 5.5, -21], at: [0, 5.6, -1], fov: 40 },
  frontlow: { eye: [-9, 2.2, -17], at: [0, 4.6, -4], fov: 50 },
  side: { eye: [30, 5, -1.5], at: [0, 6.6, -1.5], fov: 38 },
  stern: { eye: [8, 5.2, 19], at: [0, 4.2, 4], fov: 42 },
  sternlow: { eye: [2.2, 3.2, 15.5], at: [0, 3.0, 7], fov: 38 },
  wheel: { eye: [0, 4.6, 6.3], at: [0, 4.0, -4], fov: 70 },
  waist: { eye: [0.4, 3.1, -3.9], at: [0, 2.4, 4], fov: 70 },
  fore: { eye: [1.4, 4.1, -4.9], at: [0, 3.2, -9], fov: 72 },
  deck: { eye: [3.5, 9.5, 4], at: [0, 1.5, -1.5], fov: 60 },
  bow: { eye: [4.2, 2.6, -14.2], at: [0, 2.6, -9.6], fov: 36 },
  pup: { eye: [2.6, 2.7, -11.6], at: [0, 2.35, -10.1], fov: 34 },
  furled: { eye: [15, 5.5, -21], at: [0, 5.6, -1], fov: 40, look: { set: 0, fill: 0 } },
  furledhelm: { eye: [6, 8, 15], at: [0, 5, 1], fov: 50, look: { set: 0, fill: 0, side: 0 } },
  half: { eye: [15, 5.5, -21], at: [0, 5.6, -1], fov: 40, look: { set: 0.5, fill: 0.5 } },
  luff: { eye: [18, 8, 14], at: [0, 7, 0], fov: 46, look: { fill: 0.1, side: 0.1 } },
  sails: { eye: [17, 9, 12], at: [0, 8.5, 0], fov: 46 },
  nest: { eye: [4, 14.5, 5], at: [0, 12.2, -1.6], fov: 50 },
};

export async function draw({ w, h, shots, time, look, cols, eye, at, fov, t, renderer }) {
  const gpu = renderer === 'webgpu';
  const r = gpu ? new THREE.WebGPURenderer({ antialias: true }) : new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  if (gpu) await r.init();
  r.setPixelRatio(1);
  r.setSize(w, h);
  document.body.append(r.domElement);
  r.toneMapping = THREE.NeutralToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  const f = sampleMood(0, time), night = THREE.MathUtils.smoothstep(1 - f.daylight, 0.4, 0.9);
  r.toneMappingExposure = f.exposure;
  const scene = new THREE.Scene();
  const dome = new THREE.SphereGeometry(400, 32, 24), P = dome.attributes.position, C = new Float32Array(P.count * 3), c = new THREE.Color();
  for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 400, k = Math.max(0, y); c.copy(f.skyHorizon).lerp(f.skyMid, Math.min(1, k * 4)).lerp(f.skyTop, Math.min(1, Math.max(0, k * 1.6 - 0.2))); c.toArray(C, i * 3); }
  dome.setAttribute('color', new THREE.BufferAttribute(C, 3));
  scene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: new THREE.Color('#1c8f96').multiplyScalar(night ? 0.5 : 1), roughness: 0.5 }));
  sea.receiveShadow = true;
  scene.add(sea);
  scene.add(new THREE.AmbientLight(f.ambient, f.ambientIntensity), new THREE.HemisphereLight(f.hemiSky, f.hemiGround, f.hemiIntensity));
  const key = new THREE.DirectionalLight(f.keyColor, f.keyIntensity);
  key.position.set(9, 13, -8).normalize().multiplyScalar(40);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.04;
  scene.add(key);
  if (night > 0) { const l = new THREE.PointLight('#ffb258', night * 9, 13, 1.7); l.position.set(0, 4.7, 8.1); scene.add(l); }
  const T = '/src/ship/textures/';
  const assets = await loadShip({ glb: '/src/ship/models/ship.glb', color: `${T}ship-color.webp`, normal: `${T}ship-normal.webp`, orm: `${T}ship-orm.webp`, sails: `${T}sails-color.webp`, cloth: `${T}cloth-normal.webp`, glass: `${T}ship-glass.webp` });
  const ship = makeShip(assets);
  scene.add(ship.group);
  const list = eye ? [{ eye: eye.split(',').map(Number), at: at.split(',').map(Number), fov: fov || 45 }] : shots.map((s) => SHOTS[s]);
  cols = Math.min(cols, list.length);
  const out = document.createElement('canvas');
  out.width = w * cols; out.height = h * Math.ceil(list.length / cols);
  const g = out.getContext('2d', { willReadFrequently: true });
  let target = null;
  for (const [i, s] of list.entries()) {
    const cam = new THREE.PerspectiveCamera(fov || s.fov, w / h, 0.1, 900);
    cam.position.fromArray(s.eye); cam.lookAt(...s.at);
    ship.pose({ ...LOOK, night, ...look, ...s.look }, t);
    if (gpu) {   // a WebGPU canvas is empty by the time it can be copied: draw into a picture and read that
      target ??= new THREE.RenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace, type: THREE.UnsignedByteType });
      r.setRenderTarget(target);
      for (let k = 0; k < 2; k++) { r.render(scene, cam); await new Promise((q) => setTimeout(q, 60)); }
      const px = await r.readRenderTargetPixelsAsync(target, 0, 0, w, h), im = g.createImageData(w, h), line = px.length >= Math.ceil(w / 64) * 256 * (h - 1) + w * 4 ? Math.ceil(w / 64) * 256 : w * 4;
      for (let y = 0; y < h; y++) im.data.set(px.subarray(y * line, y * line + w * 4), y * w * 4);
      for (let k = 3; k < im.data.length; k += 4) im.data[k] = 255;
      g.putImageData(im, w * (i % cols), h * Math.floor(i / cols));
    } else {
      r.render(scene, cam);
      g.drawImage(r.domElement, w * (i % cols), h * Math.floor(i / cols));
    }
    grade(g, w * (i % cols), h * Math.floor(i / cols), w, h, f.grade);
  }
  return out.toDataURL('image/png');
}

/** The world's own grade (render/nodePostFx.jsx), near enough: here it falls after the tone curve. */
function grade(g, x, y, w, h, { saturation, brightness, contrast }) {
  const im = g.getImageData(x, y, w, h), d = im.data, k = saturation > 0 ? 1 / (1.001 - saturation) - 1 : saturation, c = contrast > 0 ? 1 / (1 - contrast) : 1 + contrast;
  for (let i = 0; i < d.length; i += 4) {
    const a = (d[i] + d[i + 1] + d[i + 2]) / 3;
    for (let j = 0; j < 3; j++) d[i + j] = ((d[i + j] + (d[i + j] - a) * k) / 255 + brightness - 0.5) * c * 255 + 127.5;
  }
  g.putImageData(im, x, y);
}
