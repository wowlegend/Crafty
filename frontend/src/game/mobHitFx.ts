/**
 * mobHitFx.js -- PURE damageMob hit-FX pulls (no THREE/React; node-testable). Extracted from
 * SimplifiedNPCSystem's damageMob (the god-file de-monolith, charter S3-M6) -- the element->spark
 * table + the knockback/hit-direction math + the death-burst. The component keeps the impure parts
 * (entity mutation, triggerGPUSparks, sounds). These had ZERO tests before (charter S3 characterization).
 */
import type { DamageKind } from '../GameMethods.ts';
import type { Flat, Triple } from '../types/place.ts';
import { MOB_TYPES } from './mobTypes.ts';

/**
 * Death-burst spark color + count for a mob KILL -- a bigger finisher than the per-hit sparkFor, so a
 * kill reads as a satisfying payoff (was silent: mobs just vanished). W2-T5 (Kevin 2026-06-18): a single
 * WARM-GOLD "soul released" burst (#FFB84D) for ALL mobs — matches the gold XP motes + the magic-hour
 * grade — REPLACING the old hue-preserving mob-coloured burst (which read as bright-green confetti on
 * the common mobs). count scales with the mob's xp (tougher mobs burst harder), clamped to a tasteful
 * 14..28, and a `burst:'death'` tag selects the GPU pool's upward-biased death velocity branch.
 */
export function deathBurst(mobType: string): { color: string; count: number; burst: 'death' } {
  const m = MOB_TYPES[mobType];
  const xp = (m && m.xp) || 0;
  // WARM-GOLD essence burst for ALL mobs. This REVERSES the old hue-preserving (mob-coloured) death
  // burst — on the common green mobs it read as bright-GREEN "confetti" (Kevin 2026-06-18). A single
  // warm amber-gold "soul released" colour matches the gold XP motes + the magic-hour grade, so every
  // kill is a clean warm payoff regardless of mob colour. Count tuned DOWN (was 50..110 = a confetti
  // fountain) to a tasteful 14..28 chunky burst.
  return { color: '#FFB84D', count: Math.max(14, Math.min(28, 8 + xp)), burst: 'death' };
}

/**
 * Spark color + particle count for a hit. count = 60 on crit else 25; color by spell element,
 * with physical = glowing gold on crit / crimson otherwise. Unknown types fall to the physical case.
 */
export function sparkFor(type: DamageKind, isCrit: boolean): { color: string; count: number } {
  const count = isCrit ? 60 : 25;
  switch (type) {
    case 'fireball': return { color: '#ff5500', count };
    case 'iceball': return { color: '#00d2ff', count };
    case 'lightning': return { color: '#ffff00', count };
    case 'arcane': return { color: '#d900ff', count };
    case 'physical':
    default: return { color: isCrit ? '#ffcc00' : '#ff2200', count };
  }
}

/**
 * Knockback impulse + hit-direction for a mob hit, given the mob + camera (player) positions.
 * Horizontal away-from-player unit dir; knockback is that dir * 2 (y=0). With no camera, knockback
 * is null (untouched by the caller) and hitDir defaults to forward [0,0,-1]. Returns plain arrays;
 * the component wraps hitDir in a THREE.Vector3.
 */
export function hitKnockback(entityPos: Flat, cameraPos: Flat | null | undefined): { knockback: Triple | null; hitDir: Triple } {
  if (!cameraPos) return { knockback: null, hitDir: [0, 0, -1] };
  const kx = entityPos.x - cameraPos.x;
  const kz = entityPos.z - cameraPos.z;
  const kd = Math.sqrt(kx * kx + kz * kz) || 1;
  return { knockback: [kx / kd * 2, 0, kz / kd * 2], hitDir: [kx / kd, 0, kz / kd] };
}

/**
 * Directional flinch tilt for a hit. The mob model is a child of a group rotated by `facingY`
 * about Y, so the WORLD away-from-player hit dir (hitDirX, hitDirZ) is rotated into the model's
 * LOCAL frame, then the model tips its top along that push: pitch (rotation.x) along local Z,
 * roll (rotation.z) along local X, scaled by the `wave` flinch envelope. Replaces the old
 * arbitrary id-parity roll. Pure + RNG-free.
 */
export function flinchTilt(hitDirX: number, hitDirZ: number, facingY: number, wave: number, tilt = 0.22): { pitch: number; roll: number } {
  const c = Math.cos(facingY), s = Math.sin(facingY);
  const localX = hitDirX * c - hitDirZ * s;
  const localZ = hitDirX * s + hitDirZ * c;
  return { pitch: localZ * tilt * wave, roll: -localX * tilt * wave };
}

/**
 * Bias a horizontal spark velocity (vx,vz) toward a unit hit direction (dirX,dirZ) by `strength`
 * in [0,1], preserving horizontal speed. strength 0 = radial (unchanged); 1 = fully along the dir.
 * Used to spray hit sparks in a cone AWAY from the player along the real hit vector. Pure.
 */
export function biasAlong(vx: number, vz: number, dirX: number, dirZ: number, strength = 0.6): { vx: number; vz: number } {
  const dl = Math.hypot(dirX, dirZ);
  if (dl === 0) return { vx, vz };
  const ux = dirX / dl, uz = dirZ / dl;
  const speed = Math.hypot(vx, vz);
  return { vx: vx * (1 - strength) + ux * speed * strength, vz: vz * (1 - strength) + uz * speed * strength };
}
