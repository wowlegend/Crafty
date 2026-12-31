// A round of the village's day: everyone gets where they are going, at a walk, clear of every wall, and home again.
import { describe, expect, it } from 'vitest';
import { HUB_BUILDINGS, HUB_NPC_ANCHORS, standsAt } from './hubLayout.ts';
import { HUB_PROPS, HUB_PROP_WALLS, HUB_WALLS } from './hubDressing.ts';
import { ERRANDS, ROUND_S } from './hubErrands.ts';
import { alongInto, makeDay, MEETS, stepDay, wayOf } from './villageDay.ts';

const boxes = [];
const stand = (x, z, yaw, walls, of) => { for (const { at, half } of walls ?? []) if (at[1] + half[1] > 0.3) boxes.push({ x, z, s: Math.sin(yaw), c: Math.cos(yaw), at, half, of }); };
for (const b of HUB_BUILDINGS) { const { x, z } = standsAt(b); stand(x, z, b.rot, HUB_WALLS[b.kind], b.kind); }
for (const p of HUB_PROPS) if (p.at) stand(p.at[0], p.at[1], p.yaw ?? 0, HUB_PROP_WALLS[p.kind], p.kind);
/** How far (x, z) is from the nearest wall, and whose it is. */
function room(x, z) {
  let least = Infinity, of = '';
  for (const b of boxes) {
    const dx = x - b.x, dz = z - b.z, lx = dx * b.c - dz * b.s - b.at[0], lz = dx * b.s + dz * b.c - b.at[2];
    const d = Math.hypot(Math.max(0, Math.abs(lx) - b.half[0]), Math.max(0, Math.abs(lz) - b.half[2]));
    if (d < least) { least = d; of = b.of; }
  }
  return { least, of };
}
const npc = (role) => { const a = HUB_NPC_ANCHORS.find((x) => x.role === role); return { role, position: { x: a.pos[0], y: 0, z: a.pos[1] }, homeX: a.pos[0], homeZ: a.pos[1], facing: a.facing, rotation: a.facing }; };
const ROLES = Object.keys(ERRANDS), DT = 1 / 30, FAR = { x: 90, z: 90 };
/** The one they go to meet, there already. */
const mateOf = (role) => { const r = MEETS[role]; return r && { e: { ...npc(r), position: { x: ERRANDS[role][0].at[0], y: 0, z: ERRANDS[role][0].at[1] } }, day: makeDay() }; };

describe.each(ROLES.flatMap((role) => ERRANDS[role].map((e, i) => [role, i, e])))('%s, errand %i', (role, i, errand) => {
  it('goes from the post by a way clear of every wall', () => {
    const way = wayOf(errand), at = { x: 0, z: 0 }, home = npc(role).position;
    expect(errand.way[0]).toEqual([home.x, home.z]);
    for (let s = 0; s <= way.long; s += 0.1) {
      alongInto(at, way, s);
      const { least, of } = room(at.x, at.z);
      // Out from behind the counter, and before the bench one is about to sit on, it is a squeeze.
      if (role === 'merchant' && s < 4.3) { expect(least).toBeGreaterThan(0.11); continue; } // he has to turn his hips to get by his barrel
      const tight = (errand.does === 'sit' && way.long - s < 1.2) || (role === 'smith' && s < 3);
      expect(least, `${of} at ${at.x.toFixed(1)}, ${at.z.toFixed(1)}`).toBeGreaterThan(tight ? 0.2 : 0.35);
    }
  });
});

it('they go at a walk, do what they went for, and are back at work before the round is out', () => {
  const four = ROLES.map((role) => ({ e: npc(role), day: makeDay(), did: new Set(), worked: 0, out: 0 }));
  for (let t = 0; t < ROUND_S * 2; t += DT) for (const n of four) {
    const { e, day } = n, was = { ...e.position }, turned = e.rotation;
    stepDay(day, e, { t, dt: DT, isDay: true, people: [FAR], waits: false, talks: false, mate: four.find((m) => m.e.role === MEETS[e.role]) });
    const v = Math.hypot(e.position.x - was.x, e.position.z - was.z) / DT;
    expect(v).toBeLessThan(1.5);
    expect(Math.abs(e.rotation - turned) / DT).toBeLessThan(3.6);
    // Nobody walks sideways.
    if (v > 0.5) expect(Math.abs(Math.atan2(Math.sin(Math.atan2(e.position.x - was.x, e.position.z - was.z) - e.rotation), Math.cos(Math.atan2(e.position.x - was.x, e.position.z - was.z) - e.rotation)))).toBeLessThan(0.75);
    if (e.doing) n.did.add(e.doing);
    if (e.doing === 'work') n.worked += DT / ROUND_S / 2;
  }
  for (const { e, did, worked } of four) {
    expect([...did].sort(), e.role).toEqual([...new Set(['work', ...ERRANDS[e.role].map((x) => x.does)])].sort());
    expect(worked, e.role).toBeGreaterThan(0.35);
    expect(Math.hypot(e.position.x - e.homeX, e.position.z - e.homeZ), e.role).toBeLessThan(0.01);
  }
});

describe('a player', () => {
  const run = (role, t, seconds, player, more = {}) => {
    const e = npc(role), day = makeDay(), mate = mateOf(role);
    for (let k = 0; k < seconds / DT; k++) stepDay(day, e, { t: t + k * DT, dt: DT, isDay: true, people: [typeof player === 'function' ? player(k * DT, e) : player], waits: false, talks: false, mate, ...more });
    return e;
  };
  const from = ERRANDS.smith[0].from;
  const away = (e) => Math.hypot(e.position.x - e.homeX, e.position.z - e.homeZ);

  it('is met: she stops, turns to them, and goes on when they say nothing', () => {
    let beside = null;
    const before = (s, e) => (s < 5 ? FAR : beside ??= { x: e.position.x - 1.5, z: e.position.z + 1.2 });
    const e = run('smith', from, 8, before);
    expect(e.met).toBe(true);
    const { x } = e.position;
    expect(Math.abs(Math.atan2(beside.x - e.position.x, beside.z - e.position.z) - e.rotation)).toBeLessThan(0.35);
    beside = null;
    expect(run('smith', from, 20, before).position.x).toBeLessThan(x - 2);
  });
  it('who waits at the forge has her back', () => {
    expect(away(run('smith', from, 14, FAR))).toBeGreaterThan(8);
    expect(away(run('smith', from, 32, (s) => (s < 14 ? FAR : { x: 11, z: -4 })))).toBeLessThan(0.01);
  });
  it('on a slow machine sees them walk, turn and sit all the same', () => {
    const e = npc('guide'), day = makeDay();
    for (let t = ERRANDS.guide[1].from; t < ERRANDS.guide[1].to - 5; t += 0.5) stepDay(day, e, { t, dt: 0.5, isDay: true, people: [FAR], waits: false, talks: false });
    expect(e.doing).toBe('sit');
  });
  it('finds whoever has the story\'s next word at their post, and everyone home at night', () => {
    expect(away(run('smith', from, 20, FAR, { waits: true }))).toBe(0);
    expect(away(run('guide', ERRANDS.guide[1].from, 20, FAR, { isDay: false }))).toBe(0);
  });
  it('is any of them, wherever the others are, and never one who has fallen', () => {
    const forge = { x: 11, z: -4 };
    expect(away(run('smith', from, 20, FAR, { people: [FAR, forge] }))).toBe(0);
    expect(away(run('smith', from, 20, FAR, { people: [FAR, { ...forge, alive: false }] }))).toBeGreaterThan(8);
  });
});

describe('the two who meet', () => {
  /** Both of them from the first second of the round, with what each is told. */
  const both = (seconds, told = {}) => {
    const two = ['smith', 'merchant'].map((role) => ({ e: npc(role), day: makeDay() })), talked = [];
    for (let t = 0; t < seconds; t += DT) {
      two.forEach(({ e, day }, i) => stepDay(day, e, { t, dt: DT, isDay: true, people: [FAR], waits: false, talks: false, mate: two[1 - i], ...told[e.role] }));
      talked.push(two.map(({ e }) => e.doing === 'talk'));
    }
    return { two, talked };
  };
  it('talk once both are there, and neither before', () => {
    const { talked } = both(45);
    expect(talked.filter(([a, b]) => a && b).length * DT).toBeGreaterThan(15);
    expect(talked.filter(([a, b]) => a !== b).length * DT).toBeLessThan(1);
  });
  it('stay at work when one of them cannot come', () => {
    for (const role of ['smith', 'merchant']) for (const { e } of both(40, { [role]: { waits: true } }).two) expect(Math.hypot(e.position.x - e.homeX, e.position.z - e.homeZ), `${e.role}, ${role} kept`).toBeLessThan(0.1);
  });
});

it('at their post they turn to whoever held the night and cheer, each time it is time to', () => {
  const e = npc('smith'), day = makeDay(), hero = { x: e.position.x - 14, z: e.position.z + 3 };
  const go = (s, cheers) => { for (let t = 0; t < s; t += DT) stepDay(day, e, { t, dt: DT, isDay: false, people: [hero], waits: false, talks: false, cheers }); };
  go(2, null);
  expect([e.met, e.plays]).toEqual([false, undefined]);
  go(3, 4200);
  expect([e.met, e.plays, e.playsFrom]).toEqual([true, 'cheer', 4200]);
  expect(Math.sin(e.rotation) * (hero.x - e.position.x) + Math.cos(e.rotation) * (hero.z - e.position.z)).toBeGreaterThan(0.95 * Math.hypot(hero.x - e.position.x, hero.z - e.position.z));
});
