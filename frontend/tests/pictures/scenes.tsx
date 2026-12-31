// scenes.tsx: what tests/pictures/run.mjs draws, one entry a picture: the land at each hour and at both ends of the quality
// ladder, every mission's place, every model, the whole cast as the game draws it, the dragon, and what a cast throws.
// PICTURE names the one to draw. PARTS says what each must hold, by the names the game gives its meshes (scripts/dev/draw.mjs
// `parts`): a tree that is not drawn throws no error, so it is looked for.

const { PICTURE } = process.env;

// The same dice every time.
let roll = 1;
Math.random = () => { roll = (roll * 16807) % 2147483647; return roll / 2147483647; };

/** Things in rows before a day's sky, `across` to a row: where the i-th stands. */
const rows = ({ day, camera, THREE }, n, { wide, tall, across }) => {
  day();
  const down = Math.ceil(n / across);
  camera.fov = 30; camera.updateProjectionMatrix();
  const far = Math.max((across * wide) / 1.78, down * tall) / 2 / Math.tan((15 * Math.PI) / 180) + 2;
  camera.position.set(0, (down * tall) / 2 + 0.2, far); camera.lookAt(0, (down * tall) / 2 - 0.2, 0);
  return (i) => new THREE.Vector3(((i % across) - (across - 1) / 2) * wide, Math.floor(i / across) * tall, 0);
};

/** Every model that `ours` picks, a size, on a shelf. */
const shelf = async (s, ours) => {
  const names = Object.keys(import.meta.glob('/src/render/models/*.glb')).map((p) => p.split('/').pop().replace('.glb', '')).filter(ours);
  const at = rows(s, names.length, { across: Math.ceil(Math.sqrt(names.length * 16 / 9)), /* the shape of the picture, so each stands as large as it can */ wide: 1.2, tall: 1.2 });
  for (const [i, name] of names.entries()) {
    const m = await s.model(name), box = new s.THREE.Box3().setFromObject(m), size = box.getSize(new s.THREE.Vector3());
    const hold = new s.THREE.Group();
    hold.name = `the ${name}`;
    m.position.sub(box.getCenter(new s.THREE.Vector3()));
    hold.add(m); hold.scale.setScalar(1 / Math.max(size.x, size.y, size.z)); hold.position.copy(at(i)).y += 0.5; hold.rotation.y = 0.5;
    s.scene.add(hold);
  }
};

/** Things that stand by themselves, each by its name, where it is put: what comes with walls or with lamps wants the world's physics and its pool of lights. */
const stand = async (s, things) => {
  const [{ Physics }, { PointLightPool }] = await Promise.all([import('@react-three/rapier'), import('/src/render/lightPool.tsx')]);
  s.day();
  return <><PointLightPool /><Physics paused>{Object.entries(things).map(([name, { at, turn = 0, is }]) => <group key={name} name={`the ${name}`} position={at} rotation={[0, turn, 0]}>{is}</group>)}</Physics></>;
};

/** A mission's place, seen from one of its own points (its frame is missions/sites.ts's) towards another. */
const mission = (id, eye, look, hour = 11) => async ({ world }) => {
  const [{ installMissions }, { missionRuns }] = await Promise.all([import('/src/missions/missions.ts'), import('/src/missions/live.ts')]);
  await installMissions();
  const run = missionRuns()[id];
  const site = run.site();
  const at = ({ x, h, z }) => { if (run.world) { const p = run.world({ x, h, z }); return [p.x, p.y, p.z]; } const y = site.ground ? site.ground(site.x + x, site.z + z) : site.y; return [site.x + x, y + h, site.z + z]; };
  return world({ eye: at(eye), look: at(look), hour, store: { missionHere: id } });
};

/** The cave nearest home, from one point of its line towards another; `up` over its floor. */
const cave = (from, to, up = 1.7) => async ({ world, THREE }) => {
  const at = (p) => import(/* @vite-ignore */ p);
  const [{ homeCaves }, { floorAt }, { climateNoise }, { CavesScene }, { heartOf, postOf, registerOreheart }, { mobEntity }, { MobModel }, { characterModelUrl, loadCharacterModel }, { setPlayerPoint }] = await Promise.all(['/src/world/caves/where.ts', '/src/world/caves/shape.ts', '/src/world/climate.ts', '/src/missions/caves/CavesView.tsx', '/src/missions/caves/caves.ts', '/src/game/mobTypes.ts', '/src/render/MobModel.tsx', '/src/render/characterModels.ts', '/src/game/playerPoint.ts'].map(at));
  registerOreheart();
  const near = [homeCaves(climateNoise())[0]], [c] = near, a = c.nodes[from], b = c.nodes[to], p = postOf(c), floor = floorAt(c, a.x, a.y + 2, a.z);
  setPlayerPoint({ x: a.x, y: floor + 0.95, z: a.z }); // by whom the light under the ground goes
  const land = world({ eye: [a.x, floor + up, a.z], look: [b.x, b.y + 1.7, b.z], hour: 11 });
  const guard = Object.assign(mobEntity('oreheart', 1, new THREE.Vector3(p.x, p.y + 0.5, p.z), p.turn), { missionOre: heartOf(c).ore, missionSleeps: true, missionSize: 1.5 });
  await loadCharacterModel(characterModelUrl(guard));
  return <>{land}<CavesScene caves={{ near: () => near }} /><MobModel entity={guard} /></>;
};

const SCENES = {
  mouth: cave(0, 5, 2.4),
  hall: cave(18, 20),
  morning: ({ world }) => world({ x: 0, z: 40, look: [0, 50, 0], hour: 9 }),
  wood: ({ world }) => world({ x: 30, z: 60, look: [-200, 60, 60], hour: 16, tier: 'med' }),
  night: ({ world }) => world({ x: 24, z: 26, look: [-10, 52, -40], hour: 22 }),
  low: ({ world }) => world({ x: 0, z: 40, look: [0, 50, 0], hour: 12, tier: 'low' }),
  // The same on a phone too slow for the thick meadow: painted grass and twigs (render/sward/crowns.ts thickOn).
  painted: ({ world }) => { history.replaceState(null, '', '/?grass=plain'); return world({ x: 0, z: 40, look: [0, 50, 0], hour: 12, tier: 'low' }); },
  shore: ({ world }) => world({ eye: [-120, 60, 120], look: [-260, 40, 200], hour: 14 }),
  bell: mission('bell', { x: 6, h: 3, z: -14 }, { x: 0, h: 4, z: -21 }),
  mirror: mission('mirror', { x: 5, h: 1.7, z: -0.6 }, { x: -4, h: 1.6, z: -8 }),
  pup: mission('pup', { x: 6, h: 5, z: 12 }, { x: 0, h: 1, z: 0 }),
  tower: mission('tower', { x: 0, h: 22, z: 44 }, { x: 0, h: 16, z: 0 }),
  /** The cove, past the old captain down to the dock and the player's ship at her berth; metres from him, as the sea lies. */
  maps: async ({ world }) => {
    const [{ installMissions }, { missionRuns }, { installShip }, { shipDoor }] = await Promise.all(['/src/missions/missions.ts', '/src/missions/live.ts', '/src/ship/install.ts', '/src/ship/ship.ts'].map((p) => import(/* @vite-ignore */ p)));
    await installMissions();
    installShip();
    const run = missionRuns().maps, { x, y, z } = run.places().captain, { yaw, cove } = run.site(), c = Math.cos(yaw), n = Math.sin(yaw);
    const from = (u, h, v) => [x + u * c + v * n, y + h, z - u * n + v * c];
    shipDoor.moor(cove.berth); // as the player's own frame does
    return world({ eye: from(2.2, 1.9, 3.6), look: from(-2, 0.4, -14), hour: 11, store: { missionHere: 'maps' } });
  },
  /** What else stands or sails on the pirates' sea. */
  pirates: async (s) => {
    const [{ Tavern, Wreck }, { ShipBody }, { default: Serpent }, { fishPose }] = await Promise.all([import('/src/missions/maps/props/index.tsx'), import('/src/ship/ShipBody.tsx'), import('/src/fishing/SerpentView.tsx'), import('/src/fishing/fishPose.ts')]);
    Object.assign(fishPose, { cast: { phase: 'fight', t: 1, rear: 1, running: false, pullOut: 0 }, from: { x: 0, z: 0, dx: 0.3, dz: -0.95 }, fx: 15, fz: -8 });
    const look = { set: 1, fill: 0.8, side: 0.4, wheel: 0, rudder: 0, gunYaw: 0, gunPitch: 0.2, recoil: 0, night: 0, ghost: 1, sink: 0 };
    s.camera.position.set(0, 11, 30); s.camera.lookAt(0, 5, -4);
    return stand(s, { tavern: { at: [-17, 0, -4], turn: Math.PI - 0.5, is: <Tavern night={0} /> }, wreck: { at: [-6, 0, 6], turn: 0.4, is: <Wreck open={false} /> }, 'ghost ship': { at: [3, 1, -8], turn: 0.7, is: <ShipBody ghost look={look} /> }, serpent: { at: [0, -31, 0], is: <Serpent /> } });
  },
  /** The giant on its feet, its crown whole. */
  giant: async (s) => {
    const [{ loadGiantBody }, { makeRig }, { makePose, poseOf }, { wakeFight }] = await Promise.all(['body', 'rig', 'moves', 'brain'].map((f) => import(/* @vite-ignore */ `/src/missions/giant/${f}.ts`)));
    const giant = await loadGiantBody(), rig = makeRig(), pose = poseOf({ ...wakeFight(0, 0, 0), act: 'stand', from: 0 }, 1, 1, makePose());
    rig.plant(pose); rig.step(pose, 0);
    rig.body.decompose(giant.root.position, giant.root.quaternion, giant.root.scale);
    for (const [name, bone] of Object.entries(giant.limbs)) bone.matrix.copy(rig.limbs[name]);
    giant.eyes(1, 0, 0, 0);
    s.day();
    s.scene.add(giant.root);
    s.camera.position.set(30, 20, 70); s.camera.lookAt(0, 9, 0);
  },
  // The road of one day, as every day has its own.
  lanterns: (s) => { history.replaceState(null, '', '/?road=20454'); return mission('lanterns', { x: 16, h: 12, z: 34 }, { x: 0, h: 0, z: -8 }, 16)(s); },
  rift: mission('rift', { x: 0, h: 4, z: 14 }, { x: 0, h: 2, z: 0 }, 21),
  things: (s) => shelf(s, (n) => /^(arm|sword|wand|building|crate|hand|landmark)/.test(n)),
  creatures: (s) => shelf(s, (n) => /^(creature|form|pet)/.test(n)),
  people: (s) => shelf(s, (n) => !/^(arm|sword|wand|building|crate|hand|landmark|creature|form|pet)/.test(n)),
  cast: async (s) => {
    const [{ MOB_TYPES, mobEntity }, { MobModel }] = await Promise.all([import('/src/game/mobTypes.ts'), import('/src/render/MobModel.tsx')]);
    const types = Object.keys(MOB_TYPES), at = rows(s, types.length, { across: 7, wide: 2.8, tall: 2.9 });
    return <>{types.map((type, i) => { const p = at(i); p.y += 1; return <group key={type} name={`the ${type}`}><MobModel entity={mobEntity(type, i + 1, p, 0.4)} /></group>; })}</>;
  },
  dragon: async (s) => {
    const { Body, gltf } = await (await import('/src/dragon/model.ts')).loadDragonModel();
    s.day();
    s.camera.position.set(9, 5, 14); s.camera.lookAt(0, 2, 0);
    return <group name="the dragon"><Body gltf={gltf} edgeColor="#b05cff" bossPhase={1} glowIntensity={1} headMatRef={{ current: null }} holdRamp={{ current: 0 }} /></group>;
  },
};
export default (s) => SCENES[PICTURE](s);
