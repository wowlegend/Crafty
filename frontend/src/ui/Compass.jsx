// Compass: the strip at the top. A fixed pool of marks rendered once by React, which the HUD ticker (ui/hudTicker.js) moves and
// rewrites only when a value changes, so there is no React state per frame and standing still writes nothing. Places are
// glyphs; only the one followed carries its distance (compassMarkers.js), and it stays on the strip when it is behind you.
import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { subscribeHudTick } from './hudTicker.js';
import { layoutCompass } from './compassLayout.js';
import { markersNow, CARDINALS, CHEST_SLOTS, SIEGE_SLOTS } from './compassMarkers.js';
import { Icon } from './primitives/index.js';

const FOV = Math.PI; // the half of the horizon ahead
const TICKS = 12; // one every 15 degrees

const KIND_LOOK = {
  cardinal: { color: 'rgb(var(--ui-text))' },
  siege: { color: 'rgb(var(--ui-danger))', icon: 'skull' },
  hearth: { color: 'rgb(var(--ui-ember))', icon: 'ember' },
  boss: { color: 'rgb(var(--ui-danger))', icon: 'dragon' },
  home: { color: 'rgb(var(--ui-accent-raise))', icon: 'hearth' },
  mission: { color: 'rgb(var(--ui-ember))', icon: 'scroll' },
  shrine: { color: 'rgb(var(--ui-magic))', icon: 'shrine' },
  blight: { color: '#C89BFF', icon: 'dragon' },
  npc: { color: 'rgb(var(--ui-accent-raise))', icon: 'talk' },
  chest: { color: 'rgb(var(--ui-warn))', icon: 'chest-closed' },
};
const SLOTS = [
  ...CARDINALS.map(([key]) => ({ id: `cardinal:${key}`, kind: 'cardinal' })),
  ...Array.from({ length: SIEGE_SLOTS }, (_, i) => ({ id: `siege:${i}`, kind: 'siege' })),
  ...['hearth', 'boss', 'home', 'mission', 'shrine', 'blight', 'npc'].map((kind) => ({ id: kind, kind })),
  ...Array.from({ length: CHEST_SLOTS }, (_, i) => ({ id: `chest:${i}`, kind: 'chest' })),
];

// The turn a held mark asks for, by the edge it is held at (compassLayout.js).
const TURN = { left: '\u2039', right: '\u203A' };

const Marks = React.memo(({ setRef, letters }) => SLOTS.filter((s) => (s.kind === 'cardinal') === letters).map(({ id, kind }) => {
  const look = KIND_LOOK[kind];
  return (
    <React.Fragment key={id}>
      <div ref={(n) => setRef(id, 'label', n)} data-compass-label={kind} data-compass-id={id} className="compass-mark halo" style={{ visibility: 'hidden', color: look.color }}>
        {look.icon && <span ref={(n) => setRef(id, 'turn', n)} data-compass-chevron className="compass-turn empty:hidden" />}
        {look.icon && <Icon name={look.icon} size={22} />}
        <span ref={(n) => setRef(id, 'text', n)} className="num empty:hidden" />
      </div>
      <div ref={(n) => setRef(id, 'pip', n)} data-compass-pip={kind} className="compass-pip" style={{ visibility: 'hidden', color: look.color }} />
    </React.Fragment>
  );
}));

export const Compass = React.memo(({ treasureChests, bossSystem }) => {
  const trackRef = useRef(null);
  const ticksRef = useRef(null);
  const slotRefs = useRef({}); // id -> { pip, label, text, turn }
  // The ticker reads the props through a ref, so a new chests array does not re-run the effect and rewrite the strip.
  const propsRef = useRef({});
  propsRef.current = {
    bossActive: !!bossSystem?.bossActive, chests: treasureChests?.chests, openedChestIds: treasureChests?.openedChestIds,
  };

  useEffect(() => {
    const cache = {};
    const written = {}; // id -> what each part was last given
    let strip = trackRef.current?.clientWidth || 0;
    let ticksAt = null;
    const spaceTicks = () => ticksRef.current?.style.setProperty('--tick', `${strip / TICKS}px`);
    spaceTicks();
    // Read on the next frame: a resize can also change the layout, which React applies after this listener runs.
    let measure = 0;
    const onResize = () => {
      cancelAnimationFrame(measure);
      measure = requestAnimationFrame(() => { strip = trackRef.current?.clientWidth || strip; spaceTicks(); });
    };
    window.addEventListener('resize', onResize);

    const tick = () => {
      const state = useGameStore.getState();
      const camera = state.gameCamera;
      const pp = state.playerPosition;
      if (!camera?.matrixWorld || !pp || !strip) {
        if (!strip) { strip = trackRef.current?.clientWidth || 0; spaceTicks(); }
        return;
      }
      const el = camera.matrixWorld.elements;
      const heading = Math.atan2(-el[8], el[10]);
      const at = `${(strip / 2 - (heading / FOV) * strip).toFixed(1)}px`;
      if (at !== ticksAt && ticksRef.current) { ticksAt = at; ticksRef.current.style.setProperty('--at', at); }

      const markers = markersNow(state, pp, propsRef.current, cache);
      const place = (list) => new Map(layoutCompass(list, { heading, fov: FOV, stripPx: strip }).map((p) => [p.id, p]));
      let measured = false;
      for (const m of markers) {
        const s = slotRefs.current[m.id];
        const w = written[m.id] || (written[m.id] = {});
        if (s?.label && w.text !== m.text) { w.text = m.text; s.text.textContent = m.text; w.width = null; }
        if (s?.label && w.followed !== !!m.followed) { w.followed = !!m.followed; s.label.dataset.followed = w.followed; w.width = null; }
        if (s?.label && w.width == null) { w.width = s.label.offsetWidth; measured = true; }
        m.labelWidth = w.width || 0;
      }
      let placed = place(markers);
      // The turn sign is part of a held mark's width, so one that has just gone on or off is measured with it.
      for (const m of markers) {
        const s = slotRefs.current[m.id];
        if (!s?.turn) continue;
        const w = written[m.id];
        const turn = TURN[placed.get(m.id)?.pinned] || '';
        if (w.turn === turn) continue;
        w.turn = turn; s.turn.textContent = turn;
        w.width = s.label.offsetWidth; m.labelWidth = w.width; measured = true;
      }
      if (measured) placed = place(markers);
      for (const { id } of SLOTS) {
        const s = slotRefs.current[id];
        if (!s?.pip) continue; // the strip is leaving: React has let its nodes go before this tick is unsubscribed
        const w = written[id] || (written[id] = {});
        const p = placed.get(id);
        const pip = p ? `translateX(${p.x.toFixed(1)}px)` : null;
        const label = p?.labelVisible ? `translateX(${(p.labelX - (w.width || 0) / 2).toFixed(1)}px)` : null;
        if (pip && w.pip !== pip) { w.pip = pip; s.pip.style.transform = pip; }
        if (w.pipShown !== !!pip) { w.pipShown = !!pip; s.pip.style.visibility = pip ? 'visible' : 'hidden'; }
        if (label && w.label !== label) { w.label = label; s.label.style.transform = label; }
        if (w.labelShown !== !!label) { w.labelShown = !!label; s.label.style.visibility = label ? 'visible' : 'hidden'; }
      }
    };
    tick();
    const unsubscribe = subscribeHudTick(tick);
    return () => { unsubscribe(); cancelAnimationFrame(measure); window.removeEventListener('resize', onResize); };
  }, []);

  // One ref setter for the life of the component, so a re-render of the compass never re-renders the marks.
  const setRef = useRef((id, part, node) => {
    const s = slotRefs.current[id] || (slotRefs.current[id] = {});
    s[part] = node;
  }).current;

  return (
    <div data-testid="hud-compass" className="compass" ref={trackRef}>
      {/* the horizon fades out at both ends; a place stays whole to the edge */}
      <div className="compass-horizon"><div ref={ticksRef} className="compass-ticks" /><Marks setRef={setRef} letters /></div>
      <Marks setRef={setRef} letters={false} />
    </div>
  );
});
