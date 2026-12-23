// pickupVfx.tsx — the XP/loot world-pickup renderers + the pickup pop (extracted from
// SimplifiedNPCSystem S3-M3: same useFrame math, byte-identical). LootDropRender +
// LootPopRender keep their isCaptureMode() freeze (a fixture-injected drop must be byte-stable
// — no real drop occurs in capture, so the visual gate cannot see this; the vfx-extraction gate locks it).
import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getItemRarity } from '../data/items.js';
import type { LootDrop, XpOrb } from '../ecs/entity.ts';
import type { Triple } from '../types/place.ts';
import type { Tint } from '../GameMethods.ts';
import { rarityBeam } from '../game/lootJuice.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { worldDelta } from '../game/worldClock.ts';

export const XPOrbRender = React.memo(({ entity }: { entity: XpOrb }) => {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((_, frameDelta) => {
    if (!meshRef.current) return;
    meshRef.current.position.copy(entity.position);
    // A DECLARED RESTING POSE under capture, not an accumulating one. Both siblings in this file are
    // explicitly capture-frozen and this one was not, so the orb's rotation kept integrating for however
    // long the run took to reach the shot -- and capture is entered after a boot of run-dependent length,
    // so the angle in the frame was a function of machine load. Zero rather than "wherever it got to":
    // an early return would freeze it at a run-dependent angle, which is the same defect with extra steps.
    if (isCaptureMode()) {
      meshRef.current.rotation.set(0, 0, 0);
      return;
    }
    const turn = 1.2 * worldDelta(frameDelta);
    meshRef.current.rotation.x += turn;
    meshRef.current.rotation.y += turn;
  });

  return (
    <mesh ref={meshRef} position={[entity.position.x, entity.position.y, entity.position.z]} castShadow>
      <icosahedronGeometry args={[0.14, 0]} />
      {/* Warm gold XP mote (was a garish bright-green #00ff44 that read as "confetti" on every kill).
          Gold = a consistent, tasteful reward read that matches the magic-hour grade; low metalness +
          softer emissive so it glows like an essence mote, not a shiny plastic bead. */}
      <meshStandardMaterial color="#FFC24B" emissive="#FFB02E" emissiveIntensity={0.7} roughness={0.4} metalness={0.0} toneMapped={false} />
    </mesh>
  );
});

export const LootDropRender = React.memo(({ entity }: { entity: LootDrop }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  const rarity = useMemo(() => getItemRarity(entity.item), [entity.item]);

  // M3c-T1: the drop look is derived from the pure rarityBeam helper, keyed off
  // the LOCKED RARITY_FILL palette -> { color, height, intensity, auraRadius, auraOpacity } tiered by
  // rarity (common = short/dim, legendary = tall/bright). The gem + beam share
  // the color; the beam's height + additive opacity scale by tier so a legendary
  // drop reads across the map.
  const beam = useMemo(() => rarityBeam(rarity), [rarity]);
  const color = beam.color;
  const plain = rarity === 'common' || rarity === 'uncommon'; // what every fight leaves: a glint, and no light over it

  // M3-T3: the loot-drop glyph sprite painted a leading emoji from the (now
  // emoji-free) item name into a CanvasTexture. With item identity decoupled
  // from emoji, that display is gone; the rarity-colored gem + beam carry the
  // drop. A game-icon billboard for the drop is a T4 emoji-disposition concern
  // (SVG Icon glyphs can't render into a Three.js CanvasTexture without a new
  // texture pipeline — out of T3 scope).

  useFrame((state, frameDelta) => {
    if (!meshRef.current) return;
    meshRef.current.position.copy(entity.position);
    // Capture-determinism (mirrors MobModel): in capture mode the bob/spin must hold
    // a FIXED pose so the loot-showcase frame is byte-stable. rotation.y accumulates
    // per-frame (frame-count differs run-to-run) and rotation.x reads the live clock;
    // both are pinned to a deterministic value (elapsed=0 -> sin(0)=0) under capture.
    const elapsed = isCaptureMode() ? 0 : state.clock.getElapsedTime();
    if (isCaptureMode()) {
      meshRef.current.rotation.y = 0;
    } else {
      meshRef.current.rotation.y += 1.8 * worldDelta(frameDelta);
    }
    meshRef.current.rotation.x = Math.sin(elapsed * 2) * 0.2;

    if (beamRef.current) {
      // Anchor the beam base at the drop, rising by its tiered height.
      beamRef.current.position.copy(entity.position);
      beamRef.current.position.y += beam.height / 2;
    }
  });

  return (
    <group>
      <mesh ref={meshRef} castShadow>
        <octahedronGeometry args={[plain ? 0.14 : 0.22, 0]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.6}
          roughness={0.2}
          metalness={0.8}
        />
        {/* iter-163 rarity AURA — a soft additive glow-shell around the gem, tier-scaled +
            toneMapped:false so the global Bloom blows it into a halo (the spellVfx outer-glow
            technique). Nested under the gem so it tracks its position; the up-close "it glows"
            tell that reads from any angle (the beam is the across-map tell). */}
        <mesh visible={!plain}>
          <sphereGeometry args={[beam.auraRadius, 16, 16]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={beam.auraOpacity}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </mesh>

      <mesh ref={beamRef} visible={!plain}>
        <cylinderGeometry args={[0.08, 0.25, beam.height, 8, 1, true]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={beam.intensity}
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
});

export const LootPopRender = <Id,>({ position, color, id, onComplete }: { position: Triple; color: Tint; id: Id; onComplete: (id: Id) => void }) => {
  const meshRef = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const startTime = useRef<number>(null);

  useFrame(() => {
    if (!meshRef.current) return;
    // Capture-determinism: the pop normally drives off wall-clock performance.now()
    // (differs run-to-run). In capture mode it holds a FIXED mid-pop pose (t pinned)
    // and never self-completes, so a deterministically-triggered pop renders byte-stable.
    // In gameplay the pop fires only on pickup, which cannot occur in capture (LootSystem
    // collection is frozen), so this branch is exercised only by an explicit fixture pop.
    if (isCaptureMode()) {
      const t = 0.45; // a settled, clearly-visible mid-pop ring
      const scale = 0.15 + (1.4 - 0.15) * t;
      meshRef.current.scale.set(scale, scale, 1);
      meshRef.current.material.opacity = 0.85 * (1 - t);
      return;
    }
    if (startTime.current === null) startTime.current = performance.now();
    const elapsed = performance.now() - startTime.current;
    const duration = 280;
    const t = Math.min(1, elapsed / duration);

    const scale = 0.15 + (1.4 - 0.15) * t;
    meshRef.current.scale.set(scale, scale, 1);
    meshRef.current.material.opacity = 0.85 * (1 - t);

    if (t >= 1) onComplete(id);
  });

  return (
    <mesh ref={meshRef} position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.7, 1.0, 24]} />
      <meshBasicMaterial color={color} transparent opacity={0.85} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
    </mesh>
  );
};
