import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { mobsQuery } from '../ecs/world.ts';
import { bossTargets } from '../game/bossCombat.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { consumeHurlRequest, consumeSlamRequest } from '../game/hurlChannel.ts';
import { adoptHurlRequest, flightSlot, stepHurlChunked, applySlam, resolveAnvil, HURL_DAMAGE, HURL_KNOCK, HURL_TTL_SEC, MAX_FLIGHTS, type Flight } from '../game/hurl.ts';
import { warnIfNotWorldSpace } from './sceneSpace.ts';
import { playerBlow } from '../utils/combat.js';
import { worldDelta } from '../game/worldClock.ts';
import { projectileGrounded } from '../game/projectilePhysics.ts';
import { skipWhileHidden } from '../render/matrixWalk.js';
import type { Point } from '../types/place.ts';

/**
 * HurlSystem — S2-B2-M3: consumes hurlChannel requests and runs the PURE flight/impact core.
 * Up to MAX_FLIGHTS blocks fly at once, so a grab that keeps a second block throws it at once without cutting the first
 * short (game/hurl.js flightSlot). Impact application: damageMob(id, dmg, activeSpell) — the element is read AT IMPACT
 * (spec §3c: mid-hold spell-switch can't desync; activeSpell IS the spark-type string) — plus the entity.knockback
 * nudge (consumed by the NPC main loop). Render = a pool of MAX_FLIGHTS meshes, always mounted, shown, moved and tinted
 * by transient writes (Game-Loop-Isolation: no setState). Capture-safe: requests can't be produced in capture (clicks
 * never route) and the stepper is also hard-gated below. NO voxel/worker seams: a combat grab never re-meshes.
 */
const FLASH_SEC = 0.18; // M7: the one-shot white-hot impact core (the SpellProjectileCore recipe)
const BLOCK_COLOR = '#A9966E';
type Block = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** Whether a flying block has met the ground or a wall, as a spell does. */
const inGround = (p: { x: number; y: number; z: number }) => {
  const { getMobFloor, getMobGroundLevel } = useGameStore.getState();
  return !!getMobGroundLevel && projectileGrounded(p, getMobFloor, getMobGroundLevel);
};

export function HurlSystem() {
  const slotsRef = useRef<(Flight | null)[]>(Array.from({ length: MAX_FLIGHTS }, () => null));
  const groupRef = useRef<THREE.Group>(null);
  const meshesRef = useRef<(Block | null)[]>([]);
  const setMesh = useMemo(() => Array.from({ length: MAX_FLIGHTS }, (_, i) => (m: Block | null) => { meshesRef.current[i] = m; }), []);
  // M7 impact flash: ONE always-mounted additive core, driven transiently (visible/scale/opacity
  // in useFrame — the #68 cover-aura pattern; zero setState, zero light-count change). Fired at
  // hurl impacts (small) + slam resolves (wider). Capture-inert: impacts never occur in capture.
  const flashMeshRef = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const flashRef = useRef({ t: 0, base: 1 });
  const fireFlash = (pos: Point, base: number) => {
    flashRef.current.t = FLASH_SEC;
    flashRef.current.base = base;
    if (flashMeshRef.current) flashMeshRef.current.position.set(pos.x, pos.y, pos.z);
  };

  useFrame((_, frameDelta) => {
    const delta = worldDelta(frameDelta); // a hurled block hangs mid-flight through a hitstop (R2.6)
    // DEV guard: this component writes WORLD coordinates, so its parent must be untransformed.
    // It was mounted inside the player's RigidBody until 2026-08-09 and rendered at player+world.
    if (import.meta.env.DEV) warnIfNotWorldSpace(meshesRef.current[0], 'HurlSystem');
    if (isCaptureMode()) return;
    const store = useGameStore.getState();

    // decay the impact flash (transient writes only)
    const fl = flashRef.current;
    if (flashMeshRef.current) {
      if (fl.t > 0) {
        fl.t -= delta;
        const k = Math.max(fl.t, 0) / FLASH_SEC;
        flashMeshRef.current.visible = fl.t > 0;
        flashMeshRef.current.scale.setScalar(fl.base * (1.6 - 0.6 * k)); // expands as it fades
        flashMeshRef.current.material.opacity = 0.9 * k;
      } else if (flashMeshRef.current.visible) {
        flashMeshRef.current.visible = false;
      }
    }

    const slam = consumeSlamRequest();
    if (slam) {
      const element = store.activeSpell; // read at impact
      const radius = store.getVerbMods().slamRadius; // Singularity widens it (game/verbMods.js)
      fireFlash(slam.center, radius); // the AoE verb flashes as wide as the slam reaches
      // M8 feel-distinctness: SLAM is the HEAVY verb — a camera kick the ranged hurl doesn't get
      // (hurl impacts already carry hitstop via damageMob; this is the slam's own signature).
      if (store.triggerCameraShake) store.triggerCameraShake(1.4);
      applySlam(slam, mobsQuery.entities, { radius, element, damageMob: GameMethods.damageMob });
    }

    const slots = slotsRef.current;
    const adopted = adoptHurlRequest(consumeHurlRequest());
    if (adopted) {
      const i = flightSlot(slots);
      slots[i] = adopted;
      const m = meshesRef.current[i];
      if (m) {
        m.material.color.set(adopted.color);
        m.material.emissive.set(adopted.color);
        m.visible = true;
      }
    }

    for (let i = 0; i < slots.length; i++) {
      const f = slots[i];
      if (!f) continue;
      const r = stepHurlChunked(f.h, delta, bossTargets(mobsQuery.entities), inGround); // substepped: frame spikes can't tunnel
      const m = meshesRef.current[i];
      if (m) {
        m.position.set(f.h.position.x, f.h.position.y, f.h.position.z);
        m.rotation.x += delta * 6;
        m.rotation.y += delta * 9;
      }
      const { hit } = r;
      if (hit) {
        const element = store.activeSpell; // read at impact
        // M4 BASE-AS-ANVIL: a wall within ANVIL_RANGE along the hurl line past the impact -> 3x
        // total ("building MATTERS in combat" — the design-closure loop, spec §3e). Walls stay
        // PRISTINE (Decision #3 rec). The wall slam's label is M7-T3.
        const anvil = GameMethods.castWorldRay ? resolveAnvil(GameMethods.castWorldRay, hit) : 1;
        fireFlash(hit.pos, anvil > 1 ? 2.2 : 1.6); // M7: the impact core (anvil hits flash bigger)
        if (anvil > 1 && GameMethods.spawnAnvilText) GameMethods.spawnAnvilText(hit.pos); // M7-T3: its label
        if (anvil > 1 && store.playSpatialSound) store.playSpatialSound('anvilHit', [hit.pos.x, hit.pos.y, hit.pos.z], 1, 35); // AUDIO: the gold ping
        const hurt = GameMethods.damageMob?.(hit.id, Math.round(Math.max(HURL_DAMAGE, playerBlow(store) * 1.6) * anvil), element);
        const entity = hurt !== null && mobsQuery.entities.find((e) => e.id === hit.id);
        if (entity) entity.knockback = [hit.dir.x * HURL_KNOCK, 2, hit.dir.z * HURL_KNOCK];
      }
      if (r.done) {
        // A block the ground stopped bursts there.
        if (!r.hit && f.h.age < HURL_TTL_SEC) {
          fireFlash(f.h.position, 1);
          store.playSpatialSound?.('slam', [f.h.position.x, f.h.position.y, f.h.position.z], 1.4, 20);
        }
        slots[i] = null;
        if (m) m.visible = false;
      }
    }
    if (groupRef.current) groupRef.current.visible = fl.t > 0 || slots.some(Boolean);
  });

  return (
    <group ref={(g) => { groupRef.current = g; skipWhileHidden(g); }} visible={false}>
      {/* the M7 impact core — always mounted, visibility/scale/opacity driven transiently */}
      <mesh ref={flashMeshRef} visible={false}>
        <sphereGeometry args={[0.55, 12, 12]} />
        <meshBasicMaterial color="#FFF6E8" toneMapped={false} transparent opacity={0}
          blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {setMesh.map((ref, i) => (
        <mesh key={i} ref={ref} visible={false}>
          <boxGeometry args={[0.85, 0.85, 0.85]} />
          <meshStandardMaterial color={BLOCK_COLOR} roughness={0.7} metalness={0.05}
            emissive={BLOCK_COLOR} emissiveIntensity={0.22} />
        </mesh>
      ))}
    </group>
  );
}
