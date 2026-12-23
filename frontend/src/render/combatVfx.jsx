// combatVfx.jsx — the two pooled transient combat-hit VFX renderers (extracted from
// SimplifiedNPCSystem S3-M3: same useFrame math, byte-identical). onComplete-driven,
// fire on damage/impact events. No capture gate — they need a hit to spawn (suppressed in capture).
import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { t } from '../i18n/i18n.js';
import { UI } from '../theme/tokens.js';
import { PaintedTexture } from './paintedTexture.ts';

/** What a blow is written in, top and foot of the figure. */
const INK = {
  plain: ['#FFF8E9', '#E3D3B4'], crit: ['#FFE7A6', '#FF7A2E'], perfect: ['#FFFFFF', '#7FE3D2'], wall: ['#FFF0BF', '#F2A93B'], xp: ['#FFE9B5', '#F5A742'], coin: ['#FFF6CF', '#FFC23D'],
  fireball: ['#FFD98A', '#F2542C'], iceball: ['#FFFFFF', '#6CC8F2'], lightning: ['#FFFBDC', '#F5CE3E'], arcane: ['#F3D6FF', '#A95BE8'],
};

export const DamageNumber = ({ damage, position, id, onComplete, isXP, isAnvil, isPerfect, isCounter, big, type }) => {
  const meshRef = useRef();
  const startTime = useRef(null);

  const texture = useMemo(() => {
    const tex = new PaintedTexture(256, 128), { ctx } = tex;
    tex.colorSpace = THREE.NoColorSpace; // the inks were picked as the scene shows them so
    if (!ctx) return tex;
    const isCrit = !isXP && !isAnvil && !!big;
    const px = isAnvil || isPerfect || isCounter ? 46 : isCrit ? 78 : 58;
    ctx.font = `700 ${px}px ${UI.type.family.display}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = isPerfect ? t('combat.perfectDodge') : isCounter ? t('combat.counter') : isAnvil ? t('combat.wallHit') : isXP ? t('notice.xp', { n: damage }) : type === 'coin' ? `+${damage}` : isCrit ? `${damage}!` : `${damage}`;
    const [top, foot] = isPerfect ? INK.perfect : isCounter ? INK.crit : isAnvil ? INK.wall : isXP ? INK.xp : INK[type] ?? (isCrit ? INK.crit : INK.plain);
    const fill = ctx.createLinearGradient(0, 64 - px * 0.42, 0, 64 + px * 0.42);
    fill.addColorStop(0.25, top);
    fill.addColorStop(1, foot);
    // The night's own ink round it, not black: over snow and over the dark it stays legible without a comic's outline.
    ctx.lineJoin = 'round';
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgb(7 13 18 / 0.9)';
    ctx.strokeText(text, 128, 64, 240);
    ctx.fillStyle = fill;
    ctx.fillText(text, 128, 64, 240);

    tex.take();
    return tex;
  }, [damage, isXP, isAnvil, isPerfect, isCounter, big, type]);

  // the in-frame dispose only fires if the number lives >1s; a scene/HMR/StrictMode teardown
  // before then (or a texture swap on prop change) would otherwise leak the 256x128 texture
  useEffect(() => () => texture.dispose(), [texture]);

  // Premium physically simulated arc bounce trajectory
  const velocity = useMemo(() => {
    const angle = (Math.random() - 0.5) * 2.0; // wider drift angle
    const speed = 1.0 + Math.random() * 2.0;
    return {
      x: Math.sin(angle) * speed,
      y: 4.5 + Math.random() * 2.0, // initial vertical pop
      z: Math.cos(angle) * speed
    };
  }, []);

  useFrame(({ camera }) => {
    if (meshRef.current) {
      if (startTime.current === null) startTime.current = Date.now();
      const elapsed = (Date.now() - startTime.current) / 1000;
      
      const t = elapsed;
      const isCrit = !isXP && !isAnvil && !!big;
      // Close up a number would fill the view: it is the same size to the eye from 7 m in.
      const near = Math.max(0.3, Math.min(1, camera.position.distanceTo(meshRef.current.position) / 7));

      // Arc formula: y pop and deceleration under gravity, x/z horizontal drift
      let currentY = position[1] + 1.8 + (velocity.y * t - 0.5 * 12.0 * t * t);
      let currentX = position[0] + velocity.x * t;
      let currentZ = position[2] + velocity.z * t;

      if (isCrit) {
        // High frequency vibration/shake on critical hit numbers decaying quickly
        const shake = 0.09 * Math.exp(-elapsed * 3.8);
        currentX += Math.sin(t * 75) * shake;
        currentY += Math.cos(t * 90) * shake;
        
        // Pulsate scale dynamically using a cosine wave
        const pulse = 1.0 + Math.cos(t * 24) * 0.16 * Math.exp(-elapsed * 2.2);
        meshRef.current.scale.set(scale[0] * pulse * near, scale[1] * pulse * near, scale[2]);
      } else meshRef.current.scale.set(scale[0] * near, scale[1] * near, scale[2]);
      
      meshRef.current.position.set(currentX, currentY, currentZ);
      meshRef.current.material.opacity = Math.max(0, 1 - elapsed);

      if (elapsed > 1) {
        texture.dispose(); // clean up texture memory allocation
        onComplete(id);
      }
    }
  });

  const scale = (isAnvil || isPerfect || isCounter) ? [3.0, 1.5, 1] : (isXP ? [1.8, 0.9, 1] : (big ? [2.8, 1.4, 1] : [2.2, 1.1, 1])); // larger for crits and the wall slam

  return (
    <sprite ref={meshRef} position={[position[0], position[1] + 1.8, position[2]]} scale={scale}>
      <spriteMaterial map={texture} transparent opacity={1} depthWrite={false} />
    </sprite>
  );
};

export const ImpactShockwave = ({ position, id, onComplete, type, big }) => {
  const meshRef = useRef();
  const startTime = useRef(null);
  const wide = big ? 2.5 : 1.2;

  const color = useMemo(() => {
    switch (type) {
      case 'fireball': return '#ffaa00';
      case 'iceball': return '#00d2ff';
      case 'lightning': return '#ffff00';
      case 'arcane': return '#d900ff';
      case 'physical':
      default: return '#ffffff';
    }
  }, [type]);

  useFrame(() => {
    if (meshRef.current) {
      if (startTime.current === null) startTime.current = performance.now();
      const elapsed = performance.now() - startTime.current;
      const duration = 300; // 300ms
      const t = Math.min(1, elapsed / duration);
      
      const scale = 0.2 + (wide - 0.2) * t;
      meshRef.current.scale.set(scale, scale, 1);
      
      meshRef.current.material.opacity = (big ? 0.8 : 0.45) * (1 - t);

      if (t >= 1) {
        onComplete(id);
      }
    }
  });

  return (
    <mesh ref={meshRef} position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.9, 1.0, 32]} />
      <meshBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
};
