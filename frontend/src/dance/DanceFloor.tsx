// DanceFloor.tsx: what a dance is besides the dancer: its tune, the player's own word of it to friends, and the mornings that teach one. Draws nothing.
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DANCES, type DanceId, OWN, SINGER, dance, dancerBy, learnDances, ownDance, roundMs } from '../game/dances.ts';
import { useBand } from '../game/danceBand.ts';
import { leadsWorld } from '../net/role.ts';
import { tellsWay } from '../net/ways.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { t } from '../i18n/i18n.ts';
import { mergeStrings } from '../night/nightStrings.js';
import { DANCE_STRINGS } from './danceStrings.ts';
import { cheer } from '../world/villageCheer.ts';
import { createBand, HEARD_M } from './band.ts';

mergeStrings(DANCE_STRINGS);
/** How loud a tune is beside its dancer, and from what part of that on the music makes way for it. */
const LOUD = 0.55, OVER = 0.35;

export default function DanceFloor() {
  useEffect(() => {
    tellsWay('dance', () => { const n = DANCES.findIndex((d) => d.id === ownDance()); return n < 0 ? null : [n]; });
    let nights = useGameStore.getState().nightCount;
    const learn = (s: ReturnType<typeof useGameStore.getState>) => {
      const over = s.nightCount === nights + 1;
      nights = s.nightCount;
      const fresh = s.gameStarted && s.isDay ? learnDances(s, leadsWorld() ? null : over) : [];
      if (fresh.length) s.addNotification?.(fresh.length > 1 ? 'dance.learntMany' : 'dance.learnt', 'quest', { vars: { dance: t(`dance.${fresh[0]!}`), n: fresh.length } });
    };
    learn(useGameStore.getState());
    const off = useGameStore.subscribe((s, was) => { if (s.nightCount !== was.nightCount || s.isDay !== was.isDay || s.gameStarted !== was.gameStarted) learn(s);
      // Whoever is hurt has other things to do.
      if (s.playerHealth < was.playerHealth || !s.isAlive) { if (ownDance()) dance(null); if (useBand.getState().open) useBand.setState({ open: false }); }
    });
    return () => { off(); dance(null); tellsWay('dance', () => null); };
  }, []);
  const band = useRef<ReturnType<typeof createBand> | null>(null);
  useEffect(() => { const made = band.current = createBand(); return () => { made.stop(); band.current = null; useBand.setState({ plays: false }); }; }, []);
  const heard = useRef<DanceId | null>(null);
  useFrame(({ camera }) => {
    const s = useGameStore.getState(), by = dancerBy(camera.position.x, camera.position.z, HEARD_M, performance.now(), ownDance() ?? heard.current, OWN), round = by && roundMs(by.id);
    heard.current = by && by.id;
    // Neighbours who see it cheer, once it is going. She who sings on the road is used to nobody.
    if (by && by.ms > 1800 && !String(by.who).startsWith(SINGER)) cheer(900);
    const loud = by && round && !s.masterMuted ? LOUD * (s.musicVolume ?? 1) * (1 - by.far / HEARD_M) ** 1.6 : 0;
    let sounds = false;
    if (by && round) sounds = !!band.current?.play(by.id, by.ms, round, loud); else band.current?.stop();
    const over = sounds && loud > LOUD * OVER * (s.musicVolume ?? 1);
    if (useBand.getState().plays !== over) useBand.setState({ plays: over });
  });
  return null;
}
