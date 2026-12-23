// HitMarksView.tsx: the numbers, words and rings of a fight (hitMarks.ts), stepped on the world's clock.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta } from '../game/worldClock.ts';
import { makeHitMarks, showWord } from './hitMarks.ts';

export function HitMarks() {
  const drawn = useMemo(makeHitMarks, []);
  useEffect(() => {
    GameMethods.spawnXPText = (amount, p) => showWord('xp', [p.x, p.y, p.z], amount);
    // The purse a blood monster drops (night/bloodPay.ts), over where it stood; an ordinary kill's comes with the kill.
    GameMethods.spawnCoinText = (coins, [x, y, z]) => showWord('coin', [x, y + 0.5, z], coins);
    // The wall slam's (world/HurlSystem) and the perfect dodge's (Components.jsx).
    GameMethods.spawnAnvilText = (p) => showWord('wall', [p.x, p.y + 0.6, p.z]);
    GameMethods.spawnPerfectText = (p) => showWord('perfect', [p.x, p.y + 0.6, p.z]);
    return () => drawn.dispose();
  }, [drawn]);
  useFrame(({ camera }, dt) => drawn.step(worldDelta(dt), camera));
  return <primitive object={drawn.mesh} />;
}
