// Two whole copies of the game's own modules, a host's browser and a friend's, joined by a link that is late and loses
// packets, each with its own missions, spawner and mobs. What a browser would load is loaded; nothing is drawn, and a mob
// stands where it was put.
import { vi } from 'vitest';

/** Where the test's world keeps its missions: the Hearth is at 0, 0. */
export const SITES = {
  bell: { id: 'bell', x: 200, z: 0, turn: 0, y: 60, floor: 36 },
  mirror: { id: 'mirror', x: 400, z: 0, turn: 0, y: 60, floor: 61 },
  tower: { id: 'tower', x: 0, z: 300, turn: 0, y: 60, floor: 61 },
  rift: { id: 'rift', x: -200, z: 0, turn: 0, y: 98, floor: 98 },
};

async function browser() {
  vi.resetModules();
  const [{ useGameStore }, { createPlay }, { ecs, mobsQuery }, { mobEntity, MOB_TYPES }, role, players, { GameMethods }, THREE, clock, { makeSpawnMob }, { retireMob }, missions, { missionRuns }, { hasPower }, { EVENTS, emit }, { startSiegeDirector }, { hazards }, { slideMob }, { registerSworn }, { registerOreheart }] = await Promise.all([
    import('../../src/store/useGameStore'), import('../../src/net/play.js'), import('../../src/ecs/world'), import('../../src/game/mobTypes.js'),
    import('../../src/net/role.js'), import('../../src/net/players.js'), import('../../src/GameMethods'), import('three'), import('../../src/game/worldClock.js'),
    import('../../src/systems/spawnMob.js'), import('../../src/game/retireMob.js'), import('../../src/missions/missions.js'), import('../../src/missions/live.js'), import('../../src/missions/powers.js'),
    import('../../src/game/eventBus.js'), import('../../src/night/siegeRun.js'), import('../../src/game/mobHazards.ts'), import('../../src/game/mobSlide.ts'), import('../../src/missions/secrets/knight.ts'), import('../../src/missions/caves/caves.ts'),
  ]);
  const store = useGameStore;
  const camera = { position: { x: 0, y: 40, z: 0 }, rotation: { x: 0, y: 0 }, matrixWorld: { elements: Array(16).fill(0) } };
  const b = { store, kinds: MOB_TYPES, role, players, ecs, mobsQuery, hazards, slideMob, GameMethods, camera, hasPower, now: clock.worldNow, leaderNow: clock.leaderNow, emit: (name, ...a) => emit(EVENTS[name], ...a), heard: [], startSiege: startSiegeDirector, tickWorldClock: clock.tickWorldClock, got: { xp: 0, coins: 0, items: [] }, said: [], struck: [] };
  const spawner = makeSpawnMob({
    getState: store.getState, add: (e) => ecs.add(e), liveCount: () => mobsQuery.entities.filter((e) => !e.remote).length, liveTypes: () => [],
    player: () => camera.position, now: clock.worldNow, idBase: () => players.me().id * 1e6,
  });
  store.setState({
    gameCamera: camera, gameStarted: true, spawnMob: spawner.spawnMob, addNotification: (key) => b.said.push(key), playSpatialSound: (name) => b.heard.push(name),
    grantXP: (n) => { b.got.xp += n; }, addCoins: (n) => { b.got.coins += n; }, addToInventory: (item) => { b.got.items.push(item); },
  });
  b.missions = missions.makeMissions({
    getState: store.getState, setState: store.setState, methods: GameMethods, deny() {}, sites: () => SITES, mobs: () => mobsQuery.entities, remove: retireMob, now: clock.worldNow,
  });
  b.missions.reset();
  GameMethods.mission = b.missions.door;
  registerSworn();
  registerOreheart();
  store.subscribe((s, was) => { if (s.missions !== was.missions) b.missions.changed(); });
  b.run = (id) => missionRuns()[id];
  // The two ends of a blow that the game's CombatSystem.jsx is: a mob run elsewhere is told, one run here loses health.
  GameMethods.damageMob = (id, d, type, source) => {
    const e = mobsQuery.entities.find((m) => m.id === id);
    if (!e || e.crusted) return;
    b.struck.push({ id, d, source, remote: !!e.remote });
    if (e.remote) { e.health = Math.max(1, e.health - d); role.net.hit?.(e, d, type, source); return; }
    e.health -= d;
    if (e.health <= 0) GameMethods.killMob(e, source);
  };
  GameMethods.killMob = (e, source) => {
    if (e.dyingUntil) return;
    e.health = 0;
    e.dyingUntil = clock.worldNow() + 1;
    if (!e.remote) role.net.killed?.(e, source);
    for (const id of ['bell', 'mirror', 'pup', 'tower']) b.run(id)?.killed?.(e);
    GameMethods.mission.secrets.killed(e);
    GameMethods.mission.caves.killed(e);
    emit(EVENTS.mobKill, e.type, [e.position.x, e.position.y, e.position.z], source, e);
    ecs.remove(e);
  };
  /** Stand the player here, at eye height. */
  b.stand = (x, y, z) => { Object.assign(camera.position, { x, y, z }); store.setState({ playerPosition: { x, y, z } }); };
  b.mob = (type, id, x, z, more = {}) => ecs.add(Object.assign(mobEntity(type, id, new THREE.Vector3(x, 30, z)), more));
  b.living = (mission) => mobsQuery.entities.filter((e) => e.mission === mission && e.health > 0 && !e.dyingUntil);
  b.start = (host, card) => (b.play = createPlay({ host, card, changed() {} }));
  return b;
}

/** `run(ms, each)` steps both games and the link between them, and calls `each` at every frame. */
export async function twoFriends({ late = 60 } = {}) {
  let clock = 1000, sent = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  const queue = [];
  const end = () => ({ rtt: 0, onMessage: null, onFast: null, onClose: null, close() {} });
  const ends = [end(), end()];
  ends.forEach((mine, i) => {
    const other = ends[1 - i];
    mine.send = (msg) => { const text = JSON.stringify(msg); queue.push({ at: clock + late, run: () => other.onMessage?.(JSON.parse(text)) }); };
    mine.sendFast = (buf) => { if ((sent += 1) % 5) queue.push({ at: clock + late + (sent % 3) * 15, run: () => other.onFast?.(buf.slice(0)) }); };
  });
  const host = await browser(), guest = await browser();
  let tickAt = 0;
  const run = (ms, each) => {
    for (const until = clock + ms; clock < until;) {
      clock += 16;
      for (let i = 0; i < queue.length;) if (queue[i].at <= clock) queue.splice(i, 1)[0].run(); else i += 1;
      for (const b of [host, guest]) { b.tickWorldClock(clock); b.play.tick(clock); }
      if (clock >= tickAt) { tickAt = clock + 250; for (const b of [host, guest]) b.missions.tick(); }
      each?.();
    }
  };
  let hello = null;
  host.start(true, { name: [1, 1], colour: 0 }).let(ends[0], { name: [2, 2], colour: 0 }, (w) => { hello = JSON.parse(JSON.stringify(w)); });
  guest.start(false, { name: [2, 2], colour: 0 }).enter(ends[1], hello);
  guest.play.here();
  run(400);
  return { host, guest, run, send: (msg) => ends[1].send(msg), stop() { host.play.stop(); guest.play.stop(); vi.restoreAllMocks(); } };
}
