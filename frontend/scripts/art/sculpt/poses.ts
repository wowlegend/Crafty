// poses.ts: a body in as many poses as you name, side by side, on any machine:
//   FILE=/tmp/out/husk.glb POSES=idle:0:0,idle:0:90,walk:0.35:60,windup:1:40,strike:0.2:40 \
//     npm run draw -- scripts/art/sculpt/poses.ts --size 1800x700 --out husk.png
// A pose is clip:how far through it, 0 to 1:turn, where 0 looks at the face and 90 at its left side. WIDE is how many metres a pose has, LOOK the height
// in the middle of the picture: WIDE=0.7 LOOK=1.5 is a portrait. FAR=1 is the light copy the game draws from afar, NIGHT=1 the light of midnight.
import type * as Three from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const { FILE = 'src/render/models/mob-husk.glb', POSES = 'idle:0:0,idle:0:35,idle:0:90,idle:0:180', WIDE = '2.2', LOOK = '0.9', FAR, NIGHT } = process.env;
const AWAY = 40;

export default async ({ THREE, scene, camera, day }: { THREE: typeof Three; scene: Three.Scene; camera: Three.PerspectiveCamera; day: () => void }) => {
  day();
  if (NIGHT) {
    scene.background = new THREE.Color('#141c33');
    for (const o of scene.children) if ((o as Three.Light).isLight) { (o as Three.Light).color.set('#a9c0ff'); (o as Three.Light).intensity *= 0.3; }
  }
  const { scene: body, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/${FILE.replace(/^\//, '')}`);
  const meshes: Three.Mesh[] = [];
  body.traverse((o) => { if ((o as Three.Mesh).isMesh) meshes.push(o as Three.Mesh); });
  const isFar = (o: Three.Object3D) => o.name.endsWith('-far'), far = Boolean(FAR) && meshes.some(isFar);
  let foot = Infinity;
  for (const o of meshes) {
    if (isFar(o) !== far) { o.removeFromParent(); continue; }
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.geometry.computeBoundingBox();
    foot = Math.min(foot, o.geometry.boundingBox!.min.y);
  }
  const poses = POSES.split(',').map((p) => p.split(':')), wide = +WIDE;
  for (const [i, [name, at = '0', turn = '30']] of poses.entries()) {
    const own = clone(body), clip = animations.find((a) => a.name === name);
    if (clip) {
      const mixer = new THREE.AnimationMixer(own);
      mixer.clipAction(clip).play();
      mixer.update(Math.min(0.999, +at) * clip.duration);
    }
    own.position.set((i - (poses.length - 1) / 2) * wide, -foot, 0);
    own.rotation.y = -THREE.MathUtils.degToRad(+turn);
    scene.add(own);
  }
  // From far off through a long lens, so that every pose is seen from the same side.
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan((wide * poses.length) / camera.aspect / 2 / AWAY));
  camera.position.set(0, +LOOK + AWAY * 0.1, AWAY);
  camera.lookAt(0, +LOOK, 0);
  camera.updateProjectionMatrix();
};
