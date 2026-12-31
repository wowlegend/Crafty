// The heads of hair for the menu, side by side on one hero, before black and before white, which tells how much of a head each point is:
//   for BG in black white; do BG=$BG npm run draw -- scripts/art/portraits/styles.tsx --size 2688x384 --out $BG.png; done; python3 scripts/art/portraits/hats.py black.png white.png styles
import * as THREE from 'three';
import { ArmourWorn } from '/src/render/ArmourWorn.tsx';
import { dress } from '/src/render/armour.ts';
import { loadCharacterModel } from '/src/render/characterModels.ts';
import { makeHero } from '/src/render/heroBody.tsx';
import { STYLES } from '/src/game/looks.ts';
import { MobRealMaterial } from '/src/render/MobRealMaterial.tsx';

const WHO = process.env.HERO ?? 'wayfinder', WIDE_M = 0.38, MID_M = 1.615, ALL = ['own', ...STYLES], STILL = new THREE.Matrix4();
export default async ({ scene, camera }) => {
  scene.background = new THREE.Color(process.env.BG ?? 'black');
  const key = new THREE.DirectionalLight('#fff0d8', 3.4), rim = new THREE.DirectionalLight('#ffe9cf', 1.6);
  key.position.set(-3, 3.4, 3.4); rim.position.set(3, 3, -4);
  scene.add(key, rim, new THREE.HemisphereLight('#e2efff', '#b8aa90', 2.0));
  const far = 60;
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(0.5 / far)); camera.aspect = ALL.length; camera.position.set(0, 3, far); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  const all = await Promise.all(ALL.map(async (style, i) => {
    const hero = makeHero((await loadCharacterModel(`/src/render/models/hero-${WHO}.glb`)).gltf, '#2c8fa8');
    hero.lantern?.dispose();
    hero.worn = await dress(hero, i ? `----${i}` : '----');
    return hero;
  }));
  return <>{all.map((h, i) => { const k = 0.94 / WIDE_M; return (
    <group key={ALL[i]} position={[i - (ALL.length - 1) / 2, 0, 0]} rotation-y={0.55} scale={k}><group position={[0, -MID_M, 0]}>
      <primitive object={h.root} />
      <skinnedMesh geometry={h.worn.geometry} skeleton={h.skeleton} frustumCulled={false} onUpdate={(m) => m.bind(h.skeleton, STILL)}><MobRealMaterial like={h.like} vertexColors /></skinnedMesh>
      <ArmourWorn worn={h.worn} hero={h} />
    </group></group>); })}</>;
};
