// _look.mjs: this branch's own shots, laid over whatever shots main has at the moment (film.yml).
const ease = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const inPlace = (p, [x, h, z]) => [p.x + Math.cos(p.yaw) * x + Math.sin(p.yaw) * z, p.y + h, p.z - Math.sin(p.yaw) * x + Math.cos(p.yaw) * z];
/** Where the Upside-Down Tower stands, and a point of its own frame (missions/tower/plan.ts) in the world, in either copy of it. */
const spire = async () => { const s = window.__craftyEyes.missions().tower.site(); return { x: s.x, y: s.floor, z: s.z, yaw: ((s.turn ?? 0) * Math.PI) / 2 }; };
const inTower = (p, copy, [x, n, z]) => inPlace(p, copy === 'up' ? [-x, 43 - n, z] : [x, n - 52, z]);
/** Through three points, slow at both ends. */
const along = ([a, b, c], t) => { const k = ease(t); return a.map((v, i) => (1 - k) * (1 - k) * v + 2 * k * (1 - k) * b[i] + k * k * c[i]); };
const calm = ({ L }) => { L.clearHostiles({ radius: 400 }); };

/** A newcomer's first steps, seen from behind them: up the lane, through the gate, and to the fire, where they stop and look up at the broken mountain. */
const climb = async ({ S, store, use, clock }) => {
  const [{ setStick }, { mobsQuery, ecs }, { setView }, { islebackLive, isle }, { visitAt }] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts', '/src/world/islebackHere.ts', '/src/world/islebackWay.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  setView('behind');
  const cam = S().gameCamera, [x, z] = [8, 35];
  S().playerRigidBodyRef.current.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.6, z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.02, 0.36, 0);
  const from = visitAt(1775).at - 36; // over the fire as they stand there
  islebackLive.clock = from;
  window.__climb = { setStick, beast: isle.place, live: islebackLive, from, way: [[5, 30], [2.7, 25], [2, 20.4], [1.1, 16.6], [0.5, 12.6], [0.5, 8], [1.2, 1.8]], n: 0, ms: 0 };
  for (let i = 0; i < 30; i++) await clock.step(33);
};
const climbing = ({ S, ms }) => {
  const C = window.__climb, s = S(), cam = s.gameCamera, dt = Math.max(0, ms - C.ms) / 1000, at = s.playerRigidBodyRef.current.translation(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  C.ms = ms;
  C.live.clock = C.from + ms * 0.0025;
  while (C.n < C.way.length && (Math.hypot(C.way[C.n][0] - at.x, C.way[C.n][1] - at.z) < 1.3 || at.z < C.way[C.n][1])) C.n++; // the way leads north all along: what lies behind is passed
  // Once by the fire they look up at the mountain, and at the beast that comes from behind it.
  const on = C.way[C.n], b = C.beast, yaw = on ? Math.atan2(at.x - on[0], at.z - on[1]) : Math.atan2(at.x - b.x, at.z - b.z) * 0.75 + 0.06, k = Math.min(1, dt * (on ? 4.5 : 1.5));
  const up = on ? 0.05 : Math.min(0.85, Math.atan2(b.y - at.y, Math.hypot(at.x - b.x, at.z - b.z)) - 0.12);
  cam.rotation.y += wrap(yaw - cam.rotation.y) * k;
  cam.rotation.x += (up - cam.rotation.x) * k * 0.7;
  C.setStick(0, on && ms > 700 ? 0.68 : 0); // a walk
};
/** By night, at a run, down through the flowers east of the village and toward the great mountain: they flare round whoever wades there (render/petalLight.ts). */
const wade = async ({ S, store, use, clock }) => {
  const [{ setStick }, { mobsQuery, ecs }, { setView }] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  setView('behind');
  const cam = S().gameCamera, [x, z] = [43, 40];
  S().playerRigidBodyRef.current.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.6, z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.02, 0.8, 0);
  window.__wade = { setStick, way: [[36, 32], [30, 25], [24, 21], [19, 18]], n: 0, ms: 0 };
  for (let i = 0; i < 30; i++) await clock.step(33);
};
const wading = ({ S, L, ms }) => {
  L.clearHostiles({ radius: 400 });
  const C = window.__wade, s = S(), cam = s.gameCamera, dt = Math.max(0, ms - C.ms) / 1000, at = s.playerRigidBodyRef.current.translation(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  C.ms = ms;
  while (C.n < C.way.length && (Math.hypot(C.way[C.n][0] - at.x, C.way[C.n][1] - at.z) < 1.3 || at.z < C.way[C.n][1])) C.n++;
  const on = C.way[C.n], yaw = on ? Math.atan2(at.x - on[0], at.z - on[1]) : 0.35, k = Math.min(1, dt * (on ? 3 : 1.2));
  cam.rotation.y += wrap(yaw - cam.rotation.y) * k;
  cam.rotation.x += ((on ? 0.04 : 0.2) - cam.rotation.x) * k * 0.6; // and there they stop, and look up at the mountain and the stars
  C.setStick(0, on && ms > 500 ? 1 : 0);
};
/** A newcomer meets the wild horses near the village (world/herds.ts): they look up, and then whoever films runs at them, among them and after them. */
const meet = async ({ S, store, use, clock }) => {
  const [{ setStick }, { mobsQuery, ecs }, { setView }, { herdsLive }, { surfaceBlockAt, getClimateSeed }, { homeHerd }] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts', '/src/world/HerdsView.tsx', '/src/world/climate.ts', '/src/world/herds.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  setView('behind');
  const home = homeHerd(Number(getClimateSeed()) || 0, (x, z) => surfaceBlockAt(Math.floor(x), Math.floor(z))), n = Math.hypot(home.x, home.z), k = (n - 44) / n, x = home.x * k, z = home.z * k, cam = S().gameCamera;
  S().playerRigidBodyRef.current.setTranslation({ x, y: (S().getMobGroundLevel(x, z) ?? surfaceBlockAt(x, z).groundY + 1) + 1.6, z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.02, Math.atan2(x - home.x, z - home.z), 0);
  for (let i = 0; i < 600 && !herdsLive.herd; i++) await clock.step(33);
  if (!herdsLive.herd) throw new Error('no herd came');
  window.__meet = { setStick, live: herdsLive, ms: 0 };
  for (let i = 0; i < 40; i++) await clock.step(33);
};
const meeting = ({ S, L, ms }) => {
  L.clearHostiles({ radius: 400 });
  const C = window.__meet, s = S(), cam = s.gameCamera, dt = Math.max(0, ms - C.ms) / 1000, at = s.playerRigidBodyRef.current.translation(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), h = C.live.herd;
  C.ms = ms;
  if (h) cam.rotation.y += wrap(Math.atan2(at.x - h.x, at.z - h.z) - cam.rotation.y) * Math.min(1, dt * 2.2);
  cam.rotation.x += (0.03 - cam.rotation.x) * Math.min(1, dt * 2);
  C.setStick(0, ms > 3200 ? 1 : ms > 700 ? 0.5 : 0);
};
/** Late, in a wood: whoever films stands still beside the way of the stag of light (world/lightStag.ts), lets it walk by, and then runs at it. */
const stalk = async ({ S, store, use, clock }) => {
  const [{ setStick }, { mobsQuery, ecs }, { setView }, { lightStag }, { surfaceBlockAt, getClimateSeed }, T] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts', '/src/render/LightStag.tsx', '/src/world/climate.ts', '/src/world/lightStag.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  setView('behind');
  const day = Math.floor(S().gameTime / 1200), share = S().gameTime / 1200 - day, into = (share - 0.6) * 480 + 40, land = (x, z) => surfaceBlockAt(Math.floor(x), Math.floor(z)), n = Number(getClimateSeed()) || 0, all = [];
  for (let i = -2; i <= 3; i++) for (let j = -3; j <= 2; j++) { const r = T.stagIn(i, j, n, day, land); if (r) all.push(r); }
  // The evenest way of them all, where it walks for the next while.
  const at = (r, t) => { const w = r.when(into + t); return { ...w, y: land(w.x, w.z).groundY }; }, rough = (r) => { let much = 0; for (let t = 2; t < 22; t++) much += Math.abs(at(r, t).y - at(r, t - 1).y) + (at(r, t).walks < 0.5 ? 0.6 : 0); return much; };
  // Not in a jungle, whose leaves stand before it, and the nearest to a wood that is known to be open.
  const r = all.filter((q) => !/jungle|swamp/i.test(land(q.x, q.z).biome)).sort((p, q) => (rough(p) + Math.hypot(p.x - 115, p.z + 161) / 60) - (rough(q) + Math.hypot(q.x - 115, q.z + 161) / 60))[0];
  if (!r) throw new Error('no stag in these woods');
  const by = at(r, 13), from = at(r, 6), x = by.x + Math.cos(by.yaw) * 2.8, z = by.z - Math.sin(by.yaw) * 2.8, cam = S().gameCamera;
  S().playerRigidBodyRef.current.setTranslation({ x, y: (S().getMobGroundLevel(x, z) ?? land(x, z).groundY + 1) + 1.6, z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.02, Math.atan2(x - from.x, z - from.z), 0);
  for (let i = 0; i < 90 && !lightStag.here; i++) await clock.step(33);
  if (!lightStag.here) throw new Error('no stag came');
  window.__stalk = { setStick, live: lightStag, ms: 0, from: (day + 0.7) * 1200 };
};
const stalking = ({ S, L, ms, store }) => {
  L.clearHostiles({ radius: 400 });
  store.setState({ gameTime: window.__stalk.from + (ms / 1000) * 2.5 }); // the film holds the hour, and where the stag is follows from it
  const C = window.__stalk, s = S(), cam = s.gameCamera, dt = Math.max(0, ms - C.ms) / 1000, me = s.playerRigidBodyRef.current.translation(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  C.ms = ms;
  cam.rotation.y += wrap(Math.atan2(me.x - C.live.x, me.z - C.live.z) - cam.rotation.y) * Math.min(1, dt * 2.4);
  C.setStick(0, ms > 13500 && ms < 17000 ? 1 : 0);
};
/** By night in a deep wood, among fireflies that light together (render/FireflyWood.tsx): whoever films stands still and they gather, walks on through them, runs and it goes dark, and stands again. */
const inWood = async ({ S, store, use, clock }) => {
  const [{ setStick }, { mobsQuery, ecs }, { setView }, { surfaceBlockAt }] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts', '/src/world/climate.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  setView('behind');
  const [x, z] = [548, -40], cam = S().gameCamera;
  S().playerRigidBodyRef.current.setTranslation({ x, y: (S().getMobGroundLevel(x, z) ?? surfaceBlockAt(x, z).groundY + 1) + 1.6, z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.04, 1.6 + Math.PI, 0);
  for (let i = 0; i < 150; i++) await clock.step(33);
  window.__wood = { setStick, ms: 0, from: S().gameTime };
};
const amongFlies = ({ S, L, ms, store }) => {
  L.clearHostiles({ radius: 400 });
  store.setState({ gameTime: window.__wood.from + (ms / 1000) * 2.5 }); // the film holds the hour, and their wave goes by the world's clock
  const C = window.__wood, cam = S().gameCamera, dt = Math.max(0, ms - C.ms) / 1000;
  C.ms = ms; cam.rotation.y += dt * (ms < 8000 ? 0.07 : 0);
  C.setStick(0, ms > 14500 && ms < 18000 ? 1 : ms > 8000 && ms <= 14500 ? 0.4 : 0);
};
/** Over fresh snow in the late sun: whoever films walks, runs in a bow, stands, and looks back along their own tracks (render/tracks.ts). */
const onFreshSnow = async ({ S, store, use, clock }) => {
  const [{ setStick }, { mobsQuery, ecs }, { setView }, { surfaceBlockAt }] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts', '/src/world/climate.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  setView('behind');
  const [x, z] = [20, 330], cam = S().gameCamera;
  S().playerRigidBodyRef.current.setTranslation({ x, y: (S().getMobGroundLevel(x, z) ?? surfaceBlockAt(x, z).groundY + 1) + 1.6, z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.16, Math.PI, 0);
  for (let i = 0; i < 90; i++) await clock.step(33);
  window.__snow = { setStick, ms: 0 };
};
const overSnow = ({ S, L, ms }) => {
  L.clearHostiles({ radius: 400 });
  const C = window.__snow, cam = S().gameCamera, dt = Math.max(0, ms - C.ms) / 1000, back = ms > 9200 && ms < 13200;
  C.ms = ms; cam.rotation.y += dt * (back ? Math.PI / 4 : ms < 9200 ? 0.16 * Math.sin(ms / 1500) : 0);
  C.setStick(0, ms > 3600 && ms < 8600 ? 1 : ms > 400 && ms <= 3600 ? 0.45 : 0);
};
/** What a shot does goes to the page as its own words, so what it was made with goes along: `filled(make, 1, 2)` reads as `(make)(1, 2)`. */
const filled = (make, ...given) => ({ toString: () => `(${make})(${given.map((v) => (typeof v === 'function' ? `(${v})` : JSON.stringify(v))).join(', ')})` });
/** The Wanderer (render/Wanderer.tsx) comes over the meadow, goes by over whoever films, and on; `clock` is where on its way it is met, `by` how far to its right one stands, `far` how far before it. */
const metBy = (clock0, far, by) => async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs }, { setView }, { surfaceBlockAt }, { wandererLive, wanderer }, { islebackLive }, { visitAt }] = await Promise.all(['/src/ecs/world.ts', '/src/fight/viewPick.ts', '/src/world/climate.ts', '/src/world/wandererHere.ts', '/src/world/islebackHere.ts', '/src/world/islebackWay.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  let none = 0; while (visitAt(none)) none += 20;
  islebackLive.clock = none; // the other beast is elsewhere
  setView('behind');
  wandererLive.clock = clock0;
  const { gait } = wanderer, at = gait.chest;
  for (let i = 0; i < 200 && !at.lengthSq(); i++) await clock.step(33);
  if (!at.lengthSq()) throw new Error('it never came');
  await clock.step(33);
  const { heads } = gait, x = at.x + Math.sin(heads) * far - Math.cos(heads) * by, z = at.z + Math.cos(heads) * far + Math.sin(heads) * by, cam = S().gameCamera;
  S().playerRigidBodyRef.current.setTranslation({ x, y: (S().getMobGroundLevel(x, z) ?? surfaceBlockAt(x, z).groundY + 1) + 1.6, z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.2, Math.atan2(x - at.x, z - at.z), 0);
  for (let i = 0; i < 150; i++) await clock.step(33);
  window.__met = { live: wandererLive, at, from: clock0, ms: 0 };
};
const passingBy = ({ S, L, ms }) => {
  L.clearHostiles({ radius: 400 });
  const C = window.__met, s = S(), cam = s.gameCamera, dt = Math.max(0, ms - C.ms) / 1000, me = s.playerRigidBodyRef.current.translation(), { at } = C, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), off = Math.hypot(at.x - me.x, at.z - me.z);
  C.ms = ms; C.live.clock = C.from + (ms / 1000) * 2.5;
  cam.rotation.y += wrap(Math.atan2(me.x - at.x, me.z - at.z) - cam.rotation.y) * Math.min(1, dt * 1.6);
  cam.rotation.x += (Math.min(0.62, Math.atan2(at.y - 10 - me.y, off) * 0.8) - cam.rotation.x) * Math.min(1, dt * 1.4);
};
/** On its back while it lies, as it wakes, gets up and walks off with whoever is there. The clock runs `before` its waking on. */
const onIt = (bed, before, metBy) => async (o) => {
  const { S, use, clock } = o, [{ wanderer, wandererLive, seat, LANDING }, W] = await Promise.all(['/src/world/wandererHere.ts', '/src/world/wanderer.ts'].map(use));
  await metBy(230, 20, 20)(o); // its walk is laid by then
  const { walk } = wanderer, from = walk.rests[bed].at / (walk.long / W.WALKS) + bed * W.REST + W.REST - 46 - before;
  wandererLive.clock = from;
  for (let i = 0; i < 4; i++) await clock.step(33);
  // How high its turf stands is known once the turf is made: asked for before, whoever films stood in its belly and fell out of it. The turf here is 3.3 over the landing.
  const body = S().playerRigidBodyRef.current, hold = () => { const p = seat.at.clone().set(LANDING.x + 5, LANDING.y + 4.7, LANDING.z + 5).applyQuaternion(seat.lies).add(seat.at); body.setTranslation({ x: p.x, y: p.y, z: p.z }, true); body.setLinvel?.({ x: 0, y: 0, z: 0 }, true); };
  for (let i = 0; i < 240; i++) { if (i < 200) hold(); wandererLive.clock = from; await clock.step(33); } // its ground is made by a helper once one is near
  window.__met = { live: wandererLive, at: wanderer.gait.chest, gait: wanderer.gait, from, ms: 0 };
};
const ridden = ({ S, L, ms }) => {
  L.clearHostiles({ radius: 400 });
  const C = window.__met, cam = S().gameCamera; C.ms = ms; C.live.clock = C.from + (ms / 1000) * 2.5;
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.06 - 0.1 * Math.sin(ms / 5200), C.gait.heads + Math.PI - 0.35 + 0.55 * Math.sin(ms / 6100), 0);
};
/** The mountain's crown comes home, a piece for each of the six places (world/crown.ts), as the gold climbs. */
const crown = async ({ use }) => {
  const [{ crownLive }, { islebackLive }, { visitAt }] = await Promise.all(['/src/world/crown.ts', '/src/world/islebackHere.ts', '/src/world/islebackWay.ts'].map(use));
  let none = 0; while (visitAt(none)) none += 20;
  islebackLive.clock = none; // the beast is elsewhere
  window.__crown = 4 / 6;
  Object.defineProperty(crownLive, 'mended', { get: () => window.__crown, set() {} }); // the ring at the fire is whole in no world this young
};
const crowning = ({ t, L }) => { L.clearHostiles({ radius: 400 }); const k = (t * 21) / 17; window.__crown = k < 0.04 ? 4 / 6 : Math.min(1, 4 / 6 + (k - 0.04) * 3); }; // the last two fall, five seconds each (world/crownFall.ts)
/** The Hearth has gone out; a breath, and it takes again: a wave of gold runs out over the land (render/goldWave.ts), and the camera goes back through the gate and up to see it go. */
const goneOut = async ({ store }) => { store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 0 }); };
const takes = ({ S, store, ms, L }) => { L.clearHostiles({ radius: 400 }); if (ms > 2800) { if (S().hearthFlame !== 1) store.setState({ hearthFlame: 1 }); } else if (S().hearthFlame !== 0) store.setState({ hearthFlame: 0 }); };
/** By the water under two cliffs that have waterfalls (world/torrents.ts), in the world everybody begins in. */
const byFalls = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [112, 1206]; return { x, y: Math.max(28, surfaceBlockAt(x, z).groundY) + 1, z, yaw: 0 }; };
const byJungleFalls = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [-955, 511]; return { x, y: Math.max(28, surfaceBlockAt(x, z).groundY) + 1, z, yaw: 0 }; };

/** On a snowy hill among the firs, with the broken mountain in the north. */
/** Before the frozen waterfall of the first world's south bay (world/icefalls.ts). */
const onIce = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [404, 495]; return { x, y: surfaceBlockAt(x, z).groundY + 1, z, yaw: -1.44 }; };
/** On the bank of a brook under the first world's own waterfall in the west (world/brookBeds.ts). */
const byBrook = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [-200, 806]; return { x, y: surfaceBlockAt(x, z).groundY + 1, z, yaw: 1.94 }; };
/** On a horn of the island with the falls (world/fallsIsle.ts), in the first world's southern sea; and a place of the world's own, seen from there. */
const onIsle = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [-48, 855]; return { x, y: Math.max(28, surfaceBlockAt(x, z).groundY) + 1, z, yaw: 0 }; };
const onTrail = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [12, -130]; return { x, y: surfaceBlockAt(x, z).groundY + 1, z, yaw: 0 }; };
const onFields = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [520, 6]; return { x, y: surfaceBlockAt(x, z).groundY + 1, z, yaw: 0 }; };
const onWave = async () => ({ x: -140, y: 30, z: -8, yaw: 0 });
/** In the frame of the wave that never fell (world/standingWave.ts) in the first world: along its crest, over the water, toward the village. */
const byWave = ([a, y, b]) => { const fx = 0.92388, fz = 0.38268, k = 1.5; return [-222 + k * (fz * a + fx * b), 28 + k * y, -92 + k * (fz * b - fx * a)]; };
const inWorld = (p, [x, y, z]) => inPlace(p, [x - p.x, y - p.y, z - p.z]);
/** Up the steep back of the wave in the evening sun, over its crest, and there whoever climbed stands and looks round: the village far below, and the broken mountain. */
const upWave = async ({ S, store, use, clock }) => {
  const [{ setStick }, { mobsQuery, ecs }, { setView }] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ ambientGroups: { place: () => null }, _spawnTime: 0, hearthLit: true, hearthFlame: 1 });
  setView('behind');
  const on = (a, b) => { const fx = 0.92388, fz = 0.38268, k = 1.5; return [-222 + k * (fz * a + fx * b), -92 + k * (fz * b - fx * a)]; }; // world/standingWave.ts fromWave
  const body = S().playerRigidBodyRef.current, cam = S().gameCamera, [x, z] = on(50, -8);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.12, -1.963, 0);
  // Its ice is solid once it is shaped and somebody is near: until then they are held over it.
  for (let i = 0; i < 260; i++) { body.setTranslation({ x, y: 86.4, z }, true); await clock.step(33); }
  for (let i = 0; i < 45; i++) await clock.step(33);
  const { y } = body.translation();
  if (y < 78) throw new Error(`no ice under them: ${y}`);
  window.__up = { setStick, way: [on(50.6, -3), on(50.8, 2), on(50.6, 7), on(50, 12), on(49.4, 17)], n: 0, ms: 0, there: 0 };
};
const climbsWave = ({ S, L, ms }) => {
  L.clearHostiles({ radius: 400 });
  const C = window.__up, s = S(), cam = s.gameCamera, dt = Math.max(0, ms - C.ms) / 1000, at = s.playerRigidBodyRef.current.translation(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  C.ms = ms;
  const past = (p) => (at.x - p[0]) * 0.92388 + (at.z - p[1]) * 0.38268 > -0.8;
  while (C.n < C.way.length && past(C.way[C.n])) C.n++;
  const on = C.way[C.n];
  if (!on) C.there += dt;
  // Once they stand there they look along the crest: the land opens from the village round to the mountain, with the sun on it.
  const yaw = on ? Math.atan2(at.x - on[0], at.z - on[1]) : -0.42, k = on ? dt * 3 : dt * Math.min(0.85, C.there * 0.7);
  cam.rotation.y += wrap(yaw - cam.rotation.y) * Math.min(1, k);
  cam.rotation.x += ((on ? (at.y < 97 ? 0.2 : 0.02) : 0.03) - cam.rotation.x) * Math.min(1, dt * (on ? 1.6 : 0.9));
  C.setStick(0, on && ms > 300 ? (C.n < 4 ? 0.5 : 0.36) : 0);
};
/** Before the warm springs of the first world (world/hotspring.ts), where one walks up to them. */
const bySpring = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [1099.8, 474.7]; return { x, y: surfaceBlockAt(x, z).groundY + 1, z, yaw: -2.4 }; };
const springs = async ({ use }) => { window.__spring = (await use('/src/render/hotspringShape.ts')).springHere; };
/** Quiet over the pools at first; and as the camera comes up, the hill throws. */
const throwing = ({ L, S, t, ms }) => { L.clearHostiles({ radius: 400 }); window.__spring.into = ms < 7500 ? 30 + ms / 1000 : (ms - 7500) / 1000; };
const throwingAtDusk = ({ L, S, t, ms }) => { L.clearHostiles({ radius: 400 }); S().setTimeOfDay((17.6 + t * 0.7) / 24); window.__spring.into = ms < 9000 ? 30 + ms / 1000 : (ms - 9000) / 1000; };
const onSnow = async ({ use }) => { const { surfaceBlockAt } = await use('/src/world/climate.ts'), [x, z] = [20, 330]; return { x, y: surfaceBlockAt(x, z).groundY + 1, z, yaw: 0 }; };

export const LOOK = {
  falls: { size: [1280, 720], at: 0.375, weather: 'fair', seconds: 9, where: byFalls, wait: 12000,
    camera: (t, p) => ({ eye: inPlace(p, [2.5 + ease(t) * 5.5, 4.4 + ease(t) * 1.6, 1.6 + ease(t) * 3.4]), look: inPlace(p, [22, 8 + ease(t) * 30, 100]), fov: 62 - ease(t) * 6 }) },
  'jungle-falls': { size: [1280, 720], at: 0.16, weather: 'fair', seconds: 9, where: byJungleFalls, wait: 12000,
    camera: (t, p) => ({ eye: inPlace(p, [-3 - ease(t) * 4, 5 + ease(t) * 2.4, 1 + ease(t) * 2]), look: inPlace(p, [-64, 10 + ease(t) * 26, 50]), fov: 62 - ease(t) * 6 }) },
  stag: { size: [1280, 720], at: 0.7, weather: 'fair', seconds: 19, ready: stalk, each: stalking, begin: () => {}, wait: 14000 },
  fireflies: { size: [1280, 720], at: 0.665, weather: 'fair', seconds: 22, ready: inWood, each: amongFlies, begin: () => {}, wait: 14000 },
  wanderer: { size: [1280, 720], at: 0.17, weather: 'fair', seconds: 26, ready: filled(metBy, 236, 110, 42), each: passingBy, begin: () => {}, wait: 16000 },
  'wanderer-night': { size: [1280, 720], at: 0.7, weather: 'fair', seconds: 16, ready: filled(metBy, 215, 105, 80), each: passingBy, begin: () => {}, wait: 16000 },
  'wanderer-ride': { size: [1280, 720], at: 0.3, weather: 'fair', seconds: 34, ready: filled(onIt, 0, 6, metBy), each: ridden, begin: () => {}, wait: 16000 },
  'wanderer-ride-dusk': { size: [1280, 720], at: 0.485, weather: 'fair', seconds: 30, ready: filled(onIt, 1, 4, metBy), each: ridden, begin: () => {}, wait: 16000 },
  'wanderer-bay': { size: [1280, 720], at: 0.46, weather: 'fair', seconds: 16, ready: filled(metBy, 2440, 95, 75), each: passingBy, begin: () => {}, wait: 16000 },
  tracks: { size: [1280, 720], at: 0.435, weather: 'fair', seconds: 15, ready: onFreshSnow, each: overSnow, begin: () => {}, wait: 14000 },
  herds: { size: [1280, 720], at: 0.11, weather: 'fair', seconds: 16, ready: meet, each: meeting, begin: () => {}, wait: 12000 },
  'herds-dusk': { size: [1280, 720], at: 0.465, weather: 'fair', seconds: 16, ready: meet, each: meeting, begin: () => {}, wait: 12000 },
  climb: { size: [1280, 720], at: 0.27, weather: 'fair', seconds: 17, ready: climb, each: climbing, begin: () => {}, wait: 12000 },
  // The same first steps by night, home by lantern light (render/lampLight.ts), and in the rain, with every lamp lying in the wet stone (render/wetStreet.ts).
  'climb-night': { size: [1280, 720], at: 0.66, weather: 'fair', seconds: 17, ready: climb, each: climbing, begin: () => {}, wait: 14000 },
  'climb-rain': { size: [1280, 720], at: 0.64, weather: 'rain', seconds: 17, ready: climb, each: climbing, begin: () => {}, wait: 14000 },
  // The moon walks before the sun (render/eclipse.ts), over the village and the broken mountain: the bite goes by fast, the dark as it is, and the bead of the sun after it.
  eclipse: { size: [1280, 720], at: 0.2, weather: 'fair', seconds: 22, wait: 14000, begin: () => {},
    each: ({ t, S, L }) => {
      if (!/eclipse/.test(location.search)) history.replaceState(null, '', location.pathname + (location.search ? location.search + '&' : '?') + 'eclipse');
      L.clearHostiles({ radius: 400 });
      const at = [[0, -36], [0.36, -14], [0.86, 12.6], [1, 20]], i = at.findIndex(([u], k) => k && t <= u), [[a, from], [b, to]] = [at[Math.max(0, i - 1)], at[Math.max(1, i)]];
      S().setTimeOfDay((12 + (from + (to - from) * Math.min(1, Math.max(0, (t - a) / (b - a)))) * 0.0462) / 24);
    },
    camera: (t) => ({ eye: [12.4 - ease(t) * 1.6, 2.2, 34.4 - ease(t) * 2], look: [-24, 73 + ease(Math.min(1, t * 1.8)) * 5, -14], fov: 64 }) },
  // The night they all fall (render/starfall.ts), over the village and the broken mountain. The clock goes on as it does in play: held, they would stand still.
  'stars-fall': { size: [1280, 720], at: 0.7, weather: 'fair', seconds: 15, wait: 14000, begin: () => {},
    each: ({ t, S, L }) => {
      if (!/starfall/.test(location.search)) history.replaceState(null, '', location.pathname + (location.search ? location.search + '&' : '?') + 'starfall');
      L.clearHostiles({ radius: 400 });
      S().setTimeOfDay((22.6 + t * 15 * 0.0462) / 24);
    },
    camera: (t) => ({ eye: [12.4 - ease(t) * 1.6, 2.2, 34.4 - ease(t) * 2], look: [-24, 74 + ease(t) * 9, -14], fov: 66 }) },
  // An eye's height is over the ground under it; where it looks is a place in the world.
  // New Year's night (render/Feast.tsx) in three looks: lanterns let go round the great fire, the end of the fireworks from the lane, and the river of lanterns on its way
  // to the broken mountain. Seconds into the night, as in play, and a cut between.
  feast: { size: [1280, 720], at: 0.56, weather: 'fair', seconds: 24, wait: 14000, begin: () => {},
    each: ({ t, S, L }) => {
      if (!/feast/.test(location.search)) history.replaceState(null, '', location.pathname + (location.search ? location.search + '&' : '?') + 'feast');
      L.clearHostiles({ radius: 400 });
      const s = t * 24, into = s < 6 ? 33 + s : s < 15 ? 101 + s - 6 : 148 + (s - 15) * 1.6;
      S().setTimeOfDay(((18 + into * 0.05) / 24) % 1);
    },
    camera: (t) => {
      const s = t * 24, k = (from, to) => ease(Math.min(1, Math.max(0, (s - from) / (to - from))));
      if (s < 6) return { eye: [3.4 - k(0, 6) * 1.2, 1.7, 5.6 - k(0, 6) * 1.6], look: [-0.6, 54.4 + k(0, 6) * 3.4, -4.4], fov: 66 };
      if (s < 15) return { eye: [3 - k(6, 15), 1.9, 25 - k(6, 15) * 4], look: [-3, 64 + k(6, 15) * 5, -20], fov: 66 };
      return { eye: [16 - k(15, 24) * 3, 2.6 + k(15, 24) * 3, 52 - k(15, 24) * 5], look: [-18, 77 + k(15, 24) * 9, -40], fov: 62 };
    } },
  wade: { size: [1280, 720], at: 0.71, weather: 'fair', seconds: 13, ready: wade, each: wading, begin: () => {}, wait: 12000 },
  // A storm (render/stormBreak.ts): the same first steps in it by day and by night, and a look round from the hill, out of the dark of it and to where it ends.
  storm: { size: [1280, 720], at: 0.17, weather: 'storm', seconds: 15, ready: climb, each: climbing, begin: () => {}, wait: 14000 },
  'night-storm': { size: [1280, 720], at: 0.72, weather: 'storm', seconds: 13, ready: climb, each: climbing, begin: () => {}, wait: 14000 },
  'storm-round': { size: [1280, 720], at: 0.17, weather: 'storm', seconds: 14, each: calm, wait: 14000, camera: (t) => { const a = 0.55 - ease(t) * 1.75; return { eye: [0, 12, 75], look: [Math.sin(a) * 80, 48, 75 - Math.cos(a) * 80], fov: 62 }; } },
  // The Upside-Down Tower's hall the right way up, from the pools of its windows to its painted sky; and its library on its head.
  spire: { size: [1280, 720], at: 0.2, weather: 'fair', seconds: 13, where: spire, each: calm, wait: 9000, camera: (t, p) => ({ eye: inTower(p, 'down', along([[4.6, 1.7, 7.6], [5.4, 2, 4.4], [2.6, 2.3, 3]], t)), look: inTower(p, 'down', along([[1.5, 0.6, -3], [-3, 4, -5], [-2.4, 9.6, -3.5]], t)), fov: 66 }) },
  'spire-books': { size: [1280, 720], at: 0.2, weather: 'fair', seconds: 12, where: spire, each: calm, wait: 9000, camera: (t, p) => ({ eye: inTower(p, 'up', along([[4.4, 33.4, -4.2], [3.2, 32, -0.6], [1.4, 30.6, 3.4]], t)), look: inTower(p, 'up', along([[-4, 27, 3], [-5, 28, 1], [-5, 29.4, -3]], t)), fov: 70 }) },
  // The wind goes over the meadow and the hills behind it (world/farSward.ts).
  gusts: { size: [1280, 720], at: 0.13, weather: 'fair', seconds: 10, each: calm, wait: 9000, camera: (t) => ({ eye: [2 + ease(t) * 3, 9 - ease(t) * 2, 74 - ease(t) * 6], look: [-6, 48, 10], fov: 60 }) },
  // The great flock of dusk (world/birds.ts) over the village.
  swarm: { size: [1280, 720], at: 0.4875, weather: 'fair', seconds: 14, each: calm, wait: 9000, camera: (t) => ({ eye: [8 - ease(t) * 1.6, 2.4, 34 - ease(t) * 2], look: [-22 - ease(t) * 5, 80, -30], fov: 62 }) },
  // A walk through the jungle, its roof let through in shafts (render/airLight.ts).
  jungle: { size: [1280, 720], at: 0.146, weather: 'fair', seconds: 14, each: calm, wait: 14000, camera: (t) => ({ eye: [88 - ease(t) * 6, 1.9, -250 - ease(t) * 11], look: [78 + ease(t) * 14, 50.6 + ease(t) * 2, -275], fov: 70 }) },
  // Out of the dell in the fog, up through the sea of cloud (render/seaOfMist.ts) and over it.
  'dawn-sea': { size: [1280, 720], at: 0.01, weather: 'fair', seconds: 15, each: calm, wait: 12000, camera: (t) => ({ eye: [0, 1.8 + ease(t) * 19, 75 + ease(t) * 4], look: [-2 - ease(t) * 6, 47 + ease(Math.min(1, t * 1.5)) * 6, 0], fov: 66 }) },
  // Off the hill, out over the bay and between the great rocks in it (world/seaStacks.ts), to the mountain behind them.
  bay: { size: [1280, 720], at: 0.17, weather: 'fair', seconds: 15, each: calm, wait: 14000, camera: (t) => {
    const k = ease(t * 0.9 + 0.05), way = (a, b, c) => (1 - k) * (1 - 2 * k) * a + 4 * k * (1 - k) * b + k * (2 * k - 1) * c, on = (a, b, c) => a.map((_, i) => way(a[i], b[i], c[i]));
    return { eye: on([-66, 58, 24], [-150, 42, 4], [-228, 38, -6]), look: on([-200, 44, 14], [-250, 46, -8], [-190, 66, -170]), fov: 68 }; } },
  // The day ends over the village, an hour and a half in a quarter of a minute: the last sun climbs the great mountain (render/afterglow.ts).
  'day-ends': { size: [1280, 720], at: 0.483, weather: 'fair', seconds: 16, each: ({ t, S, L }) => { L.clearHostiles({ radius: 400 }); S().setTimeOfDay((17.6 + t * 1.5) / 24); }, wait: 12000, camera: (t) => ({ eye: [6 - ease(t) * 4, 53.4 + ease(t) * 3.5, 40 - ease(t) * 4], look: [-10, 58 + ease(t) * 3, -13], fov: 58 }) },
  // Under the great mushrooms of a swamp by night (render/trees/growTree.ts mushroom), up to their gills.
  mushrooms: { size: [1280, 720], at: 0.67, weather: 'fair', seconds: 15, where: () => ({ x: 588, y: 29.7, z: -322, yaw: 0 }), each: calm, wait: 14000, camera: (t) => ({ eye: [586 + ease(t) * 5, 31.4, -324 + ease(t) * 3.4], look: [603 + ease(t) * 3, 35 + ease(t) * 3, -312], fov: 70 }) },
  // Through a deep wood in the morning, over its ferns (world/coverTile.ts woodHeart).
  'deep-wood': { size: [1280, 720], at: 0.13, weather: 'fair', seconds: 14, where: () => ({ x: 548, y: 51.2, z: -40, yaw: 0 }), each: calm, wait: 14000, camera: (t) => ({ eye: [545 + ease(t) * 14, 52.9 - ease(t) * 2.6, -43 + ease(t) * 9], look: [584 + ease(t) * 12, 52 - ease(t) * 1.6, -24 + ease(t) * 6], fov: 68 }) },
  // The day ends over still water, with the great mountain in it (render/waterMaterial.ts).
  'lake-dusk': { size: [1280, 720], at: 0.49, weather: 'fair', seconds: 14, each: ({ t, S, L }) => { L.clearHostiles({ radius: 400 }); S().setTimeOfDay((17.75 + t * 0.75) / 24); }, wait: 14000, camera: (t) => ({ eye: [-270 - ease(t) * 2, 1.7 + ease(t) * 0.8, -450 - ease(t) * 4], look: [-289, 33.5 + ease(t) * 3, -507], fov: 68 }) },
  // The same bay by night, its waves shining, from the sand up to the northern lights.
  'bay-night': { size: [1280, 720], at: 0.69, weather: 'fair', seconds: 12, each: calm, wait: 14000, camera: (t) => ({ eye: [-92 - ease(t) * 26, 41.5 + ease(t) * 4, 14], look: [-190, 40 + ease(t) * 26, 20 - ease(t) * 60], fov: 68 }) },
  // Up behind the crest of a snow peak and over it, till the whole land lies below (render/air.ts HAZE_RISE).
  summit: { size: [1280, 720], at: 0.3, weather: 'fair', seconds: 14, each: calm, wait: 14000, camera: (t) => {
    const k = ease(t), on = (a, b, c) => a.map((_, i) => (1 - k) * (1 - k) * a[i] + 2 * k * (1 - k) * b[i] + k * k * c[i]);
    return { eye: on([482, 146, 2118], [458, 196, 2066], [392, 198, 2004]), look: on([330, 176, 1890], [60, 176, 1500], [-568, 128, 712]), fov: 68 }; } },
  // Northern lights over the snow (render/aurora.ts), from the firs up to the sky.
  // From low over the shore up to the ice and close past its face, by night and as the sun goes down behind it.
  icefall: { size: [1280, 720], at: 0.7, weather: 'fair', seconds: 17, where: onIce, each: calm, wait: 14000,
    camera: (t, p) => { const k = ease(t); return { eye: inPlace(p, [-7 + k * 13, 1.6 + k * 4.5, 4 - k * 11]), look: inPlace(p, [2 - k * 1.5, 7 + k * 6, -28]), fov: 62 }; } },
  'icefall-day': { size: [1280, 720], at: 0.4, weather: 'fair', seconds: 15, where: onIce, each: calm, wait: 14000,
    camera: (t, p) => { const k = ease(t); return { eye: inPlace(p, [8 - k * 12, 1.8 + k * 5, 2 - k * 10]), look: inPlace(p, [-1 + k * 2, 8 + k * 5, -28]), fov: 60 }; } },
  // Low up the brook between its stones, then up before the fall it comes from.
  brook: { size: [1280, 720], at: 0.4375, weather: 'fair', seconds: 15, where: byBrook, each: calm, wait: 14000,
    camera: (t, p) => { const k = ease(t); return { eye: inPlace(p, [5.4 - k * 3.4, 0.5 + k * k * 4.6, 7 - k * 5]), look: inPlace(p, [4.6 - k * 3, 0.9 + k * 6.5, -12]), fov: 66 }; } },
  'brook-night': { size: [1280, 720], at: 0.7, weather: 'fair', seconds: 15, where: byBrook, each: calm, wait: 14000,
    camera: (t, p) => { const k = ease(t); return { eye: inPlace(p, [1 + k * 3, 3.4 - k * 2.2, 7 - k * 4]), look: inPlace(p, [3 + k * 1.4, 3 + k * 1.6, -12]), fov: 64 }; } },
  // Low over the sea into the island's mouth and up before the great curtain; from the top of it out over the pool to the broken mountain as the day ends; and in the pool by moonlight.
  isle: { size: [1280, 720], at: 0.33, weather: 'fair', seconds: 20, where: onIsle, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[-26, 31.4, 756], [-14, 30.6, 856], [-18, 60, 874]], t)), look: inWorld(p, along([[-14, 50, 920], [-12, 46, 955], [-9, 78, 962]], t)), fov: 66 }) },
  'isle-top': { size: [1280, 720], at: 0.478, weather: 'fair', seconds: 18, where: onIsle, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[10, 96.6, 975], [0, 97.2, 966], [-12, 101, 951]], t)), look: inWorld(p, along([[-14, 60, 920], [-14, 50, 860], [-14, 96, 700]], t)), fov: 66 }) },
  // Over the lake to the wave that never fell, under its lip and through its hall; from the hill by the village as the sun goes down behind it; and by night.
  wave: { size: [1280, 720], at: 0.17, weather: 'fair', seconds: 24, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, byWave(along([[-62, 5, 92], [-30, 2.2, 62], [8, 2, 34], [34, 2.4, 17], [60, 3, 20]], t))), look: inWorld(p, byWave(along([[-8, 20, 0], [-10, 24, 0], [14, 26, 2], [66, 14, 16], [90, 12, 24]], t))), fov: 66 }) },
  'wave-hall': { size: [1280, 720], at: 0.135, weather: 'fair', seconds: 18, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, byWave(along([[66, 3, 30], [46, 2.6, 22], [22, 2.6, 19]], t))), look: inWorld(p, byWave(along([[10, 14, 12], [-18, 20, 6], [-34, 22, 2]], t))), fov: 70 }) },
  'wave-dusk': { size: [1280, 720], at: 0.474, weather: 'fair', seconds: 18, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, byWave(along([[-14, 24, 150], [-11, 25, 122], [-7, 22, 98], [-4, 13, 74]], t))), look: inWorld(p, byWave(along([[0, 22, 0], [0, 24, 0], [-4, 26, 0]], t))), fov: 60 }) },
  'wave-night': { size: [1280, 720], at: 0.7, weather: 'fair', seconds: 18, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, byWave(along([[-22, 2.2, 66], [4, 2.4, 38], [19, 3, 23]], t))), look: inWorld(p, byWave(along([[0, 26, 0], [-8, 30, 0], [-20, 32, -2]], t))), fov: 66 }) },
  // Along the beach below the village under its cherry trees (world/blossomWoods.ts), before the frozen wave: a morning, and by night, when their petals hold a light.
  cherries: { size: [1280, 720], at: 0.1875, weather: 'fair', seconds: 17, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[-105, 31.5, 82], [-106, 31.4, 62], [-105.5, 32.4, 42]], t)), look: inWorld(p, along([[-97, 35, 50], [-101, 37, 18], [-142, 48, -50]], t)), fov: 64 }) },
  'cherries-night': { size: [1280, 720], at: 0.646, weather: 'fair', seconds: 17, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[-105.5, 32.4, 42], [-106, 31.4, 60], [-105, 31.5, 74]], t)), look: inWorld(p, along([[-142, 48, -50], [-108, 38, 18], [-98, 35.5, 44]], t)), fov: 64 }) },
  // The evening by the lake (world/blossomLamps.ts): from under a weeping cherry down to the water where the lights drift; along the beach between them and the trees; and in over the water to the shore.
  'lake-lights': { size: [1280, 720], at: 0.535, weather: 'fair', seconds: 18, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[-97.5, 32.9, -27], [-104, 31.9, -31], [-112, 30.6, -38]], t)), look: inWorld(p, along([[-150, 31.5, -60], [-160, 36, -80], [-196, 46, -92]], t)), fov: 66 }) },
  'lake-walk': { size: [1280, 720], at: 0.525, weather: 'fair', seconds: 17, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[-115, 30.7, -40], [-115.5, 30.5, -22], [-115, 30.6, -2]], t)), look: inWorld(p, along([[-117, 32.4, 0], [-118, 32.6, 30], [-116, 33, 60]], t)), fov: 66 }) },
  'lake-night': { size: [1280, 720], at: 0.62, weather: 'fair', seconds: 17, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[-150, 29.7, -38], [-140, 29.8, -26], [-131, 30.6, -14]], t)), look: inWorld(p, along([[-100, 35, 0], [-98, 36, 6], [-98, 37, 14]], t)), fov: 66 }) },
  // For the evening it came live: as a newcomer first sees it, from the lane before the gate; the ship in its face; and up its back to the crest.
  'wave-first': { size: [1280, 720], at: 0.4875, weather: 'fair', seconds: 9, each: calm, wait: 16000,
    camera: (t) => ({ eye: [7 - ease(t) * 0.8, 1.1 + ease(t) * 3.5, 32.6 + ease(t) * 1.2], look: [-10 - ease(t) * 20, 60 + ease(t) * 1.5, 0], fov: 62 }) },
  'wave-ship': { size: [1280, 720], at: 0.4875, weather: 'fair', seconds: 10, where: onWave, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, byWave(along([[-36, 5, 52], [-33, 9, 36], [-29, 16, 23]], t))), look: inWorld(p, byWave(along([[-16, 25, -4], [-16, 26, -4], [-14, 30, -3]], t))), fov: 62 }) },
  'wave-climb': { size: [1280, 720], at: 0.4875, weather: 'fair', seconds: 17, ready: upWave, each: climbsWave, begin: () => {}, wait: 16000 },
  // Low along a bank of the terraced fields (world/terraces.ts) in the morning, and from the top of them as the day ends.
  terraces: { size: [1280, 720], at: 0.05, weather: 'fair', seconds: 20, where: onFields, each: calm, wait: 14000,
    camera: (t, p) => ({ eye: inWorld(p, along([[556, 62.6, 34], [543, 61.4, 16], [528, 66, -8]], t)), look: inWorld(p, along([[520, 64, -40], [500, 66, -60], [470, 66, -80]], t)), fov: 66 }) },
  'terraces-dusk': { size: [1280, 720], at: 0.482, weather: 'fair', seconds: 20, where: onFields, each: calm, wait: 14000,
    camera: (t, p) => ({ eye: inWorld(p, along([[612, 76, 22], [600, 77, 10], [566, 69, 2]], t)), look: inWorld(p, along([[520, 60, 4], [490, 58, 0], [440, 66, -6]], t)), fov: 66 }) },
  // Up the trail from the village into the bamboo wood (world/bambooWoods.ts), past the owl of stone, in the morning and at evening.
  bamboo: { size: [1280, 720], at: 0.375, weather: 'fair', seconds: 20, where: onTrail, each: calm, wait: 9000,
    camera: (t, p) => ({ eye: inWorld(p, along([[3, 47.4, -112], [5, 46.6, -142], [11, 47.6, -172]], t)), look: inWorld(p, along([[6, 50, -150], [8, 49.4, -170], [-2, 53, -200]], t)), fov: 66 }) },
  'bamboo-evening': { size: [1280, 720], at: 0.722, weather: 'fair', seconds: 16, where: onTrail, each: calm, wait: 9000,
    camera: (t, p) => ({ eye: inWorld(p, along([[6.5, 46.4, -146], [8, 46.6, -158], [4, 49, -166]], t)), look: inWorld(p, along([[7, 49.5, -168], [3, 50, -178], [-6, 58, -190]], t)), fov: 66 }) },
  'isle-night': { size: [1280, 720], at: 0.665, weather: 'fair', seconds: 17, where: onIsle, each: calm, wait: 16000,
    camera: (t, p) => ({ eye: inWorld(p, along([[-20, 31.2, 838], [-14, 32, 852], [-10, 47, 862]], t)), look: inWorld(p, along([[-20, 44, 950], [-12, 48, 955], [-9, 62, 955]], t)), fov: 66 }) },
  // Low over the shallow pools before the warm springs, then up over the great ones as the hill throws.
  springs: { size: [1280, 720], at: 0.36, weather: 'fair', seconds: 15, where: bySpring, ready: springs, each: throwing, wait: 14000,
    camera: (t, p) => { const k = ease(t); return { eye: inPlace(p, [-6 + k * 9, 0.9 + k * k * 9, 2 - k * 12]), look: inPlace(p, [1 - k * 2, 3 + k * 5 + Math.max(0, t - 0.55) * 14, -34]), fov: 66 }; } },
  'springs-dusk': { size: [1280, 720], at: 0.485, weather: 'fair', seconds: 17, where: bySpring, ready: springs, each: throwingAtDusk, wait: 14000,
    camera: (t, p) => { const k = ease(t); return { eye: inPlace(p, [7 - k * 11, 1 + k * 2.2, 1 - k * 13]), look: inPlace(p, [-3 + k * 4, 3.4 + k * 2 + Math.max(0, t - 0.55) * 18, -34]), fov: 66 }; } },
  'fire-takes': { size: [1280, 720], at: 0.68, weather: 'fair', seconds: 13, ready: goneOut, each: takes, begin: () => {}, wait: 14000,
    camera: (t) => { const k = ease((t * 13 - 2.4) / 10), on = (a, b, c) => a.map((_, i) => (1 - k) * (1 - k) * a[i] + 2 * k * (1 - k) * b[i] + k * k * c[i]); return { eye: on([2.2, 2.3, 8.5], [2, 1.5, 34], [10, 30, 66]), look: on([0, 49.2, -4], [0, 50, -10], [-6, 47, -60]), fov: 62 }; } }, // (a look's height is the world's own, an eye's is over the Hearth's ground, which lies at about 47)
  'northern-lights': { size: [1280, 720], at: 0.7, weather: 'fair', seconds: 16, where: onSnow, each: calm, wait: 12000,
    camera: (t, p) => { const a = -0.95 + ease(t) * 0.8; return { eye: inPlace(p, [ease(t) * 3, 7 + ease(t) * 3, 0]), look: inPlace(p, [Math.sin(a) * 100, 14 + ease(Math.min(1, t * 1.6)) * 34, -Math.cos(a) * 100]), fov: 70 }; } },
  crown: { size: [1280, 720], at: 0.462, weather: 'fair', seconds: 21, ready: crown, each: crowning, begin: () => {}, wait: 12000,
    camera: (t) => ({ eye: [4 - ease(t) * 3, 2.5 + ease(t) * 0.7, -22], look: [-8, 61, -60], fov: 46 - ease(t) * 8 }) },
};
