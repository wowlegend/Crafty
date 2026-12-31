// HomeCreaturesView.tsx: steps the creatures at home (homeCreatures.ts) and the three that come to a new player's fire (littleOnes.ts) while the scene is up, and fetches what they are made of. The bodies are drawn with
import { stepPlayed } from './playedCreature.ts';
// the squad's (systems/SimplifiedNPCSystem.tsx).
import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { loadCreatures } from '../creatures/creatureLoader.ts';
import { worldDelta } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { forgetHome, homeWaits, stepHome } from './homeCreatures.ts';
import { forgetLittle, littleWait, stepLittle } from './littleOnes.ts';

export function HomeCreatures() {
  const [waits, setWaits] = useState(false), loaded = useGameStore((s) => s.worldLoadedAt);
  useEffect(() => () => { forgetHome(); forgetLittle(); }, [loaded]);
  useEffect(() => { if (waits) loadCreatures().catch(() => {}); }, [waits]);
  useFrame((_, delta) => { const dt = worldDelta(delta); stepHome(dt); stepLittle(dt); stepPlayed(dt); if (!waits && (homeWaits() || littleWait())) setWaits(true); });
  return null;
}
