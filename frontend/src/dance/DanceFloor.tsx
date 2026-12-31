// DanceFloor.tsx: what a dance is besides the dancer: its tune, the player's own word of it to friends, and the mornings that teach one. Draws nothing.
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DANCES, dance, dancerBy, learnDances, ownDance, roundMs } from '../game/dances.ts';
import { useBand } from '../game/danceBand.ts';
import { tellsWay } from '../net/ways.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { t } from '../i18n/i18n.ts';
import { mergeStrings } from '../night/nightStrings.js';
import { DANCE_STRINGS } from './danceStrings.ts';
import { createBand, HEARD_M } from './band.ts';

mergeStrings(DANCE_STRINGS);
const LOUD = 0.55;

export default function DanceFloor() {
  useEffect(() => {
    tellsWay('dance', () => { const n = DANCES.findIndex((d) => d.id === ownDance()); return n < 0 ? null : [n]; });
    const learn = (s: ReturnType<typeof useGameStore.getState>) => {
      const fresh = s.gameStarted && s.isDay ? learnDances(s) : [];
      if (fresh.length) s.addNotification?.(fresh.length > 1 ? 'dance.learntMany' : 'dance.learnt', 'quest', { vars: { dance: t(`dance.${fresh[0]!}`), n: fresh.length } });
    };
    learn(useGameStore.getState());
    const off = useGameStore.subscribe((s, was) => { if (s.nightCount !== was.nightCount || s.isDay !== was.isDay || s.gameStarted !== was.gameStarted) learn(s); });
    return () => { off(); dance(null); tellsWay('dance', () => null); };
  }, []);
  const band = useRef<ReturnType<typeof createBand> | null>(null);
  useEffect(() => { const made = band.current = createBand(); return () => { made.stop(); band.current = null; useBand.setState({ plays: false }); }; }, []);
  useFrame(({ camera }) => {
    const s = useGameStore.getState(), by = dancerBy(camera.position.x, camera.position.z, HEARD_M, performance.now()), round = by && roundMs(by.id);
    const loud = by && round && !s.masterMuted ? LOUD * (s.musicVolume ?? 1) * (1 - by.far / HEARD_M) ** 1.6 : 0;
    if (by && round) band.current?.play(by.id, by.ms, round, loud); else band.current?.stop();
    if (useBand.getState().plays !== loud > 0.02) useBand.setState({ plays: loud > 0.02 });
  });
  return null;
}
