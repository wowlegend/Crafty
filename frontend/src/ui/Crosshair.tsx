import React, { useEffect, useRef } from 'react';
import { readReticle, sightIs, subscribeReticle, type Reticle } from '../input/reticle.ts';
import { useGameStore } from '../store/useGameStore.jsx';

// How each state draws (input/reticle.js). Shape as well as colour, so the strike reads without telling red from
// white: the cross turns to an X over a mob. Mining keeps the plain cross, since the block outline already frames the
// cell the click takes; a loaded chest takes a ring.
export const RETICLE_LOOK: Readonly<Record<Reticle, { bar: string; turn: number; ring: boolean }>> = {
  none: { bar: '#FFFFFF', turn: 0, ring: false },
  mine: { bar: '#FFFFFF', turn: 0, ring: false },
  strike: { bar: 'rgb(var(--ui-danger))', turn: 45, ring: false },
  open: { bar: 'rgb(var(--ui-accent-raise))', turn: 0, ring: true },
};

/** Paint one state onto the sight's nodes. */
export function paintReticle({ root, cross, ring }: Record<'root' | 'cross' | 'ring', HTMLElement | null>, state: Reticle) {
  const look = RETICLE_LOOK[state] || RETICLE_LOOK.none;
  if (!root || !cross || !ring) return;
  root.dataset.reticle = state;
  root.style.setProperty('--sight', look.bar);
  cross.style.transform = `rotate(${look.turn}deg)`;
  ring.style.display = look.ring ? 'block' : 'none';
}

// The state changes a few times a second at most; the listener sets the DOM itself, so React never re-renders for it.
export const Crosshair = React.memo(() => {
  const rootRef = useRef<HTMLDivElement>(null), crossRef = useRef<HTMLDivElement>(null), ringRef = useRef<HTMLDivElement>(null);
  // The ELEMANCER's next cast is held ready: a ring of its light round the sight. Written on the edge only.
  const armed = useGameStore((s) => s.imbueArmed);
  useEffect(() => {
    const nodes = { root: rootRef.current, cross: crossRef.current, ring: ringRef.current };
    paintReticle(nodes, readReticle());
    const off = subscribeReticle((state) => paintReticle(nodes, state)), gone = sightIs(rootRef.current);
    return () => { off(); gone(); };
  }, []);
  return (
    <div ref={rootRef} data-testid="crosshair" data-reticle="none" className="sight">
      <div ref={crossRef} className="sight-cross"><i /><i /><i /><i /><i /></div>
      <div ref={ringRef} className="sight-ring" />
      {armed && <div data-testid="imbue-armed" className="sight-armed" />}
    </div>
  );
});
