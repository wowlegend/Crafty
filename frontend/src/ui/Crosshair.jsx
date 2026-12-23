import React, { useEffect, useRef } from 'react';
import { UI } from '../theme/tokens.js';
import { readReticle, subscribeReticle } from '../input/reticle.ts';

// How each state draws (input/reticle.js). Shape as well as colour, so the strike reads without telling red from
// white: the cross turns to an X over a mob. Mining keeps the plain cross, since the block outline already frames the
// cell the click takes; a loaded chest takes a gold ring.
export const RETICLE_LOOK = Object.freeze({
  none: { bar: '#FFFFFF', turn: 0, ring: false },
  mine: { bar: '#FFFFFF', turn: 0, ring: false },
  strike: { bar: UI.color.danger, turn: 45, ring: false },
  open: { bar: UI.color.accentRaise, turn: 0, ring: true },
});

/** Paint one state onto the crosshair's nodes. */
export function paintReticle(nodes, state) {
  const look = RETICLE_LOOK[state] || RETICLE_LOOK.none;
  const { root, cross, ring } = nodes;
  if (!root || !cross || !ring) return;
  root.dataset.reticle = state;
  cross.style.transform = `rotate(${look.turn}deg)`;
  for (const bar of cross.children) bar.style.background = look.bar;
  ring.style.display = look.ring ? 'block' : 'none';
  ring.style.borderColor = look.bar;
}

// The state changes a few times a second at most; the listener sets the DOM itself, so React never re-renders for it.
export const Crosshair = React.memo(() => {
  const rootRef = useRef(null), crossRef = useRef(null), ringRef = useRef(null);
  useEffect(() => {
    const nodes = { root: rootRef.current, cross: crossRef.current, ring: ringRef.current };
    paintReticle(nodes, readReticle());
    return subscribeReticle((state) => paintReticle(nodes, state));
  }, []);
  return (
    <div ref={rootRef} data-testid="crosshair" data-reticle="none"
      className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none z-30">
      <div className="relative w-6 h-6">
        <div ref={crossRef} className="absolute inset-0 transition-transform duration-100">
          <div className="absolute top-1/2 left-1/2 w-4 h-0.5 bg-white transform -translate-x-1/2 -translate-y-1/2 shadow-lg"></div>
          <div className="absolute top-1/2 left-1/2 w-0.5 h-4 bg-white transform -translate-x-1/2 -translate-y-1/2 shadow-lg"></div>
        </div>
        <div ref={ringRef} className="absolute inset-0 rounded-full border-2 shadow-lg" style={{ display: 'none' }}></div>
      </div>
    </div>
  );
});
