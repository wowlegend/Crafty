// The page half of preview.mjs: a beach, the game's light, the giant posed by a quick two-bone reach, and the cameras.
import * as THREE from 'three';
import { loadGiantBody } from '/src/missions/giant/body.ts';
import * as PLAN from '/src/missions/giant/plan.ts';
import { sampleMood } from '/src/render/mood.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const EYE = 1.7;
/** Where each view stands. `up` is how high the giant's rim is over the sand; the camera is in the world (sand at 0), or on the
 *  giant when `on` names the outline's radius and angle in degrees; `to` likewise. */
const VIEWS = {
  hero: { up: 9, eye: [6, EYE, 66], to: [1.5, 15.5, 0], fov: 64 },
  front: { up: 9, eye: [0, EYE, 60], to: [0, 9, 0], fov: 60 },
  side: { up: 9, eye: [64, 5, 26], to: [0, 10, 0], fov: 60 },
  back: { up: 9, eye: [-40, 6, -58], to: [0, 10, 0], fov: 60 },
  high: { up: 9, eye: [48, 46, 60], to: [0, 9, 0], fov: 48 },
  face: { up: 9, eye: [6, 4, 44], to: [0, 7.5, 24], fov: 55 },
  claw: { up: 9, eye: [-34, 4, 52], to: [-20, 6, 34], fov: 60 },
  leg: { up: 9, eye: [46, EYE, 26], to: [33, 8, 8], fov: 65 },
  under: { up: 9, eye: [10, EYE, 34], to: [0, 7, 0], fov: 75 },
  vine: { up: 9, on: [30, 180], h: -7, to: [23, 175, 1], fov: 70 },
  beach: { up: 9, on: [24.6, 48], look: [21.6, 26, 4], fov: 75 },
  terrace: { up: 9, on: [17.6, 40], look: [13.4, 62, 11.2], fov: 75 },
  terrace2: { up: 9, on: [17.4, 200], look: [13.4, 178, 11.5], fov: 75 },
  upper: { up: 9, on: [11.0, 80], look: [4.0, 110, 17], fov: 75 },
  crown: { up: 9, on: [6.6, 40], look: [0.5, 215, 17.6], fov: 75 },
  hollow: { up: 9, on: [5.6, 92], look: [0.3, 272, 14.6], fov: 75, crown: 1 },
  belly: { up: 9, eye: [14, 0.6, 40], to: [0, 6, 10], fov: 60 },
  base: { up: 9, eye: [27, 3, 34], to: [16, 8, 20], fov: 60 },
  hip: { up: 9, eye: [36, 2, 20], to: [24, 6.5, 9], fov: 60 },
  shut: { up: 9, on: [16.2, 119], look: [18.2, 128, 8.6], fov: 60 },
  gape: { up: 9, on: [16.2, 224], look: [18.2, 232, 8.7], fov: 60 },
  vent: { up: 9, on: [16.6, 8], look: [18.4, 0, 8.4], fov: 60 },
  hollowTop: { up: 9, eye: [9, 33, 9], to: [0, 24, 0], fov: 50, crown: 1 },
  joint: { up: 9, eye: [33, 9, 44], to: [25, 12, 30], fov: 50 },
  palm: { up: 9, eye: [-26, 9, 60], to: [-21, 5, 40], fov: 55 },
  asleep: { up: 0, eye: [22, EYE + 1, 104], to: [0, 7, 0], fov: 55 },
  asleepNear: { up: 0, eye: [14, EYE, 46], to: [2, 6, 10], fov: 70 },
  night: { up: 9, eye: [6, EYE, 66], to: [1.5, 15.5, 0], fov: 64, time: 0.75, state: 'bare', heat: 0.6 },
  nightCrown: { up: 9, on: [6.6, 40], look: [0.5, 215, 17.6], fov: 75, time: 0.75, state: 'bare' },
};

function sand(size, tile) {
  const load = (k) => { const t = new THREE.TextureLoader().load(`/lib/textures/sand-soft.${k}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(size / tile); t.anisotropy = 8; if (k === 'color') t.colorSpace = THREE.SRGBColorSpace; return t; };
  const m = new THREE.Mesh(new THREE.CircleGeometry(size / 2, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: load('color'), normalMap: load('normal'), color: new THREE.Color(1.45, 1.36, 1.2), roughness: 0.95 }));
  m.receiveShadow = true;
  return m;
}
function human() {
  const g = new THREE.Group(), put = (geo, c, y) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })); m.position.y = y; m.castShadow = true; g.add(m); };
  put(new THREE.CapsuleGeometry(0.2, 0.62, 4, 12), '#c8452f', 1.12); put(new THREE.CapsuleGeometry(0.17, 0.5, 4, 12), '#34506e', 0.42); put(new THREE.SphereGeometry(0.15, 16, 12), '#e0ac86', 1.65);
  return g;
}

let gl, scene, cam, giant, light, stand, dome, o;

export async function start(opts) {
  o = opts;
  if (o.renderer === 'webgpu') {
    const { WebGPURenderer } = await import('three/webgpu');
    gl = new WebGPURenderer({ antialias: true }); await gl.init(); console.log(`backend ${gl.backend.constructor.name}`); gl.onDeviceLost = (i) => console.log(`device lost: ${i.message}`); gl.backend.device?.addEventListener('uncapturederror', (e) => console.log(`gpu: ${e.error.message.slice(0, 500)}`));
  } else gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  gl.setSize(o.w, o.h); document.body.append(gl.domElement); gl.domElement.style.display = 'block';
  gl.toneMapping = THREE.NeutralToneMapping;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(60, o.w / o.h, 0.1, 900);
  light = { amb: new THREE.AmbientLight(), hemi: new THREE.HemisphereLight(), key: new THREE.DirectionalLight() };
  const k = light.key; k.castShadow = true; k.shadow.mapSize.set(4096, 4096); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.05;
  Object.assign(k.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 260 });
  scene.add(light.amb, light.hemi, k, k.target);
  scene.add(sand(230, 5));
  // The sea round the arena: clear over the sand, then deep, with a line of foam that wanders.
  const sg = new THREE.RingGeometry(84, 850, 180, 60).rotateX(-Math.PI / 2), sp = sg.attributes.position, sc = new Float32Array(sp.count * 4), C = new THREE.Color();
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), z = sp.getZ(i), a = Math.atan2(x, z), shore = 90 + 5 * Math.sin(a * 3 + 1) + 2.5 * Math.sin(a * 7), r0 = Math.hypot(x, z), t = Math.floor(i / 181) / 60, r = shore + (850 - shore) * t ** 3;
    sp.setXYZ(i, x / r0 * r, 0, z / r0 * r);
    const d = r - shore; C.set('#7fe0d6').lerp(new THREE.Color('#25b3c4'), THREE.MathUtils.smoothstep(d, 0, 26)).lerp(new THREE.Color('#1477a6'), THREE.MathUtils.smoothstep(d, 20, 160));
    C.toArray(sc, i * 4); sc[i * 4 + 3] = d < 0.01 ? 0 : 0.55 + 0.45 * THREE.MathUtils.smoothstep(d, 0, 30);
  }
  sg.setAttribute('color', new THREE.BufferAttribute(sc, 4));
  const wave = new THREE.TextureLoader().load('/lib/textures/sand-ripples.normal.webp'); wave.wrapS = wave.wrapT = THREE.RepeatWrapping; wave.repeat.set(60, 60);
  const sea = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.18, normalMap: wave, normalScale: new THREE.Vector2(0.35, 0.35) }));
  sea.position.y = 0.05; scene.add(sea);
  dome = new THREE.Mesh(new THREE.SphereGeometry(800, 64, 32, 0, 2 * Math.PI, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ side: THREE.BackSide, toneMapped: false, fog: false })); scene.add(dome);
  stand = [[7, 0, 54], [-7, 0, 44], [30, 0, 40]].map(([x, y, z]) => { const h = human(); h.position.set(x, y, z); scene.add(h); return h; });
  giant = await loadGiantBody();
  scene.add(giant.root);
  if (o.tier) giant.tier(o.tier);
  let tris = 0; const list = [];
  giant.root.traverse((m) => { if (m.isMesh) { const g = m.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; tris += n; list.push(`${m.name} ${n | 0}`); } });
  console.log(`triangles ${tris | 0}, draws ${list.length}: ${list.join(', ')}`);
  globalThis.giant = giant; globalThis.shoot = shoot;
}

/** A segment's frame at `p` along `dir`, its +Z as near `out` as it can be. */
function frame(p, dir, out) {
  const y = dir.clone().normalize(), z = out.clone().addScaledVector(y, -out.dot(y)).normalize(), x = V().crossVectors(y, z);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(p);
}
const write = (name, m) => { const b = giant.limbs[name]; b.matrix.copy(m); b.matrixWorldNeedsUpdate = true; };
/** Two bones from `a` to `b`, the joint pushed toward `pole`. */
function reach(a, b, l1, l2, pole) {
  const d = b.clone().sub(a), l = Math.min(d.length(), (l1 + l2) * 0.999), u = d.clone().normalize();
  const c = (l1 * l1 + l * l - l2 * l2) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - c * c));
  const p = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
  return a.clone().addScaledVector(u, c).addScaledVector(p, h);
}
function pose(up, folded) {
  PLAN.LEGS.forEach((l, i) => {
    const hip = PLAN.shellPoint(l.hip, l.hipY, l.a), a = V(hip.x, hip.y, hip.z), out = V(Math.sin(l.a), 0, Math.cos(l.a));
    const foot = folded ? out.clone().multiplyScalar(13).setY(-7) : out.clone().multiplyScalar(l.foot + (i % 3) * 0.7 - 0.7).setY(-up);
    const knee = reach(a, foot, l.upper, l.lower, folded ? out.clone().setY(-1) : out.clone().multiplyScalar(0.7).setY(1.4));
    const z = out.clone().setY(0.9);
    write(`leg${i}_upper`, frame(a, knee.clone().sub(a), z)); write(`leg${i}_lower`, frame(knee, foot.clone().sub(knee), z));
  });
  PLAN.ARMS.forEach((l, i) => {
    const s = PLAN.shellPoint(l.r, l.y, l.a), a = V(s.x, s.y, s.z), side = l.side;
    const T = new THREE.Matrix4();
    let elbow, wrist, tip, out;
    if (folded) { elbow = V(side * 8, -7, 24); wrist = V(side * 6, -9, 14); tip = V(side * 4, -9, 4); out = V(side, 0, 0.2); }
    else if (side > 0) { elbow = a.clone().add(V(8.6, 1.4, 6.0).setLength(l.upper)); wrist = elbow.clone().add(V(4.4, 10.6, 5.6).setLength(l.fore)); tip = wrist.clone().add(V(-6.4, 9.6, 4.6).setLength(l.claw)); out = V(1, 0.45, -0.35); }
    else { elbow = a.clone().add(V(-7.2, 1.0, 8.2).setLength(l.upper)); wrist = elbow.clone().add(V(-1.0, -5.2, 11.6).setLength(l.fore)); tip = wrist.clone().add(V(4.6, -3.0, 11).setLength(l.claw)); out = V(-0.35, 1, 0.1); }
    write(`arm${i}_upper`, frame(a, elbow.clone().sub(a), out)); write(`arm${i}_fore`, frame(elbow, wrist.clone().sub(elbow), out));
    const claw = frame(wrist, tip.clone().sub(wrist), out); write(`arm${i}_claw`, claw);
    const H = T.makeTranslation(...['x', 'y', 'z'].map((k) => globalThis.HINGE[k])).multiply(new THREE.Matrix4().makeRotationX(side > 0 ? -0.42 : -0.12));
    write(`arm${i}_thumb`, claw.clone().multiply(H));
  });
}

function sky(f) {
  // A painted sky: the game's own three colours, and drifts of cloud.
  const W = 2048, H = 512, c = dome.userData.c ??= document.createElement('canvas'), key = f.daylight.toFixed(1);
  if (dome.userData.key === key) return;
  dome.userData.key = key; c.width = W; c.height = H;
  const g = c.getContext('2d'), d = g.createImageData(W, H), C = new THREE.Color(), S = THREE.MathUtils.smoothstep, day = f.daylight > 0.5;
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = S(x - i, 0, 1), v = S(y - j, 0, 1); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const el = (1 - j / H) * Math.PI / 2, az = i / W * 2 * Math.PI, y = Math.sin(el), k = Math.cos(el) / (y + 0.16), x = Math.sin(az) * k, z = Math.cos(az) * k;
    let n = 0, a = 0.5; for (let o = 0; o < 6; o++) { n += a * noise(x * 1.1 * 2 ** o + 7 * o + 20, z * 1.6 * 2 ** o + 40); a *= 0.52; }
    C.copy(f.skyHorizon).lerp(f.skyMid, S(y, 0.0, 0.28)).lerp(f.skyTop, S(y, 0.2, 0.9));
    if (day) C.lerp(new THREE.Color('#ffffff').lerp(f.skyMid, 0.25 * S(n, 0.72, 0.56)), S(n, 0.50, 0.70) * S(y, 0.01, 0.12) * 0.92);
    else if (hash(i, j) > 0.9992) C.addScalar(0.5 * hash(j, i) * S(y, 0.05, 0.4));
    C.convertLinearToSRGB(); const o = (j * W + i) * 4;
    d.data[o] = C.r * 255; d.data[o + 1] = C.g * 255; d.data[o + 2] = C.b * 255; d.data[o + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  dome.material.map?.dispose(); dome.material.map = new THREE.CanvasTexture(c); dome.material.map.colorSpace = THREE.SRGBColorSpace; dome.material.needsUpdate = true;
}

async function shoot(name) {
  globalThis.HINGE = (await import('/src/missions/giant/body.ts')).THUMB_HINGE;
  const v = VIEWS[name];
  if (!v) throw new Error(`no view ${name}: ${Object.keys(VIEWS)}`);
  const f = sampleMood(0, v.time ?? o.time);
  sky(f);
  light.amb.color.copy(f.ambient); light.amb.intensity = f.ambientIntensity;
  light.hemi.color.copy(f.hemiSky); light.hemi.groundColor.copy(f.hemiGround); light.hemi.intensity = f.hemiIntensity;
  light.key.color.copy(f.keyColor); light.key.intensity = f.keyIntensity;
  // The sun over the viewer's left shoulder: the game's own noon sun, turned to this beach.
  light.key.position.set(-0.52, 0.66, 0.54).multiplyScalar(130); light.key.target.position.set(0, 4, 0);
  giant.sky?.(f);
  giant.root.position.y = v.up;
  giant.root.visible = true;
  pose(v.up, v.up < 2);
  const state = o.state || v.state || (name === 'crown' ? 'bare' : 'crusted');
  for (let i = 0; i < 4; i++) giant.crystal(i, name === 'crown' && i === 1 ? 'crusted' : name === 'crown' && i === 0 ? 'broken' : state, v.time ? 1.3 : 1);
  PLAN.BARNACLES.forEach((_, i) => giant.barnacle(i, ['shut', 'open', 'vent'][i % 3]));
  giant.eyes(v.up ? 1 : 0, v.heat ?? 0.15, 0.1, -0.1);
  giant.crown(v.crown ?? 0);
  const on = ([r, a, h], lift) => { const q = PLAN.shellPoint(r, h ?? PLAN.heightAt(r), a * Math.PI / 180); return V(q.x, q.y + v.up + lift, q.z); };
  if (v.on) { const at = v.h === undefined ? on(v.on, EYE) : on([v.on[0], v.on[1], v.h], EYE); cam.position.copy(at); cam.lookAt(on(v.look ?? v.to, 0)); } else { cam.position.set(...v.eye); cam.lookAt(...v.to); }
  cam.fov = v.fov; cam.updateProjectionMatrix();
  // Folk for scale: some on the sand, one on the terrace ahead.
  const spots = v.on ? [[15.5, v.on[1] + 18], [23.5, v.on[1] + 22], [9.6, v.on[1] + 26]].map((s) => on(s, 0)) : [V(9, 0, 50), V(-6, 0, 42), on([24.2, 20], 0)];
  stand.forEach((h, i) => h.position.copy(spots[i]));
  if (v.crown) { giant.crystal(3, 'broken', 0); giant.crystal(1, 'broken', 0); }
  giant.crown(v.crown ?? 0);
  await new Promise((r) => setTimeout(r, 50));
  let frame = gl.domElement;
  gl.render(scene, cam);
  if (gl.isWebGPURenderer) {
    let on = true;
    const tick = () => { if (on) { gl.render(scene, cam); requestAnimationFrame(tick); } };
    tick();
    frame = new Image(); frame.src = await globalThis.__grab(); on = false; await frame.decode();
  }
  const c = document.createElement('canvas'); c.width = o.w; c.height = o.h;
  const g = c.getContext('2d'); g.filter = 'saturate(1.12) contrast(1.04) brightness(1.02)'; g.drawImage(frame, 0, 0); // the game's grade, near enough
  return c.toDataURL('image/png');
}
