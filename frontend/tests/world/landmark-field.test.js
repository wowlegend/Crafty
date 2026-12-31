import { describe, it, expect, afterAll } from 'vitest';
import { seedClimate, climateNoise } from '../../src/world/climate.js';
import { landBeforeMissions } from '../../src/world/heightAt.js';
import { missionHold } from '../../src/missions/sites.js';
import { landmarkAt } from '../../src/world/shrines.js';
import { isLandmarkChunk } from '../../src/world/landmarks.js';
import { CARVED, FIRST_WORLD_SEED } from '../../src/world/worldSeed.js';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import {
  landmarksInSight, landmarkStanding, greatLandmarkOf, isGreatLandmark, NEAR_REACH, NEAR_FADE, FAR_REACH, FAR_FADE, GREAT_CELL,
} from '../../src/world/landmarkField.js';
import { LANDMARK_DESIGNS, placeLandmark, removeLandmark } from '../../src/world/landmarkDesigns.js';
import { surfaceBlockAt } from '../../src/world/climate.js';
import { builtClear, forgetBuilt } from '../../src/world/coverClear.ts';
import { onLandmarkGround, landmarkFloors } from '../../src/world/landmarkGround.js';

// Landmarks seen from afar: which are in sight, how faded, built to which design, and on what ground.

seedClimate(12345);
afterAll(() => seedClimate(12345));

const CENTRES = [];
for (let z = -3000; z <= 3000; z += 1500) for (let x = -3000; x <= 3000; x += 1500) CENTRES.push([x, z]);
const sightOf = new Map(CENTRES.map(([x, z]) => [`${x},${z}`, landmarksInSight(x, z)]));
const keyOf = (s) => `${s.cx}_${s.cz}`;

function landmarksWithin(x, z, radius) {
  const out = [];
  const r = Math.ceil(radius / 16) + 1, pcx = Math.floor(x / 16), pcz = Math.floor(z / 16);
  for (let cz = pcz - r; cz <= pcz + r; cz++) for (let cx = pcx - r; cx <= pcx + r; cx++) {
    if (!isLandmarkChunk(cx, cz)) continue;
    const s = landmarkAt(cx, cz);
    if (s && Math.hypot(s.worldX - x, s.worldZ - z) <= radius) out.push(s);
  }
  return out;
}

describe('which landmarks stand in sight', () => {
  it('every landmark within reach of the near ones is drawn whole, far past the loaded chunks (about 70 m)', () => {
    let checked = 0;
    for (const [x, z] of CENTRES) {
      const sight = new Map(sightOf.get(`${x},${z}`).map((m) => [m.key, m]));
      for (const s of landmarksWithin(x, z, NEAR_REACH - NEAR_FADE)) {
        checked++;
        expect(sight.get(keyOf(s))?.fade, `landmark ${keyOf(s)} near (${x}, ${z})`).toBe(1);
      }
    }
    expect(checked, 'SETUP: near landmarks checked').toBeGreaterThan(20);
  });

  it('a great landmark 1 km away shows at full strength, and each great cell shows at most one far off', () => {
    let atKm = 0;
    for (const [x, z] of CENTRES) {
      const far = sightOf.get(`${x},${z}`).filter((m) => m.kind !== 'lair' && Math.hypot(m.x - x, m.z - z) > NEAR_REACH);
      const cells = new Map();
      for (const m of far) {
        const [cx, cz] = m.key.split('_').map(Number);
        expect(isGreatLandmark(landmarkAt(cx, cz)), `far landmark ${m.key} from (${x}, ${z}) is not its cell's great one`).toBe(true);
        const cell = `${Math.floor(cx / GREAT_CELL)},${Math.floor(cz / GREAT_CELL)}`;
        cells.set(cell, (cells.get(cell) || 0) + 1);
        const d = Math.hypot(m.x - x, m.z - z);
        if (d > 900 && d < 1100) { atKm++; expect(m.fade, `${m.key} at ${d.toFixed(0)} m`).toBe(1); }
      }
      for (const [cell, n] of cells) expect(n, `great cell ${cell} from (${x}, ${z})`).toBe(1);
    }
    expect(atKm, 'SETUP: great landmarks about 1 km from a centre').toBeGreaterThan(20);
  });

  it('the great landmark of a cell is the one on the highest ground, the one a traveller sees first', () => {
    let cells = 0;
    for (let gz = -3; gz <= 2; gz++) for (let gx = -3; gx <= 2; gx++) {
      const sites = [];
      for (let cz = gz * GREAT_CELL; cz < (gz + 1) * GREAT_CELL; cz++) for (let cx = gx * GREAT_CELL; cx < (gx + 1) * GREAT_CELL; cx++) {
        const s = isLandmarkChunk(cx, cz) ? landmarkAt(cx, cz) : null;
        if (s) sites.push(s);
      }
      if (sites.length < 2) continue;
      cells++;
      const top = Math.max(...sites.map((s) => s.surfaceY));
      const great = sites.filter((s) => isGreatLandmark(s));
      expect(great, `cell (${gx}, ${gz}) has one great landmark`).toHaveLength(1);
      expect(great[0].surfaceY, `cell (${gx}, ${gz})`).toBe(top);
    }
    expect(cells, 'SETUP: cells with a choice to make').toBeGreaterThan(20);
  });

  it('the horizon carries a few places to head for, not a field of towers: 15 to 60 far off in a full turn', () => {
    for (const [x, z] of CENTRES) {
      const far = sightOf.get(`${x},${z}`).filter((m) => Math.hypot(m.x - x, m.z - z) > NEAR_REACH).length;
      expect(far, `landmarks beyond ${NEAR_REACH} m from (${x}, ${z})`).toBeGreaterThanOrEqual(15);
      expect(far, `landmarks beyond ${NEAR_REACH} m from (${x}, ${z})`).toBeLessThanOrEqual(60);
    }
  });

  it('a relit shrine carries as far as a great one, and the Blight Heart reads from home', () => {
    const plain = landmarksWithin(0, 0, 900).find((s) => s.type === 0 && !isGreatLandmark(s) && Math.hypot(s.worldX, s.worldZ) > NEAR_REACH);
    expect(plain, 'SETUP: a shrine in the home valley that is not its cell\'s great one').toBeTruthy();
    expect(landmarksInSight(0, 0).some((m) => m.key === keyOf(plain)), 'SETUP: it is out of sight unlit').toBe(false);
    const lit = landmarksInSight(0, 0, [keyOf(plain)]).find((m) => m.key === keyOf(plain));
    expect(lit?.fade).toBe(1);
    expect(lit?.lit).toBe(true);
    const bh = blightHeartSite();
    const heart = sightOf.get('0,0').find((m) => m.kind === 'lair');
    expect(Math.hypot(bh.x, bh.z), 'SETUP: the lair is about a kilometre out').toBeGreaterThan(1000);
    expect(heart?.fade).toBe(1);
  });
});

describe('on the way in', () => {
  it('a great landmark walked to from 2.6 km: its fade only rises, and is 1 inside its fade band', () => {
    const m = sightOf.get('0,0').find((q) => q.kind !== 'lair' && Math.hypot(q.x, q.z) > 1500);
    let last = 0;
    for (let d = 2600; d >= 0; d -= 40) {
      const fade = landmarksInSight(m.x - d, m.z).find((q) => q.key === m.key)?.fade ?? 0;
      expect(fade, `at ${d} m`).toBeGreaterThanOrEqual(last);
      if (d < FAR_REACH - FAR_FADE) expect(fade, `at ${d} m`).toBe(1);
      last = fade;
    }
  });
});

describe('what stands there', () => {
  const sites = landmarksWithin(0, 0, 3000);

  it('six great designs and more on the horizon, and a great one built great', () => {
    const great = sites.filter(isGreatLandmark).map((s) => landmarkStanding(s).kind);
    expect(new Set(great).size, [...new Set(great)].join(' ')).toBeGreaterThanOrEqual(6);
    for (const s of sites) expect(LANDMARK_DESIGNS[landmarkStanding(s).kind].great, `${keyOf(s)}`).toBe(isGreatLandmark(s));
  });

  it('a shrine the player can relight is always a design with a light in it', () => {
    for (const s of sites.filter((q) => q.type === 0)) expect(LANDMARK_DESIGNS[landmarkStanding(s).kind].light, keyOf(s)).toBeGreaterThan(0);
  });

  it('the statues stand where they belong: root in the woods, bones on the way to the dragon, and no kind of ruin is missing', () => {
    const small = sites.filter((s) => s.type === 1 && !isGreatLandmark(s)), lair = blightHeartSite();
    const kinds = new Set(small.map((s) => landmarkStanding(s).kind));
    for (const kind of ['gate', 'head', 'king', 'owl', 'waypost', 'spirit', 'skull']) expect(kinds, kind).toContain(kind);
    for (const s of small) {
      const { kind, biome } = landmarkStanding(s);
      if (kind === 'spirit') expect(['forest', 'jungle', 'swamp', 'taiga'], keyOf(s)).toContain(biome);
      if (kind === 'skull') expect(Math.hypot(s.worldX - lair.x, s.worldZ - lair.z), keyOf(s)).toBeLessThan(620);
    }
  });

  it('level ground under each: none hangs off its hill or lies buried in it', () => {
    let checked = 0;
    for (const s of sites) {
      const near = sites.some((q) => q !== s && Math.hypot(q.worldX - s.worldX, q.worldZ - s.worldZ) < 60);
      if (near || surfaceBlockAt(s.worldX, s.worldZ).groundY < 34) continue;
      const r = isGreatLandmark(s) ? 18 : 6;
      const y = landmarkStanding(s).y;

      for (let a = 0; a < 8; a++) {
        const x = s.worldX + r * Math.cos((a * Math.PI) / 4), z = s.worldZ + r * Math.sin((a * Math.PI) / 4);
        const g = surfaceBlockAt(x, z);
        if (g.river.strength > 0) continue; // a river keeps its banks: the ground is not levelled there
        if (missionHold(climateNoise(), x, z, landBeforeMissions(climateNoise())) > 0) continue; // nor where a mission's own ground lies
        expect(Math.abs(g.groundY + 0.5 - y), `${keyOf(s)} ${landmarkStanding(s).kind}, ${r} m out`).toBeLessThan(0.6);
      }
      checked++;
    }
    expect(checked, 'SETUP: landmarks checked').toBeGreaterThan(100);
  });

  it('what stands in a world stays there when a new kind of place comes: a world from before the warm springs has what it had', () => {
    const kinds = (seed) => { seedClimate(seed); return [[1112, 488], [1336, -2504]].map(([x, z]) => landmarkStanding(landmarkAt(Math.floor(x / 16), Math.floor(z / 16))).kind); };
    try { expect([kinds(12345 + CARVED), kinds(FIRST_WORLD_SEED)]).toEqual([['temple', 'whale'], ['hotspring', 'hotspring']]); } finally { seedClimate(12345); }
  });

  it('in a new world nothing stands inside a great one, and the land lies level under the very same', () => {
    seedClimate(FIRST_WORLD_SEED);
    try {
      for (let gz = -4; gz < 4; gz++) for (let gx = -4; gx < 4; gx++) {
        const s = greatLandmarkOf(gx, gz);
        if (!s) continue;
        const { kind, y } = landmarkStanding(s);
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (dx || dz) expect(isLandmarkChunk(s.cx + dx, s.cz + dz) && landmarkAt(s.cx + dx, s.cz + dz), `beside the ${kind} ${keyOf(s)}`).toBeFalsy();
        for (let a = 0; a < 4; a++) {
          const x = s.worldX + 18 * Math.cos(a * Math.PI / 2), z = s.worldZ + 18 * Math.sin(a * Math.PI / 2), g = surfaceBlockAt(x, z);
          if (g.river.strength > 0 || missionHold(climateNoise(), x, z, landBeforeMissions(climateNoise())) > 0) continue;
          expect(Math.abs(g.groundY + 0.5 - y), `the ground of the ${kind} ${keyOf(s)}`).toBeLessThan(0.6);
        }
      }
    } finally { seedClimate(12345); }
  });

  it('no tree stands in one and no grass grows through its floor', () => {
    const s = sites.find((q) => landmarkStanding(q).kind === 'shrine');
    expect(onLandmarkGround(s.worldX + 6, s.worldZ)).toBe(true);
    expect(landmarkFloors(s.cx, s.cz).some((f) => f.x === s.worldX && f.z === s.worldZ && f.r > 3)).toBe(true);
    expect(onLandmarkGround(0, 0)).toBe(false);
  });

  it('nothing grows in the pools of a warm spring, in whichever chunk they lie', () => {
    seedClimate(FIRST_WORLD_SEED); forgetBuilt();
    try {
      const at = { x: 1112, z: 488 }, clear = [];
      for (let x = at.x - 25; x <= at.x + 25; x += 5) for (let z = at.z - 25; z <= at.z + 25; z += 5) if (Math.hypot(x - at.x, z - at.z) < 25) clear.push(builtClear(x, z));
      expect(Math.max(...clear)).toBe(0);
    } finally { seedClimate(12345); forgetBuilt(); }
  });

  it('one placed by hand is in sight like the rest until it is taken away', () => {
    placeLandmark({ key: 'mine', kind: 'head', x: 60, z: 300 });
    expect(landmarksInSight(60, 250).find((m) => m.key === 'mine')).toMatchObject({ kind: 'head', fade: 1 });
    expect(landmarksInSight(60, 900).some((m) => m.key === 'mine')).toBe(false);
    removeLandmark('mine');
    expect(landmarksInSight(60, 250).some((m) => m.key === 'mine')).toBe(false);
    expect(() => placeLandmark({ key: 'x', kind: 'obelisk', x: 0, z: 0 })).toThrow(/no design/);
  });
});
