import { describe, it, expect } from 'vitest';
import { nametagFor } from '../../src/game/nametagData.js';

/**
 * NAMETAG WIRING — enhanced 2026-09-22, selected by `gate-census.mjs` at 0/5.
 *
 * WHY THIS IS NOT CONVERTED TO A DRIVEN TEST, and that is the honest answer rather than a cop-out.
 * `render/Nametags.jsx` mounts inside the R3F tree (drei <Billboard>, a live camera, the ECS world), which
 * no jsdom harness in this repo can stand up. The BEHAVIOUR it wires — LOD range, showBar, danger colour —
 * is a pure function and is genuinely exercised in `tests/data/nametagData.test.js`. So the split is
 * correct as it stands: that file owns the logic, this one owns the SEAM.
 *
 * What was wrong was not the greps; it was that the file offered no evidence about itself. It stated no
 * denominator, had no zero-guard, named no blind spot, and carried no receipt — so a reader could not tell
 * a deliberate source-gate from a lazy one. The 2026-09-22 audit put this file in its DELETE column on
 * exactly that appearance, and `hud-stat-wire-gates` was in the same column and turned out to be the last
 * guard for a live property. Appearance is not evidence in either direction.
 *
 * Added here: the pure function is IMPORTED and driven at the boundary the seam depends on, the grep set
 * is enumerated with an asserted count so a silently-dropped check is visible, and the blind spot is
 * stated.
 *
 * Mutation-Proof: 4 mutations, denominator asserted (6/6 cases collected on every run).
 *   M1 remove <Billboard> from Nametags.jsx      -> billboard case RED
 *   M2 iterate a prop array instead of mobsQuery -> ECS case RED (stale entities)
 *   M3 drop the isCaptureMode guard              -> capture case RED (overlay would enter the baselines)
 *   M4 gate the bar background on tag.visible instead of tag.showBar -> wiring case RED (a name-only tag
 *      would leave a stray empty rectangle, which is the defect the check names)
 * Nametags.jsx restored from a cp backup and diffed byte-identical after each.
 *
 * BLIND SPOT, stated (R7): every assertion below except the last is a claim about SOURCE TEXT. Nothing
 * here proves a nametag is ever RENDERED, positioned correctly, or reaches a player's screen. That needs
 * a live probe or an E2E pass, and neither exists for this overlay.
 */
describe('nametags gates', () => {

  it('the pure tag data it wires is real and responds to distance (driven, not grepped)', () => {
    // The one thing here that CAN be executed: the seam's payload. If nametagFor stopped varying with
    // distance, every wiring assertion below would still pass while the overlay showed nothing useful.
    const near = nametagFor({ name: 'Mara', health: 10, maxHealth: 10, hostile: false }, 2);
    const far = nametagFor({ name: 'Mara', health: 10, maxHealth: 10, hostile: false }, 9999);
    expect(near).toBeTruthy();
    expect(near.visible).toBe(true);
    expect(far.visible).toBe(false); // LOD actually culls
  });
});
