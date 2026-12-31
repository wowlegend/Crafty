import { describe, it, expect } from 'vitest';
import { makeTravel, noteKite, stepTravel, tossPlayer, movedTravel, travelPose, unloadedFloor, travelLead, OPEN_CLEARANCE_M, FOLD_AFTER_S } from './travel.js';
import { handsFull } from './playerTravel.ts';
import { biteHook, throwHook } from './hook.js';
import { updraftOf, liftTop, UPDRAFT } from './updrafts.js';

const base = {
  dt: 1 / 60, grounded: false, live: true, down: false, jumped: false, allowed: true, water: false, clearance: () => 20,
  pos: { x: 0, y: 80, z: 0 }, vel: { x: 0, y: -2, z: -10 }, yaw: 0, pitch: 0, left: false, right: false, back: false, updraft: 0,
  ready: () => true, landY: () => 50,
};
const f = (over) => ({ ...base, ...over });
const flying = (s = FOLD_AFTER_S) => { const tr = makeTravel(); stepTravel(tr, f({ down: true })); for (let t = 0; t <= s; t += base.dt) stepTravel(tr, f({})); return tr; };

it('a line that hauled them to the ship is let go at her wheel, and does not wait to take them off her deck', () => {
  const line = () => { const h = throwHook({ x: 0, y: 90, z: -60, nx: 0, ny: 0, nz: 1 }, 62); biteHook(h, base.pos); return Object.assign(makeTravel(), { mode: 'haul', hook: h }); };
  const deck = f({ grounded: true, clearance: () => 0, vel: { x: 0, y: 0, z: 0 } });
  expect(stepTravel(line(), deck).on, 'SETUP: the line hauls').toBe(true);
  const tr = line();
  handsFull(tr, {});
  expect(stepTravel(tr, deck).on).toBe(false);
});

it('whoever only shakes in one spot on the line, or thrown there, is on their own feet again within two seconds', () => {
  // Pressed in between a wall and the eave over it, every fourth frame moves them a hand's breadth: that was no stop, and it never ended.
  const line = () => { const h = throwHook({ x: 0, y: 90, z: -20, nx: 0, ny: 0, nz: 1 }, 22); biteHook(h, base.pos); return Object.assign(makeTravel(), { mode: 'haul', hook: h }); };
  const thrown = () => { const tr = makeTravel(); tossPlayer({ x: 0, y: 9, z: -20 }); return tr; };
  for (const tr of [line(), thrown()]) {
    let on = 0;
    for (let i = 0; i < 120; i++) {
      const by = i % 4 ? 0.02 : 0.2;
      on = stepTravel(tr, f({ pos: { x: by, y: 80, z: 0 }, allowed: false, hookAllowed: true })).on ? on + 1 : 0;
      movedTravel(tr, { x: by, y: 0, z: 0 }, { x: 0, y: 0.2, z: -0.4 }, 1 / 60);
    }
    expect(on).toBe(0);
  }
});

describe('opening and folding the kite', () => {
  it('waits for a press in the air where the wind bears it everywhere, or nobody there could jump', () => {
    const near = { updraft: 7, clearance: () => 1 };
    const opens = (over) => stepTravel(makeTravel(), f({ down: true, ...near, ...over })).opened;
    expect(opens({ grounded: true }), 'over a relit shrine').toBe(true);
    expect(opens({ grounded: true, widely: true })).toBe(false);
    expect(opens({ jumped: true, widely: true })).toBe(false);
    expect(opens({ widely: true })).toBe(true);
  });
  it('opens on a jump press high in the air, and only then', () => {
    expect(stepTravel(makeTravel(), f({ down: true })).on).toBe(true);
    expect(stepTravel(makeTravel(), f({})).on).toBe(false);
    expect(stepTravel(makeTravel(), f({ down: true, allowed: false })).on).toBe(false);
    expect(stepTravel(makeTravel(), f({ down: true, live: false })).on).toBe(false);
    expect(stepTravel(makeTravel(), f({ down: true, grounded: true })).on).toBe(false);
  });
  it('a press just before landing is left to the jump', () => {
    expect(stepTravel(makeTravel(), f({ down: true, clearance: () => OPEN_CLEARANCE_M - 0.1 })).on).toBe(false);
  });
  it('folds on a second press, on the ground, in water, against a wall, in a beast form', () => {
    expect(stepTravel(flying(), f({ down: true })).closed).toBe('folded');
    expect(stepTravel(flying(), f({ water: true })).closed).toBe('water');
    expect(stepTravel(flying(), f({ allowed: false })).closed).toBe('lost');
    const down = flying();
    for (let i = 0; i < 20; i++) stepTravel(down, f({}));
    expect(stepTravel(down, f({ grounded: true })).closed).toBe('landed');
    const wall = flying();
    for (let i = 0; i < 10; i++) movedTravel(wall, { x: 0, y: 0, z: -0.01 }, { x: 0, y: 0, z: -0.3 }, 1 / 60);
    expect(stepTravel(wall, f({})).closed).toBe('wall');
    expect(travelPose.mode).toBe(null);
  });
  it('from the ground it opens only in rising air, and that air takes it up at once', () => {
    const tr = makeTravel();
    const trip = stepTravel(tr, f({ down: true, grounded: true, clearance: () => 0, updraft: UPDRAFT.climb }));
    expect(trip.on).toBe(true);
    expect(trip.vel.y).toBeGreaterThan(4);
    expect(stepTravel(tr, f({ grounded: true, updraft: UPDRAFT.climb })).on).toBe(true);
  });
  it('jump and then press in the air, as one is taught, flies off the watchtower: there the jump has opened it already, and the second press does not shut it', () => {
    const tr = makeTravel(), board = { updraft: UPDRAFT.climb };
    expect(stepTravel(tr, f({ ...board, down: true, jumped: true, grounded: true })).opened).toBe(true);
    for (let i = 0; i < 20; i++) stepTravel(tr, f(board));
    expect(stepTravel(tr, f({ ...board, down: true })).on).toBe(true);
    for (let i = 0; i < 40; i++) stepTravel(tr, f(board));
    expect(tr.mode).toBe('glide');
  });
  it('a held key is one press: it neither folds what it opened nor opens again', () => {
    const tr = makeTravel();
    for (let i = 0; i < 90; i++) expect(stepTravel(tr, f({ down: true })).on).toBe(true);
  });
  it('the press that made a jump off the edge is the jump\'s', () => {
    expect(stepTravel(makeTravel(), f({ down: true, jumped: true })).on).toBe(false);
    expect(stepTravel(makeTravel(), f({ down: true, jumped: true, updraft: 9 })).on).toBe(true);
  });
  it('a press made while the world is held is spent when it moves again', () => {
    const tr = flying();
    noteKite(tr, true); // the hitstop's frames
    noteKite(tr, false);
    expect(stepTravel(tr, f({})).closed).toBe('folded');
  });
  it('a panel over the game flies it straight on', () => {
    const tr = flying();
    const before = tr.glide.heading;
    for (let i = 0; i < 60; i++) stepTravel(tr, f({ live: false, yaw: 2, pitch: -1.2 }));
    expect(tr.glide.heading).toBeCloseTo(before, 3);
  });
});

describe('land that has not arrived', () => {
  it('holds the flyer over where its surface will be, and lets go when it is there', () => {
    const tr = flying();
    const low = { pos: { x: 0, y: 51, z: 0 }, pitch: -1.2 };
    expect(stepTravel(tr, f({ ...low, ready: () => false })).vel.y).toBeGreaterThan(0);
    expect(stepTravel(tr, f({ ...low })).vel.y).toBeLessThan(0);
  });
  it('still holds after folding, until the feet are down', () => {
    const tr = flying();
    const fall = { pos: { x: 0, y: 50, z: 0 }, vel: { x: 0, y: -30, z: 0 }, ready: () => false };
    expect(stepTravel(tr, f({ ...fall, down: true })).vel.y).toBeGreaterThan(-1);
    stepTravel(tr, f({ grounded: true }));
    expect(stepTravel(tr, f(fall)).vel.y).toBe(-30);
  });
  it('holds up whoever is thrown there too, till the land is in: the giant\'s first throw went through ground still on its way and home', () => {
    const tr = makeTravel(), over = { pos: { x: 0, y: 52, z: 0 }, vel: { x: 0, y: -30, z: 0 } };
    tossPlayer({ x: 10, y: 0, z: 0 });
    stepTravel(tr, f({ ...over, pos: { x: 0, y: 80, z: 0 } }));
    for (let i = 0; i < 90; i++) stepTravel(tr, f({ ...over, ready: () => false }));
    expect(tr.vel.y).toBeGreaterThan(0);
    for (let i = 0; i < 90; i++) stepTravel(tr, f(over));
    expect(tr.vel.y, 'down as soon as there is ground').toBeLessThan(-5);
  });
  it('looks ahead of the flight, not only under it', () => {
    const ready = (x, z) => z > -5;
    expect(unloadedFloor(f({ ready }), { x: 0, y: 0, z: -30 })).toBeGreaterThan(50);
    expect(unloadedFloor(f({ ready }), { x: 0, y: 0, z: -2 })).toBe(-Infinity);
  });
});

describe('rising air', () => {
  const site = { surfaceY: 48 };
  it('lifts past the crown of a relit shrine and no further, and fades at its edge', () => {
    const crown = liftTop(48);
    expect(updraftOf(site, 0, 60)).toBe(UPDRAFT.climb);
    expect(updraftOf(site, 0, crown + 2)).toBeGreaterThan(5);
    expect(updraftOf(site, 0, crown + UPDRAFT.over)).toBe(0);
    expect(updraftOf(site, UPDRAFT.radius, 60)).toBe(0);
  });
});

describe('the land asked for ahead', () => {
  it('leads a flight and never leaves the player\'s own chunk out of the square', () => {
    const out = { x: 0, z: 0 };
    stepTravel(makeTravel(), f({ down: true, vel: { x: 0, y: 0, z: -36 } }));
    travelLead(4, 16, out);
    expect(out.z).toBeLessThan(-20);
    travelLead(2, 16, out);
    expect(Math.hypot(out.x, out.z)).toBeLessThanOrEqual(16);
    stepTravel(makeTravel(), f({}));
    expect(travelLead(4, 16, out).z).toBeCloseTo(0);
  });
});
