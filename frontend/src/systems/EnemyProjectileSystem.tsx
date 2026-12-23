import { useRef, useState, useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { stepEnemyProjectiles, arrowLaunch, type Arrow } from '../game/enemyProjectiles.ts';
import { worldDelta } from '../game/worldClock.ts';
import { playerSensePoint } from './playerSensePoint.ts';
import { makeSegmentProbe, type Blocked } from '../world/segmentProbe.ts';
import type { Triple } from '../types/place.ts';

const _hitPoint = new THREE.Vector3();

/**
 * The archers' arrows. The live list is a ref the stepper moves each frame (game/enemyProjectiles.ts); React holds only
 * which arrows there are, so this renders when one comes or goes and never at the frame rate.
 *
 * `blocked(a, b)` says whether solid ground lies between two points; without it (a scene with no physics world) arrows
 * fly through everything, as a test of the flight alone wants.
 */
export const EnemyProjectileSystem = ({ blocked = null }: { blocked?: Blocked | null }) => {
  const liveRef = useRef<Arrow[]>([]);
  const meshRefs = useRef(new Map<number, THREE.Mesh>());
  const [rendered, setRendered] = useState<Arrow[]>([]);
  const projectileId = useRef(0);
  const { camera } = useThree();

  useEffect(() => {
    const arrowFlies = (pos: Triple, target: Triple) => arrowLaunch(pos, target, blocked) !== null;
    useGameStore.setState({ arrowFlies, spawnEnemyProjectile: (pos, target, { damage, key }) => {
        const shot = arrowLaunch(pos, target, blocked);
        if (!shot) return false;
        liveRef.current.push({
            id: projectileId.current++, damage, key,
            position: new THREE.Vector3(shot.origin.x, shot.origin.y, shot.origin.z),
            velocity: new THREE.Vector3(shot.dir.x, shot.dir.y, shot.dir.z).multiplyScalar(0.4),
            age: 0
        });
        setRendered([...liveRef.current]); // transition: spawn
        return true;
    }});
  }, [blocked]);

  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // an enemy bolt cannot land on you while the world is frozen (R2.6)
    const list = liveRef.current;
    if (list.length === 0) return;
    if (!camera) return; // early-frame guard (mirrors sibling systems) — the camera stands in before the body exists
    // A bolt is aimed at the point the mobs sense the player from, and lands there (systems/playerSensePoint.js).
    const { survivors, landed } = stepEnemyProjectiles(list, delta, playerSensePoint(camera, _hitPoint), blocked);
    if (landed.length > 0) {
      const { damagePlayer } = useGameStore.getState();
      for (const { arrow, from } of landed) damagePlayer(arrow.damage, 'projectile', from, arrow.key);
    }
    if (survivors.length !== list.length) {
      liveRef.current = survivors;
      setRendered([...survivors]); // transition: expiry / hit
    }
    for (const p of liveRef.current) {
      const m = meshRefs.current.get(p.id);
      if (m) m.position.copy(p.position);
    }
  });

  return (
    <group>
        {rendered.map(p => (
            <mesh key={p.id} position={p.position}
                  ref={(m) => { if (m) meshRefs.current.set(p.id, m); else meshRefs.current.delete(p.id); }}>
                <boxGeometry args={[0.2, 0.2, 0.5]} />
                <meshStandardMaterial color="#F5F5DC" emissive="#ffffff" emissiveIntensity={0.5} />
            </mesh>
        ))}
    </group>
  );
};

/** The projectile system in the physics world: terrain and placed cells stop an arrow and hide the player from an
 * archer. Cells placed since the last world step are not read, so an arrow meets a cell a frame after it is placed. */
export function EnemyProjectileSystemInWorld() {
  const { rapier, world } = useRapier();
  const blocked = useMemo(() => makeSegmentProbe(rapier, world), [rapier, world]);
  return <EnemyProjectileSystem blocked={blocked} />;
}
