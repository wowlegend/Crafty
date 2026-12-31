// The heroes' faces for the menu, side by side: npm run draw -- scripts/art/portraits/heroes.tsx --size 1536x384 --finish --out heroes.png, then
// each part is src/ui/heroes/<id>.webp (heroes.py).
import * as THREE from 'three';
import { loadCharacterModel } from '/src/render/characterModels.ts';
import { HeroBody, makeHero } from '/src/render/heroBody.tsx';
import { HEROES } from '/src/game/heroes.ts';

export default async ({ scene, camera }) => {
  scene.background = new THREE.Color('#54707C');
  const key = new THREE.DirectionalLight('#fff0d8', 3.0), rim = new THREE.DirectionalLight('#ffe9cf', 1.2);
  key.position.set(-3, 2.4, 3.4); rim.position.set(3, 3, -4);
  scene.add(key, rim, new THREE.HemisphereLight('#e2efff', '#b8aa90', 1.7));
  const wide = 0.44, far = 4, fov = 2 * THREE.MathUtils.radToDeg(Math.atan(wide / 2 / far));
  camera.fov = fov; camera.aspect = HEROES.length; camera.position.set(0, 1.60, far); camera.lookAt(0, 1.60, 0); camera.updateProjectionMatrix();
  const bodies = await Promise.all(HEROES.map(async ({ id, cloth, child }) => {
    const { gltf } = await loadCharacterModel(`/src/render/models/hero-${id}.glb`), hero = makeHero(gltf, cloth);
    // Her face as large as theirs, and as high.
    if (child) hero.root.scale.setScalar(0.76);
    hero.root.updateMatrixWorld(true);
    if (child) hero.root.position.y = 1.57 - hero.root.getObjectByName('head')!.getWorldPosition(new THREE.Vector3()).y;
    return hero;
  }));
  return <>{bodies.map((hero, i) => <group key={i} position={[(i - (HEROES.length - 1) / 2) * wide, 0, 0]} rotation={[0, 0.3, 0]}><HeroBody hero={hero} /></group>)}</>;
};
