import { describe, it, expect } from 'vitest';
import { makeWorldNoise } from '../world/worldNoise.js';
import { computeHeight, landBeforeMissions, LAIR_SITE, LAIR_CALM_INNER } from '../world/heightAt.js';
import { columnSurface } from '../world/columnSurface.js';
import { surfaceBlockAt, seedClimate, farSurfaceAt } from '../world/climate.js';
import { landmarkAt } from '../world/shrines.js';
import { missionSites, missionPlan, MISSION_SITES } from '../missions/sites.ts';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { BLOCK_ID } from '../world/blockIds.js';
import { MAX_SLOPE_CLIMB_RAD } from '../game/grounding.js';
import { palmSpots, pirateSea, seaAt, seaKeepsWhole, seaToWorld, seaTreeless, worldToSea } from './pirateSea.js';
import { ISLANDS, SLEEPER_SHELF, islandAt } from './seaLand.js';
import { isPlayableSeed } from '../world/worldMint.ts';
import { HOME_KEEP, SEA_FAR, SEA_R, SHORE_EDGE, SHORE_WANDER } from './seaSite.js';

const SEEDS = [12345, 777, 1, ...Array.from({ length: 197 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0)];
const worlds = SEEDS.map((seed) => {
  const { noise2D } = makeWorldNoise(seed);
  const landAt = landBeforeMissions(noise2D);
  return { seed, noise2D, landAt, sea: pirateSea(noise2D, landAt) };
});
const home = worlds[0];
/** The ground a foot stands on at a column, metres over the still sea. */
const upAt = (w, x, z) => columnSurface(w.noise2D, Math.floor(x), Math.floor(z)).groundY + 0.5 - SEA_LEVEL;
const localUp = (w, lx, lz) => { const p = seaToWorld(w.sea, lx, lz); return upAt(w, p.x, p.z); };

describe('where the sea lies, in two hundred worlds', () => {
  it('is within reach of the Hearth, and off the home valley, the dragon and the other missions', () => {
    for (const { seed, noise2D, landAt, sea } of worlds) {
      const far = Math.hypot(sea.x, sea.z);
      expect(far, `seed ${seed}: from the Hearth`).toBeGreaterThan(880);
      expect(far, `seed ${seed}: from the Hearth`).toBeLessThan(SEA_FAR + 5);
      expect(Math.hypot(sea.x - LAIR_SITE.x, sea.z - LAIR_SITE.z), `seed ${seed}: from the lair`).toBeGreaterThan(SEA_R + SHORE_WANDER + LAIR_CALM_INNER);
      const sites = missionSites(noise2D, landAt);
      for (const { id } of MISSION_SITES) {
        const { box, blend } = missionPlan(id);
        for (const [bx, bz] of [[box.x0 - blend, 0], [box.x1 + blend, 0], [0, box.z0 - blend], [0, box.z1 + blend]]) {
          const p = seaToWorld(sites[id], bx, bz); // the mission sites' own frame
          const c = seaAt(noise2D, Math.floor(p.x), Math.floor(p.z), landAt);
          expect(c === null || c.shore > SHORE_EDGE * 0.9, `seed ${seed}: the sea touches the ${id}'s ground`).toBe(true);
        }
      }
    }
  });

  it('leaves every column of the home valley to it, and the lair its ground', () => {
    for (const { seed, noise2D, landAt } of worlds) {
      for (let a = 0; a < 48; a++) {
        const t = a / 48 * Math.PI * 2;
        expect(seaAt(noise2D, Math.round(Math.cos(t) * (HOME_KEEP - 4)), Math.round(Math.sin(t) * (HOME_KEEP - 4)), landAt), `seed ${seed}`).toBeNull();
        // From the valley's edge out the sea may be asked, but nothing within a shore's width of its water is this near.
        const x = Math.round(Math.cos(t) * (HOME_KEEP + 6)), z = Math.round(Math.sin(t) * (HOME_KEEP + 6));
        const near = seaAt(noise2D, x, z, landAt);
        if (near) expect(near.shore, `seed ${seed}: (${x}, ${z})`).toBeGreaterThan(80);
        const l = seaAt(noise2D, LAIR_SITE.x + Math.round(Math.cos(t) * LAIR_CALM_INNER), LAIR_SITE.z + Math.round(Math.sin(t) * LAIR_CALM_INNER), landAt);
        expect(l === null || l.shore > 80, `seed ${seed}: the sea reaches the lair`).toBe(true);
      }
    }
  });

  it('is reached from the Hearth on dry feet: no water on the straight walk to the cove', () => {
    const wet = worlds.filter((w) => {
      const { cove } = w.sea;
      const n = Math.ceil(Math.hypot(cove.x, cove.z) / 6);
      for (let i = 0; i <= n; i++) if (upAt(w, cove.x * i / n, cove.z * i / n) < 0) return true;
      return false;
    });
    // The odd world has it across a strait, and is never dealt to a new player (world/worldMint.ts).
    expect(wet.length).toBeLessThan(3);
    expect(wet.filter((w) => isPlayableSeed(w.seed)).map((w) => w.seed)).toEqual([]);
  });

  it('two worlds have it in different places, and one world in the same one every time', () => {
    expect(new Set(worlds.map((w) => `${w.sea.x},${w.sea.z}`)).size).toBeGreaterThan(150);
    const again = makeWorldNoise(777).noise2D;
    expect(pirateSea(again, landBeforeMissions(again))).toEqual(worlds[1].sea);
  });
});

describe('the ground of it', () => {
  // A few worlds, every quarter turn among them.
  const some = [home, ...[0, 1, 2, 3].map((turn) => worlds.find((w) => w !== home && w.sea.turn === turn))];

  it('SETUP: every quarter turn is among the worlds looked at', () => {
    expect(new Set(some.map((w) => w.sea.turn)).size).toBe(4);
  });

  it('the islands are the same in every world, spot for spot, whatever way the sea is turned', () => {
    for (const w of some) {
      for (const isle of w.sea.islands) {
        const mine = ISLANDS.find((i) => i.id === isle.id);
        const l = worldToSea(w.sea, isle.x, isle.z);
        expect([l.x, l.z], isle.id).toEqual([mine.x, mine.z]);
        for (const [name, s] of Object.entries(isle.spots)) {
          if (name.startsWith('gap')) continue;
          expect(Math.abs(upAt(w, s.x, s.z) + SEA_LEVEL - s.y), `seed ${w.seed}: ${isle.id} ${name}`).toBeLessThan(0.9);
        }
        expect(upAt(w, isle.land.shore.x, isle.land.shore.z), `${isle.id}: the sand at her bow`).toBeGreaterThan(-0.3);
      }
    }
  });

  it('each island is as high as its record says, and its land and its seabed end inside its reach', () => {
    for (const it of ISLANDS) {
      let top = -Infinity, rim = -Infinity;
      for (let u = -it.reach; u <= it.reach; u++) for (let v = -it.reach; v <= it.reach; v++) {
        const m = islandAt(it.x + u, it.z + v);
        if (!m) continue;
        top = Math.max(top, m.up);
        if (Math.hypot(u, v) > it.reach - 1.5) rim = Math.max(rim, m.up);
      }
      expect(Math.abs(top - it.top), `${it.id}: the top is ${top.toFixed(2)}`).toBeLessThan(0.4);
      expect(rim, `${it.id}: its seabed stands as a wall at its reach`).toBeLessThan(-20);
    }
  });

  it('no beach is a cliff: by the water a step past two metres in one is bare rock', () => {
    for (const w of some.slice(0, 3)) {
      const walls = [];
      const seen = (x, z) => { const s = columnSurface(w.noise2D, x, z); return { y: s.groundY, b: s.surfaceBlock }; };
      for (const isle of [...w.sea.islands, { id: 'cove', ...w.sea.cove, r: 60 }]) {
        for (let x = Math.floor(isle.x - isle.r - 45); x < isle.x + isle.r + 45; x += 2) for (let z = Math.floor(isle.z - isle.r - 45); z < isle.z + isle.r + 45; z += 2) {
          const a = seen(x, z), b = seen(x + 1, z);
          if (Math.abs(a.y - b.y) > 2 && Math.max(a.y, b.y) > SEA_LEVEL && Math.min(a.y, b.y) < SEA_LEVEL + 5 && a.b !== BLOCK_ID.stone && b.b !== BLOCK_ID.stone) walls.push(`${isle.id} (${x}, ${z}): ${a.y.toFixed(1)} to ${b.y.toFixed(1)}`);
        }
      }
      expect(walls, `seed ${w.seed}`).toEqual([]);
    }
  });

  it("a foot climbs from the beach to the skull's cave and its crown, and up the Sleeper's back", () => {
    const steep = Math.tan(MAX_SLOPE_CLIMB_RAD);
    const reach = (it, from, to) => {
      // A flood over half-metre strides no steeper than the player climbs.
      const S = 0.5, key = (i, j) => i * 4096 + j;
      const start = [Math.round(from[0] / S), Math.round(from[1] / S)];
      const queue = [start], seen = new Set([key(...start)]);
      const up = (i, j) => islandAt(it.x + i * S, it.z + j * S)?.up ?? -99;
      while (queue.length) {
        const [i, j] = queue.pop();
        if (Math.hypot(i * S - to[0], j * S - to[1]) < 1.5) return true;
        const h = up(i, j);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = key(i + di, j + dj);
          if (seen.has(k)) continue;
          const g = up(i + di, j + dj);
          if (g < 0 || (g - h) / S > steep) continue;
          seen.add(k); queue.push([i + di, j + dj]);
        }
      }
      return false;
    };
    const of = (id) => ISLANDS.find((i) => i.id === id);
    const skull = of('skull'), sleeper = of('sleeper'), crater = of('secret5');
    expect(reach(skull, skull.spots.beach, skull.spots.cave), 'to the cave').toBe(true);
    expect(reach(skull, skull.spots.cave, skull.spots.top), 'from the cave to the crown').toBe(true);
    expect(reach(sleeper, sleeper.spots.beach, sleeper.spots.treasure), 'to the treasure').toBe(true);
    expect(reach(crater, crater.spots.sill, crater.spots.hoard), 'into the crater').toBe(true);
    expect(reach(of('secret2'), of('secret2').spots.beach, of('secret2').spots.hoard), 'control: nobody walks up the pillar').toBe(false);
  });

  it("the Sleeper has its flat crown, its shallow ring and nothing else within 150 m", () => {
    const it = ISLANDS.find((i) => i.id === 'sleeper');
    for (let a = 0; a < 32; a++) {
      const t = a / 32 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      expect(islandAt(it.x + c * 7.5, it.z - 5 + s * 7.5).up).toBeCloseTo(it.top, 1);
      for (const r of [58, 66, SLEEPER_SHELF - 4]) {
        const up = islandAt(it.x + c * r, it.z + s * r).up;
        expect(up, `the shelf at ${r} m`).toBeGreaterThan(-6.5);
        expect(up, `the shelf at ${r} m`).toBeLessThan(-1.5);
      }
    }
    for (let x = -150; x <= 150; x += 3) for (let z = -150; z <= 150; z += 3) {
      const d = Math.hypot(x, z);
      if (d < 56 || d > 150) continue;
      expect(localUp(home, it.x + x, it.z + z), `(${x}, ${z}) from its middle`).toBeLessThan(0);
    }
  });

  it('the cove has a level beach, a dock over deep water and a flat place for the tavern', () => {
    for (const w of some) {
      const { dock, berth, tavern, oldMan } = w.sea.cove;
      for (let x = -26; x <= 26; x += 2) for (let z = 440; z <= 468; z += 2) {
        const up = localUp(w, x, z);
        expect(up, `seed ${w.seed}: the beach at (${x}, ${z})`).toBeGreaterThan(2.4);
        expect(up, `seed ${w.seed}: the beach at (${x}, ${z})`).toBeLessThan(4.2);
      }
      const p = worldToSea(w.sea, tavern.x, tavern.z);
      const under = [];
      for (let x = -tavern.half; x < tavern.half; x++) for (let z = -tavern.half; z < tavern.half; z++) under.push(localUp(w, p.x + x + 0.5, p.z + z + 0.5));
      expect(Math.max(...under) - Math.min(...under), `seed ${w.seed}: the tavern's floor`).toBeLessThan(0.15);
      expect(Math.abs(upAt(w, oldMan.x, oldMan.z) + SEA_LEVEL - oldMan.y)).toBeLessThan(0.6);
      // The deck meets the sand at one end, and has a ship's depth about its last 16 m.
      expect(Math.abs(localUp(w, dock.x, dock.z0) + SEA_LEVEL - dock.y), `seed ${w.seed}: the dock's step`).toBeLessThan(0.6);
      for (let z = dock.z1 - 10; z <= dock.z1 + 16; z += 2) for (let x = -8; x <= 8; x += 2) expect(localUp(w, dock.x + x, z), `seed ${w.seed}: the dock at (${x}, ${z})`).toBeLessThan(-6);
      for (let z = 300; z < dock.z1; z += 4) for (let x = -20; x <= 20; x += 4) expect(localUp(w, x, z), `seed ${w.seed}: the way out at (${x}, ${z})`).toBeLessThan(-6);
      expect(upAt(w, berth.x, berth.z)).toBeLessThan(-6);
    }
  });

  it('a ship sails from her berth to within hail of every landing, and into the reef', () => {
    const CELL = 4, half = 480 / CELL;
    for (const w of [...some, worlds[7], worlds[23]]) {
      const start = worldToSea(w.sea, w.sea.cove.berth.x, w.sea.cove.berth.z);
      const key = (i, j) => (i + half) * (2 * half + 1) + j + half;
      const deep = (i, j) => Math.abs(i) <= half && Math.abs(j) <= half && localUp(w, i * CELL, j * CELL) < -2.5;
      const first = [Math.round(start.x / CELL), Math.round(start.z / CELL)];
      const seen = new Set([key(...first)]), queue = [first];
      while (queue.length) {
        const [i, j] = queue.pop();
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = key(i + di, j + dj);
          if (!seen.has(k) && deep(i + di, j + dj)) { seen.add(k); queue.push([i + di, j + dj]); }
        }
      }
      expect(deep(...first), 'the berth is afloat').toBe(true);
      for (const isle of w.sea.islands) {
        expect(upAt(w, isle.land.x, isle.land.z), `${isle.id}: water under her middle at the landing`).toBeLessThan(-2);
        const l = worldToSea(w.sea, isle.land.x, isle.land.z);
        let near = false;
        for (let i = -9; i <= 9 && !near; i++) for (let j = -9; j <= 9 && !near; j++) near = Math.hypot(i, j) * CELL < 36 && seen.has(key(Math.round(l.x / CELL) + i, Math.round(l.z / CELL) + j));
        expect(near, `seed ${w.seed}: no water leads to ${isle.id}`).toBe(true);
      }
    }
  });

  it("the reef's two gaps are 26 m wide and 6 m deep, right through its ring", () => {
    const reef = home.sea.islands.find((i) => i.id === 'reef'), it = ISLANDS.find((i) => i.id === 'reef');
    for (const gap of ['gap1', 'gap2']) {
      const g = worldToSea(home.sea, reef.spots[gap].x, reef.spots[gap].z);
      const l = Math.hypot(g.x - it.x, g.z - it.z), ux = (g.x - it.x) / l, uz = (g.z - it.z) / l;
      for (let r = 26; r <= 80; r += 3) for (let a = -13; a <= 13; a += 2) {
        expect(islandAt(it.x + ux * r - uz * a, it.z + uz * r + ux * a)?.up ?? -20, `${gap} ${r} m out, ${a} m off its middle`).toBeLessThan(-6);
      }
    }
  });

  it('the water is deep 40 m off any shore of the open sea', () => {
    for (let x = -300; x <= 300; x += 12) for (let z = -300; z <= 200; z += 12) {
      let near = false;
      for (const it of ISLANDS) if (Math.hypot(x - it.x, z - it.z) < it.reach) near = true;
      if (!near) expect(localUp(home, x, z), `(${x}, ${z})`).toBeLessThan(-17);
    }
  });
});

describe('what the rest of the game is told', () => {
  it('the worker, the main thread and the far field read one ground', () => {
    seedClimate(777);
    const w = worlds[1];
    try {
      for (const isle of w.sea.islands) for (let d = -20; d <= 20; d += 5) {
        const x = isle.x + d, z = isle.z - d;
        const mine = columnSurface(w.noise2D, x, z), main = surfaceBlockAt(x, z);
        expect([main.surfaceY, main.surfaceBlock, main.biome]).toEqual([mine.surfaceY, mine.surfaceBlock, mine.biome.name]);
        expect(farSurfaceAt(x, z).isWater, 'the rings leave the islands to their own meshes').toBe(true);
      }
    } finally { seedClimate(12345); }
  });

  it('island ground is lush in every world: sand by the water, one green biome above it', () => {
    for (const w of worlds.slice(0, 40)) for (const isle of w.sea.islands) {
      const s = columnSurface(w.noise2D, Math.floor(isle.spots.hoard?.x ?? isle.x), Math.floor(isle.spots.hoard?.z ?? isle.z));
      expect(s.biome.name, `seed ${w.seed}: ${isle.id}`).toBe('jungle');
    }
    const shore = home.sea.islands[0].land.shore;
    expect(columnSurface(home.noise2D, Math.floor(shore.x), Math.floor(shore.z)).surfaceBlock).toBe(BLOCK_ID.sand);
  });

  it('nothing the world sets down by itself stands on the sea: no shrine, no cave, no tree on a beach, a path or the crown', () => {
    const { sea, noise2D, landAt } = home;
    let shrines = 0;
    for (const isle of [...sea.islands, { ...sea.cove, r: 40 }]) {
      const c = [Math.floor(isle.x / 16), Math.floor(isle.z / 16)];
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
        const site = landmarkAt(c[0] + i, c[1] + j);
        if (site && Math.hypot(site.worldX - isle.x, site.worldZ - isle.z) < isle.r + 16) shrines++;
      }
      expect(seaKeepsWhole(noise2D, Math.floor(isle.x), Math.floor(isle.z), landAt)).toBe(true);
      for (const s of Object.values(isle.spots ?? {})) expect(seaTreeless(noise2D, Math.floor(s.x), Math.floor(s.z), landAt)).toBe(true);
    }
    expect(shrines).toBe(0);
    for (let x = -34; x <= 34; x += 3) for (let z = 424; z <= 474; z += 3) {
      const p = seaToWorld(sea, x, z);
      expect(seaTreeless(noise2D, Math.floor(p.x), Math.floor(p.z), landAt), `the cove's beach at (${x}, ${z})`).toBe(true);
    }
  });

  it('about a hundred and twenty palms stand on sand or grass, on the ground, off the paths, the same every time', () => {
    for (const w of [home, worlds[1], worlds[2]]) {
      const palms = palmSpots(w.sea);
      expect(palms.length).toBeGreaterThan(95);
      expect(palms.length).toBeLessThan(145);
      expect(palmSpots(w.sea)).toEqual(palms);
      for (const p of palms) {
        const up = p.y - SEA_LEVEL;
        expect(up).toBeGreaterThanOrEqual(0.8);
        expect(up).toBeLessThanOrEqual(7);
        expect(Math.abs(upAt(w, p.x, p.z) - up), `seed ${w.seed}: the palm at (${p.x.toFixed(0)}, ${p.z.toFixed(0)}) is off the ground`).toBeLessThan(1);
        expect([BLOCK_ID.sand, BLOCK_ID.grass]).toContain(columnSurface(w.noise2D, Math.floor(p.x), Math.floor(p.z)).surfaceBlock);
      }
      for (const isle of w.sea.islands) expect(palms.some((p) => Math.hypot(p.x - isle.x, p.z - isle.z) < isle.r + 20), `${isle.id} has none`).toBe(true);
    }
  });

  it('a column far from the sea is told of none, and the columns of it are finite', () => {
    const { noise2D, landAt, sea } = home;
    expect(seaAt(noise2D, 0, 0, landAt)).toBeNull();
    expect(seaAt(noise2D, 3000, 3000, landAt)).toBeNull();
    expect(seaAt(noise2D, -sea.x - 200, -sea.z, landAt)).toBeNull();
    for (let x = -700; x <= 700; x += 37) for (let z = -700; z <= 700; z += 37) {
      const c = computeHeight(noise2D, sea.x + x, sea.z + z);
      for (const k of ['continent', 'moisture', 'temperature', 'n', 'baseHeight']) expect(Number.isFinite(c[k]), `${k} at (${x}, ${z})`).toBe(true);
    }
  });
});
