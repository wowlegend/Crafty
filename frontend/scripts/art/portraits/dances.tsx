// The dances side by side for the menu, each by another hero, before black and before white, which tells how much of a thing each point is:
//   for BG in black white; do BG=$BG npm run draw -- scripts/art/portraits/dances.tsx --size 3456x384 --out $BG.png; done; python3 scripts/art/portraits/hats.py black.png white.png dances
import * as THREE from 'three';
import { DANCES } from '/src/game/dances.ts';
import { HEROES } from '/src/game/heroes.ts';
import { BodyMotion } from '/src/motion/body.ts';
import { joinMotion, loadMotion } from '/src/motion/pack.ts';
import { ArmourWorn } from '/src/render/ArmourWorn.tsx';
import { dress } from '/src/render/armour.ts';
import { loadCharacterModel } from '/src/render/characterModels.ts';
import { makeHero } from '/src/render/heroBody.tsx';
import { MobRealMaterial } from '/src/render/MobRealMaterial.tsx';

/** Who shows it, when in it, a share of its round, which way they stand, and how big they are drawn. */
const SHOWS = { jig: ['warden', 0.38, 0.5, 1], twist: ['wayfinder', 0.2, 0.2, 1.02], hen: ['tansy', 0.02, 0.1, 1.32], shuffle: ['spellblade', 0.36, 0.3, 1], roof: ['warden', 0.72, 0.2, 0.9], fox: ['wayfinder', 0.13, 0.3, 1.05], golem: ['spellblade', 0.02, 0.3, 1], floor: ['warden', 0.3, 0.6, 1.25], top: ['tansy', 0.3, 0.2, 1.4] };
const WIDE_M = 2.15;
export default async ({ day, scene, camera }) => {
  day();
  scene.traverse((o) => { if (o.isMesh) o.visible = false; });
  scene.background = new THREE.Color(process.env.BG ?? 'black');
  scene.fog = null;
  const n = DANCES.length, far = 60;
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(WIDE_M / 2 / far)); camera.aspect = n;
  camera.position.set(0, 1.0, far); camera.lookAt(0, 1.0, 0); camera.updateProjectionMatrix();
  const motion = joinMotion(...await Promise.all(['hero-life', 'hero', 'hero-dances'].map((p) => loadMotion(`/src/motion/packs/${p}.bin`)))), all = [];
  for (const [i, { id }] of DANCES.entries()) {
    const [who, at, yaw, big] = SHOWS[id], { gltf } = await loadCharacterModel(`/src/render/models/hero-${who}.glb`), h = makeHero(gltf, HEROES.find((o) => o.id === who).cloth), worn = h.worn = await dress(h, '----'), body = new BodyMotion(h.root, motion), clip = motion.clips.get(`dance.${id}`);
    body.play(clip.name, { blend: 1 });
    for (let t = 0; t < 1 + (clip.ms / 1000) * at; t += 1 / 60) { body.ms = (((clip.ms / 1000) * at - 1 + t) * 1000 + clip.ms * 4) % clip.ms; body.step(1 / 60); h.root.updateMatrixWorld(true); h.loose(1 / 60); }
    const low = id === 'floor' ? 0.62 : id === 'top' ? 0.35 : 0.05;
    all.push(<group key={id} position={[(i - (n - 1) / 2) * WIDE_M, low, 0]} rotation-y={yaw} scale={big}><primitive object={h.root} /><skinnedMesh geometry={worn.geometry} skeleton={h.skeleton} frustumCulled={false} onUpdate={(m) => m.bind(h.skeleton, new THREE.Matrix4())}><MobRealMaterial like={h.like} vertexColors /></skinnedMesh><ArmourWorn worn={worn} hero={h} own /></group>);
  }
  return <>{all}</>;
};
