import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { subscribeHudTick } from './hudTicker.ts';
import {
  offscreenWindups, chevronPlacement, touchBottomInsetPx, BOTTOM_INSET_DESKTOP_PX, CHEVRON_MAX, type Chevron,
} from '../game/windupChevrons.ts';
import { worldNow } from '../game/worldClock.ts';
import { mobsQuery } from '../ecs/world.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';

/** A chevron at the edge of the screen for each blow being drawn back out of the player's sight, brighter as it is about to fall (game/windupChevrons.ts
 *  says which). Every tick of the HUD, since a sixtieth of a second counts, and only where a value has changed. */
const ndc = new THREE.Vector3();
let projCamera: THREE.Camera | null = null;
const project = (p: Point) => { ndc.set(p.x, p.y, p.z); return projCamera ? ndc.project(projCamera) : ndc; };
const SIZE_PX = 30;

/** The slots the scan fills, one place written over and over, and what each node was last given. */
interface Memo {
  slots: Chevron[];
  place: { left: number; top: number; rotDeg: number };
  last: { on: string; transform: string; opacity: string; angle: string; mob: string }[];
}

function WindupChevrons() {
  const boxRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<(HTMLDivElement | null)[]>([]);
  const memo = useRef<Memo>(null);
  if (memo.current === null) {
    memo.current = {
      slots: Array.from({ length: CHEVRON_MAX }, () => ({ id: 0, until: 0, angle: 0, ramp: 0 })),
      place: { left: 0, top: 0, rotDeg: 0 },
      last: Array.from({ length: CHEVRON_MAX }, () => ({ on: '0', transform: '', opacity: '0', angle: '', mob: '' })),
    };
  }

  useEffect(() => {
    const touch = isTouchDevice();
    if (!memo.current) return undefined;
    const { slots, place, last } = memo.current;
    const write = (i: number, on: '0' | '1', transform: string, opacity: string, angle: string, mob: string) => {
      const node = nodesRef.current[i];
      if (!node) return;
      const l = last[i];
      if (l.on !== on) { l.on = on; node.dataset.on = on; }
      if (l.opacity !== opacity) { l.opacity = opacity; node.style.opacity = opacity; }
      if (on === '0') return;
      if (l.transform !== transform) { l.transform = transform; node.style.transform = transform; }
      if (l.angle !== angle) { l.angle = angle; node.dataset.angle = angle; }
      if (l.mob !== mob) { l.mob = mob; node.dataset.mob = mob; }
    };
    const allOff = () => { for (let i = 0; i < CHEVRON_MAX; i++) write(i, '0', '', '0', '', ''); };
    // The frame's size, read only on a tick that places a chevron and then kept until the window resizes: this tick runs
    // after the compass and the powers write their styles, so a read on every tick could force a layout each frame.
    let w = 0, h = 0, measured = false;
    const remeasure = () => { measured = false; };
    window.addEventListener('resize', remeasure);

    const tick = () => {
      const box = boxRef.current;
      if (!box) return;
      const camera = useGameStore.getState().gameCamera;
      if (!camera || !camera.projectionMatrix || !camera.matrixWorldInverse) { allOff(); return; }
      projCamera = camera;
      const n = offscreenWindups(mobsQuery.entities, camera.position, camera.rotation.y, project, worldNow(), slots);
      if (n === 0) { allOff(); return; }
      if (!measured) {
        w = box.clientWidth || window.innerWidth;
        h = box.clientHeight || window.innerHeight;
        measured = true;
      }
      const bottom = touch ? touchBottomInsetPx(h) : BOTTOM_INSET_DESKTOP_PX;
      for (let i = 0; i < CHEVRON_MAX; i++) {
        if (i >= n) { write(i, '0', '', '0', '', ''); continue; }
        const s = slots[i];
        const deg = Math.round(((s.angle ?? 0) * 180) / Math.PI / 2) * 2; // quantised to 2 degrees
        chevronPlacement((deg * Math.PI) / 180, w, h, bottom, place);
        const transform = `translate(${Math.round(place.left)}px, ${Math.round(place.top)}px) translate(-50%, -50%) rotate(${deg}deg)`;
        const ramp = Math.round(s.ramp * 10) / 10;
        write(i, '1', transform, String(+(0.55 + 0.45 * ramp).toFixed(3)), String(deg), String(s.id));
      }
    };
    tick();
    const unsubscribe = subscribeHudTick(tick);
    return () => {
      unsubscribe();
      window.removeEventListener('resize', remeasure);
    };
  }, []);

  return (
    <div
      ref={boxRef}
      data-testid="windup-chevrons"
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 'env(safe-area-inset-top, 0px)',
        right: 'env(safe-area-inset-right, 0px)',
        bottom: 'env(safe-area-inset-bottom, 0px)',
        left: 'env(safe-area-inset-left, 0px)',
        pointerEvents: 'none',
        zIndex: 38, // DamageDirection's layer
      }}
    >
      {Array.from({ length: CHEVRON_MAX }, (_, i) => (
        <div
          key={i}
          ref={(el) => { nodesRef.current[i] = el; }}
          data-testid="windup-chevron"
          data-on="0"
          style={{ position: 'absolute', left: 0, top: 0, width: SIZE_PX, height: SIZE_PX, opacity: 0, willChange: 'transform, opacity' }}
        >
          <svg viewBox="0 0 24 24" width={SIZE_PX} height={SIZE_PX}>
            <path d="M12 3 L22 15 L17 15 L12 9 L7 15 L2 15 Z M12 11 L19 20 L15 20 L12 16 L9 20 L5 20 Z" fill="rgb(var(--ui-danger))" />
          </svg>
        </div>
      ))}
    </div>
  );
}

export default React.memo(WindupChevrons);
