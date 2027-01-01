import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { stepEnemyProjectiles, arrowLaunch, makeArrow, ARROW_STUCK_SEC } from '../game/enemyProjectiles.ts';
import type { Arrow } from '../game/enemyProjectiles.ts';
import type { Blocked } from '../game/mobHazards.ts';
import { arrowGeometry, streakGeometry } from '../render/arrowModel.ts';
import { worldDelta } from '../game/worldClock.ts';
import { playerSensePoint } from './playerSensePoint.ts';
import type { Triple } from '../types/place.ts';
import { makeSegmentProbe } from '../world/segmentProbe.js';

// The archers' arrows: their flight and hits (the rules are game/enemyProjectiles.ts) and two instanced draws for all of
// them, the arrow and its streak, hidden while none is about. The live list is a ref: nothing re-renders.

/** The arrows that can be about at once, the ones standing in walls too. */
const ARROW_CAP = 48;
/** An arrow that has just struck shivers this long, seconds. */
const SHIVER_SEC = 0.3;
const FADE_SEC = 0.3;

const _hitPoint = { x: 0, y: 0, z: 0 };
const _ahead = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3(), _across = new THREE.Vector3(), _up = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _size = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _axis = new THREE.Vector3(1, 0, 0);
const _shiver = new THREE.Quaternion();

/** The whistle is a sword's own rush of air played high, and the thud wood set hard into place. */
function hear(p: Arrow, what: 'whistle' | 'stuck') {
  const { playSpatialSound } = useGameStore.getState();
  const at: Triple = [p.position.x, p.position.y, p.position.z];
  if (what === 'whistle') playSpatialSound?.('swing', at, 1.9, 7);
  else playSpatialSound?.('blockPlace:wood', at, 1.7, 6);
}

/** `blocked(a, b)`: whether solid ground lies between. Without it, in a test of the flight alone, arrows fly through everything. */
export const EnemyProjectileSystem = ({ blocked = null }: { blocked?: Blocked | null }) => {
  const live = useRef<Arrow[]>([]);
  const nextId = useRef(0);
  const arrows = useRef<THREE.InstancedMesh>(null);
  const streaks = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const look = useMemo(() => ({
    arrow: arrowGeometry(),
    streak: streakGeometry(),
    // Lit like wood and bone, with enough of its own light that the pale head is seen at midnight.
    wood: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: '#6e5c42' }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
  }), []);
  useEffect(() => () => { for (const part of Object.values(look)) part.dispose(); }, [look]);

  useEffect(() => {
    useGameStore.setState({ arrowFlies: (pos, target) => arrowLaunch(pos, target, blocked) !== null, spawnEnemyProjectile: (pos, target, opts) => {
      if (live.current.length >= ARROW_CAP) return false;
      const shot = arrowLaunch(pos, target, blocked);
      if (!shot) return false;
      live.current.push(makeArrow(nextId.current++, shot, THREE.Vector3, opts));
      return true;
    } });
  }, [blocked]);

  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // an arrow cannot land on you while the world is frozen
    const list = live.current;
    const a = arrows.current, s = streaks.current;
    if (!a || !s) return;
    if (list.length === 0) {
      a.visible = s.visible = false;
      return;
    }
    // It is aimed at the point the mobs sense the player from, and lands there (systems/playerSensePoint.ts).
    const landed = stepEnemyProjectiles(list, delta, playerSensePoint(camera, _hitPoint), blocked, hear);
    for (const { arrow, from } of landed) useGameStore.getState().damagePlayer?.(arrow.damage, 'projectile', from, arrow.key);
    let flying = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      _turn.setFromUnitVectors(_ahead, _dir.copy(p.velocity).normalize());
      const stood = p.stuck > 0 ? ARROW_STUCK_SEC - p.stuck : -1;
      if (stood >= 0 && stood < SHIVER_SEC) _turn.multiply(_shiver.setFromAxisAngle(_axis, Math.sin(stood * 90) * 0.09 * (1 - stood / SHIVER_SEC)));
      _size.setScalar(p.stuck > 0 ? Math.min(1, p.stuck / FADE_SEC) : 1);
      a.setMatrixAt(i, _m.compose(p.position, _turn, _size));
      if (stood < 0) {
        // The streak grows out of the bow, so none shows behind the archer.
        // Its ribbon lies flat to the lens: _dir is the way it flies.
        _across.setFromMatrixPosition(camera.matrixWorld).sub(p.position).cross(_dir);
        if (_across.lengthSq() < 1e-6) _across.set(1, 0, 0);
        _m.makeBasis(_across.normalize(), _up.crossVectors(_dir, _across), _dir).scale(_size.set(1, 1, Math.min(1, 0.15 + p.age * 4))).setPosition(p.position);
        s.setMatrixAt(flying++, _m);
      }
    }
    a.count = list.length;
    s.count = flying;
    a.visible = list.length > 0;
    s.visible = flying > 0;
    a.instanceMatrix.needsUpdate = true;
    s.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={arrows} args={[look.arrow, look.wood, ARROW_CAP]} frustumCulled={false} visible={false} />
      <instancedMesh ref={streaks} args={[look.streak, look.glow, ARROW_CAP]} frustumCulled={false} visible={false} />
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
