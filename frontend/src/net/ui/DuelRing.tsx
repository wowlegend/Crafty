// DuelRing.tsx — the ring of light a friendly battle is fought in.
import React from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { GroundRing } from '../../render/GroundRing.tsx';
import { RING_M } from '../duel.ts';
import { EYE_OVER_SOLES_M } from '../play.ts';

export function DuelRing() {
  const at = useGameStore((s) => (s.duel?.at && !s.duel.aboard ? s.duel.at.join() : null));
  if (!at) return null; // on the ship her deck is the ring
  const [x, y, z] = at.split(',').map(Number);
  return <GroundRing x={x} y={y - EYE_OVER_SOLES_M} z={z} radius={RING_M} name="duel-ring" />;
}
