// CreatureParade.jsx — the creatures this world has bound, strolling the plinth behind the hero on the title screen.
// It rides the creature chunk (creatures/creatureChunk.js hands it to render/TitleDiorama.jsx through the store, which
// mounts it only once a creature is bound, which a capture's fresh world never has). The path is render/creatureParade.js's.
import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CreatureBody } from './CreatureBody.jsx';
import { CREATURES } from '../game/creatures.js';
import { paradeOf, paradePose } from './creatureParade.js';
import { realDelta } from '../game/worldClock.js';

// The roster's creatures are sized for the world (a legendary is 3.6 m long); beside the title's hero they walk smaller.
const TITLE_SCALE = 0.42;
// The plinth's top (render/TitleDiorama.jsx), and how high a step lifts a walker.
const PLINTH_Y = -0.5;
const STEP_LIFT = 0.05;
const TURN_RATE = 4; // how fast a walker turns to its heading, 1/s

const isLegend = (id) => !!CREATURES[id]?.legend;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** `bound`: the Field Guide's bound creature ids. */
export function CreatureParade({ bound }) {
  const walkers = useMemo(() => paradeOf(bound, isLegend).filter((id) => CREATURES[id]), [bound]);
  const refs = useRef([]);

  // Real time: the title screen has no world running to pause or freeze.
  useFrame((s, frameDelta) => {
    const delta = realDelta(frameDelta);
    const t = s.clock.elapsedTime;
    walkers.forEach((id, i) => {
      const g = refs.current[i];
      if (!g) return;
      const p = paradePose(i, walkers.length, t);
      g.position.set(p.x, PLINTH_Y + Math.abs(Math.sin(t * 5 + i)) * STEP_LIFT, p.z);
      g.rotation.y += wrap(p.yaw - g.rotation.y) * Math.min(1, delta * TURN_RATE);
    });
  });

  return (
    <group>
      {walkers.map((id, i) => {
        const p = paradePose(i, walkers.length, 0);
        return (
          <group key={id} ref={(el) => { refs.current[i] = el; }} position={[p.x, PLINTH_Y, p.z]} rotation={[0, p.yaw, 0]}>
            <group scale={TITLE_SCALE}>
              <CreatureBody type={id} outline={false} />
            </group>
          </group>
        );
      })}
    </group>
  );
}
