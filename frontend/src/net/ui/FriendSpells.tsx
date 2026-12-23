// FriendSpells.tsx: a friend's spell as it flies and bursts here (net/partySync.ts). It harms nothing: the blow it lands is told by
// their own browser.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { isCaptureMode } from '../../devtest/captureMode.ts';
import { SPELL_DRAGON_REACH } from '../../game/bossCombat.ts';
import { advanceProjectile, projectileGrounded } from '../../game/projectilePhysics.ts';
import { spellTypeOf, type Spell, type SpellId } from '../../game/spells.ts';
import { SPARK_PROFILE } from '../../game/spellVisualProfiles.ts';
import { worldDelta } from '../../game/worldClock.ts';
import { GameMethods } from '../../GameMethods.ts';
import { advanceImpactPools, CastTelegraph, EnhancedSpellProjectile, ImpactPools, spawnImpact, SpellImpactPop } from '../../render/spellVfx.jsx';
import { useGameStore } from '../../store/useGameStore.jsx';
import { makeStructureProbe } from '../../world/structureColliders.ts';

interface Bolt extends Spell { id: number; type: SpellId; position: THREE.Vector3; velocity: THREE.Vector3; from: THREE.Vector3; age: number }
/** A picture that plays once: the ring at the hand, the burst. */
interface Pop { id: number; type: SpellId; position: THREE.Vector3; age: number; maxAge: number }

const LIFE_MS = 3000;
const MOST = 60;
let ids = 0;
const pop = (type: SpellId, position: THREE.Vector3, maxAge: number): Pop => ({ id: ids++, type, position: position.clone(), age: 0, maxAge });

/** `metWall(a, b)` says how far from `a` a building stands on the way to `b`, or null (world/structureColliders.ts). */
export function FriendSpellsView({ metWall = null }: { metWall?: ((a: THREE.Vector3, b: THREE.Vector3) => number | null) | null }) {
  const flying = useRef<Bolt[]>([]);
  const pops = useRef<{ casts: Pop[]; bursts: Pop[] }>({ casts: [], bursts: [] });
  const [, redraw] = useState(0);

  useEffect(() => {
    useGameStore.setState({ friendSpell: (type, p, d) => {
      const spell = spellTypeOf(type);
      if (!spell || flying.current.length > MOST) return;
      const position = new THREE.Vector3(...p), way = new THREE.Vector3(...d);
      if (!(way.lengthSq() > 0.5)) return;
      pops.current.casts = [...pops.current.casts.slice(-12), pop(type, position, 180)];
      useGameStore.getState().playSpatialSound?.('magicCast', p, 1.0, 20);
      flying.current.push({ ...spell, id: ids++, type, position, velocity: way.setLength(spell.speed), from: position.clone(), age: 0 });
      redraw((n) => n + 1);
    } });
    return () => useGameStore.setState({ friendSpell: null });
  }, []);

  const burst = ({ type, position }: Bolt) => {
    const s = useGameStore.getState(), at = position.toArray();
    s.triggerGPUSparks?.(position.clone(), ...SPARK_PROFILE[type], type);
    spawnImpact(position, type, s.getMobFloor);
    pops.current.bursts = [...pops.current.bursts.slice(-24), pop(type, position, 360)];
    s.playSpatialSound?.('magicHit', at, 1.0, 30);
    if (type === 'fireball') s.playSpatialSound?.('magicExplosion', at, 0.8, 50);
  };

  useFrame((_, frameDelta) => {
    const dt = isCaptureMode() ? 0 : worldDelta(frameDelta), ms = dt * 1000, { casts, bursts } = pops.current;
    advanceImpactPools(ms);
    for (const p of [...casts, ...bursts]) p.age += ms;
    const s = useGameStore.getState(), dragon = s.bossActive ? s.getBossPosition?.() ?? null : null;
    const before = flying.current.length + casts.length + bursts.length;
    pops.current = { casts: casts.filter((p) => p.age < p.maxAge), bursts: bursts.filter((p) => p.age < p.maxAge) };
    flying.current = flying.current.filter((b) => {
      b.age += ms;
      let stopped = advanceProjectile(b.position, b.velocity, dt, (p) => !!GameMethods.checkMobCollision?.(p, b.size + 1.5)
        || (!!dragon && Math.hypot(p.x - dragon[0], p.y - dragon[1], p.z - dragon[2]) < SPELL_DRAGON_REACH)
        || projectileGrounded(p, s.getMobFloor, s.getMobGroundLevel));
      const wall = metWall?.(b.from, b.position) ?? null;
      if (wall !== null) { b.position.sub(b.from).setLength(wall).add(b.from); stopped = true; }
      b.from.copy(b.position);
      if (stopped || b.age > LIFE_MS) { burst(b); return false; }
      return true;
    });
    if (flying.current.length + pops.current.casts.length + pops.current.bursts.length !== before) redraw((n) => n + 1);
  });

  return (
    <group>
      {flying.current.map((b) => <EnhancedSpellProjectile key={b.id} projectile={b} />)}
      {pops.current.bursts.map((p) => <SpellImpactPop key={p.id} impact={p} />)}
      {pops.current.casts.map((p) => <CastTelegraph key={p.id} telegraph={p} />)}
      <ImpactPools />
    </group>
  );
}

export function FriendSpells() {
  const { rapier, world } = useRapier();
  const metWall = useMemo(() => makeStructureProbe(world, rapier), [rapier, world]);
  return <FriendSpellsView metWall={metWall} />;
}
