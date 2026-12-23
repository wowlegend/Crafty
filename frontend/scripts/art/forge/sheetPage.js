// The page half of sheet.mjs: one canvas, a cell for each weapon and view.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { heldParts, makeHeldSky } from '/src/render/heldLook.js';
import { sampleMood } from '/src/render/mood.ts';
import { HAND_ANCHORS, HAND_REST_ROT, VIEWMODEL } from '/src/render/viewmodel.js';

const YAW = { front: 0, side: 90, back: 180, turn: 35, edge: 70 };

export async function draw({ files, views, time, w, h, rows, zoom, look, bg, labels, spin, pitch, lid, tint }) {
  const cells = files.flatMap((f) => views.map((view) => ({ f, view })));
  const cols = Math.ceil(cells.length / rows);
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(w * cols, h * rows);
  r.toneMapping = THREE.NeutralToneMapping;
  r.setScissorTest(true);
  const f = sampleMood(0, time);
  const sky = makeHeldSky();
  sky.paint(f);
  const scene = new THREE.Scene();
  scene.environment = sky.texture;
  const back = bg ? new THREE.Color(bg) : new THREE.Color().copy(f.skyMid).lerp(f.skyTop, 0.5).multiplyScalar(time > 0.55 ? 0.6 : 0.42);
  scene.background = back;
  const amb = new THREE.AmbientLight(f.ambient, f.ambientIntensity);
  const hemi = new THREE.HemisphereLight(f.hemiSky, f.hemiGround, f.hemiIntensity);
  const key = new THREE.DirectionalLight(f.keyColor, f.keyIntensity);
  scene.add(amb, hemi, key);
  const ld = new GLTFLoader();
  const models = new Map();
  for (const x of files) {
    const g = await ld.loadAsync(x.url);
    const { parts, at } = heldParts(g);
    const all = new THREE.Group();
    for (const p of parts) {
      const m = new THREE.Mesh(p.geometry, p.material);
      m.renderOrder = p.order;
      if (p.node) m.position.fromArray(at[p.node]);
      if (p.node === 'lid') m.rotation.x = -lid * Math.PI / 180;
      if (tint && /glow|veil/.test(p.kind)) p.material.color.multiply(new THREE.Color(tint));
      all.add(m);
    }
    models.set(x, all);
  }
  cells.forEach(({ f: x, view }, i) => {
    const m = models.get(x);
    const hold = new THREE.Group();
    hold.add(m);
    scene.add(hold);
    let cam;
    if (view === 'hand') {
      cam = new THREE.PerspectiveCamera(VIEWMODEL.fov, w / h, 0.05, 6);
      hold.position.fromArray(HAND_ANCHORS.right);
      hold.rotation.fromArray(HAND_REST_ROT.right);
      m.position.set(0, 0.02, -0.04);
      key.position.set(-2, 4, 3);
      scene.environmentRotation.set(0, 0, 0);
    } else {
      m.position.set(0, 0, 0);
      const box = new THREE.Box3().setFromObject(m);
      const mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const [lx, ly] = look ? look.split(',').map(Number) : [0, mid.y];
      const fov = 20, tall = Math.max(size.y, Math.hypot(size.x, size.z) * h / w) * 1.08 / zoom;
      cam = new THREE.PerspectiveCamera(fov, w / h, 0.05, 40);
      const d = tall / 2 / Math.tan(fov * Math.PI / 360);
      const a = ((YAW[view] ?? Number(view)) + spin) * Math.PI / 180;
      const up = pitch * Math.PI / 180;
      cam.position.set(Math.sin(a) * d * Math.cos(up) + (look ? lx : 0), ly + d * Math.sin(up), Math.cos(a) * d * Math.cos(up));
      cam.lookAt(look ? lx : 0, ly, 0);
      key.position.set(-2.5, 4, 3.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      scene.environmentRotation.set(0, a, 0);
    }
    const cx = i % cols, cy = rows - 1 - Math.floor(i / cols);
    r.setViewport(w * cx, h * cy, w, h);
    r.setScissor(w * cx, h * cy, w, h);
    r.render(scene, cam);
    scene.remove(hold);
  });
  const c = document.createElement('canvas');
  c.width = w * cols; c.height = h * rows;
  const g = c.getContext('2d');
  g.drawImage(r.domElement, 0, 0);
  if (labels) {
    g.font = `600 ${Math.round(w * 0.075)}px sans-serif`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6;
    cells.forEach(({ f: x }, i) => { if (i % views.length === 0) g.fillText(x.name.replace(/\b\w/g, (q) => q.toUpperCase()), w * ((i % cols) + views.length / 2), h * (Math.floor(i / cols) + 1) - h * 0.02); });
  }
  return c.toDataURL('image/png');
}

/** One weapon slantwise across a square, on nothing: drawn over black and over white, so its light and its ice keep the
 *  share of what is behind them. */
export async function icon({ url, time, crate, pair }, size = 256, over = size > 400 ? 2 : 3) {
  const n = size * over;
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(n, n);
  r.toneMapping = THREE.NeutralToneMapping;
  const f = sampleMood(0, time);
  const sky = makeHeldSky();
  sky.paint(f);
  const scene = new THREE.Scene();
  scene.environment = sky.texture;
  scene.environmentIntensity = 1.25; scene.environmentRotation.x = 0.6; // a flat blade then mirrors sky, not land
  const key = new THREE.DirectionalLight(f.keyColor, f.keyIntensity * 1.25);
  key.position.set(-2.5, 4, 3.5);
  scene.add(new THREE.AmbientLight(f.ambient, f.ambientIntensity), new THREE.HemisphereLight(f.hemiSky, f.hemiGround, f.hemiIntensity), key);
  const file = await new GLTFLoader().loadAsync(url);
  const { parts, at } = heldParts(file);
  const m = new THREE.Group(), tilt = new THREE.Group();
  for (const p of parts) {
    const o = new THREE.Mesh(p.geometry, p.material);
    o.renderOrder = p.order;
    if (p.node) o.position.fromArray(at[p.node]);
    m.add(o);
  }
  tilt.add(m);
  const all = new THREE.Group();
  all.add(tilt);
  scene.add(all);
  m.rotation.y = (crate ? -32 : 24) * Math.PI / 180;
  tilt.rotation.set(crate ? 0.3 : 0, 0, crate ? 0 : -0.76);
  const { view } = file.scene.userData; // goods.py says how each thing in the bag is turned to the camera: yaw, pitch, roll
  if (view) {
    const [yaw, pitch, roll] = view.map((q) => q * Math.PI / 180);
    m.rotation.y = yaw;
    tilt.rotation.set(pitch, 0, roll, 'ZXY');
  }
  if (pair) { // the second of a pair crosses behind the first
    tilt.position.x = -0.12;
    const other = tilt.clone();
    other.children[0].rotation.y = Math.PI - m.rotation.y;
    other.rotation.z = 0.76;
    other.position.set(0.12, 0, -0.2);
    all.add(other);
  }
  all.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(all, true);
  // A long shaft would leave its head too small to know: show the end that matters.
  const long = Math.hypot(box.max.x - box.min.x, box.max.y - box.min.y);
  if (long > 1.35) box.min.lerp(new THREE.Vector3(box.max.x, box.max.y, box.min.z), 0.42);
  const mid = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3());
  const s = Math.max(half.x, half.y) / 2 * 1.03;
  const cam = new THREE.OrthographicCamera(-s, s, s, -s, 0.1, 9);
  cam.position.set(mid.x, mid.y, 4);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  const shot = (bg) => { scene.background = new THREE.Color(bg); r.render(scene, cam); g.drawImage(r.domElement, 0, 0, size, size); return g.getImageData(0, 0, size, size); };
  const b = shot('#000'), w = shot('#fff');
  for (let i = 0; i < b.data.length; i += 4) {
    const a = 1 - Math.max(0, Math.min(w.data[i] - b.data[i], w.data[i + 1] - b.data[i + 1], w.data[i + 2] - b.data[i + 2])) / 255;
    for (let k = 0; k < 3; k++) b.data[i + k] = a > 0.004 ? Math.min(255, b.data[i + k] / a) : 0;
    b.data[i + 3] = a * 255;
  }
  g.putImageData(b, 0, 0);
  r.dispose();
  return c.toDataURL('image/webp', view ? 0.82 : 0.9);
}

/** The crate opening, as two strips of `frames` squares side by side: the crate by daylight with its own light out, and that
 *  light alone, white on black, for a panel to use as a mask, coloured by what is inside. */
export async function film({ url, time }, size = 288, over = 2, frames = 14) {
  const n = size * over;
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(n, n);
  r.toneMapping = THREE.NeutralToneMapping;
  const f = sampleMood(0, time);
  const sky = makeHeldSky();
  sky.paint(f);
  const scene = new THREE.Scene();
  scene.environment = sky.texture;
  scene.environmentRotation.x = 0.6;
  const key = new THREE.DirectionalLight(f.keyColor, f.keyIntensity * 1.2);
  key.position.set(-2.5, 4, 3.5);
  const inner = new THREE.PointLight('#ffffff', 0, 3, 1.4);
  const { parts, at } = heldParts(await new GLTFLoader().loadAsync(url));
  const m = new THREE.Group(), lids = [], lights = [];
  for (const p of parts) {
    const o = new THREE.Mesh(p.geometry, p.material);
    o.renderOrder = p.order;
    if (p.node) o.position.fromArray(at[p.node]);
    if (p.node === 'lid') lids.push(o);
    if (/glow|veil/.test(p.kind)) lights.push(o);
    m.add(o);
  }
  inner.position.set(0, 0.30, 0.02);
  m.add(inner);
  m.rotation.set(0.40, -0.52, 0, 'XYZ');
  scene.add(new THREE.AmbientLight(f.ambient, f.ambientIntensity), new THREE.HemisphereLight(f.hemiSky, f.hemiGround, f.hemiIntensity), key, m);
  // The lid flies up fast, goes a little past its stop and settles.
  const lid = (i) => { const u = i / (frames - 1); return -Math.PI / 180 * 108 * (1 - (1 - u) ** 2.4) * (1 + 0.10 * Math.sin(u * Math.PI)); };
  const box = new THREE.Box3();
  const turn = (a) => lids.forEach((o) => { o.rotation.x = a; });
  for (let i = 0; i < frames; i++) { turn(lid(i)); m.updateMatrixWorld(true); box.union(new THREE.Box3().setFromObject(m, true)); }
  const mid = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3());
  const s = Math.max(half.x, half.y) / 2 * 1.02;
  const cam = new THREE.OrthographicCamera(-s, s, s, -s, 0.1, 9);
  cam.position.set(mid.x, box.min.y + s, 4);
  const canvas = () => { const c = document.createElement('canvas'); c.width = size * frames; c.height = size; return c.getContext('2d', { willReadFrequently: true }); };
  const body = canvas(), light = canvas(), g = canvas();
  g.imageSmoothingQuality = 'high';
  const shot = (bg, on) => {
    lights.forEach((o) => { o.visible = on; });
    inner.intensity = on ? 2.2 : 0;
    scene.background = new THREE.Color(bg);
    r.render(scene, cam);
    g.clearRect(0, 0, size, size);
    g.drawImage(r.domElement, 0, 0, size, size);
    return g.getImageData(0, 0, size, size);
  };
  for (let i = 0; i < frames; i++) {
    turn(lid(i));
    const b = shot('#000', false), w = shot('#fff', false), on = shot('#000', true);
    for (let k = 0; k < b.data.length; k += 4) {
      const lit = Math.max(0, on.data[k] - b.data[k], on.data[k + 1] - b.data[k + 1], on.data[k + 2] - b.data[k + 2]);
      const a = 1 - Math.max(0, Math.min(w.data[k] - b.data[k], w.data[k + 1] - b.data[k + 1], w.data[k + 2] - b.data[k + 2])) / 255;
      for (let c = 0; c < 3; c++) { b.data[k + c] = a > 0.004 ? Math.min(255, b.data[k + c] / a) : 0; on.data[k + c] = lit < 14 ? 0 : Math.min(255, lit * 1.15); }
      b.data[k + 3] = a * 255;
      on.data[k + 3] = 255;
    }
    body.putImageData(b, i * size, 0);
    light.putImageData(on, i * size, 0);
  }
  r.dispose();
  return [body.canvas.toDataURL('image/webp', 0.88), light.canvas.toDataURL('image/webp', 0.78)];
}
