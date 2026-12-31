// What comes up in a hero's steps, side by side for the menu, before black and before white, which tells how much of a thing each point is:
//   for BG in black white; do BG=$BG npm run draw -- scripts/art/portraits/steps.tsx --size 3840x384 --out $BG.png; done; python3 scripts/art/portraits/hats.py black.png white.png steps
import * as THREE from 'three';
import { STEPS } from '/src/game/looks.ts';
import { Steps } from '/src/scatter/steps.ts';

const WIDE_M = 0.8, FOOT_M = 0.15;
export default async ({ day, scene, camera }) => {
  day();
  scene.traverse((o) => { if (o.isMesh) o.visible = false; });
  scene.background = new THREE.Color(process.env.BG ?? 'black');
  scene.fog = null;
  const n = STEPS.length, far = 60, up = 0.42;
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(WIDE_M / 2 / far)); camera.aspect = n;
  camera.position.set(0, 0.15 + Math.sin(up) * far, Math.cos(up) * far); camera.lookAt(0, 0.15, 0); camera.updateProjectionMatrix();
  let seed = 41;
  const steps = new Steps(() => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; });
  for (let i = 0; i < n; i++) steps.tread(i + 1, (i - (n - 1) / 2) * WIDE_M - FOOT_M, 0, 0.1, 0, 1e-9, false);
  for (let t = 0; t < 1; t += 1 / 60) steps.step(1 / 60);
  return <primitive object={steps.group} />;
};
