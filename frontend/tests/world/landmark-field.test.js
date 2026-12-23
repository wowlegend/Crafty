import { describe, it, expect, afterAll } from 'vitest';
import { seedClimate } from '../../src/world/climate.js';
import { landmarkAt } from '../../src/world/shrines.js';
import { isLandmarkChunk } from '../../src/world/landmarks.js';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import {
  landmarksInSight, fillLandmarkBoxes, isGreatLandmark, BOX_VERTS, NEAR_REACH, NEAR_FADE, FAR_REACH, FAR_FADE, GREAT_CELL,
} from '../../src/world/landmarkField.js';
import { landmarkBoxes } from '../../src/world/landmarkShapes.js';

// Landmarks seen from afar (REVIEW:world-w1:landmarks-afar). "A landmark 1 km away shows on the horizon as a silhouette
// that the real one replaces without a pop on approach." Every landmark is drawn from one list of boxes wherever the
// player stands (world/LandmarkField.jsx), so the questions are: which landmarks are in sight, at what fade, and is what
// is drawn of a landmark the same at 2 km as at its foot.
// NOT CHECKED here: the pixels (the lookbook frames judge the look on a real GPU).

seedClimate(12345);
afterAll(() => seedClimate(12345));

const CENTRES = [];
for (let z = -3000; z <= 3000; z += 1500) for (let x = -3000; x <= 3000; x += 1500) CENTRES.push([x, z]);
const sightOf = new Map(CENTRES.map(([x, z]) => [`${x},${z}`, landmarksInSight(x, z)]));
const keyOf = (s) => `${s.cx}_${s.cz}`;
const toLinear = () => [0.5, 0.25, 0.125];
const buffers = (boxes) => ({
  positions: new Float32Array(boxes * BOX_VERTS * 3), normals: new Float32Array(boxes * BOX_VERTS * 3), colors: new Float32Array(boxes * BOX_VERTS * 4),
});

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
      const far = sightOf.get(`${x},${z}`).filter((m) => m.kind !== 'monolith' && Math.hypot(m.x - x, m.z - z) > NEAR_REACH);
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
    const heart = sightOf.get('0,0').find((m) => m.kind === 'monolith');
    expect(Math.hypot(bh.x, bh.z), 'SETUP: the lair is about a kilometre out').toBeGreaterThan(1000);
    expect(heart?.fade).toBe(1);
  });
});

describe('approach: nothing is swapped on the way in', () => {
  // Walk straight at a landmark from past its reach to its foot: what is drawn of it is the same boxes at every step,
  // and its fade only rises, to 1 well before the near distance where the chunk loads.
  function walk(site, from) {
    const dx = (site.worldX - from[0]), dz = (site.worldZ - from[1]);
    const len = Math.hypot(dx, dz);
    const steps = [];
    let first = null;
    for (let d = len; d >= 0; d -= 8) {
      const t = 1 - d / len;
      const px = from[0] + dx * t, pz = from[1] + dz * t;
      const m = landmarksInSight(px, pz).find((q) => q.key === keyOf(site));
      if (!m) { steps.push({ d, fade: 0 }); continue; }
      const body = buffers(64), glow = buffers(8);
      const n = fillLandmarkBoxes([m], body, glow, toLinear);
      const positions = Array.from(body.positions.subarray(0, n.body * BOX_VERTS * 3));
      if (!first) first = positions;
      steps.push({ d, fade: m.fade, same: positions.every((v, i) => v === first[i]) && positions.length === first.length });
    }
    return steps;
  }

  it('a great landmark walked to from 2.6 km: fade only rises, is 1 inside its fade band, and its boxes never change', () => {
    const great = landmarkAt(...sightOf.get('0,0').filter((m) => m.kind !== 'monolith' && Math.hypot(m.x, m.z) > 1500)[0].key.split('_').map(Number));
    expect(great && isGreatLandmark(great), 'SETUP: a great landmark 1.5 km out').toBe(true);
    const dir = Math.atan2(great.worldZ, great.worldX);
    const from = [great.worldX - Math.cos(dir) * 2600, great.worldZ - Math.sin(dir) * 2600];
    const steps = walk(great, from);
    for (let i = 1; i < steps.length; i++) expect(steps[i].fade, `step ${i} at ${steps[i].d.toFixed(0)} m`).toBeGreaterThanOrEqual(steps[i - 1].fade);
    for (const s of steps) {
      if (s.d < FAR_REACH - FAR_FADE) expect(s.fade, `at ${s.d.toFixed(0)} m`).toBe(1);
      if (s.fade > 0) expect(s.same, `the boxes drawn at ${s.d.toFixed(0)} m differ from those first drawn`).toBe(true);
    }
    expect(steps[0].fade, 'SETUP: the walk starts past its reach').toBe(0);
  });

  it('a near-reach landmark: it fades in by its near band, then stays drawn, the same boxes, to its foot', () => {
    const plain = landmarksWithin(0, 0, 900).find((s) => !isGreatLandmark(s) && Math.hypot(s.worldX, s.worldZ) > NEAR_REACH + 50);
    expect(plain, 'SETUP: a landmark that is not its cell\'s great one').toBeTruthy();
    const steps = walk(plain, [0, 0]);
    for (let i = 1; i < steps.length; i++) expect(steps[i].fade).toBeGreaterThanOrEqual(steps[i - 1].fade);
    for (const s of steps) {
      if (s.d < NEAR_REACH - NEAR_FADE) expect(s.fade, `at ${s.d.toFixed(0)} m`).toBe(1);
      if (s.fade > 0) expect(s.same, `at ${s.d.toFixed(0)} m`).toBe(true);
    }
  });
});

describe('the boxes', () => {
  const mark = { key: 'k', kind: 'shrine', x: 100, z: -40, baseY: 60, lit: false, fade: 0.5 };

  it('stand where the landmark stands, with unit normals, its fade as alpha, and lights scaled past 1', () => {
    const body = buffers(64), glow = buffers(8);
    const n = fillLandmarkBoxes([mark], body, glow, toLinear);
    const boxes = landmarkBoxes('shrine', 60, false);
    expect(n.body + n.glow).toBe(boxes.length);
    for (let v = 0; v < n.body * BOX_VERTS; v++) {
      expect(Math.hypot(body.normals[v * 3], body.normals[v * 3 + 1], body.normals[v * 3 + 2])).toBe(1);
      expect(body.colors[v * 4 + 3]).toBe(0.5);
      expect(Math.abs(body.positions[v * 3] - 100)).toBeLessThanOrEqual(6);
      expect(Math.abs(body.positions[v * 3 + 2] + 40)).toBeLessThanOrEqual(6);
    }
    expect(glow.colors[0], 'the crystal\'s light is its colour times its intensity').toBeCloseTo(0.5 * 0.9, 6);
  });

  it('capture frames leave out the crystals and the lair\'s light, and keep the arch\'s beacon', () => {
    const marks = [mark, { ...mark, key: 'a', kind: 'arch' }, { ...mark, key: 'm', kind: 'monolith' }];
    const live = fillLandmarkBoxes(marks, buffers(64), buffers(8), toLinear);
    const capture = fillLandmarkBoxes(marks, buffers(64), buffers(8), toLinear, true);
    expect(live.glow).toBe(3);
    expect(capture.glow).toBe(1);
    expect(capture.body).toBe(live.body);
  });

  it('stop at a layer\'s capacity rather than writing past it', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ ...mark, key: `k${i}` }));
    const n = fillLandmarkBoxes(many, buffers(20), buffers(3), toLinear);
    expect(n).toEqual({ body: 20, glow: 3 });
  });
});
