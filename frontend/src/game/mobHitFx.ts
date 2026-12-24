// mobHitFx.ts: how a blow on a mob looks: its sparks, which way it knocks, and how the body tips.
import type { DamageKind } from '../GameMethods.ts';
import type { Flat, Triple } from '../types/place.ts';

/** The sparks of a hit; a critical one throws more, and a plain blow's go gold. */
export function sparkFor(type: DamageKind, isCrit: boolean): { color: string; count: number } {
  const count = isCrit ? 60 : 25;
  switch (type) {
    case 'fireball': return { color: '#FF7A24', count };
    case 'iceball': return { color: '#7FD8FF', count };
    case 'lightning': return { color: '#8FB0FF', count };
    case 'arcane': return { color: '#d900ff', count };
    case 'physical':
    default: return { color: isCrit ? '#ffc37a' : '#ffd9ae', count };
  }
}

/** Which way a hit knocks a mob: away from the player, or nowhere without one. */
export function hitKnockback(entityPos: Flat, cameraPos: Flat | null | undefined): { knockback: Triple | null; hitDir: Triple } {
  if (!cameraPos) return { knockback: null, hitDir: [0, 0, -1] };
  const kx = entityPos.x - cameraPos.x;
  const kz = entityPos.z - cameraPos.z;
  const kd = Math.sqrt(kx * kx + kz * kz) || 1;
  return { knockback: [kx / kd * 2, 0, kz / kd * 2], hitDir: [kx / kd, 0, kz / kd] };
}

/** The body tips along the blow: its direction, turned into the frame of a model that faces `facingY`, times the flinch's `wave`. */
export function flinchTilt(hitDirX: number, hitDirZ: number, facingY: number, wave: number, tilt = 0.22): { pitch: number; roll: number } {
  const c = Math.cos(facingY), s = Math.sin(facingY);
  const localX = hitDirX * c - hitDirZ * s;
  const localZ = hitDirX * s + hitDirZ * c;
  return { pitch: localZ * tilt * wave, roll: -localX * tilt * wave };
}
