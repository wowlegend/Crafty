import { describe, it, expect } from 'vitest';
import { Mesh, MeshBasicMaterial, RingGeometry, DoubleSide, Raycaster, Vector3 } from 'three';
import { decalFor, decalOpacity, decalSpin, placeDecal, DECAL_GEOMETRY, DECAL_LIFT, DRAPE_STEP } from './dragonTelegraphs.js';
import { stepDragon, windUp, launchFireball, stepFireball, DRAGON_MOVES, FIREBALL_BURST_UP } from '../game/dragonMoves.js';
import { createBossCombat } from '../game/bossCombat.js';
import { STRINGS } from '../i18n/strings.js';

const recAt = (x = 0, z = 0) => { const r = createBossCombat(); r.active = true; r.health = 300; r.position.x = x; r.position.z = z; return r; };
const ctx = (px, pz, over = {}) => ({ phase: 1, tricks: ['fireball', 'lava', 'summon'], player: { x: px, y: 0, z: pz },
  playerAlive: true, invincible: false, groundY: 0, damage: 25, ...over });

describe('one decal per windup, from the machine\'s own events', () => {
  it('every move that lands on the ground is drawn there; the lava and the rain draw their own marks', () => {
    const shapes = Object.fromEntries(Object.keys(DRAGON_MOVES).map((m) => [m, decalFor(windUp(m, recAt(), { x: 0, y: 0, z: 6 }, 500), { x: 0, z: 0 })?.shape ?? null]));
    expect(shapes).toEqual({ fireball: 'disc', swoop: 'lane', barrage: null, diveBomb: 'disc', bite: 'arc', tailSweep: 'sweep', breath: 'cone',
      charge: 'lane', roar: 'ring', lava: null, summon: 'ring', takeoff: 'ring', rage: 'ring' });
  });
  it('brightens as the windup closes: 0.25 at its start, 0.75 at the strike, never darker on the way', () => {
    const ms = 900;
    let prev = -1;
    for (let t = 0; t <= ms; t += 30) {
      const o = decalOpacity(t, ms, ms);
      expect(o, `at ${t} ms`).toBeGreaterThanOrEqual(prev);
      prev = o;
    }
    expect(decalOpacity(0, ms, ms)).toBeCloseTo(0.25);
    expect(decalOpacity(ms, ms, ms)).toBeCloseTo(0.75);
  });
  it('the bite\'s arc points where the dragon bites: the flat ring sector\'s middle, spun, lies along the heading', () => {
    for (const heading of [0, 0.7, Math.PI / 2, 2.5, -1.2]) {
      const m = new Mesh(new RingGeometry(...DECAL_GEOMETRY.arc));
      m.rotation.set(-Math.PI / 2, 0, decalSpin(heading));
      m.updateMatrixWorld();
      const mid = new Vector3(1, 0, 0).applyMatrix4(m.matrixWorld);
      expect(mid.x, `heading ${heading}`).toBeCloseTo(Math.sin(heading), 6);
      expect(mid.z, `heading ${heading}`).toBeCloseTo(Math.cos(heading), 6);
      expect(mid.y).toBeCloseTo(0, 6);
    }
  });
});

// EACH DECAL COVERS EXACTLY THE GROUND ITS MOVE LANDS ON. The decal is the player's read of where the move lands; the
// machine's resolution is where it does. Both are driven here from the machine's own events: the decal is the real
// geometry laid by the real placeDecal, a ray straight down at a place says whether it is drawn there, and the move is
// resolved with the player standing at that place. A band 5 cm either side of each drawn edge is left out (the edge is
// a polygon of the true curve); everything else must agree.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const geometryOf = (shape) => new RingGeometry(...DECAL_GEOMETRY[shape]);
/** Whether decal `d`, laid as the dragon lays it, is drawn over the ground at (x, z). */
function drawnAt(d) {
  const mesh = new Mesh(geometryOf(d.shape), new MeshBasicMaterial({ side: DoubleSide }));
  placeDecal(mesh, d, 0);
  mesh.updateMatrixWorld(true);
  const ray = new Raycaster();
  const from = new Vector3();
  const down = new Vector3(0, -1, 0);
  return (x, z) => { ray.set(from.set(x, 5, z), down); return ray.intersectObject(mesh).length > 0; };
}

describe('each decal covers exactly the ground its move lands on', () => {
  it('what is drawn is what is hit: the bite, the tail, the breath and the dive-bomb, at every heading', () => {
    const bx = 3, bz = -2;
    const bad = [];
    let struck = 0, missed = 0;
    for (const move of ['bite', 'tailSweep', 'breath', 'diveBomb']) {
      const m = DRAGON_MOVES[move];
      for (let k = 0; k < 6; k++) {
        const h = -Math.PI + (k + 0.37) * (Math.PI / 3);
        const aim = { x: bx + 3 * Math.sin(h), y: 0, z: bz + 3 * Math.cos(h) };
        const wound = () => { const r = recAt(bx, bz); r.yaw = h; r.stance = 'ground'; return [r, windUp(move, r, aim, 500)]; };
        const d0 = decalFor(wound()[1], { x: bx, z: bz });
        const drawn = drawnAt(d0);
        for (let x = -14; x <= 14; x += 0.7) {
          for (let z = -14; z <= 14; z += 0.7) {
            const px = bx + x + 0.013, pz = bz + z + 0.029;
            const d = Math.hypot(px - d0.x, pz - d0.z);
            const edge = m.arc ? Math.abs(Math.abs(wrap(Math.atan2(px - bx, pz - bz) - d0.heading)) - m.arc / 2) * d : 1;
            if (d < 0.05 || Math.abs(d - d0.radius) < 0.05 || edge < 0.08) continue;
            const [rec] = wound();
            const at = (t) => stepDragon(rec, ctx(px, pz), t).some((e) => e.type === 'strike');
            const first = at(500);
            const lands = move === 'breath' ? at(501) : first;
            if (lands) struck += 1; else missed += 1;
            if (lands !== drawn(px, pz) && bad.length < 6) bad.push({ move, h: +h.toFixed(2), at: [+x.toFixed(2), +z.toFixed(2)], lands });
          }
        }
      }
    }
    expect(bad).toEqual([]);
    expect(struck).toBeGreaterThan(400);
    expect(missed).toBeGreaterThan(400);
  });

  it('the fireball bursts on the disc its windup showed, and hits exactly the players standing on that disc', () => {
    const mouth = { x: 0, y: 14.2, z: 1.5 };
    let checked = 0, hits = 0, misses = 0;
    const bad = [];
    for (const aim of [{ x: 9, z: 4 }, { x: -6, z: 11 }, { x: 2.5, z: -13 }]) {
      const rec = recAt(0, 0); rec.position.y = 13;
      const ev = windUp('fireball', rec, { ...aim, y: 0 }, 600);
      const disc = decalFor(ev, rec.position);
      const drawn = drawnAt(disc);
      // The player runs 4 m off the mark during the windup: the launch still goes to the mark.
      const [launch] = stepDragon(rec, ctx(aim.x + 4, aim.z - 1, { phase: 0 }), ev.until);
      expect(launch, 'the fireball launched at somewhere other than its mark').toMatchObject({ type: 'launch', at: { x: aim.x, y: 0, z: aim.z } });
      for (let x = -3; x <= 3; x += 0.25) {
        for (let z = -3; z <= 3; z += 0.25) {
          const px = aim.x + x + 0.011, pz = aim.z + z + 0.023;
          if (Math.abs(Math.hypot(px - disc.x, pz - disc.z) - disc.radius) < 0.05) continue;
          const f = launchFireball(mouth, launch.at);
          let outcome = 'flying';
          for (let i = 0; outcome === 'flying' && i < 600; i++) outcome = stepFireball(f, 1 / 60, { x: px, y: 0, z: pz });
          expect(outcome, 'the fireball never arrived').not.toBe('flying');
          expect([f.x, f.y, f.z]).toEqual([expect.closeTo(aim.x, 6), expect.closeTo(FIREBALL_BURST_UP, 6), expect.closeTo(aim.z, 6)]);
          const shown = drawn(px, pz);
          checked += 1;
          if (outcome === 'hit') hits += 1; else misses += 1;
          if ((outcome === 'hit') !== shown && bad.length < 6) bad.push({ aim, at: [+(px - aim.x).toFixed(2), +(pz - aim.z).toFixed(2)], outcome, shown });
        }
      }
    }
    expect(bad, `the fireball hit where its disc is not drawn, or missed where it is: ${JSON.stringify(bad)}`).toEqual([]);
    expect(checked, 'SETUP: too few places checked').toBeGreaterThan(1700);
    expect(hits, 'SETUP: no place the fireball hits').toBeGreaterThan(50);
    expect(misses, 'SETUP: no place the fireball misses').toBeGreaterThan(500);
  });

  it('on uneven ground each decal lies on the ground under it: a step inside the bite is red, a canopy over it is not', () => {
    // Two grounds. A one-metre step east of x = 1.5, rising a quarter metre a metre north of z = 0, with a 9 m tree top
    // over (-3, -1); and a 31-degree hillside, steady for every metre of the roar's 9 m. The ray reads the decal's
    // height where a player stands; a flat decal at the centre's height passed under the step and the hill, where the
    // depth test hid it (REVIEW:w3b:roar-ring-hidden-by-terrain), and a reach held to the centre's height let the
    // roar's far rim sink into a long slope.
    const tree = (x, z) => Math.hypot(x + 3, z + 1) < 1.5;
    const stepped = (x, z) => (x > 1.5 ? 1 : 0) + Math.max(0, z) * 0.25;
    const grounds = [
      { name: 'step', groundAt: (x, z) => (tree(x, z) ? 9 : stepped(x, z)), want: stepped,
        // Leave out the step's edge and the canopy's rim, where one drawn triangle spans both heights.
        skip: (x, z) => Math.abs(x - 1.5) < 0.9 || Math.abs(Math.hypot(x + 3, z + 1) - 1.5) < 0.6 },
      { name: 'hillside', groundAt: (x) => 0.6 * x, want: (x) => 0.6 * x, skip: () => false },
    ];
    const shapes = [
      { shape: 'arc', x: 0, z: 0, radius: DRAGON_MOVES.bite.reach, heading: Math.PI / 2 },
      { shape: 'sweep', x: 0, z: 0, radius: DRAGON_MOVES.tailSweep.radius, heading: 0.4 },
      { shape: 'disc', x: -1, z: 0, radius: 2.5 },
      { shape: 'ring', x: 0, z: 0, radius: DRAGON_MOVES.roar.radius },
    ];
    let checked = 0, onStep = 0, underTree = 0, highOnHill = 0;
    const bad = [];
    for (const g of grounds) {
      for (const d of shapes) {
        const mesh = new Mesh(geometryOf(d.shape), new MeshBasicMaterial({ side: DoubleSide }));
        placeDecal(mesh, d, g.groundAt(d.x, d.z) + DECAL_LIFT, g.groundAt);
        mesh.updateMatrixWorld(true);
        const ray = new Raycaster();
        for (let x = -10; x <= 10; x += 0.37) {
          for (let z = -10; z <= 10; z += 0.37) {
            if (g.skip(x, z)) continue;
            ray.set(new Vector3(x, 30, z), new Vector3(0, -1, 0));
            const hit = ray.intersectObject(mesh)[0];
            if (!hit) continue;
            checked += 1;
            const want = g.want(x, z) + DECAL_LIFT;
            if (g.name === 'step' && x > 2.4 && !tree(x, z)) onStep += 1;
            if (g.name === 'step' && tree(x, z)) underTree += 1;
            if (g.name === 'hillside' && want > 4.5) highOnHill += 1;
            if (Math.abs(hit.point.y - want) > 0.05 && bad.length < 6) bad.push({ ground: g.name, shape: d.shape, at: [+x.toFixed(2), +z.toFixed(2)], y: +hit.point.y.toFixed(2), want: +want.toFixed(2) });
          }
        }
      }
    }
    expect(bad, `a decal left the ground it marks: ${JSON.stringify(bad)}`).toEqual([]);
    expect(checked, 'SETUP: too few places checked').toBeGreaterThan(1500);
    expect(onStep, 'SETUP: no place on the step').toBeGreaterThan(200);
    expect(underTree, 'SETUP: no place under the canopy').toBeGreaterThan(0);
    expect(highOnHill, 'SETUP: no place on the hill more than 4.5 m over the dragon').toBeGreaterThan(20);
    expect(9 - 1, 'SETUP: the canopy must be a jump past a drape step').toBeGreaterThan(DRAPE_STEP + DRAGON_MOVES.roar.radius / 8);
  });

  it('a mesh draped once lies flat again when laid with no ground probe', () => {
    const mesh = new Mesh(geometryOf('disc'));
    const d = { shape: 'disc', x: 0, z: 0, radius: 2 };
    placeDecal(mesh, d, 0.06, (x) => (x > 0 ? 1 : 0));
    placeDecal(mesh, d, 0.06);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) expect(pos.getZ(i)).toBe(0);
  });

  it('a player on the mark is hit through a jump, and clear of it on a pillar 3 m up', () => {
    const at = { x: 4, y: 10, z: 4 };
    const burst = (y) => {
      const f = launchFireball({ x: 0, y: 25, z: 0 }, at);
      let outcome = 'flying';
      for (let i = 0; outcome === 'flying' && i < 600; i++) outcome = stepFireball(f, 1 / 60, { x: 4.3, y, z: 3.8 });
      return outcome;
    };
    expect(burst(10)).toBe('hit');
    expect(burst(11.2)).toBe('hit');
    expect(burst(13)).toBe('miss');
  });
});

describe('the dragon\'s lines read the fight in both languages', () => {
  const KEYS = ['notice.bossPhase2', 'notice.bossPhase3'];
  it('the phase lines read in both languages, and the Chinese has no Latin letter', () => {
    for (const k of KEYS) {
      expect(STRINGS.en[k], k).toEqual(expect.any(String));
      expect(STRINGS['zh-CN'][k], `${k} has no zh-CN line`).toEqual(expect.any(String));
      expect(STRINGS['zh-CN'][k], `${k} in zh-CN is the English line`).not.toBe(STRINGS.en[k]);
      expect(STRINGS['zh-CN'][k], `${k} in zh-CN carries Latin letters`).not.toMatch(/[A-Za-z]/);
    }
  });
  it('the attack calls are gone: their keys are in neither dictionary', () => {
    for (const k of ['notice.bossFireball', 'notice.bossRoar', 'notice.bossLava', 'notice.bossSummon']) {
      expect(STRINGS.en[k], k).toBeUndefined();
      expect(STRINGS['zh-CN'][k], k).toBeUndefined();
    }
  });
});
