// The title's picture, taken in the game itself: the three heroes and the storm pup before the broken mountain. SHAPE=wide or tall.
//   SHAPE=wide npm run draw -- scripts/art/title/title.tsx --finish --drawn 16 --size 3072x1728 --out wide.png
//   SHAPE=tall npm run draw -- scripts/art/title/title.tsx --finish --drawn 16 --size 1440x3024 --out tall.png
//   python3 scripts/art/title/title.py wide.png tall.png        (Pillow, numpy; it writes all of src/ui/title/meadow*)
// Beside each picture `after` leaves what living.ts moves it by: how far off every point is, the land without its people and the mountain without its falls, and the bare sky.
import * as THREE from 'three';
import { QuadMesh, NodeMaterial } from 'three/webgpu';
import { texture, vec4 } from 'three/tsl';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { loadCharacterModel } from '/src/render/characterModels.ts';
import { HeroBody, makeHero } from '/src/render/heroBody.tsx';
import { HEROES } from '/src/game/heroes.ts';
import { LivingBody } from '/src/motion/life.ts';
import { heroMoves, styleOf } from '/src/motion/heroMoves.ts';
import { surfaceBlockAt } from '/src/world/climate.ts';
import { loadedTrees } from '/src/world/loadedTrees.ts';
import { TREE_STRIDE } from '/src/world/treeKinds.ts';

const R = Math.PI / 180, EYE = [10, 108], OVER = 0.8, HOUR = 9;
/** How it is framed; where each stands, metres ahead and to the right, and how far they are turned from having their back to us; and the trees that are felled: nearer
 *  than so many metres, between these bearings. */
const SHOTS = {
  wide: { fov: 44, yaw: 16, pitch: 7.4, warden: [6.5, 1.25, -10], wayfinder: [7.2, 2.4, 24], spellblade: [6.2, 3.1, 138], pup: [5.7, 0.42, 168], felled: [[75, -30, 29], [30, -180, 180], [90, 3, 9]] },
  tall: { fov: 68, yaw: 14.5, pitch: 2.5, warden: [7, -0.55, -10], wayfinder: [7.6, 0.45, 24], spellblade: [6.8, 1.2, 138], pup: [5.6, -1.2, 160], felled: [[75, -20, 20], [33, -180, 180], [95, 0, 9]] },
};
const ARMS = { warden: 'Militia Sword', wayfinder: 'Hunting Spear', spellblade: null };
const shot = SHOTS[process.env.SHAPE ?? 'wide'];
const a = shot.yaw * R, fwd = [-Math.sin(a), -Math.cos(a)], right = [Math.cos(a), -Math.sin(a)];
const ground = (x, z) => surfaceBlockAt(x, z).groundY + 0.4;
const at = ([ahead, aside]) => [EYE[0] + fwd[0] * ahead + right[0] * aside, EYE[1] + fwd[1] * ahead + right[1] * aside];

function Hero({ gltf, cloth, moves, weapon, stands, start, watch }) {
  const hero = useMemo(() => makeHero(gltf, cloth), []), body = useMemo(() => new LivingBody(hero.root, moves, 1), []), begun = useRef(false);
  const [x, z] = at(stands), y = ground(x, z), yaw = a + Math.PI + stands[2] * R, told = { x, y, z, vx: 0, vy: 0, vz: 0, yaw, ground: true };
  const step = () => { body.go(1 / 60, told); hero.watch = watch; hero.root.updateWorldMatrix(true, true); hero.loose(1 / 60); };
  useFrame(() => {
    if (!begun.current) { begun.current = true; body.yaw = yaw; body.begin(start); for (let i = 0; i < 90; i++) step(); }
    step();
  });
  return <group position={[x, y, z]} rotation-y={yaw}><HeroBody hero={hero} weapon={weapon ? () => weapon : undefined} /></group>;
}

export default async ({ world, camera }) => {
  const eye = [EYE[0], ground(...EYE) + OVER, EYE[1]], was = loadedTrees.set.bind(loadedTrees);
  loadedTrees.set = (key, trees) => {
    const kept = [];
    for (let i = 0; i < trees.length; i += TREE_STRIDE) {
      const x = trees[i] - EYE[0], z = trees[i + 2] - EYE[1], d = Math.hypot(x, z), b = Math.atan2(x * right[0] + z * right[1], x * fwd[0] + z * fwd[1]) / R;
      if (!shot.felled.some(([m, from, to]) => d < m && b > from && b < to)) kept.push(...trees.slice(i, i + TREE_STRIDE));
    }
    was(key, new Float32Array(kept));
  };
  const land = await world({ eye, look: [eye[0] + fwd[0] * 100, eye[1] + Math.tan(shot.pitch * R) * 100, eye[2] + fwd[1] * 100], hour: HOUR });
  camera.fov = shot.fov;
  camera.updateProjectionMatrix();
  const heroes = await Promise.all(HEROES.filter((h) => !h.child).map(async ({ id, cloth }) => ({ id, cloth, gltf: (await loadCharacterModel(`/src/render/models/hero-${id}.glb`)).gltf, moves: await heroMoves(styleOf(ARMS[id])) })));
  const pup = await loadCharacterModel('/src/render/models/pet-storm-pup.glb'), [px, pz] = at(shot.pup), stands = new THREE.Vector3(px, ground(px, pz) + 0.55, pz);
  return <>{land}
    {heroes.map((h, i) => <Hero key={h.id} {...h} weapon={ARMS[h.id]} stands={shot[h.id]} start={0.3 * i} watch={h.id === 'spellblade' ? new THREE.Vector3(...eye) : null} />)}
    <group position={stands} rotation-y={a + Math.PI + shot.pup[2] * R}><pup.Body gltf={pup.gltf} motion={pup.motion} entity={{ id: 1, type: 'storm_pup', health: 10, position: stands }} /></group>
    <Quiet /></>;
};

const named = (scene, is, each) => scene.traverse((o) => { let p = o; while (p && !is.test(p.name)) p = p.parent; if (p) each(o); });
/** No butterfly before the lens, and every tree grown: one takes its seconds to come up, and here they pass while the land still arrives. */
function Quiet() {
  const was = useRef({ version: -1, calm: 0, ahead: 0 });
  useFrame(({ scene, clock }) => {
    const w = was.current;
    w.calm = w.version === loadedTrees.version ? w.calm + 1 : 0;
    w.version = loadedTrees.version;
    if (w.calm < 10) w.ahead += 0.3;
    clock.elapsedTime += w.ahead;
    named(scene, /^in-the-air/, (o) => { o.layers.mask = 0; });
  }, -1000);
  return null;
}

const CAST = /^(friend-body|character-body|held-outside|crowd)/;

export const after = async ({ renderer, scene, camera, width, height, frame }) => {
  const seen = new THREE.RenderTarget(width, height, { depthTexture: new THREE.DepthTexture(width, height) });
  const told = new THREE.RenderTarget(width, height, { type: THREE.FloatType, depthBuffer: false });
  const quad = new QuadMesh(Object.assign(new NodeMaterial(), { fragmentNode: vec4(texture(seen.depthTexture).r, 0, 0, 1) }));
  const without = async (hidden, then) => {
    const masks = [];
    if (hidden) named(scene, hidden, (o) => { masks.push([o, o.layers.mask]); o.layers.mask = 0; });
    const got = await then();
    for (const [o, mask] of masks) o.layers.mask = mask;
    return got;
  };
  /** How far off every point is along the way it looks, metres, in a red byte and a green one: 65535 over it. */
  const far = async () => {
    renderer.setRenderTarget(seen);
    renderer.render(scene, camera);
    renderer.setRenderTarget(told);
    quad.render(renderer);
    const d = await renderer.readRenderTargetPixelsAsync(told, 0, 0, width, height);
    renderer.setRenderTarget(null);
    const { near: n, far: f } = camera, back = renderer.reversedDepthBuffer, data = Buffer.alloc(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      const v = d[i * 4], z = (n * f) / (back ? n + v * (f - n) : f - v * (f - n)), code = Math.round(65535 / Math.max(1, z));
      data[i * 3] = code >> 8; data[i * 3 + 1] = code & 255;
    }
    return { data, width, height, channels: 3 };
  };
  const all = await far(), alone = await without(CAST, far);
  const again = async () => { for (let i = 0; i < 11; i++) await frame(); return { data: await frame(), width, height, channels: 4 }; };
  const dry = await without(/^far-falls$/, again);
  scene.traverse((o) => { if ((o.isMesh || o.isSprite || o.isPoints) && o.name !== 'sky') o.layers.mask = 0; });
  const { position: p, matrixWorld: { elements: e } } = camera;
  // As living.ts has it: x to the right, y ahead and z up, from the eye.
  const put = (x, y, z) => [x, -z, y].map((v) => +v.toFixed(5));
  const chest = (s, over, small) => { const [x, z] = at(s); return [...put(x - p.x, ground(x, z) + over - p.y, z - p.z), small]; };
  const how = {
    lens: +(0.5 / Math.tan((camera.fov / 2) * R) / camera.aspect).toFixed(5), right: put(e[0], e[1], e[2]), up: put(e[4], e[5], e[6]), on: put(-e[8], -e[9], -e[10]),
    folk: [...HEROES.filter((h) => !h.child).map(({ id }) => chest(shot[id], 1.25, 9)), chest(shot.pup, 0.42, 16)].flat(), hem: chest(shot.warden, 0.5, 0),
  };
  return { far: all, alone, dry, sky: await again(), how };
};
