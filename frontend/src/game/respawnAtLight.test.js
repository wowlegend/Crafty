import { describe, it, expect } from 'vitest';
import {
  respawnAnchor, besideLightGround, anchorGround, riseGround, spawnHold, spawnSpot, followBlindDrop, returnToSpawn, spawnTargetY,
  SPAWN_FREEZE_Y, SPAWN_FALLBACK_Y, SPAWN_PROBE_MAX_SEC,
} from './spawnPlacement.js';
import { litLights } from './lights.js';
import { SHRINE_RISE_M } from './frontier.js';
import { BASE_CAPSULE, BEAST_FORMS } from './beasts.js';
import { floorInColumn } from './mobFloor.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';

/**
 * W3-A N8, RESPAWN AT THE LIT LIGHT NEAREST THE FALL (the First Night brief; game/spawnPlacement.js respawnAnchor and
 * besideLightGround; the Player's respawn, player/place.ts). The Hearth is the origin spawn's own plinth, so a fall nearest
 * it, or with no light lit, rises at the origin corner; a fall nearest a lantern rises on the column beside it.
 */
const lit = { hearthLit: true, hearthFlame: 1 };
const LANTERN = { x: 40, y: 52, z: 7 }; // a placed lantern's cell (world/lanternIndex.js)

describe('respawnAnchor: the lit light nearest the fall', () => {
  it('rises at a lantern nearer the fall than the Hearth, at the lantern\'s cell centre with the floor it stands on', () => {
    const a = respawnAnchor(52, 7, litLights({ ...lit, lanterns: [LANTERN] }));
    expect(a).toEqual({ kind: 'lantern', x: 40.5, z: 7.5, y: 52 });
  });
  it('rises at the origin (null) when the Hearth is the nearer light, a lantern standing', () => {
    expect(respawnAnchor(-14, 7, litLights({ ...lit, lanterns: [LANTERN] }))).toBeNull();
  });
  it('rises at the origin with no light lit, and at the lantern when the Hearth is cold, however far', () => {
    expect(respawnAnchor(52, 7, litLights({ hearthLit: false }))).toBeNull();
    expect(respawnAnchor(-300, 7, litLights({ hearthLit: false, lanterns: [LANTERN] }))?.kind).toBe('lantern');
  });
  it('picks the nearer of two lanterns, not the first placed', () => {
    const far = { x: 10, y: 50, z: 7 };
    expect(respawnAnchor(52, 7, litLights({ ...lit, lanterns: [far, LANTERN] }))).toMatchObject({ x: 40.5, z: 7.5 });
  });
  it('rises on the ground 8 m south of a lit shrine\'s crystal nearest the fall, off its plinth (W3-B)', () => {
    const a = respawnAnchor(150, 60, litLights({ ...lit, litShrines: ['9_4'] }));
    expect(a).toMatchObject({ kind: 'shrine', x: 152, z: 72 + SHRINE_RISE_M });
    expect(SHRINE_RISE_M, 'the rise is on the 11 m plinth').toBeGreaterThan(5.5);
  });
  it('reads a mined lantern as gone: the index the store keeps is the light list', () => {
    expect(respawnAnchor(52, 7, litLights({ ...lit, lanterns: [] }))).toBeNull();
    expect(Math.hypot(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z), 'SETUP: the Hearth\'s brazier stands on the origin plinth').toBeLessThan(4);
  });
});

// The land at 52 round the lantern, the lantern's own column one block higher (its top), and `tops` over it.
const land = (tops = {}, base = 52) => (x, z) => {
  const k = `${x},${z}`;
  if (k in tops) return tops[k];
  return x === 40 && z === 7 ? base + 1 : base;
};
const light = { x: 40.5, z: 7.5, y: 52 };

describe('besideLightGround: a light stands on one block, so the respawn stands on the column beside it', () => {
  it('stands on a side column at its middle, on its ground, never on the lantern', () => {
    expect(besideLightGround(land(), light)).toEqual({ x: 41.5, z: 7.5, y: 52 });
  });
  it('takes the column whose ground is nearest the lantern\'s floor: a wall on one side, a pit on another', () => {
    const g = besideLightGround(land({ '41,7': 56, '39,7': 47, '40,8': 53 }), light);
    expect(g, 'the side whose ground is the lantern\'s floor').toEqual({ x: 40.5, z: 6.5, y: 52 });
  });
  it('takes a corner column when every side is a wall or answers nothing', () => {
    const tops = { '41,7': 60, '39,7': null, '40,8': 60, '40,6': null };
    expect(besideLightGround(land(tops), light)).toEqual({ x: 41.5, z: 8.5, y: 52 });
  });
  it('answers nothing until the light\'s own column answers (its chunk is in), and nothing with no column beside it', () => {
    expect(besideLightGround(land({ '40,7': null }), light)).toBeNull();
    expect(besideLightGround(land({ '40,7': 14 }), light), 'a column under the probe\'s floor is no answer').toBeNull();
    const none = Object.fromEntries([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dz]) => [`${40 + dx},${7 + dz}`, null]));
    expect(besideLightGround(land(none), light)).toBeNull();
  });
  it('reads a light given without a floor (a shrine) against its own column\'s ground', () => {
    expect(besideLightGround(land({ '41,7': 53 }), { x: 40.5, z: 7.5 }), 'the side level with the shrine\'s top').toEqual({ x: 41.5, z: 7.5, y: 53 });
  });
  it('works at negative coordinates: the column is the floor of the light\'s centre', () => {
    const probe = (x, z) => (x === -8 && z === -3 ? 31 : 30);
    expect(besideLightGround(probe, { x: -7.5, z: -2.5, y: 30 })).toEqual({ x: -6.5, z: -2.5, y: 30 });
  });
});

describe('anchorGround: the origin corner with no light, the column beside the light with one', () => {
  it('is the corner at x 0 z 0 with no anchor, and null until its four columns answer', () => {
    expect(anchorGround(() => 51, null)).toEqual({ x: 0, z: 0, y: 51 });
    expect(anchorGround((x, z) => (x === 0 && z === 0 ? null : 51), null)).toBeNull();
  });
  it('is beside the light with one', () => {
    expect(anchorGround(land(), light)).toEqual({ x: 41.5, z: 7.5, y: 52 });
  });
});

describe('riseGround: a lantern down in a cave, the hill at 80 over it', () => {
  const inCave = (roof) => {
    const faces = (x, z) => (Math.abs(z - 7) > 1 ? [80] : x === 40 && z === 7 ? [80, roof, 53] : [80, roof, 52]);
    return riseGround(light, (x, z) => faces(x, z)[0], (x, z, feet, room) => floorInColumn(faces(x, z), feet, room));
  };
  it('is the floor the lantern stands on, a wall on two sides of it', () => {
    expect(anchorGround(inCave(56), light)).toEqual({ x: 41.5, z: 7.5, y: 52 });
  });
  it('is the hill where the cave is too low for the body to rise in', () => {
    expect(anchorGround(inCave(54), light)?.y).toBe(80);
  });
});

describe('the respawn at a light: the hold, the stand and the blind drop', () => {
  it('returnToSpawn holds the body and the camera over the light, and the spawn branch reads that anchor', () => {
    const calls = [];
    const body = { setTranslation: (p) => calls.push(p), setLinvel: () => {} };
    const world = { propagateModifiedBodyPositionsToColliders: () => {} };
    const camera = { position: { at: null, set(x, y, z) { this.at = [x, y, z]; } } };
    const spawn = { placed: { current: true }, probeWait: { current: 1 }, anchor: { current: null } };
    returnToSpawn(world, body, camera, 0.67, spawn, light);
    expect(calls[0]).toEqual({ x: 40.5, y: SPAWN_FREEZE_Y, z: 7.5 });
    expect(camera.position.at, 'chunk streaming follows the camera, so it waits over the light').toEqual([40.5, SPAWN_FREEZE_Y + 0.67, 7.5]);
    expect(spawn.anchor.current).toBe(light);
    returnToSpawn(world, body, camera, 0.67, spawn);
    expect([calls[1], spawn.anchor.current], 'the void guard\'s reset (no anchor) is the origin\'s').toEqual([{ x: 0, y: SPAWN_FREEZE_Y, z: 0 }, null]);
    expect(spawnHold(null)).toEqual({ x: 0, y: SPAWN_FREEZE_Y, z: 0 });
  });
  it('spawnSpot stands the body over the column beside the light, clear of the columns a beast form reaches', () => {
    const probe = land();
    const g = besideLightGround(probe, light);
    expect(spawnSpot({ groundY: g.y }, probe, BASE_CAPSULE, g)).toEqual({ x: 41.5, y: spawnTargetY(52), z: 7.5, blind: false });
    // The widest form reaches the lantern's column (one higher) from the middle of the column beside it.
    const widest = Object.values(BEAST_FORMS).reduce((a, f) => (f.radius > a.radius ? f : a));
    expect(spawnSpot({ groundY: g.y }, probe, widest, g).y, `the ${widest.id}'s capsule stood into the lantern`).toBe(spawnTargetY(53));
  });
  it('a wait run out beside a light that never answered stands on the nearest ground answering round the light, not the origin', () => {
    const probe = (x, z) => (Math.abs(x - 40) <= 1 && Math.abs(z - 7) <= 1 ? null : 30);
    const at = spawnSpot({ blind: true, groundY: SPAWN_FALLBACK_Y }, probe, BASE_CAPSULE, light);
    expect(Math.hypot(at.x - light.x, at.z - light.z)).toBeLessThanOrEqual(2.5);
    expect([at.y, at.blind]).toEqual([spawnTargetY(30), false]);
    const nothing = spawnSpot({ blind: true, groundY: SPAWN_FALLBACK_Y }, () => null, BASE_CAPSULE, light);
    expect(nothing, 'with nothing answering, the drop is over the light').toEqual({ x: 40.5, y: spawnTargetY(SPAWN_FALLBACK_Y), z: 7.5, blind: true });
  });
  it('followBlindDrop follows a drop over the light, reading reach from where the drop was made', () => {
    const reach = BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius;
    const follow = { left: SPAWN_PROBE_MAX_SEC };
    const from = spawnHold(light);
    expect(followBlindDrop(follow, 52, { x: 40.6, y: 40, z: 7.4 }, reach, 1 / 60, from)).toBe(spawnTargetY(52));
    const away = { left: SPAWN_PROBE_MAX_SEC };
    expect(followBlindDrop(away, 52, { x: 0, y: 40, z: 0 }, reach, 1 / 60, from), 'the origin is not where this drop was made').toBeNull();
    expect(away.left).toBe(0);
  });
});
