// HitMarksView.tsx: the numbers, words and rings of a fight (hitMarks.ts), stepped on the world's clock.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta } from '../game/worldClock.ts';
import { makeHitMarks, showWord } from './hitMarks.ts';

export function HitMarks() {
  const drawn = useMemo(makeHitMarks, []);
  useEffect(() => {
    // The perfect dodge's (player/dodge.ts).
    GameMethods.spawnPerfectText = (p) => showWord('perfect', [p.x, p.y + 0.6, p.z]);
    return () => drawn.dispose();
  }, [drawn]);
  useFrame(({ camera }, dt) => drawn.step(worldDelta(dt), camera));
  return <primitive object={drawn.mesh} />;
}
