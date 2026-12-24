import { describe, it, expect } from 'vitest';
import { nametagFor } from '../../src/game/nametagData.js';

describe('nametags gates', () => {
  it('the pure tag data it wires is real and responds to distance (driven, not grepped)', () => {
    // The one thing here that CAN be executed: the seam's payload. If nametagFor stopped varying with
    // distance, every wiring assertion below would still pass while the overlay showed nothing useful.
    const near = nametagFor({ name: 'Mara', health: 9, maxHealth: 10, hostile: false }, 2);
    const far = nametagFor({ name: 'Mara', health: 9, maxHealth: 10, hostile: false }, 9999);
    expect(near).toBeTruthy();
    expect(near.visible).toBe(true);
    expect(far.visible).toBe(false); // LOD actually culls
  });
});
