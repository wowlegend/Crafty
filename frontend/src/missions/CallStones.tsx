// CallStones.tsx — the stones that call a fallen boss back (rematch.ts): a rune-cut boulder with a light in it, in each
// boss's own place once the game is won.
import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { worldNow } from '../game/worldClock.js';
import { PooledLight } from '../render/lightPool.jsx';
import { GILT, Glow, Ring, Rock, type Look } from './pieces.tsx';
import type { makeRematches } from './rematch.ts';

const SLATE: Look = { kind: 'rock', color: '#6C7FA8' };
const EMBER = '#FF9A4A';

export function CallStones({ stones }: { stones: ReturnType<typeof makeRematches>['stones'] }) {
  const [list, setList] = useState<ReturnType<typeof stones>>([]);
  const lights = useRef<Group>(null), asked = useRef(-Infinity);
  useFrame(() => {
    const t = worldNow();
    if (t - asked.current > 500 || t < asked.current) {
      asked.current = t;
      const now = stones();
      // The tower's moves with the floor it stands on.
      const where = (l: typeof now) => l.map((s) => `${s.id} ${Math.round(s.at.x)} ${Math.round(s.at.y)}`).join();
      if (where(now) !== where(list)) setList(now);
    }
    const lit = lights.current?.children ?? [];
    for (let i = 0; i < lit.length && i < list.length; i++) lit[i].position.y = list[i].at.y + 1.62 + 0.07 * Math.sin(t / 420 + i);
  });
  return (
    <>
      {list.map(({ id, at }) => (
        <group key={id} position={[at.x, at.y, at.z]}>
          <Rock seed={3} position={[0, 0.5, 0]} scale={[0.62, 1, 0.55]} look={SLATE} />
          <Rock seed={1} position={[0.55, 0.05, 0.3]} scale={[0.4, 0.26, 0.36]} look={SLATE} />
          <Ring r={0.36} thick={0.045} position={[0, 1.42, 0]} rotation={[Math.PI / 2, 0, 0]} look={GILT} />
        </group>
      ))}
      <group ref={lights}>
        {list.map(({ id, at }) => (
          <group key={id} position={[at.x, at.y + 1.62, at.z]}>
            <Glow size={0.3} color={EMBER} intensity={2.4} />
            <PooledLight position={[0, 0.2, 0]} intensity={3} distance={8} color={EMBER} />
          </group>
        ))}
      </group>
    </>
  );
}
