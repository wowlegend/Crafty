// Fire.tsx: everything about the dragon that burns, smokes and glows in the air: its breath, the trail of a fireball and its burst, the lava's flames, the dust it
// throws up when it comes down. Lit from the fight's one frame loop (dragon/Dragon.tsx) through `fire`; nothing here knows what a spark is for. They are the
// puffs of the monsters' own fire (render/hazardPuffMaterial.ts): each is written once, when it is lit, and flies and burns out by itself on the card.
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { InstancedMesh } from 'three';
import { makeWarmUp } from '../render/warmUp.ts';
import { worldDelta } from '../game/worldClock.ts';
import { lightOnPuffs, makeHazardPuffMaterial, PUFF, puffSheet, thick, writePuffAt } from '../render/hazardPuffMaterial.ts';

const COUNT = 520;
type Kind = 'flame' | 'breath' | 'violet' | 'dust' | 'smoke' | 'ember';
/** What puff each kind is, how much faster it sets out than it is thrown (a cloud is held back more than a flame), how small it starts, and its tone. */
const KINDS: Readonly<Record<Kind, readonly [puff: number, kick: number, from: number, r: number, g: number, b: number]>> = {
  flame: [PUFF.jet, 1, 0.4, 1, 1, 0], breath: [PUFF.jet, 1, 0.3, 1, 1, 0], violet: [PUFF.jet, 1, 0.4, 0, 0, 1],
  dust: [thick(0.85), 1.7, 0.4, 0.3, 0.26, 0.23], smoke: [thick(0.5), 1.4, 0.35, 0.09, 0.08, 0.078], ember: [PUFF.ember, 1, 1, 1, 0.42, 0.1],
};

/** A fresh pool, and the way to light a spark in it: at a place, with a velocity, `size` metres across at its widest,
 *  for `life` seconds. `rise` is what lifts it, metres a second squared. */
export function makeFire() {
  const { sheet, attr } = puffSheet(COUNT);
  let next = 0;
  return {
    sheet, attr, clock: 0, until: 0, dirty: false,
    spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, kind: Kind = 'flame', rise = 1.5) {
      const [puff, kick, from, r, g, b] = KINDS[kind];
      writePuffAt(attr, next, puff, Math.random(), x, y, z, vx * kick, vy * kick, vz * kick, rise, size * from, kind === 'ember' ? size * 0.4 : size, r, g, b, life, this.clock);
      next = (next + 1) % COUNT;
      this.until = Math.max(this.until, this.clock + life);
      this.dirty = true;
    },
    /** `n` sparks thrown out in a ball from one place at up to `v` metres a second. */
    burst(x: number, y: number, z: number, n: number, v: number, size: number, life: number, kind?: Kind, rise?: number) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, u = Math.random(), r = v * (0.4 + 0.6 * Math.random());
        const flat = Math.sqrt(1 - u * u);
        this.spark(x, y, z, Math.cos(a) * flat * r, u * r * 0.8, Math.sin(a) * flat * r, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), kind, rise);
      }
    },
  };
}

export function DragonFire({ fire }: { fire: ReturnType<typeof makeFire> }) {
  const ref = useRef<InstancedMesh>(null), material = useMemo(makeHazardPuffMaterial, []), warm = useMemo(() => makeWarmUp(), []);
  useEffect(() => () => { material.dispose(); fire.sheet.dispose(); }, [material, fire]);
  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    fire.clock += worldDelta(delta);
    const burns = fire.clock < fire.until;
    mesh.visible = warm() || burns;
    if (fire.dirty) { for (const a of Object.values(fire.attr)) a.needsUpdate = true; fire.dirty = false; }
    if (!burns) return;
    material.uniforms.uTime.value = fire.clock;
    lightOnPuffs(material.uniforms.uLight.value);
  });
  return <instancedMesh ref={ref} args={[fire.sheet, material, COUNT]} frustumCulled={false} renderOrder={3} visible={false} />;
}
