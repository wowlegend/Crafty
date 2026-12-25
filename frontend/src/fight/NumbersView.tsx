// NumbersView.tsx: the numbers and words of a fight (numbers.ts), stepped on the world's clock.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta } from '../game/worldClock.ts';
import { pictureAsked } from '../render/snapshot.ts';
import { makeNumbers, showWord } from './numbers.ts';

export function HitNumbers() {
  const drawn = useMemo(makeNumbers, []);
  useEffect(() => {
    GameMethods.spawnPerfectText = (position) => showWord({ position }, 'perfect'); // player/dodge.ts
    return () => { delete GameMethods.spawnPerfectText; drawn.dispose(); };
  }, [drawn]);
  useFrame(({ camera, size }, dt) => {
    drawn.step(worldDelta(dt), camera as PerspectiveCamera, size.width, size.height);
    if (pictureAsked()) drawn.mesh.visible = false;
  });
  return <primitive object={drawn.mesh} />;
}
