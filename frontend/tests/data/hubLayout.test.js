import { describe, it, expect } from 'vitest';
import { HUB_BUILDINGS, HUB_NPC_ANCHORS, HUB_FIRE } from '../../src/world/hubLayout.js';
import { HEARTH_RADIUS, HUB_PAD } from '../../src/world/homeAnchor.js';
import { villageFootprints, footprintDistance, wayToFire } from '../../src/world/villageWays.js';

// The village's walls are solid, so what stood in open air before can now be shut in: a person at their post, the
// player waking on the square, a marcher on its way to the fire.
const walls = villageFootprints();
const room = (x, z) => Math.min(...walls.map((f) => footprintDistance(f, x, z)));

describe('the village at the Hearth', () => {
  it('has every role at a post clear of the walls, all round the circle they potter in', () => {
    expect(HUB_NPC_ANCHORS.map((n) => n.role).sort()).toEqual(['guide', 'healer', 'merchant', 'smith']);
    for (const n of HUB_NPC_ANCHORS) {
      for (let a = 0; a < 16; a++) {
        const at = room(n.pos[0] + n.roam * Math.cos((a * Math.PI) / 8), n.pos[1] + n.roam * Math.sin((a * Math.PI) / 8));
        expect(at, `${n.role} walks into a wall`).toBeGreaterThan(0.4);
      }
    }
  });

  it('leaves the spawn open, and stands every building off the square on a terrace of its own', () => {
    expect(room(0, 0)).toBeGreaterThan(3);
    for (const [i, b] of HUB_BUILDINGS.entries()) {
      expect(Math.max(Math.abs(b.pos[0]), Math.abs(b.pos[1])) + HUB_PAD, b.kind).toBeGreaterThan(HEARTH_RADIUS);
      for (const c of HUB_BUILDINGS.slice(i + 1)) {
        const apart = Math.max(Math.abs(b.pos[0] - c.pos[0]), Math.abs(b.pos[1] - c.pos[1]));
        expect(apart, `${b.kind} and ${c.kind} share a terrace`).toBeGreaterThan(2 * HUB_PAD);
      }
    }
  });

  it('lets a marcher from any side of the siege\'s ring reach the fire, through no wall', () => {
    for (let a = 0; a < 48; a++) {
      let x = 25 * Math.sin((a * Math.PI) / 24), z = -25 * Math.cos((a * Math.PI) / 24);
      let steps = 0, nearest = Infinity;
      while (Math.hypot(x - HUB_FIRE.x, z - HUB_FIRE.z) > 2.6 && steps++ < 600) {
        const w = wayToFire(x, z);
        const d = Math.hypot(w.x - x, w.z - z) || 1;
        x += ((w.x - x) / d) * 0.15; z += ((w.z - z) / d) * 0.15;
        nearest = Math.min(nearest, room(x, z));
      }
      expect(steps, `from bearing ${a * 7.5} it never arrives`).toBeLessThan(600);
      expect(nearest, `from bearing ${a * 7.5} it walks through a wall`).toBeGreaterThan(0.3);
    }
  });
});
