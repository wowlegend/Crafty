import { describe, it, expect } from 'vitest';
import { snapShadowCentre, sunWorldPosition, SUN_DISTANCE, SUN_OFFSET } from '../../src/render/Atmosphere.jsx';
import { TIERS } from '../../src/render/quality.js';
import * as THREE from 'three';

describe('the shadow frustum follows the player', () => {
  it('centres on the player, not the world origin (the original defect)', () => {
    const far = snapShadowCentre({ x: 500, z: -300 }, 72, 2048);
    expect(far.x).toBeGreaterThan(400);
    expect(far.z).toBeLessThan(-200);
  });

  it('snaps to whole texels rather than tracking the player continuously', () => {
    const extent = 72, mapSize = 2048;
    const unitsPerTexel = (extent * 2) / mapSize; // ~0.0703
    // A nudge of a tenth of a texel must not move the centre at all.
    const a = snapShadowCentre({ x: 100, z: 100 }, extent, mapSize);
    const b = snapShadowCentre({ x: 100 + unitsPerTexel * 0.1, z: 100 }, extent, mapSize);
    expect(b.x).toBe(a.x);
    // A full texel must.
    const c = snapShadowCentre({ x: 100 + unitsPerTexel, z: 100 }, extent, mapSize);
    expect(c.x).not.toBe(a.x);
    expect(Math.abs(c.x - a.x)).toBeCloseTo(unitsPerTexel, 10);
  });

  it('every returned centre lies exactly on the texel lattice', () => {
    const extent = 72, mapSize = 1024;
    const unitsPerTexel = (extent * 2) / mapSize;
    for (const x of [0, 0.01, -7.3, 133.7, -999.9]) {
      const { x: sx } = snapShadowCentre({ x, z: 0 }, extent, mapSize);
      expect(Math.abs(sx / unitsPerTexel - Math.round(sx / unitsPerTexel))).toBeLessThan(1e-9);
    }
  });

  it('snaps symmetrically, so walking out and back returns the same centre', () => {
    // Math.floor would bias one direction: +d and -d must be mirror images or shadows drift on a round trip.
    const p = snapShadowCentre({ x: 12.3456, z: 0 }, 72, 2048);
    const n = snapShadowCentre({ x: -12.3456, z: 0 }, 72, 2048);
    expect(n.x).toBeCloseTo(-p.x, 10);
  });

  it('is safe on a missing or non-finite player position (boot, or a NaN leak)', () => {
    for (const bad of [null, undefined, {}, { x: NaN, z: 0 }, { x: 0, z: Infinity }]) {
      const r = snapShadowCentre(bad, 72, 2048);
      expect(Number.isFinite(r.x) && Number.isFinite(r.z)).toBe(true);
    }
  });

  it("the player's own ground sits inside the shadow map at every tier, sun high or low, at any terrain height", () => {
    // THE DEFECT (AUDIT:ultra-1101:6-audio-scene-rest-3). The target sat at y=0 while the ground is 28 to 90 m up,
    // so the frustum's centre slid DOWN the light ray: at a low sun the player's ground was 30 to 80 m off-centre in
    // light space, beyond the low tier's +-40, and outside the map a fragment reads as lit. Built with three's own
    // shadow camera (DirectionalLightShadow.updateMatrices: position at the light, lookAt the target).
    const tiers = Object.keys(TIERS);
    expect(tiers.length).toBe(3); // the loop below must not be vacuous
    let checked = 0;
    for (const t of tiers) {
      const extent = (TIERS[t].renderDistance + 0.5) * 16;
      const mapSize = TIERS[t].shadowMapSize;
      for (const elevDeg of [8, 20, 45, 80]) {
        const e = (elevDeg * Math.PI) / 180;
        const dir = [-Math.cos(e) * 0.7, Math.sin(e), -Math.cos(e) * 0.7];
        for (const y of [29, 48, 64, 90]) {
          const player = { x: 137.3, y, z: -61.8 };
          const c = snapShadowCentre(player, extent, mapSize);
          const sp = sunWorldPosition(c, dir);
          const cam = new THREE.OrthographicCamera(-extent, extent, extent, -extent, 0.1, 400);
          cam.position.set(sp.x, sp.y, sp.z);
          cam.lookAt(c.x, c.y ?? 0, c.z);
          cam.updateMatrixWorld();
          // The ground under the player and the blocks 3 m to either side, where the hands and the first step fall.
          for (const dx of [-3, 0, 3]) {
            const v = new THREE.Vector3(player.x + dx, y - 1, player.z).applyMatrix4(cam.matrixWorldInverse);
            const where = `tier ${t}, sun ${elevDeg} deg, ground ${y} m`;
            // Well inside, not on the rim: a quarter of the extent spare for PCF taps and the next snap step.
            expect(Math.abs(v.x), where).toBeLessThan(extent * 0.75);
            expect(Math.abs(v.y), where).toBeLessThan(extent * 0.75);
            expect(-v.z, where).toBeGreaterThan(0.1);
            expect(-v.z, where).toBeLessThan(400);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBe(3 * 4 * 4 * 3);
  });

  it('the centre snaps its height in whole steps, so a jump does not re-render the shadow map', () => {
    const a = snapShadowCentre({ x: 0, y: 64.0, z: 0 }, 40, 512);
    const b = snapShadowCentre({ x: 0, y: 65.2, z: 0 }, 40, 512); // a jump's apex
    expect(b.y).toBe(a.y);
    const c = snapShadowCentre({ x: 0, y: 70, z: 0 }, 40, 512); // a climb of six blocks does move it
    expect(c.y).not.toBe(a.y);
    for (const bad of [{ x: 0, z: 0 }, { x: 0, y: NaN, z: 0 }]) expect(snapShadowCentre(bad, 40, 512).y).toBe(0);
  });

  it('the derived extent actually covers the loaded chunks at every tier', () => {
    const CHUNK = 16;
    const tiers = Object.keys(TIERS);
    expect(tiers.length).toBeGreaterThan(0); // R3a — else this loop is vacuous
    for (const t of tiers) {
      const extent = (TIERS[t].renderDistance + 0.5) * CHUNK;
      // Must reach at least the far edge of the furthest loaded chunk, or that geometry casts nothing.
      expect(extent, `tier ${t}`).toBeGreaterThanOrEqual(TIERS[t].renderDistance * CHUNK);
      // And must not sprawl far beyond it, which is what spent the shadow map's pixels on empty space.
      expect(extent, `tier ${t}`).toBeLessThanOrEqual((TIERS[t].renderDistance + 1) * CHUNK);
    }
  });

  it('mood owns the DIRECTION and the player owns the CENTRE — both, from one function', () => {
    const centre = { x: 300, z: -120 };
    const moodSun = [-55, 48, -52];
    const p = sunWorldPosition(centre, moodSun);

    // The centre follows: x/z sit near the player, not near the world origin.
    expect(Math.abs(p.x - centre.x)).toBeLessThanOrEqual(SUN_DISTANCE);
    expect(Math.abs(p.z - centre.z)).toBeLessThanOrEqual(SUN_DISTANCE);
    expect(p.x).toBeGreaterThan(100); // decisively player-side, not origin-side

    // The DIRECTION is the mood's: the light-to-target vector must be parallel to moodSun, because that
    // vector IS the shadow direction. If the centre leaked into it, shadows would swing as you walk.
    const dir = { x: p.x - centre.x, y: p.y - 0, z: p.z - centre.z };
    const len = Math.hypot(dir.x, dir.y, dir.z);
    const mlen = Math.hypot(...moodSun);
    for (const [i, k] of [[0, 'x'], [1, 'y'], [2, 'z']]) {
      expect(dir[k] / len).toBeCloseTo(moodSun[i] / mlen, 6);
    }
  });

  it('the shadow DIRECTION is invariant to where the player stands', () => {
    // The property the regression broke, stated directly: walking must not rotate the sun.
    const moodSun = [-55, 48, -52];
    const unit = (c) => {
      const p = sunWorldPosition(c, moodSun);
      const d = { x: p.x - c.x, y: p.y - (c.y ?? 0), z: p.z - c.z };
      const l = Math.hypot(d.x, d.y, d.z);
      return [d.x / l, d.y / l, d.z / l];
    };
    const a = unit({ x: 0, z: 0 });
    const b = unit({ x: 900, y: 72, z: -700 }); // nor its height: the target rises with the ground, and so does the light
    for (let i = 0; i < 3; i++) expect(b[i]).toBeCloseTo(a[i], 9);
  });

  it('falls back to the historical bearing when a mood supplies no sunPos', () => {
    for (const bad of [null, undefined, [1, 2], [NaN, 1, 2]]) {
      const p = sunWorldPosition({ x: 0, z: 0 }, bad);
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
      expect(p.y).toBeGreaterThan(0); // the sun is above the world in every fallback
    }
    const l = Math.hypot(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z);
    const p = sunWorldPosition({ x: 0, z: 0 }, null);
    expect(p.y).toBeCloseTo((SUN_OFFSET.y / l) * SUN_DISTANCE, 6);
  });

});
