// held.ts: a dragon the lookbook holds (render/lookbookSeam.ts dragon()) stays where it was woken, facing the camera, and starts no attack: a
// frame of the fight is the same frame on every run. A held tell shows its mark and its glow part of the way through its windup.
import { bossCombat } from '../game/bossCombat.ts';
import { DRAGON_MOVES } from '../game/dragonMoves.ts';
import type { DragonHold } from '../render/lookbookState.ts';
import type { Camera } from 'three';
import { decalFor, decalSpin, type Decal } from './marks.ts';
import { showMark } from './GroundMarks.tsx';
import { glowHead } from './mouth.ts';
import { STAGGER_PITCH, type Self } from './self.ts';

/** How far through its windup a tell is held. */
export const HOLD_RAMP = 0.7;
/** Drawn this far from the dragon toward the camera, when the tell marks the ground where the player stands. */
const HOLD_TARGET_M = 4;
// The tells that mark the ground with a decal from the pool (the lava has its own ring).
const HELD_TELLS = ['bite', 'roar', 'summon', 'fireball'] as const;
type HeldTell = typeof HELD_TELLS[number];
const isHeldTell = (hold: DragonHold): hold is HeldTell => (HELD_TELLS as readonly string[]).includes(hold);
/** How wide a held tell's mark is: a blow's reach, or its round. */
const tellRadius = (hold: HeldTell) => { const m: { reach?: number; radius?: number } = DRAGON_MOVES[hold]; return m.reach ?? m.radius ?? 0; };

export function stepHeld(d: Self, camera: Camera, hold: DragonHold) {
  const rec = bossCombat, group = d.group!, [x, y, z] = d.at.current!;
  group.position.set(x, y, z);
  const yaw = Math.atan2(camera.position.x - x, camera.position.z - z);
  group.rotation.set(hold === 'staggered' ? STAGGER_PITCH : 0, yaw, 0);
  rec.move = null; rec.windupUntil = 0; rec.castUntil = 0;
  const at = { x: x + Math.sin(yaw) * HOLD_TARGET_M, z: z + Math.cos(yaw) * HOLD_TARGET_M };
  const held: Decal | null = hold === 'lava' ? { shape: 'ring', ...at, radius: DRAGON_MOVES.lava.radius }
    : isHeldTell(hold) ? decalFor({ move: hold, radius: tellRadius(hold), heading: yaw, at }, rec.position) : null;
  // Placed (with its ground read) when the held pose changes; turned toward the camera every frame.
  if (held) {
    if (d.shown.pose !== hold) { showMark(d, held, Infinity, 1); d.shown.pose = hold; }
    const { mesh } = d.shown;
    if (mesh) { mesh.rotation.z = held.shape === 'arc' ? decalSpin(held.heading ?? 0) : 0; mesh.material.opacity = 0.25 + 0.5 * HOLD_RAMP; }
  } else if (d.shown.mesh) showMark(d, null);
  glowHead(d, held || hold === 'fireball' ? HOLD_RAMP : 0);
}
