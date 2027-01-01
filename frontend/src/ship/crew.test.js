// @vitest-environment jsdom
// Two whole copies of the game's own modules (two browsers) with one ship between them, over a link that is late, loses
// packets and shuffles them: whoever steers her, both see one ship, and whoever stands on her is carried.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let clock;
const FRAME = 1000 / 60;

async function browser() {
  vi.resetModules();
  const [{ useGameStore }, play, { shipDoor, look }, role, players, { GameMethods }, THREE, clockOf, { setPlayerPoint }, inputs, { gun, onBlast }, { seen }, { seaHere }, { encodeVessel }, { ecs }, { mobEntity }, { sea }, { surfaceBlockAt }] = await Promise.all([
    import('../store/useGameStore'), import('../net/play.ts'), import('./ship.ts'), import('../net/role.ts'), import('../net/players.ts'), import('../GameMethods'), import('three'),
    import('../game/worldClock.js'), import('../game/playerPoint.js'), import('../input/inputState.js'), import('./gun.ts'), import('./shots.ts'), import('../sea/seaHere.js'), import('../net/vesselSync.ts'), import('../ecs/world'), import('../game/mobTypes.js'), import('../world/seaFace.ts'), import('../world/climate.js'),
  ]);
  const camera = new THREE.PerspectiveCamera(75, 1.6, 0.1, 900);
  camera.rotation.order = 'YXZ';
  const at = { x: 0, y: 60, z: 0 };
  const body = { translation: () => ({ ...at }), setTranslation: (p) => Object.assign(at, { x: p.x, y: p.y, z: p.z }) };
  const physics = { propagateModifiedBodyPositionsToColliders() {} };
  useGameStore.setState({ gameCamera: camera, gameStarted: true, inputActive: true, playerRigidBodyRef: { current: body }, worldLoadedAt: 1, isAlive: true });
  GameMethods.ship = shipDoor;
  inputs.setActive(true);
  const land = (x, z) => surfaceBlockAt(x, z).groundY;
  const b = { ecs, mobEntity, sea, physics, land, store: useGameStore, ship: shipDoor, look, role, players, GameMethods, camera, body, at, gun, seen, onBlast, THREE, encodeVessel, keys: {}, walk: null, off: null, isle: (id) => seaHere().islands.find((i) => i.id === id).land };
  b.start = (host, card) => { b.play = play.createPlay({ host, card, changed: () => {} }); return b.play; };
  b.stand = (x, y, z) => { Object.assign(at, { x, y, z }); setPlayerPoint(at); };
  /** One frame as the game takes it: the session, the ship, the walk, the view. */
  b.frame = (now, dt) => {
    clockOf.tickWorldClock(now);
    for (const k of ['moveF', 'moveB', 'moveL', 'moveR', 'jump', 'dodge', 'kite']) inputs.setIntent(k, !!b.keys[k]);
    b.play?.tick(now);
    shipDoor.begin({ camera, dt, world: physics, body, ready: true });
    if (b.walk && shipDoor.footing()) b.off = shipDoor.move({ x: b.walk.x * dt, y: -0.01, z: b.walk.z * dt }, physics, body) ?? b.off;
    setPlayerPoint(at);
    shipDoor.film(camera, dt);
  };
  return b;
}

function wire({ late = 55, lose = 0.12 } = {}) {
  const queue = [];
  let n = 0;
  const end = () => ({ rtt: late * 2, toldAt: -Infinity, onMessage: null, onFast: null, onClose: null, closed: false });
  const a = end(), b = end();
  const net = { a, b, dead: false, deliver() { for (let i = 0; i < queue.length;) { if (queue[i].at <= clock) queue.splice(i, 1)[0].run(); else i += 1; } } };
  for (const [me, you] of [[a, b], [b, a]]) {
    me.send = (msg) => { if (!me.closed && !net.dead) queue.push({ at: clock + late, run: () => you.onMessage?.(JSON.parse(JSON.stringify(msg))) }); };
    me.sendFast = (buf) => { n += 1; if (net.dead || n % Math.round(1 / lose) === 0) return; queue.push({ at: clock + late + (n % 3) * 14, run: () => you.onFast?.(buf.slice(0)) }); };
    me.close = () => { for (const e of [a, b]) if (!e.closed) { e.closed = true; e.onClose?.(); } };
  }
  return net;
}

describe('one ship, two browsers', () => {
  let host, guest, net;
  let frame = FRAME;
  const step = (each) => { clock += frame; net.deliver(); for (const b of [host, guest]) b.frame(clock, frame / 1000); each?.(); };
  const run = (secs, each) => { for (const until = clock + secs * 1000; clock < until;) step(each); };
  const apart = () => { const a = host.ship.hull(), b = guest.ship.hull(); return Math.hypot(a.x - b.x, a.z - b.z); };
  /** Beside her, near enough to climb aboard. */
  const beside = (b) => { const h = b.ship.hull(); b.stand(h.x - 5 * Math.cos(h.yaw), h.y + 3, h.z + 5 * Math.sin(h.yaw)); };
  /** Put her on open water, well off every shore. */
  const outToSea = () => { const h = host.ship.hull(); host.ship.moor({ x: h.x - 60, z: h.z - 170, yaw: 0 }); };

  beforeEach(async () => {
    clock = 1000;
    frame = FRAME;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    host = await browser();
    guest = await browser();
    net = wire();
    let hello = null;
    host.start(true, { name: [1, 1], colour: 0 }).let(net.a, { name: [2, 2], colour: 1 }, (w) => { hello = w; });
    guest.start(false, { name: [2, 2], colour: 1 }).enter(net.b, JSON.parse(JSON.stringify(hello)));
    guest.play.here();
    run(0.5);
    outToSea();
    run(0.6);
  });
  afterEach(() => { host.play.stop(); guest.play.stop(); vi.restoreAllMocks(); });

  it('put somewhere else she is there on both screens at once', () => {
    expect(apart()).toBeLessThan(0.5);
  });

  it('lying still on the waves she is told of now and then, not at every one of them', () => {
    let words = 0, waves = 0, was = host.ship.hull().y;
    const say = net.a.sendFast, swell = () => { for (const b of [host, guest]) b.sea.time = clock / 1000; waves += Math.abs(host.ship.hull().y - was); was = host.ship.hull().y; };
    run(6, swell);
    net.a.sendFast = (buf) => { if (new DataView(buf).getUint8(0) === 0xc8) words += 1; say(buf); };
    waves = 0;
    run(20, swell);
    expect(waves, 'SETUP: metres that the sea has lifted and let down').toBeGreaterThan(1);
    expect(words, 'in twenty seconds').toBeLessThan(6);
    expect(apart()).toBeLessThan(0.3);
  });

  it('the leader sails with a friend aboard: they stand where they stood on her, and may walk about and step off with her way', () => {
    beside(host); run(0.1);
    expect(host.ship.use()).toBe(true);
    run(0.3);
    beside(guest); run(0.3);
    expect(guest.store.getState().shipState, 'the wheel is the host\'s').toBe('join');
    expect(guest.ship.use()).toBe(true);
    run(0.4);
    expect(guest.ship.aboard()).toBe(true);
    expect(guest.ship.steering()).toBe(false);
    const stood = { ...guest.ship.deckPlace() };
    host.keys = { moveF: true };
    run(3);
    host.keys = { moveF: true, moveL: true };
    let worst = 0, last = guest.ship.hull().z, lastX = guest.ship.hull().x, friend = 0;
    run(3, () => {
      const h = guest.ship.hull(), v = Math.hypot(h.x - lastX, h.z - last) * 60;
      worst = Math.max(worst, Math.abs(v - 19)); last = h.z; lastX = h.x;
      const f = host.play.friends[0];
      friend = Math.max(friend, Math.hypot(f.deck.x - stood.x, f.deck.z - stood.z));
    });
    expect(guest.ship.headway()).toBeGreaterThan(14);
    expect(worst, 'she goes evenly under a friend\'s feet, m/s').toBeLessThan(5);
    expect(friend, 'and they stand still on her as the leader sees them').toBeLessThan(0.02);
    expect(apart()).toBeLessThan(5);
    const place = guest.ship.deckPlace();
    expect(Math.hypot(place.x - stood.x, place.z - stood.z)).toBeLessThan(1e-6);
    // Over the side at the gangway, with her speed.
    const s = guest.ship.hull().yaw;
    guest.walk = { x: -Math.sin(s) * 4, z: -Math.cos(s) * 4 };
    run(0.8);
    const walked = guest.ship.deckPlace();
    expect(walked.z).toBeLessThan(stood.z - 1);
  });

  it('the one at the wheel is told of a friend who goes into the sea, once, and not of one who steps onto the dock', () => {
    const told = [];
    host.store.setState({ addNotification: (key, _kind, more) => { if (key !== 'ship.aboard') told.push([key, more?.vars?.name]); } });
    beside(host); beside(guest); run(0.4);
    host.ship.use(); run(0.4);
    const h = host.ship.hull(), aside = (m, y) => guest.stand(h.x + m * Math.cos(h.yaw), y, h.z - m * Math.sin(h.yaw));
    const aboard = () => { beside(guest); run(0.3); guest.ship.use(); run(0.6); expect(guest.ship.aboard()).toBe(true); };
    aboard();
    aside(9, h.y + 6); run(7); // on something that stands high beside her, for longer than a fall takes
    aside(9, h.y - 0.5); run(1);
    expect(told).toEqual([]);
    aboard();
    aside(9, h.y - 0.5); run(3);
    expect(told).toEqual([['ship.overboard', expect.stringMatching(/\w/)]]);
  });

  it('on machines that draw a frame or two a second the friend is still aboard at the end of it', () => {
    beside(host); beside(guest); run(0.4);
    host.ship.use(); run(0.4);
    guest.ship.use(); run(0.4);
    net.a.rtt = net.b.rtt = 2600;
    host.keys = { moveF: true };
    for (let i = 0; i < 1200; i++) {
      clock += FRAME;
      net.deliver();
      if (i % 40 === 0) host.frame(clock, 0.1);
      if (i % 75 === 0) guest.frame(clock, 0.1);
    }
    expect(Math.hypot(host.ship.hull().vx, host.ship.hull().vz)).toBeGreaterThan(8);
    expect(guest.ship.aboard()).toBe(true);
    expect(apart()).toBeLessThan(30);
  });

  it('a friend takes the wheel and feels it at once; the leader and she agree, and she is the leader\'s again when they let go', () => {
    beside(guest); run(0.3);
    expect(guest.store.getState().shipState).toBe('board');
    guest.ship.use();
    expect(guest.ship.steering()).toBe(true);
    guest.keys = { moveF: true };
    const from = guest.ship.hull().z;
    run(0.3);
    expect(guest.ship.headway(), 'no wait for the leader').toBeGreaterThan(1.2);
    expect(host.store.getState().helm).toBe(1);
    beside(host); run(0.2);
    expect(host.store.getState().shipState).toBe('join');
    run(4);
    expect(guest.ship.hull().z).toBeLessThan(from - 40);
    expect(apart(), 'the leader sees her a moment behind').toBeLessThan(7);
    expect(host.store.getState().ship.z, 'and keeps where she is').toBeLessThan(from - 10);
    guest.keys = { moveF: true, jump: true };
    let top = 0;
    run(1.2, () => { top = Math.max(top, host.ship.hull().y); });
    expect(top, 'her leap is seen').toBeGreaterThan(29);
    guest.keys = {};
    guest.ship.use();
    expect(guest.ship.steering()).toBe(false);
    let jump = 0, was = { ...guest.ship.hull() };
    run(7, () => { const h = guest.ship.hull(); jump = Math.max(jump, Math.hypot(h.x - was.x, h.z - was.z)); was = { ...h }; });
    expect(jump, 'handed back with no lurch').toBeLessThan(0.55);
    expect(host.store.getState().helm).toBe(-1);
    expect(apart()).toBeLessThan(0.3);
  });

  describe('with the leader\'s page out of sight', () => {
    /** It draws no frame, and its session's timer runs once a second, or by the heartbeat twenty times. */
    const away = (secs, each, beat = 1000) => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      host.play.away(true); // the session tells the others so
      let next = clock + beat;
      for (const until = clock + secs * 1000; clock < until;) {
        clock += FRAME;
        net.deliver();
        guest.frame(clock, FRAME / 1000);
        if (clock >= next) { next += beat; host.play.tick(clock); }
        each?.();
      }
    };

    it('a friend sails her off, lets go, and she lies where they left her, for the save too', () => {
      beside(guest); run(0.3);
      guest.ship.use();
      guest.keys = { moveF: true };
      const from = { ...host.ship.hull() };
      away(12);
      guest.keys = {};
      expect(guest.ship.headway(), 'SETUP: at full sail').toBeGreaterThan(17);
      guest.ship.use();
      expect(guest.ship.steering()).toBe(false);
      let jump = 0, was = { ...guest.ship.hull() };
      const even = () => { const h = guest.ship.hull(); jump = Math.max(jump, Math.hypot(h.x - was.x, h.z - was.z)); was = { ...h }; };
      away(9, even);
      expect(host.store.getState().helm, 'she is the leader\'s again').toBe(-1);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      host.play.away(false);
      run(3, even);
      expect(jump, 'she runs on and comes to rest, with no lurch').toBeLessThan(0.6);
      expect(Math.hypot(was.x - from.x, was.z - from.z)).toBeGreaterThan(150);
      expect(guest.ship.aboard()).toBe(true);
      const kept = host.store.getState().ship;
      expect(Math.hypot(kept.x - was.x, kept.z - was.z), 'and is kept where she lies').toBeLessThan(1);
    });

    it('a friend who lets her go in the air has her hang there', () => {
      guest.store.setState({ travelGear: { skysail: true } });
      beside(guest); run(0.3);
      guest.ship.use();
      away(1);
      guest.keys = { moveF: true, jump: true, kite: true }; away(5);
      guest.keys = {}; away(4);
      const up = guest.ship.hull().y;
      expect(up, 'SETUP: she flies').toBeGreaterThan(55);
      guest.ship.use();
      let low = Infinity;
      away(12, () => { low = Math.min(low, guest.ship.hull().y); });
      expect(host.store.getState().helm, 'SETUP: she is the leader\'s again').toBe(-1);
      expect(low).toBeGreaterThan(up - 3);
    });

    it('where she lies is told once a second while she sails, and no more once she lies still', () => {
      beside(guest); run(0.3);
      guest.ship.use();
      let told = 0;
      host.store.subscribe((s, was) => { if (s.ship !== was.ship) told += 1; });
      guest.keys = { moveF: true };
      away(4, null, 50);
      expect(told, 'sailing').toBeGreaterThanOrEqual(3);
      expect(told, 'sailing').toBeLessThanOrEqual(5);
      guest.keys = { moveB: true };
      away(4, null, 50);
      guest.keys = {};
      away(5, null, 50);
      told = 0;
      away(4, null, 50);
      expect(guest.ship.steering(), 'SETUP: they still have the wheel').toBe(true);
      expect(told, 'lying still').toBe(0);
    });

    it('a friend\'s shot comes down', () => {
      let landed = 0;
      host.onBlast(() => { landed++; });
      beside(guest); run(0.3);
      guest.ship.use(); run(0.4);
      away(1);
      for (let i = 0; i < 6; i++) { guest.ship.verb(); away(2); }
      away(3);
      expect(landed).toBe(6);
    });
  });

  it('one helmsman at a time, first come', () => {
    beside(host); beside(guest); run(0.4);
    host.ship.use();
    guest.ship.use();
    expect(guest.ship.steering(), 'a friend who had not heard yet has it for a blink').toBe(true);
    run(0.6);
    expect([host.ship.steering(), guest.ship.steering()]).toEqual([true, false]);
    expect(guest.ship.aboard(), 'and stays aboard').toBe(true);
    host.ship.use();
    run(0.5);
    expect(guest.store.getState().helm).toBe(-1);
  });

  it.each([
    ['falls', () => { guest.store.setState({ isAlive: false }); }],
    ['goes home', () => { guest.play.stop('left'); net.a.close(); }],
    ['is cut off', () => { net.dead = true; guest.play.away(true); }],
  ])('a helmsman who %s leaves her free, and she comes to rest', (_, leave) => {
    beside(guest); run(0.3);
    guest.ship.use();
    guest.keys = { moveF: true };
    run(3);
    expect(host.store.getState().helm).toBe(1);
    leave();
    run(8);
    expect(host.store.getState().helm).toBe(-1);
    expect(Math.abs(host.ship.headway())).toBeLessThan(0.5);
    beside(host); run(0.3);
    host.ship.use();
    expect(host.ship.steering()).toBe(true);
  });

  it('a friend may hold the wheel of a ship at rest as long as they like, on a line that loses packets', () => {
    beside(guest); run(0.3);
    guest.ship.use();
    for (let i = 0; i < 90; i++) { run(1); if (!guest.ship.steering()) break; }
    expect([host.store.getState().helm, guest.ship.steering()]).toEqual([1, true]);
  });

  it('a leader whose page stops for six seconds has not taken the wheel from them', () => {
    beside(guest); run(0.3);
    guest.ship.use();
    guest.keys = { moveF: true };
    run(1);
    for (let i = 0; i < 360; i++) { clock += FRAME; net.deliver(); guest.frame(clock, FRAME / 1000); }
    run(1);
    expect([host.store.getState().helm, guest.ship.steering()]).toEqual([1, true]);
    expect(apart()).toBeLessThan(7);
  });

  it('a friend\'s shot is seen by both and breaks what it hits once, for the world', () => {
    const blasts = { host: 0, guest: 0 };
    host.onBlast(() => { blasts.host++; });
    guest.onBlast(() => { blasts.guest++; });
    beside(guest); run(0.3);
    guest.ship.use();
    run(0.6);
    expect(guest.ship.verb()).toBe(true);
    let flew = 0;
    run(0.5, () => { if (host.gun.balls.some((b) => b.on)) flew++; });
    expect(flew).toBeGreaterThan(5);
    run(4);
    expect(blasts).toEqual({ host: 1, guest: 0 });
    // The leader's own: true for them, seen by the friend.
    guest.ship.use(); run(0.4);
    beside(host); run(0.2);
    host.ship.use(); run(0.3);
    host.ship.verb();
    let seen = 0;
    run(0.6, () => { if (guest.seen.some((b) => b.on)) seen++; });
    expect(seen).toBeGreaterThan(5);
    run(4);
    expect(blasts).toEqual({ host: 2, guest: 0 });
  });

  it.each([['the friend', 'guest', 'host', 60], ['the host', 'host', 'guest', 60], ['the friend', 'guest', 'host', 25]])('%s fires the gun while the other steers: both see it, it breaks things once, and each knows that the other is there (%s, %s, %i frames a second)', (_who, hand, wheel, fps) => {
    frame = 1000 / fps;
    const both = { host, guest }, gunner = both[hand], steers = both[wheel], blasts = { host: 0, guest: 0 }, told = { host: [], guest: [] };
    for (const [name, b] of Object.entries(both)) {
      b.onBlast(() => { blasts[name]++; });
      b.store.setState({ addNotification: (key) => told[name].push(key) });
    }
    beside(steers); run(0.3);
    steers.ship.use(); run(0.5);
    const at = gunner.ship.onShip({ x: 0, y: 3.6, z: -5.6 }, new gunner.THREE.Vector3());
    gunner.stand(at.x, at.y + 1.2, at.z); run(0.02);
    for (let y = 1.2; y > -1 && !gunner.ship.aboard(); y -= 0.1) { gunner.stand(at.x, at.y + y, at.z); run(0.02); }
    expect(gunner.ship.aboard(), 'SETUP: on the foredeck').toBe(true);
    run(0.4);
    expect(told.host).toContain('ship.aboard');
    expect(told.guest).toContain('ship.aboard');
    expect(gunner.store.getState().shipState).toBe('man');
    expect(gunner.ship.use()).toBe(true);
    steers.keys = { moveF: true };
    run(7);
    expect(Math.hypot(steers.ship.hull().vx, steers.ship.hull().vz), 'SETUP: under full sail').toBeGreaterThan(12);
    expect([gunner.store.getState().shipState, steers.store.getState().shipState]).toEqual(['gun', 'wheel']);
    expect(told[wheel]).toContain('ship.gunner');
    expect(steers.ship.verb(), 'the click is still hers').toBe(true);
    run(0.3);
    expect(steers.gun.balls.some((b) => b.on), 'but the gun is the gunner\'s').toBe(false);
    gunner.camera.rotation.set(-0.02, gunner.ship.hull().yaw + 0.6, 0); run(0.5);
    expect(Math.abs(steers.gun.yaw - gunner.gun.yaw), 'it turns on both pages').toBeLessThan(0.1);
    expect(gunner.ship.verb()).toBe(true);
    let flew = 0;
    run(0.8, () => { if ([...steers.seen, ...steers.gun.balls].some((b) => b.on)) flew++; });
    expect(flew).toBeGreaterThan(5);
    run(4);
    expect(blasts).toEqual({ host: 1, guest: 0 });
    gunner.keys = { moveB: true }; run(0.2);
    expect(gunner.ship.steering()).toBe(false);
    expect(gunner.ship.aboard()).toBe(true);
  });

  it('two who take the gun in one moment are told whose it is, and one has it', () => {
    const told = { host: [], guest: [] };
    for (const [name, b] of Object.entries({ host, guest })) {
      b.store.setState({ addNotification: (key) => told[name].push(key) });
      for (let y = 2; y > -1 && !b.ship.aboard(); y -= 0.1) { const at = b.ship.onShip({ x: 0, y: 3.6, z: -5.1 }, new b.THREE.Vector3()); b.stand(at.x, at.y + y, at.z); run(0.02); }
    }
    run(0.3);
    expect([host.ship.use(), guest.ship.use()]).toEqual([true, true]);
    run(1);
    expect([host.store.getState().shipState, guest.store.getState().shipState === 'gun']).toEqual(['gun', false]);
    expect([told.host.includes('ship.gunner.has'), told.guest.includes('ship.gunner.has')]).toEqual([false, true]);
  });

  it('whoever goes to a friend under full sail stands on her deck once they are there, however long the way took', () => {
    beside(host); run(0.3);
    host.ship.use(); host.keys = { moveF: true }; run(6);
    const to = guest.ship.joins();
    guest.store.setState({ resumeSpawn: to });
    guest.stand(to.x, to.y, to.z); run(3);
    expect(Math.hypot(to.x - host.ship.hull().x, to.z - host.ship.hull().z), 'SETUP: she has sailed on').toBeGreaterThan(20);
    guest.store.setState({ resumeSpawn: null }); run(0.3);
    expect(guest.ship.aboard()).toBe(true);
  });

  it('a helmsman who fires as they go does not stop her under a friend\'s feet', () => {
    beside(host); beside(guest); run(0.4);
    guest.ship.use();
    guest.keys = { moveF: true };
    run(4);
    let last = { ...host.ship.hull() }, slowest = Infinity, fastest = 0, frames = 0;
    run(5, () => {
      // Now to one side and now to the other: two shots come down far apart.
      if (frames++ % 60 === 0) { guest.camera.rotation.y = guest.ship.hull().yaw + (frames % 120 === 1 ? 0.9 : -0.9); guest.ship.verb(); }
      const h = host.ship.hull(), v = Math.hypot(h.x - last.x, h.z - last.z) * 60;
      slowest = Math.min(slowest, v); fastest = Math.max(fastest, v); last = { ...h };
    });
    expect(guest.ship.headway(), 'SETUP: at full sail').toBeGreaterThan(17);
    expect(slowest).toBeGreaterThan(10);
    expect(fastest).toBeLessThan(35);
  });

  it('a friend\'s gun hurts the monsters of a far shore though the host is at home, and once where the host sees them', () => {
    beside(guest); run(0.3);
    guest.ship.use();
    const struck = { host: 0, guest: 0 };
    for (const [name, b] of [['host', host], ['guest', guest]]) b.GameMethods.damageMob = () => { struck[name]++; };
    const shoot = () => {
      guest.camera.rotation.set(-0.1, 0, 0);
      run(0.3);
      const m = guest.gun.mark, z = guest.ecs.entities.find((e) => e.type === 'zombie').position;
      expect(Math.hypot(m.x - z.x, m.z - z.z), 'SETUP: the gun is laid on it').toBeLessThan(1);
      guest.ship.verb();
      run(3);
    };
    host.stand(guest.at.x + 600, 60, guest.at.z); run(0.5);
    // One of the friend's own, off her bow.
    const h = guest.ship.hull();
    guest.ecs.add(guest.mobEntity('zombie', 1000001, new guest.THREE.Vector3(h.x, 29, h.z - 60)));
    shoot();
    expect(struck).toEqual({ host: 0, guest: 1 });
    beside(host); run(1);
    expect(host.ecs.entities.filter((e) => e.remote && e.id === 1000001), 'SETUP: the host sees it now').toHaveLength(1);
    shoot();
    expect(struck, 'here the host\'s ball tells the friend\'s page').toEqual({ host: 1, guest: 1 });
  });

  it('a friend\'s shot is one blow to the giant, and it stops the ball on both pages', () => {
    beside(host); beside(guest); run(0.4);
    guest.ship.use();
    const far = guest.ship.hull().z - 40, felt = { host: 0, guest: 0 }, stops = { host: 0, guest: 0 };
    for (const [name, b] of [['host', host], ['guest', guest]]) b.GameMethods.mission = { deck: () => null, struckBySpell: (p, weight) => { if (p.z > far) return false; felt[name] += weight; stops[name]++; return true; } };
    guest.camera.rotation.set(-0.1, 0, 0);
    run(0.3);
    guest.ship.verb();
    run(3);
    for (const b of [host, guest]) delete b.GameMethods.mission;
    expect(stops).toEqual({ host: 1, guest: 1 });
    expect(felt.host + felt.guest).toBeCloseTo(0.99);
  });

  it('only whoever has the wheel may say where she is, and nonsense says nothing', () => {
    const was = { ...host.ship.hull() }, words = guest.encodeVessel('sloop', 0, 1e9, Array.from({ length: 17 }, () => 500));
    for (const buf of [words, words.slice(0, 40), guest.encodeVessel('sloop', 1, 1e9, [NaN]), guest.encodeVessel('raft', 1, 1e9, [1])]) { net.b.sendFast(buf); net.b.sendFast(buf); }
    guest.role.act('ship.fire', { at: [was.x, 30, was.z], v: [0, 1, 0], left: 1 });
    run(1);
    expect(Math.hypot(host.ship.hull().x - was.x, host.ship.hull().z - was.z)).toBeLessThan(0.1);
    expect(host.gun.balls.some((b) => b.on)).toBe(false);
  });

  it('nor can whoever has the wheel say she is at the end of the world, and carry the host there', () => {
    beside(host); beside(guest); run(0.4);
    host.ship.use(); run(0.4);
    host.ship.use(); run(0.4);
    guest.ship.use(); run(0.4);
    expect(host.ship.aboard() && guest.ship.steering(), 'SETUP').toBe(true);
    const was = { ...host.at };
    run(2, () => net.b.sendFast(guest.encodeVessel('sloop', 1, clock + 1, Array.from({ length: 17 }, (_, i) => (i < 2 ? 900000 : 0)))));
    expect(Math.hypot(host.at.x - was.x, host.at.z - was.z)).toBeLessThan(60);
    expect(host.ship.aboard()).toBe(true);
  });

  // What a friend's page says in place of her true numbers: 0 is where she is, 3 how fast she goes, 14 how often she has leapt.
  it.each([['how fast she goes', { 3: () => 400_000 }], ['how far she has come', { 0: (x, n) => x + n * 18 }], ['how often she has leapt', { 14: (_, n) => n }]])('nor carry the host off by %s', (_, lies) => {
    beside(host); beside(guest); run(0.4);
    host.ship.use(); run(0.4);
    host.ship.use(); run(0.4);
    guest.ship.use(); run(0.4);
    expect(host.ship.aboard() && guest.ship.steering(), 'SETUP').toBe(true);
    const was = { ...host.at }, say = net.b.sendFast;
    let n = 0, high = 0;
    net.b.sendFast = (buf) => {
      const v = new DataView(buf);
      if (v.getUint8(0) === 0xc8) { n += 1; for (const [i, lie] of Object.entries(lies)) v.setFloat32(13 + i * 4, lie(v.getFloat32(13 + i * 4), n)); }
      say(buf);
    };
    guest.keys = { moveF: true };
    run(2, () => { high = Math.max(high, host.at.y - was.y); });
    guest.ship.use();
    run(3);
    expect(n, 'SETUP: her place was told').toBeGreaterThan(20);
    expect(Math.hypot(host.at.x - was.x, host.at.z - was.z), 'metres in five seconds').toBeLessThan(220);
    expect(high).toBeLessThan(12);
  });

  it('called from a far beach she comes to swimming water beside it, for the leader and a friend', () => {
    for (const b of [guest, host]) {
      const isle = b === guest ? 'skull' : 'wreck';
      const { shore } = b.isle(isle);
      b.stand(shore.x, shore.y + 1, shore.z);
      run(1.2); // a landing is looked for once they stand still
      expect(b.store.getState().shipState).toBe('call');
      expect(b.ship.use()).toBe(true);
      run(2);
      const h = b.ship.hull();
      expect(Math.hypot(h.x - shore.x, h.z - shore.z), isle).toBeLessThan(45);
      expect(b.store.getState().shipState).not.toBe('call');
      run(5);
      expect(apart()).toBeLessThan(0.3);
    }
  });

  it('a friend who has the sail flies her with the leader aboard, she is saved up there, and comes down where she is let go', () => {
    guest.store.setState({ travelGear: { skysail: true } });
    beside(host); beside(guest); run(0.4);
    host.ship.use(); run(0.4); host.ship.use(); run(0.4);
    guest.ship.use(); run(0.4);
    expect(host.ship.aboard() && guest.ship.steering(), 'SETUP').toBe(true);
    guest.keys = { moveF: true, jump: true, kite: true };
    let far = 0, off = 0;
    run(5, () => { const a = host.ship.hull(), b = guest.ship.hull(); far = Math.max(far, Math.abs(a.y - b.y)); off = Math.max(off, Math.abs(host.at.y - a.y - 2)); });
    const up = guest.ship.hull().y;
    expect(up, 'she flies').toBeGreaterThan(55);
    expect([host.ship.hull().sky, host.ship.aboard()]).toEqual([1, true]);
    expect(far, 'both see her as high').toBeLessThan(6);
    expect(off, 'and the leader stands on her deck').toBeLessThan(6);
    guest.keys = {}; run(2);
    expect(Math.abs(guest.ship.hull().y - up), 'she hangs where she is').toBeLessThan(6);
    expect(Math.abs(host.ship.hull().y - guest.ship.hull().y)).toBeLessThan(0.3);
    const kept = host.store.getState().ship;
    expect(kept.up[1]).toBeCloseTo(host.ship.hull().y, 0);
    expect(Math.hypot(kept.up[0] - kept.x, kept.up[2] - kept.z), 'her place on the water is kept too, for a page that knows of no other').toBeGreaterThan(20);
    guest.keys = { moveB: true }; run(9);
    expect([guest.ship.hull().sky, host.ship.hull().sky]).toEqual([0, 0]);
    guest.keys = {}; guest.ship.use(); run(3);
    expect(host.store.getState().ship.up).toBe(undefined);
    expect(apart()).toBeLessThan(0.3);
  });

  it('with no sail of their own a friend only leaps her', () => {
    beside(guest); run(0.3); guest.ship.use(); guest.keys = { moveF: true, jump: true, kite: true };
    run(4);
    expect([guest.ship.hull().sky, host.ship.hull().sky]).toEqual([0, 0]);
  });

  it('called by a friend who stands among houses the host is far from, she waits over the roofs and in their reach, and comes down onto one once the host is by', () => {
    const at = { x: 40, z: 30 }, roofs = 8;
    // What is solid on a page is what is round its own player.
    for (const b of [host, guest]) b.physics.castRay = ({ origin: o, dir }, far) => {
      const down = o.y - b.land(o.x, o.z) - roofs;
      return dir.y < 0 && Math.hypot(o.x - b.at.x, o.z - b.at.z) < 48 && down >= 0 && down <= far ? { timeOfImpact: down } : null;
    };
    guest.store.setState({ travelGear: { skysail: true } });
    const ground = guest.land(at.x, at.z), h = host.ship.hull();
    host.stand(at.x - 300, 60, at.z); guest.stand(at.x, ground + 1, at.z);
    run(4);
    expect(guest.store.getState().shipState).toBe('sky');
    expect(guest.ship.hail()).toBe(true);
    let low = Infinity;
    const over = () => { low = Math.min(low, h.y - Math.max(...[-8, 0, 8].map((d) => host.land(h.x + Math.sin(h.yaw) * d, h.z + Math.cos(h.yaw) * d)))); };
    run(20, over);
    expect(low, 'metres over the land').toBeGreaterThan(roofs);
    let off = 0; run(8, () => { off = Math.max(off, Math.abs(guest.ship.hull().y - h.y)); });
    expect(off, 'the friend, whose page knows the roofs, sees her hang where she hangs').toBeLessThan(0.3);
    expect(guest.store.getState().shipState, 'SETUP: they look elsewhere').toBe('aloft');
    guest.camera.lookAt(h.x, h.y + 3, h.z); run(0.1);
    expect(guest.store.getState().shipState, 'in their reach').toBe('board');
    host.stand(at.x - 20, ground + 1, at.z);
    low = Infinity; run(12, over);
    expect(low).toBeGreaterThan(roofs); expect(low).toBeLessThan(roofs + 5);
    expect(guest.ship.use() && guest.ship.aboard()).toBe(true);
  });

  it('called from a hill far from any water she comes through the air to whoever has the sail', () => {
    for (const b of [guest, host]) {
      b.store.setState({ travelGear: { skysail: true } });
      const x = b === guest ? 40 : -60, z = 30;
      b.stand(x, 62, z);
      run(4);
      expect(b.store.getState().shipState).toBe('sky');
      expect(b.ship.hail()).toBe(true);
      run(8);
      const h = b.ship.hull();
      expect([h.sky, Math.hypot(h.x - x, h.z - z) < 24, Math.abs(h.y - 62) < 30]).toEqual([1, true, true]);
      expect(apart()).toBeLessThan(0.3);
    }
  });
});
