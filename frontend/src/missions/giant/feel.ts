// feel.ts: how the giant's fight lands on this player: the hold, the shake, the light and the sound of every blow in it, in one
// place. What struck is told by its material, as every other blow in the game is (audio/fightSound.ts), and never by its damage.
import type { GameState } from '../../store/gameState.ts';
import type { Point } from '../../types/place.ts';
import type { Force, Material } from '../../audio/fightSound.ts';
import { fightLine } from '../../audio/fightLine.ts';
import { SLOWMO, slowMoAllowed } from '../../game/slowMo.ts';

export type Struck = 'crust' | 'crystal' | 'bud' | 'claw' | 'beam' | 'eye';
const OF: Readonly<Record<Struck, { material: Material; hold: number; shake: number; colour: string }>> = {
  crust: { material: 'stone', hold: 60, shake: 0.6, colour: '#FFE2A8' },
  crystal: { material: 'ice', hold: 70, shake: 0.7, colour: '#6FF5E4' },
  bud: { material: 'flesh', hold: 50, shake: 0.4, colour: '#CFF3E0' },
  claw: { material: 'chitin', hold: 60, shake: 0.6, colour: '#FFE2A8' },
  beam: { material: 'spirit', hold: 130, shake: 1.4, colour: '#FFFFFF' },
  eye: { material: 'flesh', hold: 60, shake: 0.5, colour: '#FFB03A' },
};
type Game = Partial<Pick<GameState, 'juiceIntensity' | 'hitstopUntil' | 'slowMoStart' | 'triggerHitstop' | 'triggerSlowMo' | 'triggerBloomSpike' | 'triggerCameraShake' | 'triggerGPUSparks' | 'playSpatialSound'>>;

export function makeFeel(getState: () => Game) {
  /** The world almost stops, at most once in ten seconds (game/slowMo.ts). */
  const slow = () => {
    const s = getState(), now = performance.now();
    if (slowMoAllowed(now, s.slowMoStart ?? 0, s.juiceIntensity ?? 1)) s.triggerSlowMo?.(Math.max(now, s.hitstopUntil || 0));
  };
  return {
    slow, slowed: SLOWMO.ms,
    /** This player's own blow meets `what` at `w`, going `dir`. */
    lands(what: Struck, heavy: boolean, w: Point, dir?: Point) {
      const s = getState(), k = OF[what], force: Force = heavy ? 4 : 2, at = [w.x, w.y, w.z] as const;
      s.triggerHitstop?.(k.hold * (heavy ? 1.9 : 1));
      s.triggerCameraShake?.(k.shake * (heavy ? 2 : 1), dir?.x, dir?.z);
      s.triggerGPUSparks?.(w, k.colour, heavy ? 90 : 34, 'arcane');
      if (heavy && what === 'crystal') s.triggerBloomSpike?.(130);
      if (fightLine.hear) fightLine.hear.contact({ kind: heavy ? 'blunt' : 'edge', force }, k.material, 'hit', at, 2.2);
      if (what === 'crystal') s.playSpatialSound?.('glassRing', at, (heavy ? 0.75 : 1) + Math.random() * 0.2, 40);
      else if (what === 'crust') s.playSpatialSound?.('crustCrack', at, heavy ? 0.8 : 1.15, 34);
      else if (!fightLine.hear) s.playSpatialSound?.(what === 'claw' ? 'clang' : 'hit:flesh', at, 0.9, 30);
    },
    /** The last of a crystal's stone falls off it: it can be hurt from here. `m` metres off. */
    bared(w: Point, m: number) {
      const s = getState(), at = [w.x, w.y, w.z] as const;
      s.playSpatialSound?.('crustCrack', at, 0.62, 80);
      s.playSpatialSound?.('glassRing', at, 0.5, 80);
      if (m > 30) return;
      s.triggerHitstop?.(110); s.triggerCameraShake?.(1.2); s.triggerBloomSpike?.(160);
      s.triggerGPUSparks?.(w, '#6FF5E4', 120, 'arcane');
    },
    /** A crystal goes, and with it a quarter of what held the giant awake. */
    shatters(w: Point, m: number, last: boolean) {
      const s = getState(), at = [w.x, w.y, w.z] as const;
      s.playSpatialSound?.('freezeShatter', at, last ? 0.5 : 0.7, 140);
      s.playSpatialSound?.('greatBell', at, last ? 0.6 : 0.9, 160);
      s.playSpatialSound?.('thunder', at, 0.7, 140);
      s.triggerGPUSparks?.(w, '#FFCB6F', 220, 'arcane');
      if (m > 90) return;
      s.triggerHitstop?.(180); s.triggerBloomSpike?.(last ? 900 : 480); s.triggerCameraShake?.(2);
      slow();
    },
    /** The treasure is lifted out of its shell. */
    taken(w: Point) {
      const s = getState();
      s.playSpatialSound?.('greatBell', [w.x, w.y, w.z], 0.75, 120);
      s.triggerGPUSparks?.(w, '#FFD36B', 260, 'arcane');
      s.triggerBloomSpike?.(900);
    },
    /** Something as big as a house comes down `m` metres off. */
    crashes(w: Point, m: number) {
      if (m < 60) fightLine.hear?.fall(5, [w.x, w.y, w.z], 3, 'stone');
      if (m < 14) getState().triggerHitstop?.(m < 7 ? 90 : 45);
    },
  };
}
