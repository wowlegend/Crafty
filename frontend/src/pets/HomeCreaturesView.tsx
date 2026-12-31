// HomeCreaturesView.tsx: steps the creatures at home (homeCreatures.ts) while the scene is up, and fetches what they are made of. The bodies are drawn with
// the squad's (systems/SimplifiedNPCSystem.tsx).
import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { loadCreatures } from '../creatures/creatureLoader.ts';
import { worldDelta } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { forgetHome, homeWaits, stepHome } from './homeCreatures.ts';

export function HomeCreatures() {
  const [waits, setWaits] = useState(false), loaded = useGameStore((s) => s.worldLoadedAt);
  useEffect(() => forgetHome, [loaded]);
  useEffect(() => { if (waits) loadCreatures().catch(() => {}); }, [waits]);
  useFrame((_, delta) => { stepHome(worldDelta(delta)); if (!waits && homeWaits()) setWaits(true); });
  return null;
}
