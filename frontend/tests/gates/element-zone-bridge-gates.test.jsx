// @vitest-environment jsdom
//
// THE ZONE BRIDGE: the ground a comet's dash asks to have set alight (requestZone), through the real ElementZoneSystem, its
// frame called by hand, the real registry and the real ECS.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';

let frame = null;
vi.mock('@react-three/fiber', () => ({ useFrame: (cb) => { frame = cb; } }));

let clock = 5000;
vi.spyOn(performance, 'now').mockImplementation(() => clock);

import { ElementZoneSystem, getLiveZones } from '../../src/world/ElementZoneSystem.jsx';
import { clearZones, requestZone } from '../../src/game/elementZones.js';
import { ecs } from '../../src/ecs/world.js';
import { bossCombat } from '../../src/game/bossCombat.js';
import { GameMethods } from '../../src/GameMethods.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

const mob = (id, x, z) => ecs.add({ isMob: true, id, type: 'zombie', position: { x, y: 1, z }, health: 10, maxHealth: 10 });
beforeEach(() => {
  for (const e of [...ecs.entities]) ecs.remove(e);
  clearZones(getLiveZones());
  useGameStore.setState({ isDay: true, playSpatialSound: () => {} });
  render(<ElementZoneSystem />);
});
afterEach(() => {
  cleanup();
  for (const e of [...ecs.entities]) ecs.remove(e);
});

// A ZONE HURTS BY WORLD TIME, WHATEVER THE FRAME RATE (registry REVIEW:e2e-flakes:dragon-fight-burning-zone-never-reached).
// The bridge credited a fixed 1/15 s to each of its ticks and dropped the rest of the frame, so below 15 fps every frame
// was one tick and a zone's effects came once per five FRAMES: at CI's slowest frames a burning zone under the dragon
// dealt nothing in 3 s of world time, while its life (a world-clock ttl) ran out on time. Same zone, same mob, same 3 s of
// world time, at 14 fps and at 4 fps (0.25 s: the longest step a frame takes, game/frameStep.js).
describe('a burning zone hurts by world time, whatever the frame rate', () => {
  function burnFor(frameSec, worldSec) {
    cleanup();
    for (const e of [...ecs.entities]) ecs.remove(e);
    clearZones(getLiveZones());
    render(<ElementZoneSystem />);
    const hits = [];
    GameMethods.damageMob = (id, dmg, type, source) => { if (source === 'player-dot') hits.push({ id, dmg }); return {}; };
    mob(1, 0, 0);
    requestZone({ x: 0, y: 1, z: 0 });
    let frames = 0;
    for (let t = 0; t < worldSec - 1e-9; t += frameSec) {
      clock += frameSec * 1000;
      act(() => { frame({}, frameSec); });
      frames += 1;
    }
    return { hits: hits.length, frames, zones: getLiveZones().zones.length };
  }

  // The effects carry what a long frame leaves over, so they keep their cadence; the carry must not bunch them. Two effects
  // ticks less than 0.25 s apart break the damper's 4 Hz bound (FX_TICK_SEC's comment): with 0.07 s frames and every fifth
  // frame a 0.25 s one, the carry left by a long frame used to fire the next frame too, 0.07 s later.
  it('never deals two effects ticks less than 0.25 s apart, however the frames fall', () => {
    cleanup();
    for (const e of [...ecs.entities]) ecs.remove(e);
    clearZones(getLiveZones());
    render(<ElementZoneSystem />);
    const at = [];
    GameMethods.damageMob = (id, dmg, type, source) => { if (source === 'player-dot') at.push(clock); return {}; };
    mob(1, 0, 0);
    requestZone({ x: 0, y: 1, z: 0 });
    for (let i = 0; i < 40; i++) {
      const frameSec = i % 5 === 4 ? 0.25 : 0.07;
      clock += frameSec * 1000;
      act(() => { frame({}, frameSec); });
    }
    const gaps = at.slice(1).map((t, i) => Math.round(t - at[i]));
    expect(at.length, `SETUP: the zone hurt the mob ${at.length} times in ${40} frames`).toBeGreaterThanOrEqual(10);
    expect(Math.min(...gaps), `the gaps between effects ticks, ms of world time: ${gaps.join(', ')}`).toBeGreaterThanOrEqual(250);
  });

  it('deals as many ticks in 3 s of world time at 4 fps as at 14 fps', () => {
    const fast = burnFor(0.07, 3);
    const slow = burnFor(0.25, 3);
    expect(fast.zones, `SETUP: the zone was not on the board after 3 s (its ttl is 10 s): ${JSON.stringify(fast)}`).toBe(1);
    expect(fast.hits, `SETUP: the zone hurt the mob in it fewer than 7 times in 3 s at 14 fps: ${JSON.stringify(fast)}`).toBeGreaterThanOrEqual(7);
    expect(slow.hits, `at 4 fps the zone hurt the mob ${slow.hits} times in 3 s of world time, at 14 fps ${fast.hits}: ${JSON.stringify({ fast, slow })}`)
      .toBeGreaterThanOrEqual(fast.hits - 1);
  });
});

// A comet's fire took 80 of a monster's 100 through three metres of stone, from a pen it could not leave (seen in play, 26 December 2026).
describe('a wall stops it', () => {
  /** Stone three high all along the column x = 1, on flat land at 0. */
  const walled = (x, z, feet) => (Math.floor(x) !== 1 ? 0 : feet < 3 ? Infinity : 3);
  const burnt = () => {
    const hit = new Set();
    GameMethods.damageMob = (id) => { hit.add(id); return {}; };
    requestZone({ x: 0.5, y: 0.2, z: 0 });
    for (let i = 0; i < 20; i++) { clock += 70; act(() => { frame({}, 0.07); }); }
    return [...hit];
  };
  beforeEach(() => useGameStore.setState({ getMobFloor: walled }));
  afterEach(() => {
    useGameStore.setState({ getMobFloor: null });
    delete GameMethods.wallBetween;
    Object.assign(bossCombat, { active: false, health: 0 });
  });

  it('who stands behind it is not burnt, and who stands in the open is', () => {
    mob(1, 2.4, 0); mob(2, -1.4, 0);
    expect(burnt()).toEqual([2]);
  });

  it('nor who stands behind the stone of a tower, which the land\'s index does not know', () => {
    GameMethods.wallBetween = (a, b) => (b.x < 0 ? 1 : null);
    mob(1, -1.4, 0); mob(2, 0.5, 1.5);
    expect(burnt()).toEqual([2]);
  });

  it('the dragon burns with its head over the wall, and not with all of it behind', () => {
    Object.assign(bossCombat, { active: true, health: 300, airborne: false, position: { x: 3.5, y: 1.5, z: 0 } });
    const [head, chest, hips] = bossCombat.hitPoints;
    Object.assign(chest, { x: 3.5, y: 1.5, z: 0 }); Object.assign(hips, { x: 5, y: 1.2, z: 0 });
    Object.assign(head, { x: 2.5, y: 1.5, z: 0 });
    expect(burnt()).toEqual([]);
    Object.assign(head, { x: 0.8, y: 4, z: 0 });
    expect(burnt()).toEqual(['shadow-dragon']);
  });
});
