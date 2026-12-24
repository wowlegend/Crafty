// The Field Guide's portraits: every creature, or with CAST=squad every monster that can follow the player and what two of them become, each
// in its own square of one sheet (npm run draw), over black and again over white, so make.py can tell the picture from what is behind it.
// See make.py.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CREATURE_TYPES } from '/src/game/creatureIds.ts';
import { HYBRIDS } from '/src/game/hybrids.ts';
import { MOB_MODEL_URLS } from '/src/render/characterModels.ts';

const CAST = process.env.CAST === 'squad'
  ? [...Object.entries(MOB_MODEL_URLS).map(([id, url]) => [id, url]), ...Object.values(HYBRIDS).map((h) => [h.id, MOB_MODEL_URLS[h.body], h.coat])]
  : CREATURE_TYPES.map((id) => [id, `/src/render/models/creature-${id}.glb`]);
const COLS = 7, ROWS = Math.ceil(CAST.length / COLS), FOV = 6;

export default async ({ THREE, scene, camera }) => {
  scene.background = new THREE.Color(process.env.BEHIND || '#000000');
  const key = new THREE.DirectionalLight('#fff1d6', 3.6), rim = new THREE.DirectionalLight('#cfe4ff', 1.6);
  key.position.set(3, 5, 6); rim.position.set(-4, 3, -5);
  scene.add(key, rim, new THREE.HemisphereLight('#dcecff', '#a89a84', 2.0));
  camera.fov = FOV; camera.aspect = COLS / ROWS;
  camera.position.set(0, 0, ROWS / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const [i, [, url, coat]] of CAST.entries()) {
    const { scene: body, animations } = await loader.loadAsync(url);
    const mixer = new THREE.AnimationMixer(body), idle = animations.find((a) => a.name === 'idle') ?? animations[0];
    if (idle) mixer.clipAction(idle).play();
    mixer.update(0.02);
    const box = new THREE.Box3(), v = new THREE.Vector3(), turn = new THREE.Group(), cell = new THREE.Group();
    turn.rotation.set(0.16, 0.6, 0);
    turn.add(body); cell.add(turn); scene.add(cell); cell.updateMatrixWorld(true);
    body.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      if (/-far$/.test(o.name)) { o.visible = false; return; }
      o.frustumCulled = false; o.skeleton.update();
      if (coat) { o.material = o.material.clone(); o.material.color.setRGB(...coat); }
      if (o.material.emissiveMap) o.material.emissiveIntensity = 1.2;
      for (let k = 0; k < o.geometry.attributes.position.count; k += process.env.CAST ? 1 : 5) box.expandByPoint(o.getVertexPosition(k, v).applyMatrix4(o.matrixWorld));
    });
    const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), k = (process.env.CAST ? 0.9 : 0.94) / Math.max(s.x, s.y);
    cell.scale.setScalar(k);
    cell.position.set((i % COLS) - (COLS - 1) / 2 - c.x * k, (ROWS - 1) / 2 - Math.floor(i / COLS) - c.y * k, -c.z * k);
  }
};
