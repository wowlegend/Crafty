// DuelRing.tsx — the ring of light a friendly battle is fought in.
import React from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { GroundRing } from '../../render/GroundRing.tsx';
import { RING_M } from '../duel.ts';

export function DuelRing() {
  const at = useGameStore((s) => (s.duel?.at ? s.duel.at.join() : null));
  if (!at) return null;
  const [x, y, z] = at.split(',').map(Number);
  return <GroundRing x={x} y={y} z={z} radius={RING_M} name="duel-ring" />;
}
