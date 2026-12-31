// The hero's body between one key and the next (src/motion/life.ts), on the model and the moves that ship: its feet hold the ground
// they stand on, it turns with steps, takes a landing in its knees, and works its hands while its legs run.
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Bend } from '../../src/fight/bend.ts';
import { HeroLife } from '../../src/fight/heroLife.ts';
import { PlayerFight } from '../../src/fight/playerFight.ts';
import { react } from '../../src/fight/strike.ts';
import { AWAKENS, GATHERS, GREATS } from '../../src/motion/casts.ts';
import { LivingBody } from '../../src/motion/life.ts';
import { joinMotion, readMotion } from '../../src/motion/pack.ts';
import { FriendLife } from '../../src/net/ui/friendLife.ts';
import { SWORD } from '../fight/kits.ts';

const read = (at) => { const b = readFileSync(new URL(`../../src/${at}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const pack = (name) => { const b = gunzipSync(new Uint8Array(read(`motion/packs/${name}.bin`))); return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const motion = joinMotion(pack('hero-life'), pack('hero'), pack('hero-cast'), pack('hero-sword'));

/** `worn`: one that is there already, whose body goes on with other moves. */
function hero(moves = motion, worn = null) {
  const glb = read('render/models/hero-warden.glb'), doc = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true))));
  const nodes = doc.nodes.map((n) => { const o = new Object3D(); o.name = n.name ?? ''; o.position.set(...(n.translation ?? [0, 0, 0])); return o; });
  doc.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const root = worn?.root ?? new Object3D();
  if (!worn) for (const n of nodes) if (!n.parent) root.add(n);
  const body = new LivingBody(root, moves), at = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true };
  return {
    body, at, root,
    go(seconds, each = null, dt = 1 / 60) {
      for (let i = 0; i < Math.round(seconds / dt); i++) {
        at.x += at.vx * dt; at.z += at.vz * dt;
        body.go(dt, at);
        root.position.set(at.x, at.y, at.z); root.rotation.y = body.yaw;
        root.updateMatrixWorld(true);
        each?.(i);
      }
    },
    where: (name) => root.getObjectByName(name).getWorldPosition(new Vector3()),
    up: (name) => new Vector3(0, 1, 0).transformDirection(root.getObjectByName(name).matrixWorld),
  };
}
const FEET = ['foot_L', 'foot_R'];
/** The ankle over its sole, as the model stands. */
const ANKLE = hero().where('foot_L').y;
/** How a weapon lies in each fist, as the model says. */
function fists() { const glb = read('render/models/hero-warden.glb'); return JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true)))).scenes[0].extras.fists; }

it('has a bone for every joint its moves turn, and every move the game calls by name', () => {
  const { body } = hero();
  for (const n of ['idle', 'stroll', 'runF', 'sprint', 'stop', 'pivot', 'air', 'land', 'swim', 'tread', 'hang', 'dig', 'place', 'ready', 'guard', 'parry', 'hurtF', 'die', 'rise', 'light1', 'heavy', 'fire', 'frost', 'storm', 'void', ...Object.values(GATHERS), ...Object.values(GREATS), AWAKENS]) expect(body.has(n), n).toBe(true);
});

it('stands still on both feet while it breathes, and when its eyes turn a little', () => {
  const h = hero();
  h.go(0.5);
  const was = FEET.map(h.where);
  h.at.yaw = 0.28; // more than this for long, and it would shift its feet
  h.go(1.5);
  FEET.forEach((f, i) => expect(h.where(f).distanceTo(was[i]), f).toBeLessThan(0.02));
});

it('left alone it looks about and stretches, a while apart, on feet that stay, and lets go of it to walk or to fight', () => {
  const h = hero(), did = [], feet = { L: [], R: [] };
  let was = null;
  h.go(100, () => {
    const now = h.body.clip?.name ?? null;
    if (now && now !== was) did.push(now);
    was = now;
    if (now) for (const s of ['L', 'R']) feet[s].push(h.where(`foot_${s}`).y);
  });
  expect(new Set(did.slice(0, 4)).size).toBe(4);
  expect(did.length).toBeGreaterThan(3);
  expect(did.length).toBeLessThan(9);
  expect(did.every((c) => c.startsWith('ease'))).toBe(true);
  for (const s of ['L', 'R']) { expect(Math.min(...feet[s])).toBeGreaterThan(0.03); expect(Math.max(...feet[s]), 'a heel, no more').toBeLessThan(0.2); }
  expect(Math.max(...feet.L.map((y, i) => Math.min(y, feet.R[i]))), 'one foot is always down').toBeLessThan(0.14);
  const upTo = () => { for (let i = 0; i < 60 && !h.body.clip; i++) h.go(0.5); expect(h.body.clip?.name).toMatch(/^ease/); };
  upTo();
  h.at.vz = 3;
  h.go(0.05);
  expect(h.body.clip).toBe(null);
  h.at.vz = 0;
  h.go(1);
  upTo();
  h.at.fight = true;
  h.go(0.05);
  expect(h.body.clip).toBe(null);
  h.go(40);
  expect(h.body.clip).toBe(null);
});

it('turns round with steps of its own, whichever way, and ends where it looks', () => {
  for (const yaw of [1.6, -1.6, 3]) {
    const h = hero();
    h.go(0.3);
    h.at.yaw = yaw;
    let lifted = 0;
    h.go(1.4, () => { lifted = Math.max(lifted, ...FEET.map((f) => h.where(f).y)); });
    expect(Math.cos(h.body.yaw - yaw), `to ${yaw}`).toBeGreaterThan(0.99);
    expect(lifted - ANKLE).toBeGreaterThan(0.03);
  }
});

it('turns its head to what it has seen while its feet stay where they are', () => {
  const h = hero(), idle = hero(), ahead = new Vector3();
  const faces = (o) => { ahead.set(0, 0, 1).transformDirection(o.root.getObjectByName('head').matrixWorld); return Math.atan2(ahead.x, ahead.z); };
  const go = (s) => { h.go(s); idle.go(s); }; // its standing looks about a little by itself
  go(0.5);
  const feet = FEET.map(h.where);
  for (const way of [1, -1]) {
    h.at.heeds = way; go(1.2);
    expect(Math.abs(faces(h) - faces(idle) - way), `to ${way}`).toBeLessThan(0.2);
    FEET.forEach((f, i) => expect(h.where(f).distanceTo(feet[i]), f).toBeLessThan(0.02));
  }
  h.at.heeds = null; go(1.2);
  expect(Math.abs(faces(h) - faces(idle))).toBeLessThan(0.02);
});

describe('in the water', () => {
  const wave = (x, z) => 0.5 * Math.sin(z * 0.6), swim = (face = () => 0.8) => { const h = hero(); Object.assign(h.at, { ground: false, doing: 'swim', face }); return h; };

  it('treads it with its head out, and lies in its face to swim, over the waves too', () => {
    const h = swim();
    h.go(1.5);
    expect(h.where('head').y).toBeGreaterThan(0.85);
    expect(h.where('hips').y).toBeLessThan(0.4);
    h.at.face = wave; h.at.vz = 6;
    const ride = () => { h.at.y = wave(0, h.at.z + h.at.vz / 60) - 0.8; };
    h.go(1, ride);
    h.go(4, () => {
      ride();
      const p = h.where('hips');
      expect(Math.abs(p.y - (wave(0, p.z) - 0.13)), `at ${p.z.toFixed(1)}`).toBeLessThan(0.2);
    });
    expect(h.where('head').z - h.where('hips').z).toBeGreaterThan(0.3);
  });

  it('points the way it dives', () => {
    const h = swim(() => 6);
    Object.assign(h.at, { vz: 3, vy: -4 });
    h.go(1.5);
    expect(h.where('head').y).toBeLessThan(h.where('hips').y - 0.1);
  });

  it('swims through the air where it is carried, and not in the sea a hundred metres under it', () => {
    const h = swim(() => 0.8);
    Object.assign(h.at, { y: 100, vz: 5 });
    h.go(1.5, () => { h.at.y += 12 / 60; });
    expect(Math.abs(h.where('hips').y - h.at.y)).toBeLessThan(1.5);
  });

  it('stands up to strike, and swims on after', () => {
    const h = swim();
    h.at.vz = 5;
    h.go(1);
    h.body.act('fire');
    h.go(0.3);
    expect(h.where('head').y).toBeGreaterThan(h.where('hips').y + 0.4);
    h.go(2.5);
    expect(h.where('head').y).toBeLessThan(h.where('hips').y + 0.3);
  });
});

it('plants a foot on whatever ground is under it', () => {
  const h = hero(), slope = (x, z) => z * 0.35;
  h.at.floor = slope;
  h.at.z = 2; h.at.y = slope(0, 2);
  h.go(1);
  for (const f of FEET) { const p = h.where(f); expect(p.y - slope(p.x, p.z), f).toBeCloseTo(ANKLE, 1); }
});

it('brings a foot that a landing left wide back under it, with a step and not a slide', () => {
  const DT = 1 / 60, h = hero(), rest = hero();
  rest.go(1.5);
  Object.assign(h.at, { ground: false, vy: 6 });
  h.go(0.4, () => { h.at.vy -= 32 * DT; h.at.y = Math.max(0, h.at.y + h.at.vy * DT); });
  Object.assign(h.at, { ground: true, vy: 0, y: 0 });
  h.go(0.3);
  let slid = 0;
  const was = FEET.map((f) => h.where(f).clone());
  h.go(3, () => FEET.forEach((f, i) => { const p = h.where(f); if (Math.max(p.y, was[i].y) < ANKLE + 0.02) slid = Math.max(slid, Math.hypot(p.x - was[i].x, p.z - was[i].z) / DT); was[i].copy(p); }));
  for (const f of FEET) { const a = h.where(f), b = rest.where(f); expect(Math.hypot(a.x - b.x, a.z - b.z), f).toBeLessThan(0.09); }
  expect(slid, 'a planted sole slid, m/s').toBeLessThan(1.2);
});

it('lays its soles on the slope it stands on, and keeps them level on a step and beside a wall', () => {
  const toes = (floor) => {
    const h = hero();
    h.at.floor = floor;
    h.at.z = 2; h.at.y = floor(0, 2) ?? 0;
    h.go(1);
    return FEET.map((f) => ({ up: h.up(f), y: h.where(f).y - h.at.y }));
  };
  const flat = toes(() => 0), hill = toes((x, z) => (z - 2) * 0.35);
  for (const i of [0, 1]) expect(flat[i].up.angleTo(hill[i].up), FEET[i]).toBeCloseTo(Math.atan(0.35), 1);
  for (const none of [toes(() => null), toes((x) => (x > 0 ? Infinity : 0)), toes((x, z) => (z > 2.12 ? 0.5 : 0))]) {
    for (const i of [0, 1]) expect(none[i].up.angleTo(flat[i].up), FEET[i]).toBeLessThan(0.12);
  }
  for (const i of [0, 1]) expect(toes((x) => (x > 0 ? Infinity : 0))[i].y).toBeCloseTo(flat[i].y, 1);
  // At the edge of a paving, wherever it runs between the feet: it stands on both legs, not on one with the other knee up.
  for (const edge of [2.02, 2.08, 2.14]) {
    const h = hero(), level = hero();
    Object.assign(h.at, { z: 2, y: 0.05, floor: (x, z) => (z > edge ? -0.22 : 0) }); level.at.z = 2;
    h.go(1); level.go(1);
    expect(h.where('hips').y - 0.05, `edge ${edge}`).toBeCloseTo(level.where('hips').y, 1);
  }
  // On a ship's deck, two metres over the bed of the bay.
  const h = hero();
  Object.assign(h.at, { y: 2, floor: (x, z) => z * 0.35 });
  h.go(1);
  FEET.forEach((f, i) => { expect(h.where(f).y - 2, f).toBeCloseTo(flat[i].y, 1); expect(h.up(f).angleTo(flat[i].up), f).toBeLessThan(0.02); });
});

it('stops on its feet from a run: a braking step, and then not a slide', () => {
  const h = hero();
  h.at.vz = 7;
  h.go(1);
  h.at.vz = 3; h.go(0.03);
  h.at.vz = 0; h.go(0.25);
  expect(h.body.clip?.name).toBe('stop');
  const was = FEET.map(h.where);
  h.go(0.3);
  expect(Math.min(...FEET.map((f, i) => h.where(f).setY(0).distanceTo(was[i].setY(0))))).toBeLessThan(0.02);
});

it('stops on its feet with another weapon too, wherever the last one had left its body', () => {
  const great = joinMotion(pack('hero-life'), pack('hero'), pack('hero-cast'), pack('hero-great'));
  for (const was of [{ fight: true }, { ground: false, doing: 'swim', face: () => 0.8 }]) {
    const old = hero();
    Object.assign(old.at, was);
    old.go(1.5);
    const h = hero(great, old);
    h.at.vz = 6; h.go(1);
    h.at.vz = 0;
    let last = null, slid = 0;
    h.go(1, () => {
      const now = FEET.map(h.where);
      if (last) now.forEach((p, i) => { if (p.y < 0.1 && last[i].y < 0.1) slid += Math.hypot(p.x - last[i].x, p.z - last[i].z); });
      last = now;
    });
    expect(slid, was.doing ?? 'fight').toBeLessThan(0.1);
  }
});

it('falls a long way by its own loop, not by the weapon\'s falling blow', () => {
  const h = hero();
  h.go(0.3);
  Object.assign(h.at, { ground: false, vy: 0, y: 80 });
  h.go(1.4, () => { h.at.vy -= 32 / 60; h.at.y += h.at.vy / 60; });
  expect(h.body.clip).toMatchObject({ name: 'drop', loop: true });
});

it('leaps as long as the game leaps, and takes the ground with its knees', () => {
  const h = hero();
  h.go(0.5);
  const stood = h.where('hips').y;
  Object.assign(h.at, { ground: false, vy: 12 });
  h.go(0.75, () => { h.at.vy -= 32 / 60; h.at.y = Math.max(0, h.at.y + h.at.vy / 60); });
  expect(h.body.clip?.name).toBe('air');
  Object.assign(h.at, { ground: true, vy: 0, y: 0 });
  let low = 9;
  h.go(0.3, () => { low = Math.min(low, h.where('hips').y); });
  expect(low).toBeLessThan(stood - 0.1);
  h.go(1.2);
  expect(Math.abs(h.where('hips').y - stood)).toBeLessThan(0.06); // its breath and its weight's shift are in this
  expect(h.body.clip).toBeNull();
});

it('casts over running legs, and with its whole body where it stands', () => {
  const h = hero();
  h.at.vz = 6;
  h.go(0.6);
  h.body.act('fire');
  const up = [], legs = [];
  h.go(0.5, () => { up.push(h.where('hand_L').y); legs.push(h.where('foot_L').z - h.at.z); });
  expect(Math.max(...up)).toBeGreaterThan(1);
  expect(Math.max(...legs) - Math.min(...legs), 'the legs stopped').toBeGreaterThan(0.7);
  expect(h.body.clip).toBeNull();
  h.at.vz = 0;
  h.go(1.2);
  h.body.act('fire');
  h.go(0.1);
  expect(h.body.clip?.name).toBe('fire');
  h.go(0.8);
  expect(h.body.acting).toBeNull();
});

describe('a great spell that is held for', () => {
  const still = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  /** The player's own body, with `gathers` and `deed` as the game hands them to it. */
  function caster() {
    const h = hero(), life = new HeroLife(h.root, motion, new Bend()), f = new PlayerFight(), it = {
      ...h, life, f, gathers: null, deed: null, now: 1000, told: { ...still, yaw: 0, ground: true, fight: true },
      go(seconds, each = null) {
        for (let i = 0; i < Math.round(seconds * 60); i++) {
          it.now += 1000 / 60;
          f.step(1 / 60, still, 0, 0, 0, 0);
          life.step(1 / 60, 1 / 60, it.now, f.me, it.told, f.wears, it.deed, true, it.gathers);
          h.root.updateMatrixWorld(true);
          each?.();
        }
      },
      throws(name) { it.deed = { name, at: it.now, until: 0 }; },
    };
    f.kit = { style: 'sword', moves: SWORD }; f.books = { hurt: () => null, swung: () => false, over() {} }; f.grounded = true; f.afoot(true);
    return it;
  }

  it.each(Object.keys(GATHERS))('has the body in its stance until it is let go, and out of it with the throw: %s', (el) => {
    const it = caster();
    it.go(0.3);
    it.throws(el); it.go(0.24);
    it.gathers = GATHERS[el]; it.go(4);
    expect(it.life.body.clip?.name, 'it stands in it').toBe(GATHERS[el]);
    // And its legs go on where it walks, with its arms and its eyes where they were.
    const stood = ['hand_L', 'hand_R'].map((n) => it.where(n).y), legs = [];
    it.told.vz = 5; it.go(0.5);
    it.go(1, () => { legs.push(it.where('foot_L').z); });
    expect(Math.max(...legs) - Math.min(...legs), 'the legs stopped').toBeGreaterThan(0.7);
    ['hand_L', 'hand_R'].forEach((n, i) => expect(Math.abs(it.where(n).y - stood[i]), `${n} of a runner`).toBeLessThan(0.25));
    expect(new Vector3(0, 0, 1).transformDirection(it.root.getObjectByName('head').matrixWorld).y, 'a runner looks at the grass').toBeGreaterThan(-0.45);
    it.told.vz = 0; it.go(1);
    it.gathers = null; it.throws(GREATS[el]);
    it.go(1 / 60);
    const { body } = it.life, [live] = motion.clips.get(GREATS[el]).live;
    expect(body.acting).toBe(GREATS[el]);
    expect(live - body.actingMs, 'the hand is out as soon as with a quick one').toBeLessThan(170);
    expect(live - body.actingMs).toBeGreaterThan(60);
    it.go(1.2);
    expect([body.acting, body.clip]).toEqual([null, null]);
  });

  it('gives way to a roll, a guard, a blow given or taken and a quick spell, comes back after each, and ends where it is called off', () => {
    const it = caster(), { body } = it.life;
    it.go(0.2);
    it.gathers = 'stormGather'; it.go(0.5);
    it.f.dodge(0, 1); it.go(0.05);
    expect(body.clip?.name).toBe('dodgeF');
    it.go(1.5);
    expect(body.acting).toBe('stormGather');
    it.f.guard(true); it.go(0.3);
    expect(body.worn).toBe('guard');
    it.f.guard(false); it.go(0.3);
    expect(body.acting).toBe('stormGather');
    it.f.me.answers = SWORD; react(it.f.me, 'stagger', { x: 0, y: 0, z: -1 }); it.go(0.1);
    expect(body.clip?.name).toBe('reelF');
    it.go(1.5);
    expect(body.acting).toBe('stormGather');
    it.f.hand.press('light'); it.go(0.1);
    expect(body.clip?.name).toContain('light');
    it.go(2);
    expect(body.acting).toBe('stormGather');
    it.throws('void'); it.go(0.1);
    expect(body.acting).toBe('void');
    it.go(1);
    expect(body.acting).toBe('stormGather');
    it.deed = { name: 'dig', at: it.now, until: it.now + 300 }; it.go(0.2);
    expect(body.acting).toBe('dig');
    it.go(0.5);
    expect(body.acting).toBe('stormGather');
    it.gathers = null; it.go(0.5);
    expect([body.acting, body.clip, body.worn]).toEqual([null, null, null]);
  });

  it('is seen on a friend, whose great throw is known from a quick one by what they held', () => {
    const life = new FriendLife(hero().root, motion), them = { ...still, yaw: 0, pitch: 0, grounded: true, castAt: 0, spell: 'iceball' }, casts = { held: null, wokeAt: 0 }, { body } = life;
    let now = 5000;
    const go = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) life.step(them, still, 0, 1 / 60, now += 1000 / 60, undefined, undefined, null, null, casts); };
    const cast = () => { them.castAt = now; go(0.05); return body.acting; };
    go(0.5);
    expect(cast()).toBe('frost');
    go(0.3); casts.held = { el: 'frost', own: true }; go(1);
    expect(body.acting).toBe('frostGather');
    casts.held = null; go(0.1); // the word that it is over may come first, or last
    expect([cast(), go(0.4), cast()]).toEqual(['frostGreat', undefined, 'frost']);
    casts.held = { el: 'frost', own: true }; go(1);
    expect(cast()).toBe('frostGreat');
    casts.held = null; go(1.5);
    // A stream of fire goes out and throws nothing: what comes next is a quick one.
    them.spell = 'fireball'; casts.held = { el: 'fire', own: true }; go(1); casts.held = null; go(0.1);
    expect(body.acting).toBeNull();
    expect(cast()).toBe('fire');
    go(1); casts.wokeAt = now; go(0.05);
    expect(body.acting).toBe(AWAKENS);
  });
});

it.each(['great', 'hammer', 'spear'])('keeps both fists on a weapon for two hands wherever it goes: %s', (kind) => {
  const h = hero(joinMotion(pack('hero-life'), pack('hero'), pack('hero-cast'), pack(`hero-${kind}`)));
  let far = 0;
  const see = () => { far = Math.max(far, h.where('hand_L').distanceTo(h.where('hand_R'))); };
  h.at.vz = 2; h.go(0.6);
  h.go(0.6, see);
  h.at.vz = 7; h.go(1, see);
  Object.assign(h.at, { ground: false, vy: 12 });
  h.go(0.7, () => { h.at.vy -= 32 / 60; h.at.y += h.at.vy / 60; see(); });
  expect(h.body.clip?.name).toBe('air');
  Object.assign(h.at, { ground: true, vy: 0, y: 0 });
  h.go(1, see);
  h.at.vz = 3; h.go(0.03, see);
  h.at.vz = 0; h.go(0.5, see);
  expect(h.body.clip?.name).toBe('stop');
  expect(far).toBeLessThan(0.52);
  // And lets one go for a spell.
  h.at.vz = 7; h.go(0.6); h.body.act('fire'); h.go(0.25, see);
  expect(far).toBeGreaterThan(0.52);
});

it('never turns an arm or a leg half round about itself from one frame to the next', () => {
  // A limb's roll was once guessed anew at each frame, and most moves had a frame where one spun: a pop nobody could place.
  const limbs = /^(arm|fore|thigh|shin)_/, spins = [];
  for (const f of readdirSync(new URL('../../src/motion/packs/', import.meta.url)).filter((n) => /^(hero|mob-(husk|emberhusk|bonepicker|mossbrute))/.test(n))) {
    const { joints, clips } = pack(f.replace('.bin', '')), J = joints.length;
    for (const { name, frames, turns } of clips.values()) joints.forEach((j, k) => {
      if (limbs.test(j)) for (let i = 1; i < frames; i++) {
        let d = 0;
        for (let c = 0; c < 4; c++) d += turns[(i * J + k) * 4 + c] * turns[((i - 1) * J + k) * 4 + c];
        if (2 * Math.acos(Math.min(1, Math.abs(d))) > 2.6) spins.push(`${f} ${name} ${j} frame ${i}`);
      }
    });
  }
  expect(spins).toEqual([]);
});

it('keeps the second fist on the shaft from one blow into the next, and at a hit', () => {
  const h = hero(joinMotion(pack('hero-life'), pack('hero'), pack('hero-cast'), pack('hero-hammer')));
  h.at.fight = true;
  h.go(0.6);
  // Where the left hand is in the right one's eyes: it may slide along the shaft, never leave it.
  const shaft = new Vector3(0, 0, 0), off = [];
  const see = () => {
    const R = h.root.getObjectByName('hand_R'), l = R.worldToLocal(h.where('grip_L')).sub(R.getObjectByName('grip_R').position);
    off.push(l.addScaledVector(shaft, -l.dot(shaft)).length());
  };
  shaft.fromArray(fists().R.shaft).normalize();
  h.go(0.2, see);
  h.body.play('light1', { blend: 85 }); h.go(0.5, see);
  h.body.play('light2', { blend: 85 }); h.go(0.5, see);
  h.body.flinch('hurtF', 1); h.go(0.2, see);
  h.body.play('light3', { blend: 85 }); h.go(0.6, see);
  expect(Math.max(...off)).toBeLessThan(0.06);
});

describe('a move played by name', () => {
  it('has the body until it is done, then its life goes on', () => {
    const h = hero();
    h.go(0.2);
    h.body.play('light1');
    h.at.vz = 1;
    h.go(0.3);
    expect(h.body.clip?.name).toBe('light1');
    h.go(0.6);
    expect(h.body.clip).toBeNull();
  });
  it('stays down when it is told to, and rises', () => {
    const h = hero();
    h.go(0.2);
    h.body.play('die', { stays: true });
    h.go(3);
    expect(h.where('head').y).toBeLessThan(0.6);
    h.body.play('rise');
    h.go(2);
    expect(h.where('head').y).toBeGreaterThan(1.2);
  });
});

describe('a guard that goes on being held', () => {
  const still = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };

  it('is seen again after a blow struck out of it, and after a spell', () => {
    const life = new HeroLife(hero().root, motion, new Bend()), f = new PlayerFight();
    let now = 1000, deed = null;
    const go = (seconds) => { for (let i = 0; i < seconds * 60; i++) { now += 1000 / 60; f.step(1 / 60, still, 0, 0, 0, 0); life.step(1 / 60, 1 / 60, now, f.me, { ...still, yaw: 0, ground: true, fight: true }, f.wears, deed, true); } };
    f.kit = { style: 'sword', moves: SWORD }; f.books = { hurt: () => null, swung: () => false, over() {} }; f.grounded = true; f.afoot(true);
    f.guard(true);
    go(1);
    f.hand.press('light');
    go(0.1);
    expect(f.me.move?.id, 'SETUP: it strikes').toContain('light');
    go(2);
    expect([f.me.guard.up, life.body.worn]).toEqual([true, 'guard']);
    deed = { name: 'fire', at: now };
    go(2);
    expect(life.body.worn).toBe('guard');
  });

  it("is seen again after a friend's spell", () => {
    const life = new FriendLife(hero().root, motion), them = { ...still, yaw: 0, pitch: 0, grounded: true, guard: 1 };
    let now = 5000;
    const go = (seconds) => { for (let i = 0; i < seconds * 60; i++) life.step(them, still, 0, 1 / 60, now += 1000 / 60); };
    go(1);
    Object.assign(them, { castAt: now, spell: 'fireball' });
    go(2);
    expect(life.body.worn).toBe('guard');
  });
});
