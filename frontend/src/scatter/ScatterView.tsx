// ScatterView.tsx: the small things that fly, in the scene (scatter.ts), a lazy chunk. It answers the game's triggerGPUSparks and
// GameMethods.scatter, and reads for itself the ground a beast has left alight and the thread a creature is taken in by.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { GameMethods } from '../GameMethods.ts';
import { fightLook } from '../fight/fightView.ts';
import { consumeBindCeremony, readSnareState, SOULBIND_JADE } from '../game/snareChannel.ts';
import { worldDelta } from '../game/worldClock.ts';
import { groundUnder } from '../motion/ground.ts';
import { registerPooledLight } from '../render/lightPool.tsx';
import { skyLevel } from '../render/skyLight.ts';
import { makeWarmUp } from '../render/warmUp.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { getLiveZones } from '../world/ElementZoneSystem.tsx';
import { Scatter, type Sight } from './scatter.ts';

export default function ScatterView() {
  const scatter = useMemo(() => new Scatter(groundUnder), []);
  const warming = useMemo(() => makeWarmUp(), []);
  const sight = useMemo(() => ({ day: 1, out: 1 }) as Omit<Sight, 'camera'> as Sight, []);
  useEffect(() => {
    GameMethods.scatter = scatter;
    useGameStore.setState({ triggerGPUSparks: scatter.burst.bind(scatter) });
    const off = registerPooledLight(scatter.lamp);
    return () => {
      off();
      delete GameMethods.scatter;
      useGameStore.setState({ triggerGPUSparks: null });
      scatter.dispose();
    };
  }, [scatter]);
  useFrame(({ camera }, frame) => {
    const dt = worldDelta(frame), snare = readSnareState(), bound = consumeBindCeremony();
    if (bound) scatter.joined(bound, SOULBIND_JADE);
    if (snare.channeling) scatter.tether(snare.from, snare.to, snare.progress);
    scatter.fires(getLiveZones().zones, dt);
    sight.camera = camera;
    sight.day = skyLevel.value;
    sight.out = fightLook.out;
    scatter.much = useGameStore.getState().qualityTier === 'low' ? 0.55 : 1;
    scatter.step(dt, sight);
    if (warming()) scatter.chips.mesh.visible = scatter.light.mesh.visible = scatter.clouds.mesh.visible = true; // their programs are built before the first spark
  });
  return <primitive object={scatter.group} />;
}
