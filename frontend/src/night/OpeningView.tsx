// OpeningView.tsx: the Shadow Dragon as the opening film sees it (opening.ts): the same body it fights in, over the broken ring.
import { useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { WornDragon, type Flown } from '../powers/fx/WornDragon.tsx';
import { WINGS } from '../powers/form.ts';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { opening } from './opening.ts';

/** Its size against the young one a player becomes. */
const SIZE = 2.6 / WINGS;

export function OpeningView() {
  const [wanted, setWanted] = useState(opening.wanted);
  useFrame(() => { if (wanted !== opening.wanted()) setWanted(opening.wanted()); });
  const read = useMemo(() => {
    const f: Flown = { on: 1, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, breathes: false, threwAt: -Infinity };
    return () => {
      const d = opening.dragon();
      if (!d) { // under the ground till its moment, so that it is ready to be drawn when it comes
        if (!opening.wanted()) return null;
        f.x = HUB_FIRE.x / SIZE; f.y = (HEARTH_Y - 30) / SIZE; f.z = HUB_FIRE.z / SIZE; f.vx = f.vy = f.vz = 0;
        return f;
      }
      f.x = d.at.x / SIZE; f.y = d.at.y / SIZE; f.z = d.at.z / SIZE;
      f.vx = d.v.x / SIZE; f.vy = d.v.y / SIZE; f.vz = d.v.z / SIZE;
      f.yaw = Math.atan2(-d.v.x, -d.v.z); // a camera's yaw
      return f;
    };
  }, []);
  return wanted ? <group scale={SIZE}><WornDragon read={read} mouth={() => {}} onReady={opening.dragonReady} /></group> : null;
}
