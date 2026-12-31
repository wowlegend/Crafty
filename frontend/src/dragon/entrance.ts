// entrance.ts: the Shadow Dragon's arrival: a roar deeper than in any of its moves, a held breath, a swell of light and a shake below that of
// being hit. The kill is an impact, sharp and short; this is dread, longer and softer.
import type { Effect } from '../game/isolatedEffects.ts';

export const ENTRANCE = Object.freeze({
  hitstopMs: 220,   // vs the kill's 160 — a held breath, not an impact
  bloomMs: 650,     // the lair flares as the dragon wakes
  // On the scale of a melee hit's 1. For triggerCameraShake, never screenShake, which the HUD draws as the red of a hit.
  shakeWeight: 0.8,
  roarRate: 0.7,    // below the 0.8 to 1.15 of its moves
});

export function bossEntranceBeat({ notify, roar, shake, bloom, hitstop }: Partial<Record<'notify' | 'roar' | 'shake' | 'bloom' | 'hitstop', Effect[1]>> = {}): Effect[] {
  return [
    ['notify', notify],
    ['roar', roar],
    ['shake', shake],
    ['bloom', bloom],
    ['hitstop', hitstop],
  ];
}
