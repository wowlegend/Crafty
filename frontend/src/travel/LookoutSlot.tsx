// LookoutSlot.tsx: watches the player about the watchtower (lookout.ts): shows the kite until they have theirs, hands it over, and keeps
// the word on the screen (`travelHint`, drawn by ui/TravelHint.tsx) true. No frame loop: a clock.
import { useEffect, useState } from 'react';
import { lazySlot } from '../utils/late.ts';
import { useGameStore } from '../store/useGameStore';
import { me } from '../net/players.ts';
import { settled } from '../game/road.ts';
import { hasPower } from './powers.ts';
import { travelPose } from './travel.ts';
import { inTrouble } from '../store/words.ts';
import { lookoutWord, reachesKite, takeKite } from './lookout.ts';

const Lookout = lazySlot(() => import('./LookoutView.tsx'));
const EYE_M = 1.57; // the eye over the feet
const GONE_MS = 1500;
const LOOK_MS = 100;
const CLIMB_WORD_S = 8, AGAIN_WORD_S = 7; // how long each stays: one is said once an approach, the other once

export function LookoutSlot() {
  const mine = useGameStore((s) => !!s.travelGear.glider);
  const [shown, setShown] = useState(!mine);
  // It stays a moment after it is taken, to fold into its player; another world may have it still.
  useEffect(() => {
    if (!mine) { setShown(true); return undefined; }
    const timer = setTimeout(() => setShown(false), GONE_MS);
    return () => clearTimeout(timer);
  }, [mine]);
  useEffect(() => {
    let first = false, landed = 0, told = 0, flew = useGameStore.getState().travelGear.flown;
    const look = () => {
      const s = useGameStore.getState();
      const p = me();
      const feet = { x: p.x, y: p.y - EYE_M, z: p.z };
      const gliding = travelPose.mode === 'glide';
      if (s.isAlive && !s.travelGear.glider && reachesKite(feet) && takeKite()) {
        const at = [p.x, p.y, p.z];
        import('./TravelRig.tsx').then(() => s.playSpatialSound?.('kiteOpen', at, 1, 20), () => {}); // the rig's chunk brings the kite's sounds
      }
      const g = useGameStore.getState().travelGear;
      if (g.flown && !flew && gliding) first = true;
      flew = g.flown;
      if (first && !gliding) { first = false; landed = AGAIN_WORD_S; }
      landed = Math.max(0, landed - LOOK_MS / 1000);
      let word = s.isAlive && !s.beastFormActive ? lookoutWord(feet, { has: hasPower('glider'), flown: g.flown, first, landed: landed > 0 }) : null;
      // Nobody is sent up before their first night, nor across a lord's name and his blood. Whoever climbed by themselves is told what they hold: one had it all
      // night, unsaid, and read on the page of keys that she could fly (playtest, 31 Dec 2026).
      if (s.spineCard || word === 'climb' && (!settled(s) || inTrouble())) word = null; // what a neighbour says stands where this does
      if (word !== 'climb') told = 0;
      else if ((told += LOOK_MS / 1000) > CLIMB_WORD_S) word = null;
      if (word !== useGameStore.getState().travelHint) useGameStore.setState({ travelHint: word });
    };
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  return shown ? <Lookout taken={mine} /> : null;
}
