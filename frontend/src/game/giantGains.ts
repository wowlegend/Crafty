// giantGains.ts: what a weapon gained in the forge, in whole per cent, for the moment it is shown (ui/crates/GiantForging.tsx). Pure.
import type { Forging } from './crates.ts';
import { TEMPER_STEP, weaponMoves } from './weapons.ts';

export interface Gain { key: 'blow' | 'reach' | 'shove'; more: number }
const over = (now: number, was: number) => Math.round((now / was - 1) * 100);

/** A new giant beside one of the two it was made of: how hard a blow lands, how far it goes and how far it throws; a spare forged in: the blow alone. */
export function giantGains({ kind, name, giant, temper, was: from }: Pick<Forging, 'kind' | 'name' | 'giant' | 'temper' | 'was'>): Gain[] {
  if (kind === 'temper') return [{ key: 'blow', more: over(1 + TEMPER_STEP * temper, 1 + TEMPER_STEP * from) }];
  const was = weaponMoves(name), now = weaponMoves(giant), last = was.shapes.length - 1;
  return [
    { key: 'blow', more: over(now.shapes[last].damageMult * (1 + TEMPER_STEP * temper), was.shapes[last].damageMult * (1 + TEMPER_STEP * from)) },
    { key: 'reach', more: over(now.reach, was.reach) },
    { key: 'shove', more: over(now.shapes[last].shoveMult, was.shapes[last].shoveMult) },
  ];
}
