// Compass — the strip at the top of the HUD (the HUD lane's task script, decision 4): a fixed pool of marker slots
// rendered once by React, which the HUD ticker (ui/hudTicker.js) moves and relabels only when a value changes, so there
// is no React state per frame (Game-Loop Isolation) and standing still writes nothing. Labels go through t() and sit where compassLayout.js puts
// them, so two markers close together never print one label over the other.
import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { subscribeHudTick } from './hudTicker.js';
import { layoutCompass, PINNED_KINDS } from './compassLayout.js';
import { markersNow, CARDINALS, NPC_SLOTS, CHEST_SLOTS, SIEGE_SLOTS } from './compassMarkers.js';
import { Icon } from './primitives/index.js';
import { useHudMode } from './hudLayout.js';

const FOV = Math.PI; // the half of the horizon ahead
// A label's width before it is measured: rather over than under, so for that one frame a label yields instead of overprinting.
const LABEL_PX_PER_CHAR = 7;
const LABEL_ICON_PX = 20;

// The pool: every slot a marker can occupy, with its kind's look. Colours are gameplay data (inline colour allowed).
const KIND_LOOK = {
  cardinal: { color: '#E2E8F0', icon: null },
  siege: { color: '#F97316', icon: 'zombie' },
  hearth: { color: '#F59E0B', icon: 'fire' },
  boss: { color: '#F43F5E', icon: 'dragon' },
  home: { color: '#FBBF24', icon: 'home' },
  mission: { color: '#FFD98A', icon: 'scroll' },
  shrine: { color: '#46E0FF', icon: 'rune' },
  blight: { color: '#A24BFF', icon: 'artifact' },
  npc: { color: '#34D399', icon: 'mascot' },
  chest: { color: '#FBBF24', icon: 'treasure' },
};
const SLOTS = [
  ...CARDINALS.map(([key]) => ({ id: `cardinal:${key}`, kind: 'cardinal' })),
  ...Array.from({ length: SIEGE_SLOTS }, (_, i) => ({ id: `siege:${i}`, kind: 'siege' })),
  { id: 'hearth', kind: 'hearth' },
  { id: 'boss', kind: 'boss' }, { id: 'home', kind: 'home' }, { id: 'mission', kind: 'mission' }, { id: 'shrine', kind: 'shrine' }, { id: 'blight', kind: 'blight' },
  ...Array.from({ length: NPC_SLOTS }, (_, i) => ({ id: `npc:${i}`, kind: 'npc' })),
  ...Array.from({ length: CHEST_SLOTS }, (_, i) => ({ id: `chest:${i}`, kind: 'chest' })),
];

// The turn a pinned marker asks for, by the edge it is held at (compassLayout.js).
const CHEVRON = { left: '\u2039', right: '\u203A' };
// The siege's pip is a wedge pointing down at the strip's centre line; the rest are dots, and HOME and the Blight Heart
// diamonds.
const WEDGE = { clipPath: 'polygon(0 0, 100% 0, 50% 100%)' };
const pipShape = (kind) => {
  if (kind === 'siege') return '-ml-[6px] w-3 h-2.5';
  return `-ml-[3px] w-1.5 h-1.5 ${kind === 'home' || kind === 'blight' ? 'rotate-45' : 'rounded-full'}`;
};

/** The pool, rendered once: every slot's label (icon and text) and pip, hidden until the ticker places it. A pinned
 *  kind's label has a fixed-width chevron cell, so turning the chevron on or off never changes the measured width. */
const CompassSlots = React.memo(({ setRef }) => SLOTS.map((slot) => {
  const look = KIND_LOOK[slot.kind];
  const cardinal = slot.kind === 'cardinal';
  return (
    <React.Fragment key={slot.id}>
      <div ref={(n) => setRef(slot.id, 'label', n)} data-compass-label={slot.kind} data-compass-id={slot.id}
        className={`absolute left-0 ${cardinal ? 'top-0.5' : 'top-0'} flex items-center gap-0.5 whitespace-nowrap leading-none`}
        style={{ visibility: 'hidden', color: look.color, textShadow: '0 1px 2px rgb(var(--ui-ink))' }}>
        {PINNED_KINDS.has(slot.kind) && <span ref={(n) => setRef(slot.id, 'chevron', n)} data-compass-chevron className="w-1.5 flex-none text-center text-[10px] font-bold" />}
        {look.icon && <Icon name={look.icon} size={10} className="flex-none" />}
        <span ref={(n) => setRef(slot.id, 'text', n)} className={`${cardinal ? 'text-[10px] tracking-wider' : 'text-[9px]'} font-bold tabular-nums`} />
      </div>
      <div ref={(n) => setRef(slot.id, 'pip', n)} data-compass-pip={slot.kind}
        className={`absolute left-0 bottom-1 ${pipShape(slot.kind)} ${cardinal ? 'opacity-50' : ''}`}
        style={{ visibility: 'hidden', background: look.color, ...(slot.kind === 'siege' ? WEDGE : null) }} />
    </React.Fragment>
  );
}));

export const Compass = React.memo(({ treasureChests, bossSystem }) => {
  const short = useHudMode().short;
  const trackRef = useRef(null);
  const slotRefs = useRef({}); // id -> { pip, label, text }
  // The ticker reads the props through a ref, so a new chests array does not re-run the effect and rewrite the strip.
  const propsRef = useRef({});
  propsRef.current = {
    bossActive: !!bossSystem?.bossActive, chests: treasureChests?.chests, openedChestIds: treasureChests?.openedChestIds,
  };

  useEffect(() => {
    const cache = {}; // the markers, kept between frames (compassMarkers.js)
    const view = { heading: 0, fov: FOV, stripPx: 0 };
    const placed = [];
    // What each slot last wrote. Its label's width is guessed when its text first takes a shape ("HOME 88m") and read at
    // the start of the next frame, before anything is written: read in the frame that wrote it, it would make the browser
    // lay the page out twice. Every digit is as wide as the next, so walking measures nothing.
    const written = {};
    for (const { id } of SLOTS) written[id] = { text: null, shape: null, width: 0, measure: false, at: null, pipX: null, labelX: null, pipShown: null, labelShown: null, chevron: '' };
    let stripPx = trackRef.current?.clientWidth || 0;
    // Read on the next frame: a resize can also change the strip's class (a short touch screen, ui/hudLayout.js), which
    // React applies after this listener runs.
    let measure = 0;
    const onResize = () => {
      cancelAnimationFrame(measure);
      measure = requestAnimationFrame(() => { stripPx = trackRef.current?.clientWidth || stripPx; });
    };
    window.addEventListener('resize', onResize);
    // A face that arrives after the label was measured (the Chinese ones load at their first letter) changes its width.
    const onFonts = () => { for (const { id } of SLOTS) written[id].measure = written[id].text !== null; };
    document.fonts?.addEventListener?.('loadingdone', onFonts);

    const tick = () => {
      const state = useGameStore.getState();
      const camera = state.gameCamera;
      const pp = state.playerPosition;
      if (!camera || !camera.matrixWorld || !pp || !stripPx) {
        if (!stripPx) stripPx = trackRef.current?.clientWidth || 0;
        return;
      }
      for (let i = 0; i < SLOTS.length; i++) {
        const w = written[SLOTS[i].id];
        if (!w.measure) continue;
        w.measure = false;
        w.width = slotRefs.current[SLOTS[i].id]?.label?.offsetWidth ?? w.width;
      }
      const el = camera.matrixWorld.elements;
      view.heading = Math.atan2(-el[8], el[10]);
      view.stripPx = stripPx;
      const markers = markersNow(state, pp, propsRef.current, cache);
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i];
        const w = written[m.id];
        const s = slotRefs.current[m.id];
        if (s?.text && w.text !== m.text) { // no text while the HUD is being taken down: the ticker can come once more
          s.text.textContent = m.text;
          w.text = m.text;
          const shape = m.text.replace(/\d/g, '0');
          if (w.shape !== shape) {
            w.shape = shape;
            w.width = shape.length * LABEL_PX_PER_CHAR + LABEL_ICON_PX;
            w.measure = true;
          }
        }
        m.labelWidth = w.width;
      }
      layoutCompass(markers, view, placed);
      for (let i = 0; i < placed.length; i++) written[placed[i].id].at = placed[i];
      for (let i = 0; i < SLOTS.length; i++) {
        const s = slotRefs.current[SLOTS[i].id];
        const w = written[SLOTS[i].id];
        const p = w.at;
        w.at = null;
        if (!s?.pip) continue;
        // Each property is written only when it changes: a style write of the value already there is still a write
        // (the browser records it), and standing still this strip should write nothing. Compared in tenths of a pixel,
        // so a string is made only to be written.
        const pipX = p ? Math.round(p.x * 10) : null;
        const labelX = p && p.labelVisible ? Math.round((p.labelX - w.width / 2) * 10) : null;
        if (pipX !== null && w.pipX !== pipX) { w.pipX = pipX; s.pip.style.transform = `translateX(${pipX / 10}px)`; }
        if (w.pipShown !== (pipX !== null)) { w.pipShown = pipX !== null; s.pip.style.visibility = w.pipShown ? 'visible' : 'hidden'; }
        if (labelX !== null && w.labelX !== labelX) { w.labelX = labelX; s.label.style.transform = `translateX(${labelX / 10}px)`; }
        if (w.labelShown !== (labelX !== null)) { w.labelShown = labelX !== null; s.label.style.visibility = w.labelShown ? 'visible' : 'hidden'; }
        const chevron = (p && CHEVRON[p.pinned]) || '';
        if (s.chevron && w.chevron !== chevron) { w.chevron = chevron; s.chevron.textContent = chevron; }
      }
    };
    tick();
    const unsubscribe = subscribeHudTick(tick);
    return () => { unsubscribe(); cancelAnimationFrame(measure); window.removeEventListener('resize', onResize); document.fonts?.removeEventListener?.('loadingdone', onFonts); };
  }, []);

  // One ref setter for the life of the component, handed to the memoized slots, so a re-render of the compass (its props
  // change identity with every App render) never re-renders them: React 19 re-applies an icon's innerHTML on every
  // render, a write of what is already there in each of the 18 game-icon slots.
  const setRef = useRef((id, part, node) => {
    const s = slotRefs.current[id] || (slotRefs.current[id] = {});
    s[part] = node;
  }).current;

  return (
    // Below the top band wherever the centred strip would reach the quest line (left, up to 296 px) or the gear: under
    // 900 px wide (a tablet in portrait, a phone). On a short touch screen (a phone on its side) it stays in the top band
    // at its narrow width, between the touch quest line (up to 252 px) and the coin count (ui/hudLayout.js). Flat at
    // rest, as the HUD's surfaces are (DECISIONS 2026-10-29 item 99).
    <div className={`absolute ${short ? 'top-3' : 'top-3 max-[900px]:top-16'} left-1/2 transform -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center`}>
      <div data-testid="hud-compass" className={`${short ? 'w-[200px]' : 'w-[288px] max-[640px]:w-[200px]'} h-[34px] bg-panel-frame border-chrome border-ink rounded-md relative flex items-center justify-center overflow-hidden`}>
        {/* Alignment reticle line */}
        <div className="absolute top-0 bottom-0 w-[1.5px] bg-info z-20"></div>
        <div ref={trackRef} data-testid="compass-track" className={`${short ? 'w-[160px]' : 'w-[248px] max-[640px]:w-[160px]'} h-full relative overflow-hidden`}>
          <CompassSlots setRef={setRef} />
        </div>
      </div>
    </div>
  );
});
