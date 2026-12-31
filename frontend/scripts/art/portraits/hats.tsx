// The hats for the menu, side by side with nobody in them, before black and before white, which tells how much of a hat each point is:
//   for BG in black white; do BG=$BG npm run draw -- scripts/art/portraits/hats.tsx --size 2304x384 --out $BG.png; done; python3 scripts/art/portraits/hats.py black.png white.png
// Each is then src/ui/hats/<id>.webp.
import * as THREE from 'three';
import { loadCharacterModel } from '/src/render/characterModels.ts';
import { HATS as ALL } from '/src/game/armour.ts';

const HATS = ALL.filter((h) => h.suit !== '-');

/** How wide each is, metres, and how high its middle. */
const SEEN = { straw: [0.50, 1.68], frog: [0.42, 1.64], wreath: [0.31, 1.68], antlers: [0.50, 1.86], star: [0.50, 1.78], captain: [0.50, 1.76] };
export default async ({ scene, camera }) => {
  scene.background = new THREE.Color(process.env.BG ?? 'black');
  const key = new THREE.DirectionalLight('#fff0d8', 3.4), rim = new THREE.DirectionalLight('#ffe9cf', 1.6);
  key.position.set(-3, 3.4, 3.4); rim.position.set(3, 3, -4);
  scene.add(key, rim, new THREE.HemisphereLight('#e2efff', '#b8aa90', 2.0));
  const far = 6;
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(0.5 / far)); camera.aspect = HATS.length; camera.position.set(0, 1.1, far); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  const all = await Promise.all(HATS.map(async ({ id }) => (await loadCharacterModel(`/src/render/models/hat-${id}.glb`)).gltf.scene));
  all.forEach((s) => s.traverse((o) => { if (/-far$/.test(o.name)) o.visible = false; o.frustumCulled = false; }));
  return <>{all.map((s, i) => { const [wide, mid] = SEEN[HATS[i].id], k = 0.92 / wide; return <group key={i} position={[i - (HATS.length - 1) / 2, 0, 0]} rotation-y={0.55} scale={k}><primitive object={s} position={[0, -mid, 0]} /></group>; })}</>;
};
