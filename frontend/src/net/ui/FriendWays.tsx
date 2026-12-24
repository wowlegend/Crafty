// FriendWays.tsx: what goes with a friend beside their own body, once their page first tells of it (net/ways.ts): the storm hounds. Each is the player's own seen on another, and comes with the part of play it belongs to.
import { memo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { lazySlot } from '../../utils/late.ts';
import type { Ways } from '../ways.ts';
import type { Carried } from './carried.ts';

const Hounds = lazySlot(() => import('../../pets/FriendHounds.tsx'));

const NONE: Ways = {};

export const FriendWays = memo(function FriendWays({ f, carried }: { f: { x: number; y: number; z: number; alive: boolean; ways: Ways }; carried: Carried }) {
  // Once seen it stays at hand.
  const [hounds, setHounds] = useState(false);
  useFrame(() => { const w = f.ways ?? NONE; if (!hounds && (w.ride || w.pup)) setHounds(true); });
  return hounds ? <Hounds f={f} seat={carried} /> : null;
});
