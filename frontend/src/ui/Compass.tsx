// Compass: the strip at the top. A fixed pool of marks rendered once by React, which the HUD ticker (ui/hudTicker.js) moves and
// rewrites only when a value changes, so there is no React state per frame and standing still writes nothing. Places are
// glyphs; only the one followed carries its distance (compassMarkers.js), and it stays on the strip when it is behind you.
import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { subscribeHudTick } from './hudTicker.ts';
import { t } from '../i18n/i18n.ts';
import { layoutCompass, wrapAngle, type Marker, type MarkerKind } from './compassLayout.ts';
import { markersNow, CARDINALS, CHEST_SLOTS, MATE_SLOTS, SIEGE_SLOTS, type CompassCache, type CompassProps } from './compassMarkers.ts';
import { Icon } from './primitives/index.ts';
import type { IconName } from './primitives/Icon.tsx';

const FOV = Math.PI; // the half of the horizon ahead
const TICKS = 12; // one every 15 degrees
/** How soon the strip hears of a chest opened or a siege begun by a player who neither walks nor turns, ms. */
const STILL_MS = 250;

const KIND_LOOK: Readonly<Record<MarkerKind, { color: string; icon?: IconName }>> = {
  cardinal: { color: 'rgb(var(--ui-text))' },
  siege: { color: 'rgb(var(--ui-danger))', icon: 'skull' },
  foe: { color: 'rgb(var(--ui-danger))', icon: 'skull' },
  hearth: { color: 'rgb(var(--ui-ember))', icon: 'ember' },
  boss: { color: 'rgb(var(--ui-danger))', icon: 'dragon' },
  home: { color: 'rgb(var(--ui-accent-raise))', icon: 'hearth' },
  mission: { color: 'rgb(var(--ui-ember))', icon: 'scroll' },
  tale: { color: 'rgb(var(--ui-accent-raise))', icon: 'rune' },
  star: { color: 'rgb(var(--ui-magic))', icon: 'star' },
  shrine: { color: 'rgb(var(--ui-magic))', icon: 'shrine' },
  legend: { color: 'rgb(var(--ui-magic))', icon: 'paw' },
  cave: { color: 'rgb(var(--ui-warn))', icon: 'pickaxe' },
  blight: { color: '#C89BFF', icon: 'dragon' },
  npc: { color: 'rgb(var(--ui-accent-raise))', icon: 'talk' },
  chest: { color: 'rgb(var(--ui-warn))', icon: 'chest-closed' },
  mate: { color: 'rgb(var(--ui-text))' },
};
const SLOTS: readonly { id: string; kind: MarkerKind }[] = [
  ...CARDINALS.map(([key]) => ({ id: `cardinal:${key}`, kind: 'cardinal' as const })),
  ...Array.from({ length: SIEGE_SLOTS }, (_, i) => ({ id: `siege:${i}`, kind: 'siege' as const })),
  ...(['foe', 'hearth', 'boss', 'home', 'mission', 'tale', 'star', 'shrine', 'legend', 'cave', 'blight', 'npc'] as const).map((kind) => ({ id: kind, kind })),
  ...Array.from({ length: MATE_SLOTS }, (_, i) => ({ id: `mate:${i}`, kind: 'mate' as const })),
  ...Array.from({ length: CHEST_SLOTS }, (_, i) => ({ id: `chest:${i}`, kind: 'chest' as const })),
];

// The turn a held mark asks for, by the edge it is held at (compassLayout.js).
const TURN = { left: '\u2039', right: '\u203A' };
/** Further round than this the place followed is said to be behind: a mark held at the edge looks the same for one just off the strip, and a new
 *  player walked away from their first chest. Once said it stays until they have turned this much closer, radians. */
const BEHIND = (120 * Math.PI) / 180, SAID = (15 * Math.PI) / 180;

/** A mark's nodes: its glyph's point on the strip, its label, and in that the words and the turn sign. */
interface Nodes { pip?: HTMLElement | null; label?: HTMLElement | null; text?: HTMLElement | null; turn?: HTMLElement | null }
type SetRef = (id: string, part: keyof Nodes, node: HTMLElement | null) => void;
/** What each part was last given. */
interface Written { text?: string; shape?: string; followed?: boolean; width?: number | null; held?: 'left' | 'right' | null; behind?: boolean; pip?: string; pipShown?: boolean; label?: string; labelShown?: boolean; who?: string }

const Marks = React.memo(({ setRef, letters }: { setRef: SetRef; letters: boolean }) => SLOTS.filter((s) => (s.kind === 'cardinal') === letters).map(({ id, kind }) => {
  const look = KIND_LOOK[kind];
  return (
    <React.Fragment key={id}>
      <div ref={(n) => setRef(id, 'label', n)} data-compass-label={kind} data-compass-id={id} className="compass-mark halo" style={{ visibility: 'hidden', color: look.color }}>
        {kind !== 'cardinal' && <span ref={(n) => setRef(id, 'turn', n)} data-compass-chevron className="compass-turn empty:hidden" />}
        {look.icon && <Icon name={look.icon} size={22} />}
        {kind === 'mate' && <i aria-hidden className="gem" />}
        <span ref={(n) => setRef(id, 'text', n)} className="num empty:hidden" />
      </div>
      <div ref={(n) => setRef(id, 'pip', n)} data-compass-pip={kind} className="compass-pip" style={{ visibility: 'hidden', color: look.color }} />
    </React.Fragment>
  );
}));

/** Words in place of the last: `textContent` puts in a new node, and the line is laid out again for it. */
const write = (el: HTMLElement, words: string) => { const node = el.firstChild as Text | null; if (node) node.data = words; else el.textContent = words; };

export interface CompassSources {
  treasureChests?: Pick<CompassProps, 'chests' | 'openedChestIds'> | null;
  bossSystem?: { bossActive?: boolean } | null;
}

export const Compass = React.memo(({ treasureChests, bossSystem }: CompassSources) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const ticksRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<Record<string, Nodes>>({});
  // The ticker reads the props through a ref, so a new chests array does not re-run the effect and rewrite the strip.
  const propsRef = useRef<CompassProps>({ bossActive: false });
  propsRef.current = {
    bossActive: !!bossSystem?.bossActive, chests: treasureChests?.chests, openedChestIds: treasureChests?.openedChestIds,
  };

  useEffect(() => {
    const cache: CompassCache = {};
    const written: Record<string, Written> = {};
    let strip = 0; // asked for at the first tick: here, with half the screen still to be put in, the browser laid all of it out twice
    let ticksAt: string | null = null;
    const spaceTicks = () => ticksRef.current?.style.setProperty('--tick', `${strip / TICKS}px`);
    // Read on the next frame: a resize can also change the layout, which React applies after this listener runs.
    let measure = 0;
    const onResize = () => {
      cancelAnimationFrame(measure);
      measure = requestAnimationFrame(() => { strip = trackRef.current?.clientWidth || strip; spaceTicks(); });
    };
    window.addEventListener('resize', onResize);

    let still = { x: NaN, z: NaN, heading: NaN, at: -Infinity };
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
      const now = performance.now();
      // a tenth of a pixel, or a centimetre: a breath and a body at rest are no move
      if (Math.abs(heading - still.heading) < 5e-4 && Math.abs(pp.x - still.x) + Math.abs(pp.z - still.z) < 0.01 && now - still.at < STILL_MS) return;
      still = { x: pp.x, z: pp.z, heading, at: now };
      // On whole dots of the screen: each part is a picture the browser slides, and between two dots its letters would blur.
      const dots = window.devicePixelRatio || 1, slide = (x: number) => `translateX(${Math.round(x * dots) / dots}px)`;
      const step = strip / TICKS, at = slide((((strip / 2 - (heading / FOV) * strip) % step) + step) % step - step);
      if (at !== ticksAt && ticksRef.current) { ticksAt = at; ticksRef.current.style.transform = at; }

      const markers = markersNow(state, pp, propsRef.current, cache);
      const place = (list: readonly Marker[]) => new Map(layoutCompass(list, { heading, fov: FOV, stripPx: strip }).map((p) => [p.id, p]));
      let measured = false;
      for (const m of markers) {
        const s = slotRefs.current[m.id];
        const w = written[m.id] || (written[m.id] = {});
        if (s?.text && w.text !== m.text) {
          w.text = m.text; write(s.text, m.text);
          const shape = m.text.replace(/\d/g, '0'); // its digits are all as wide (theme/hud.css .num): 43 m needs no measuring after 42 m
          if (w.shape !== shape) { w.shape = shape; w.width = null; }
        }
        if (s?.label && s.pip && m.who && w.who !== m.who) { w.who = m.who; s.label.style.setProperty('--who', m.who); s.pip.style.color = m.who; }
        if (s?.label && w.followed !== !!m.followed) { w.followed = !!m.followed; s.label.dataset.followed = String(w.followed); w.width = null; }
        if (s?.label && w.width == null) { w.width = s.label.offsetWidth; measured = true; }
        m.labelWidth = w.width || 0;
      }
      let placed = place(markers);
      // The turn sign is part of a held mark's width, so one that has just gone on or off is measured with it.
      for (const m of markers) {
        const s = slotRefs.current[m.id];
        if (!s?.turn) continue;
        const w = written[m.id];
        const held = placed.get(m.id)?.pinned ?? null, behind = !!held && !!m.followed && Math.abs(wrapAngle(m.bearing - heading)) > BEHIND - (w.behind ? SAID : 0);
        if (w.held === held && w.behind === behind) continue;
        w.held = held; w.behind = behind; write(s.turn, !held ? '' : behind ? `${TURN[held]} ${t('compass.behind')}` : TURN[held]);
        w.width = s.label!.offsetWidth; m.labelWidth = w.width; measured = true;
      }
      if (measured) placed = place(markers);
      for (const { id } of SLOTS) {
        const s = slotRefs.current[id];
        if (!s?.pip) continue; // the strip is leaving: React has let its nodes go before this tick is unsubscribed
        const w = written[id] || (written[id] = {});
        const p = placed.get(id);
        const pip = p ? slide(p.x) : null;
        const label = p?.labelVisible ? slide(p.labelX - (w.width || 0) / 2) : null;
        if (pip && w.pip !== pip) { w.pip = pip; s.pip.style.transform = pip; }
        if (w.pipShown !== !!pip) { w.pipShown = !!pip; s.pip.style.visibility = pip ? 'visible' : 'hidden'; }
        if (label && w.label !== label) { w.label = label; s.label!.style.transform = label; }
        if (w.labelShown !== !!label) { w.labelShown = !!label; s.label!.style.visibility = label ? 'visible' : 'hidden'; }
      }
    };
    tick();
    const unsubscribe = subscribeHudTick(tick);
    return () => { unsubscribe(); cancelAnimationFrame(measure); window.removeEventListener('resize', onResize); };
  }, []);

  // One ref setter for the life of the component, so a re-render of the compass never re-renders the marks.
  const setRef = useRef<SetRef>((id, part, node) => {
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
