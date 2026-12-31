// The statues' secrets as play goes through them. The owl: asleep by day, a mouse that runs each time a player comes near by night, a chest
// that comes up where it went to ground, and a prize given once.
// The king: three riddles, each answered by the spell it is made of.
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { seedClimate, surfaceBlockAt } from '../../world/climate.ts';
import { FIRST_WORLD_SEED } from '../../world/worldSeed.ts';
import { GameMethods } from '../../GameMethods.ts';
import { newBook, owe } from '../../powers/book.ts';
import { HOME, mouseAt, hidesOf } from './owl.ts';
import { FACE, FLY } from './king.ts';
import { OPEN, fromStatue } from './kind.ts';
import { AIR, DREAMS, airAt, dreamAt } from './sleeper.ts';
import { travelPose } from '../../travel/travel.ts';
import { glideVelocity, openGlide, stepGlide } from '../../travel/glide.ts';
import { DUEL, registerSworn } from './knight.ts';
import { makeSecrets } from './secrets.ts';
import { NOSE } from './skull.ts';
import { statuesNear, type Statue } from './statues.ts';
import { FALLEN_KING } from '../bell/site.ts';
import { toWorld } from '../sites.ts';
import { sitesHere } from '../ward.ts';
import type { BuiltSite } from '../types.ts';
import { useGameStore } from '../../store/useGameStore.tsx';

vi.mock('../../game/worldClock.ts', async (load) => ({ ...await load<object>(), worldNow: () => clock }));
const net = vi.hoisted(() => ({ leads: true, at: { id: 0, x: 0, y: 0, z: 0 } }));
vi.mock('../../net/role.ts', () => {
  const does: Record<string, (args: unknown, by: unknown) => void> = {};
  return { leadsWorld: () => net.leads, inSession: () => false, leaderAhead: () => 0, onAct: (name: string, fn: () => void) => { does[name] = fn; }, act: (name: string, args: unknown) => { does[name](args, net.at); return true; } };
});
vi.mock('../../net/players.ts', async (load) => ({ ...await load<object>(), me: () => net.at, players: () => [net.at], anyPlayerWithin: (x: number, z: number, r: number) => Math.hypot(net.at.x - x, net.at.z - z) <= r }));
/** How often the land has been looked over for a mile about: some ms each, longer than a frame has to spare on a phone. */
const far = vi.hoisted(() => ({ looks: 0 }));
vi.mock('./statues.ts', async (load) => {
  const real = await load<typeof import('./statues.ts')>();
  return { ...real, statuesNear: (...a: Parameters<typeof real.statuesNear>) => { if (a[1] > 1000) far.looks++; return real.statuesNear(...a); } };
});

const owls = () => statuesNear({ x: 0, z: 0 }, 1500, ['owl']);
let mobs: any[] = [];
let state: any, clock: number, said: string[], secrets: ReturnType<typeof makeSecrets>;
beforeAll(() => { seedClimate(12345); });
beforeEach(() => {
  clock = 5000; said = []; net.leads = true;
  state = { missions: {}, isDay: true, gameTime: 100, level: 1, runeBook: newBook(), coins: 0, addNotification: (k: string) => { if (k !== 'secret.deeps.seen') said.push(k); }, // a ship's lamp out at sea may be in sight of any of them
    addCoins: (n: number) => { state.coins += n; }, grantXP: () => {} };
  secrets = makeSecrets({ getState: () => state, setState: (p) => { const was = state.missions; Object.assign(state, p); if (state.missions !== was) secrets.changed(); }, now: () => clock, mobs: () => mobs, remove: (e) => { mobs = mobs.filter((m) => m !== e); } });
});
const run = (ms: number) => { for (const end = clock + ms; clock < end; clock += 250) secrets.tick(); };
const stand = (p: { x: number; z: number }) => Object.assign(net.at, { x: p.x, y: surfaceBlockAt(p.x, p.z).groundY + 2, z: p.z });

it('sleeps by day, and by night leads a player to a rune in three runs', () => {
  const [owl] = owls(), [a, b, c] = hidesOf(owl);
  stand(owl); run(1000); stand(a); run(3000);
  expect([secrets.found(owl.key), said]).toEqual([0, ['secret.owl.asleep']]);
  state.isDay = false; run(500);
  expect(secrets.found(owl.key)).toBe(1);
  run(8000);
  expect(secrets.found(owl.key)).toBe(1); // it has run, and nobody has followed it
  stand(b); run(500); expect(secrets.found(owl.key)).toBe(2);
  // On its way it cannot be startled again.
  stand(secrets.owl.mouse(owl)); run(250); expect(secrets.found(owl.key)).toBe(2);
  stand(c); run(6000); expect(secrets.found(owl.key)).toBe(HOME);
  stand(secrets.owl.of(owl).burrow); run(1000);
  expect(secrets.offer()).toBe('act.chest');
  expect(secrets.use()).toBe(true);
  expect([secrets.found(owl.key), state.runeBook.owed, secrets.offer()]).toEqual([OPEN, ['spell'], null]);
  expect(said.filter((k) => k === 'secret.owl.rune')).toHaveLength(1);
});

it('an owl that comes in sight holds up no frame, and has its mouse a few turns later', async () => {
  const [owl] = owls();
  expect(secrets.owl.seen(owl), 'thirty milliseconds of trees are not grown while it is drawn').toBe(null);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(secrets.owl.seen(owl)).toMatchObject(hidesOf(owl)[0]);
});

it('gives a rune once in a world, and coins at every owl after', () => {
  const [one, two] = owls();
  state.missions = { secrets: { [one.key]: OPEN, [two.key]: HOME } }; secrets.reset();
  stand(two); run(250); stand(secrets.owl.of(two).burrow);
  expect(secrets.use()).toBe(true);
  expect([secrets.found(two.key), state.runeBook.owed, state.coins > 0]).toEqual([OPEN + 1, [], true]);
});

it('hides the mouse on dry, near level ground at every owl, the same places each time', () => {
  for (const owl of owls()) {
    const hides = hidesOf(owl);
    expect(hidesOf(owl)).toEqual(hides);
    for (const p of hides) {
      const g = surfaceBlockAt(p.x, p.z);
      expect([g.isWater, Math.abs(g.groundY - owl.y) < 4]).toEqual([false, true]);
    }
    // It never runs through the owl.
    for (const n of [1, 2, 3]) for (let ms = 0; ms < 4000; ms += 100) {
      const m = mouseAt(hides, { x: owl.x + Math.sin(owl.yaw) * 6.5, z: owl.z + Math.cos(owl.yaw) * 6.5 }, n, ms);
      expect(Math.hypot(m.x - (owl.x - Math.sin(owl.yaw) * 4.4), m.z - (owl.z - Math.cos(owl.yaw) * 4.4))).toBeGreaterThan(3);
    }
  }
});

it('owes a rune to someone who has no place open yet', () => {
  expect([owe(newBook(), 1).owed, owe(newBook(), 9).owed]).toEqual([['spell'], ['any']]);
});

/** The player casts `el` standing 6 m before the king, at his face or away from it. */
const cast = (el: 'fire' | 'frost' | 'storm' | 'void', king: Statue, away = false) => {
  const f = fromStatue(king, FACE), from = { x: net.at.x, y: king.y + 1.5, z: net.at.z }, d = { x: f.x - from.x, y: king.y + FACE.up - from.y, z: f.z - from.z }, n = Math.hypot(d.x, d.y, d.z) * (away ? -1 : 1);
  secrets.cast(el, from, { x: d.x / n, y: d.y / n, z: d.z / n });
};
it('is answered by the right magic, said to his face, and pays at once, but says so when the stone is in his crown', () => {
  const [king] = statuesNear({ x: 0, z: 0 }, 400, ['king']), card = () => useGameStore.getState().missionCard?.id;
  stand(fromStatue(king, { x: 1, z: 6 }));
  cast('fire', king); expect(secrets.found(king.key)).toBe(0); // he has not asked yet
  run(500); expect(card()).toBe('secret.king.1');
  cast('frost', king); expect([secrets.found(king.key), said.at(-1)]).toEqual([0, 'secret.king.no']);
  cast('fire', king, true); expect(secrets.found(king.key)).toBe(0);
  cast('fire', king); expect(secrets.found(king.key)).toBe(1);
  run(3000); expect(card()).toBe('secret.king.2');
  expect(said).toContain('secret.king.later'); // no frost at level one: he says so
  cast('frost', king); run(3000); cast('storm', king);
  // His now: a page that goes away before the stone is in the crown would take a prize still on its way along.
  expect([secrets.found(king.key), card(), state.runeBook.owed, said.includes('secret.king.rune')]).toEqual([OPEN, undefined, ['spell'], false]);
  run(FLY.to + 1500);
  expect(card()).toBe('secret.king.won');
  expect([state.runeBook.owed, said.filter((k) => k === 'secret.king.rune').length]).toEqual([['spell'], 1]);
});

it('has the king over the Sunken Bell ask his riddles too, but not of a player in the halls under him', () => {
  const at = toWorld(sitesHere().bell as BuiltSite, FALLEN_KING.x, FALLEN_KING.z), [king] = statuesNear(at, 1, ['king']);
  const card = () => useGameStore.getState().missionCard?.id;
  useGameStore.setState({ missionCard: null });
  stand(fromStatue(king, { x: 1, z: 6 })); net.at.y -= 24; run(3000);
  expect(card()).toBeUndefined();
  net.at.y += 24;
  const bell = { id: 'mission.bell.card.seen', at: clock } as never;
  useGameStore.setState({ missionCard: bell }); run(3000);
  expect(useGameStore.getState().missionCard, 'the mission has its say first').toBe(bell);
  useGameStore.setState({ missionCard: null }); run(3000);
  expect(card()).toBe('secret.king.1');
  cast('fire', king);
  expect(secrets.found(king.key)).toBe(1);
});

it('a friend who answers the king takes nobody\'s eyes or card in the halls under him, and all are paid', () => {
  const at = toWorld(sitesHere().bell as BuiltSite, FALLEN_KING.x, FALLEN_KING.z), [king] = statuesNear(at, 1, ['king']), fighting = { id: 'mission.bell.card.warden', at: 1 } as never;
  for (const under of [0, 24]) {
    useGameStore.setState({ missionCard: fighting, missionShot: null });
    state.missions = { secrets: { [king.key]: 2 } }; secrets.reset(); said.length = 0;
    stand(fromStatue(king, { x: 1, z: 6 })); net.at.y -= under;
    state.missions = { secrets: { [king.key]: OPEN } }; secrets.changed();
    const shot = useGameStore.getState().missionShot;
    run(8000);
    expect([!!shot, useGameStore.getState().missionCard === fighting, said], `${under} m under him`).toEqual([!under, !!under, ['secret.king.rune', 'notice.rune']]);
  }
});

it('the whale takes nobody\'s eyes in a hall under its bones, and a friend\'s ride home nobody\'s card who is off about something else', () => {
  const [whale] = statuesNear({ x: 0, z: 0 }, 6000, ['whale']), fighting = { id: 'mission.bell.card.warden', at: 1 } as never;
  const left = (off: number, under: number) => {
    useGameStore.setState({ missionCard: fighting, missionShot: null });
    state.missions = {}; secrets.reset(); said.length = 0;
    stand({ x: whale.x + off, z: whale.z }); net.at.y -= under; run(500);
    const film = !!useGameStore.getState().missionShot;
    state.missions = { secrets: { [whale.key]: OPEN } }; secrets.changed();
    return [film, useGameStore.getState().missionCard === fighting];
  };
  expect(left(45, 24)).toEqual([false, true]);
  expect(left(45, 0)).toEqual([true, true]);
  expect(left(10, 0)).toEqual([false, false]);
});

it('no first look at a great place is filmed while somebody is after the player, and it is once they are rid of them', () => {
  seedClimate(FIRST_WORLD_SEED);
  try {
    for (const kind of ['whale', 'hotspring', 'loft'] as const) {
      const [s] = statuesNear({ x: 0, z: 0 }, 3000, [kind]), look = (fightSize: number) => { useGameStore.setState({ fightSize, missionShot: null }); run(500); return !!useGameStore.getState().missionShot; };
      state.missions = {}; secrets.reset(); stand({ x: s.x + 32, z: s.z });
      expect([look(3), look(0), look(0)], kind).toEqual([false, true, false]);
    }
  } finally { useGameStore.setState({ fightSize: 0, missionShot: null }); seedClimate(12345); }
});

it('breathes a wind that carries a kite past every dream in one flight', () => {
  const [head] = statuesNear({ x: 0, z: 0 }, 900, ['head']), air = fromStatue(head, AIR);
  const p = { x: air.x, y: head.y + 2, z: air.z }, g = openGlide(0, 0, 0, 0), v = { x: 0, y: 0, z: 0 }, left = new Set([0, 1, 2, 3, 4]);
  for (let t = 0; t < 60 && left.size; t += 1 / 30) {
    // As a player flies it: the light that is least out of the way, one above before one below, holding back to turn tight.
    const cost = (d: { x: number; y: number; z: number }) => Math.hypot(d.x - p.x, d.z - p.z) + (d.y > p.y ? d.y - p.y : (p.y - d.y) * 4);
    const to = [...left].map((i) => dreamAt(head, i)).reduce((a, b) => (cost(b) < cost(a) ? b : a));
    // Too high for it: out of the wind and down, then in again.
    const out = Math.hypot(p.x - air.x, p.z - air.z), low = to.y < p.y - 3, leave = low && out < AIR.r + 4;
    stepGlide(g, { yaw: leave ? Math.atan2(air.x - p.x, air.z - p.z) : Math.atan2(p.x - to.x, p.z - to.z), pitch: low ? -0.5 : 0, left: false, right: false, back: !low, updraft: airAt(head, p, t * 1000) }, 1 / 30);
    glideVelocity(g, v);
    p.x += v.x / 30; p.y += v.y / 30; p.z += v.z / 30;
    expect(p.y).toBeGreaterThan(head.y);
    for (const i of [...left]) { const d = dreamAt(head, i); if (Math.hypot(d.x - p.x, d.y - p.y, d.z - p.z) < DREAMS.catch) left.delete(i); }
  }
  expect([...left]).toEqual([]);
});

it('keeps the dreams caught at one head while another stands in reach', () => {
  const heads = statuesNear({ x: 0, z: 0 }, 3000, ['head']), head = heads.find((h) => heads.some((o) => o !== h && Math.hypot(h.x - o.x, h.z - o.z) < 50))!;
  expect(head, 'this world has two that near').toBeTruthy();
  travelPose.mode = 'glide';
  for (let i = 0; i < DREAMS.n; i++) { Object.assign(net.at, dreamAt(head, i)); run(250); }
  travelPose.mode = null;
  expect(secrets.found(head.key)).toBe(OPEN);
  // The dragon a Heart makes of the player flies through them as a kite does.
  const other = heads.find((h) => h !== head && secrets.found(h.key) < OPEN)!;
  stand(other); run(250);
  GameMethods.powers = { body: () => 'dragon' } as never;
  for (let i = 0; i < DREAMS.n; i++) { Object.assign(net.at, dreamAt(other, i)); run(250); }
  delete GameMethods.powers;
  expect(secrets.found(other.key)).toBeGreaterThanOrEqual(OPEN);
});

it('tells a story that begins with Old Pike, turns at the owl and ends with him', () => {
  const [owl] = statuesNear({ x: 0, z: 0 }, 400, ['owl']).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  stand({ x: 0, z: 0 }); run(500);
  expect([secrets.tales.talk('guide'), said]).toEqual([false, []]); // the first mission comes first
  state.missions = { ...state.missions, bell: { done: true } }; run(500);
  expect(said).toEqual(['tale.guide.heard']);
  state.siege = {};
  expect(secrets.tales.talk('guide'), 'nobody tells one in a siege').toBe(false);
  state.siege = null;
  expect(secrets.tales.talk('guide')).toBe(true);
  expect([state.spineCard.mode, secrets.tales.leads()]).toEqual(['offer', { x: owl.x, z: owl.z, of: 'guide', to: null }]);
  expect(secrets.tales.talk('guide')).toBe(true); // asked again, he says when to go
  expect(state.spineCard.mode).toBe('wait');
  // The owl's chest is opened.
  stand(owl); run(250);
  state.missions = { ...state.missions, secrets: { [owl.key]: HOME } }; secrets.changed(); run(3000);
  stand(secrets.owl.of(owl).burrow); expect(secrets.use()).toBe(true);
  expect(secrets.tales.leads()).toEqual({ x: 0, z: 0, of: 'guide', to: 'guide' });
  run(12000); expect(state.missionCard.id).toBe('tale.guide.found');
  stand({ x: 0, z: 0 }); const had = state.coins;
  expect(secrets.tales.talk('guide')).toBe(true);
  expect([state.spineCard.mode, state.coins > had, secrets.tales.leads(), secrets.tales.talk('guide')]).toEqual(['done', true, null, false]);
});

it('speaks, once each, of the night the fire went out, on the day after and while it burns again', () => {
  Object.assign(state, { missions: { bell: { done: true } }, isDay: true, nightCount: 4, fireOutOn: 4, hearthFlame: 0 });
  stand({ x: 0, z: 0 });
  secrets.tales.talk('smith');
  expect(state.spineCard?.mode).not.toBe('dark');
  state.hearthFlame = 1;
  expect([secrets.tales.talk('smith'), state.spineCard.mode, secrets.tales.talk('guide'), state.spineCard.mode]).toEqual([true, 'dark', true, 'dark']);
  secrets.tales.talk('smith');
  expect(state.missions.tales.dark).toEqual({ smith: true, guide: true });
  secrets.tales.talk('guide');
  expect(state.spineCard.mode).toBe('offer');
});

it('looks the land over once for a story that waits to be heard, and not at every tick', () => {
  state.missions = { bell: { done: true } };
  stand({ x: 0, z: 0 }); far.looks = 0; run(10000);
  expect([said, far.looks]).toEqual([['tale.guide.heard'], 1]);
});

it('bows to the knight, meets his guard, opens it, and is paid once for beating him', () => {
  registerSworn();
  const knight = statuesNear({ x: 0, z: 0 }, 900, ['guardian'])[0], front = fromStatue(knight, { x: 0, z: 11 });
  expect(knight, 'one kneels within reach of home').toBeTruthy();
  mobs = [];
  state.spawnMob = (x: number, z: number, type: string, _y: null, { tag }: any) => { mobs.push({ id: mobs.length + 1, type, position: { x, y: 0, z }, ...tag }); return mobs.length; };
  stand(front); run(500);
  // The chest on his altar comes first for whoever stands by it.
  useGameStore.setState({ playerPosition: { x: knight.x + 1, y: knight.y + 1, z: knight.z }, treasureChestsList: [{ id: 1, position: [knight.x, knight.y + 1, knight.z], kind: 'iron' }] });
  expect([secrets.offer(), secrets.use(), mobs.length]).toEqual([null, false, 0]);
  useGameStore.setState({ treasureChestsList: [] });
  // Nobody wakes him before he can be drawn.
  secrets.knight.drawable(knight.key, false);
  expect([secrets.offer(), secrets.use(), mobs.length]).toEqual([null, false, 0]);
  secrets.knight.drawable(knight.key, true);
  expect(secrets.offer()).toBe('secret.knight.bow');
  expect(secrets.use()).toBe(true);
  secrets.use(); // one at a time
  expect(mobs).toHaveLength(1);
  const he = mobs[0], frame = () => secrets.knight.frame(he, clock);
  expect(frame(), 'while he gets up he is open').toBe(false);
  run(DUEL.wakeMs + 250);
  expect(frame()).toBe(true);
  stand({ x: he.position.x - Math.sin(he.rotation) * 2, z: he.position.z - Math.cos(he.rotation) * 2 });
  expect(frame(), 'from behind').toBe(false);
  stand(front);
  Object.assign(he, { act: 'light1', windupUntil: clock + 500 }); frame(); run(750);
  expect(frame(), 'his blow is spent').toBe(false);
  run(1000);
  expect(frame()).toBe(true);
  const dir = { x: Math.sin(knight.yaw + Math.PI), y: 0, z: Math.cos(knight.yaw + Math.PI) }, off = (m: number) => ({ x: he.position.x - dir.x * m, y: 0, z: he.position.z - dir.z * m });
  secrets.swing(off(2.5), dir, false); secrets.swing(off(5), dir, true);
  expect(frame(), 'neither a light blow nor one from too far').toBe(true);
  secrets.swing(off(2.5), dir, true);
  expect(frame(), 'a great blow breaks it').toBe(false);
  he.health = 1; run(250);
  expect(he.missionLit).toBe(true);
  he.dyingUntil = 1; secrets.killed(he); secrets.killed(he); mobs = [];
  run(8000);
  expect([secrets.found(knight.key), state.runeBook.owed, said.filter((k) => k === 'secret.knight.rune').length]).toEqual([OPEN, ['spell'], 1]);
  run(3000);
  expect(secrets.offer()).toBe('secret.knight.again');
});

it('sends the knight back to his post when everyone has gone', () => {
  registerSworn();
  const knight = statuesNear({ x: 0, z: 0 }, 900, ['guardian'])[0];
  mobs = [{ id: 1, type: 'sworn', missionSworn: knight.key, position: { x: knight.x, y: 0, z: knight.z }, health: 100, maxHealth: 100 }];
  stand(fromStatue(knight, { x: 0, z: 52 })); run(500);
  expect(mobs).toEqual([]);
});

/** This player looks along `to` from a statue's middle, in its own frame. */
const lookAlong = (s: Statue, z: number) => { const e = Array(16).fill(0); e[8] = -Math.sin(s.yaw) * z; e[10] = -Math.cos(s.yaw) * z; state.gameCamera = { matrixWorld: { elements: e } }; };

it('the lions throw out a turned back, and let through whoever keeps their eyes on them', () => {
  const [gate] = statuesNear({ x: 0, z: 0 }, 900, ['gate']), thrown: { x: number; z: number }[] = [];
  state.playerRigidBodyRef = { current: { applyImpulse: (v: { x: number; z: number }) => thrown.push(v) } };
  const walk = (zs: number[]) => { for (const z of zs) { stand(fromStatue(gate, { x: 0, z })); run(250); } };
  lookAlong(gate, -1); walk([12, 9, 6, 3.5, 1.5, -0.5]);
  expect([thrown.length, secrets.found(gate.key)]).toEqual([1, 0]);
  expect(thrown[0].x * Math.sin(gate.yaw) + thrown[0].z * Math.cos(gate.yaw), 'out of the front').toBeGreaterThan(50);
  run(1000);
  lookAlong(gate, 1); walk([-4, -1, 3, 9]); // the other way nobody minds
  expect(thrown).toHaveLength(1);
  walk([8, 6, 4, 2, 0]); run(3000);
  expect([thrown.length, secrets.found(gate.key), state.runeBook.owed]).toEqual([1, OPEN, ['spell']]);
});

it('the forest spirit wakes for nine still seconds, and starts again at a step', () => {
  const [spirit] = statuesNear({ x: 0, z: 0 }, 900, ['spirit']);
  stand(fromStatue(spirit, { x: 0, z: 5 })); run(6000);
  expect(secrets.spirit.calm(spirit.key)).toBeGreaterThan(0.4);
  stand(fromStatue(spirit, { x: 1, z: 5 })); run(6000);
  expect([secrets.found(spirit.key), said.includes('secret.spirit.moved')]).toEqual([0, true]);
  run(4000);
  expect(secrets.found(spirit.key)).toBe(OPEN);
});

it('three breaths of frost up its nose, and the skull sneezes a rune', () => {
  const [skull] = statuesNear({ x: 0, z: 0 }, 900, ['skull']), at = fromStatue(skull, { x: 4, z: 5 }), n = fromStatue(skull, NOSE);
  stand(at); run(500);
  const from = { ...at, y: skull.y + 1.6 }, d = { x: n.x - from.x, y: skull.y + NOSE.up - from.y, z: n.z - from.z }, l = Math.hypot(d.x, d.y, d.z), dir = { x: d.x / l, y: d.y / l, z: d.z / l };
  secrets.cast('fire', from, dir); expect([secrets.found(skull.key), said.at(-1)]).toEqual([0, 'secret.skull.warm']);
  secrets.cast('frost', from, { x: -dir.x, y: 0, z: -dir.z }); expect(secrets.found(skull.key)).toBe(0);
  for (let i = 0; i < 3; i++) { secrets.cast('frost', from, dir); run(1000); }
  expect(secrets.found(skull.key)).toBe(OPEN);
  run(6000);
  expect(state.runeBook.owed).toEqual(['spell']);
});
