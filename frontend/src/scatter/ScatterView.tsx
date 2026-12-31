// ScatterView.tsx: the small things that fly, in the scene (scatter.ts), a lazy chunk. It answers the game's triggerGPUSparks and
// GameMethods.scatter, and reads for itself the ground a beast has left alight and the thread a creature is taken in by.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { snareTakes } from '../game/allegiance.ts';
import { ownHero } from '../game/heroes.ts';
import { stepOf, useOwnLook } from '../game/looks.ts';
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
import { registerVoices } from '../audio/SoundManager.tsx';
import { Scatter, type Sight } from './scatter.ts';
import { noteOf, TREAD_VOICES } from './voices.ts';

registerVoices(TREAD_VOICES);
import { makeTrails } from './whoWalks.ts';

/** The nearest creature the player could bind at once, within a few steps, or null (game/allegiance.ts snareTakes). */
function nearestReady(): Mob | null {
  const { binds, playerPosition: p } = useGameStore.getState();
  if (!(binds > 0) || !p) return null;
  let near: Mob | null = null, best = 14 * 14;
  for (const e of mobsQuery.entities) {
    const d = (e.position.x - p.x) ** 2 + (e.position.z - p.z) ** 2;
    if (d < best && snareTakes(e)) { best = d; near = e; }
  }
  return near;
}

export default function ScatterView() {
  const scatter = useMemo(() => new Scatter(groundUnder), []);
  const trails = useMemo(makeTrails, []);
  const warming = useMemo(() => makeWarmUp(), []), warmsSteps = useMemo(() => makeWarmUp(), []);
  const sight = useMemo(() => ({ day: 1, out: 1 }) as Omit<Sight, 'camera'> as Sight, []);
  useEffect(() => {
    GameMethods.scatter = scatter;
    scatter.steps.hear = (what, n, at) => useGameStore.getState().playSpatialSound?.(`tread:${what}`, at, noteOf(what, n), 7, false);
    useGameStore.setState({ triggerGPUSparks: scatter.burst.bind(scatter) });
    const off = registerPooledLight(scatter.lamp);
    return () => {
      off();
      delete GameMethods.scatter;
      useGameStore.setState({ triggerGPUSparks: null });
      scatter.dispose();
    };
  }, [scatter]);
  useEffect(() => () => trails.tracks.dispose(), [trails]);
  useFrame(({ camera }, frame) => {
    const dt = worldDelta(frame), snare = readSnareState(), bound = consumeBindCeremony();
    if (bound) scatter.joined(bound, SOULBIND_JADE);
    if (snare.channeling) scatter.tether(snare.from, snare.to, snare.progress);
    const ready = nearestReady();
    if (ready) scatter.bindable({ x: ready.position.x, y: ready.position.y - 0.6, z: ready.position.z }, Math.max(0.9, (ready.bodyTop ?? 1) * 0.6 + 0.35));
    scatter.fires(getLiveZones().zones, dt);
    sight.camera = camera;
    sight.day = skyLevel.value;
    sight.out = fightLook.out;
    scatter.much = useGameStore.getState().qualityTier === 'low' ? 0.55 : 1;
    scatter.step(dt, sight);
    trails.step(dt, camera);
    const treads = stepOf(useOwnLook.getState().look, ownHero().id);
    if (treads && warmsSteps()) scatter.steps.warm(treads);
    if (warming()) trails.tracks.mesh.visible = scatter.chips.mesh.visible = scatter.light.mesh.visible = scatter.clouds.mesh.visible = scatter.petals.mesh.visible = true; // their programs are built before the first spark
  });
  return <><primitive object={scatter.group} /><primitive object={trails.tracks.mesh} /></>;
}
