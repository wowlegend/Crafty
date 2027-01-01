// RaidScene.tsx: the captain in the bay, drawn and stepped once a frame (raid.ts): her ship under her own sails, her shots, the fire they leave on the water, and the smoke of every blow she has taken.
import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { worldDelta } from '../../game/worldClock.ts';
import { PuffFire, makeFire } from '../../render/puffFire.tsx';
import { useGameStore } from '../../store/useGameStore.tsx';
import { seaFaceAt } from '../../world/seaFace.ts';
import { FoeBody, FoeShots } from './FoeBody.tsx';
import { burns, foe, herLook, stepRaid } from './raid.ts';

/** Puffs a second from one burning place, and from a ship one blow from sinking. */
const FLAMES = 38, SMOKES = 18;
const SOOT = [0.11, 0.1, 0.1] as const;

export function RaidScene() {
  const [here, setHere] = useState<string | null>(null);
  const fire = useMemo(() => makeFire(420), []), due = useRef({ flame: 0, smoke: 0, reel: 0 }).current;
  useFrame((_, delta) => {
    const dt = worldDelta(delta);
    stepRaid(dt);
    const shown = foe.shown(), is = shown ? herLook().paint ?? 'ghost' : null;
    if (is !== here) setHere(is);
    if (!shown && !burns.length) return;
    for (due.flame += dt * FLAMES * burns.length; due.flame > 1; due.flame -= 1) {
      const b = burns[Math.floor(Math.random() * burns.length)], a = Math.random() * Math.PI * 2, r = 4.6 * Math.sqrt(Math.random()), x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
      fire.spark(x, seaFaceAt(x, z) + 0.25, z, 0, 1.4 + Math.random() * 1.8, 0, 2.3 + Math.random() * 1.9, 0.7 + Math.random() * 0.5, Math.random() < 0.12 ? 'smoke' : 'flame', 1.4);
    }
    if (!shown) return;
    const h = foe.hull, sink = foe.sink(), fight = useGameStore.getState().raid, hurt = sink > 0 ? 1 : fight ? 1 - fight.left / fight.whole : 0, c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    const on = (x: number, y: number, z: number): [number, number, number] => [h.x + x * c + z * s, h.y + y - 21 * sink * sink, h.z - x * s + z * c];
    // A blow throws splinters and fire off her side.
    const reel = foe.reel();
    if (reel > due.reel + 0.2) { const [x, y, z] = on(0, 1.8, 1); fire.burst(x, y, z, 26, 9, 2.1, 0.7, 'flame', 0.5); fire.burst(x, y, z, 30, 13, 0.3, 1.1, 'ember', -7); fire.burst(x, y, z, 10, 4, 3.6, 1.8, 'smoke', 1.2); }
    due.reel = reel;
    if (hurt < 0.3 || sink > 0.8) return;
    for (due.smoke += dt * SMOKES * hurt; due.smoke > 1; due.smoke -= 1) {
      const aft = Math.random() < 0.5 ? 3.5 : -2.5, [x, y, z] = on((Math.random() - 0.5) * 2.4, 1.7, aft + (Math.random() - 0.5) * 2);
      if (hurt > 0.55 && Math.random() < 0.6) fire.spark(x, y, z, h.vx * 0.8, 1.6 + Math.random(), h.vz * 0.8, 2.4 + 1.4 * hurt, 0.8, 'flame', 1.2);
      fire.spark(x, y + 1, z, h.vx * 0.45, 2.6 + 1.6 * Math.random(), h.vz * 0.45, 3.6 + 3.6 * hurt, 2.6 + Math.random(), 'dust', 0.5, SOOT);
    }
  });
  return (
    <>
      {here && <FoeBody key={here} foe={foe} ghost={here === 'ghost'} paint={here === 'ghost' ? undefined : here} sails={() => herLook().suit} />}
      <FoeShots foe={foe} color="#FFE0B0" glow="#FF8A3C" />
      <PuffFire fire={fire} />
    </>
  );
}
