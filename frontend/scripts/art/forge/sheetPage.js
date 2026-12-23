// The page half of sheet.mjs: one canvas, a cell for each weapon and view.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { heldParts, makeHeldSky } from '/src/render/heldLook.js';
import { sampleMood } from '/src/render/mood.js';
import { HAND_ANCHORS, HAND_REST_ROT, VIEWMODEL } from '/src/render/viewmodel.js';

const YAW = { front: 0, side: 90, back: 180, turn: 35, edge: 70 };

export async function draw({ files, views, time, w, h, rows, zoom, look, bg, labels, spin }) {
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
      cam.position.set(Math.sin(a) * d + (look ? lx : 0), ly + d * 0.08, Math.cos(a) * d);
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
