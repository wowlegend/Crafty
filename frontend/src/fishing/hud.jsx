// hud.jsx: what fishing says on screen: the offer to cast, the line's gauge under the reticle while a fish is on, and the
// card of what came up.
import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { GameMethods } from '../GameMethods';
import { Key, Panel } from '../ui/primitives/index.js';
import { RARITY_FILL, RARITY_ORDER } from '../theme/tokens.js';
import { isTouchUIMode } from '../input/touchDevice.ts';
import { fishPose } from './fishPose.js';

const WARM = '#FF8A2B', TAUT = '#FF3B3B';

export function FishingPrompt() {
  const t = useT();
  const touch = isTouchUIMode();
  return (
    <button type="button" data-testid="fishing-prompt" data-hud-interactive tabIndex={-1}
      onClick={(e) => { e.currentTarget.blur(); GameMethods.fishing?.use(); }}
      className={`absolute left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 text-text font-display tracking-wide ${touch ? 'pointer-events-auto cut bg-panel px-5 py-3 text-base' : 'pointer-events-none text-sm'}`}
      style={{ top: 'calc(50% + 54px)', textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}>
      {!touch && <Key>G</Key>}
      <span>{t('fish.prompt')}</span>
    </button>
  );
}

/** Written every frame to the elements themselves: the gauge is the line's strain, and a React render a frame is not. */
export function LineGauge() {
  const t = useT();
  const root = useRef(null), bar = useRef(null), word = useRef(null);
  useEffect(() => {
    let raf = 0, was = '';
    const say = (key) => { if (key !== was && word.current) { was = key; word.current.textContent = key ? t(key) : ''; } };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = fishPose.cast;
      if (!root.current) return;
      const biting = c?.phase === 'bite', fighting = c?.phase === 'fight';
      root.current.style.opacity = biting || fighting ? '1' : '0';
      if (!biting && !fighting) { say(''); return; }
      say(biting ? 'fish.now' : c.pullOut ? 'fish.hold' : c.rear > 0 ? 'fish.jump' : c.running && c.tension > 0.3 ? 'fish.ease' : 'fish.reel');
      const k = fighting ? Math.min(1, c.tension) : 0;
      bar.current.style.transform = `scaleX(${k.toFixed(3)})`;
      bar.current.style.background = k > 0.7 ? TAUT : WARM;
      word.current.style.transform = `scale(${biting ? 1.35 + 0.15 * Math.sin(c.t * 22) : 1})`;
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [t]);
  return (
    <div ref={root} data-testid="fishing-gauge" className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30 text-center" style={{ top: 'calc(50% + 46px)', width: 168, opacity: 0 }}>
      <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(10,14,24,0.72)', boxShadow: '0 0 0 2px rgba(10,14,24,0.72)' }}>
        <div ref={bar} className="h-full w-full rounded-full" style={{ transformOrigin: '0 50%', transform: 'scaleX(0)' }} />
      </div>
      <div ref={word} role="status" className="mt-1.5 font-display text-base text-text" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }} />
    </div>
  );
}

export function CatchCard() {
  const t = useT();
  const c = useGameStore((s) => s.fishCard);
  if (!c) return null;
  const hue = (RARITY_FILL[c.rarity] ?? RARITY_FILL.common).ring;
  return (
    <div data-testid="catch-card" role="status" className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30 animate-fade-in" style={{ bottom: 150, width: 340, maxWidth: '92vw' }}>
      <Panel variant="raise" className="px-5 py-3 text-center">
        <div className="flex justify-center gap-1 mb-1" aria-hidden="true">
          {RARITY_ORDER.slice(0, RARITY_ORDER.indexOf(c.rarity) + 1).map((r) => <span key={r} style={{ width: 9, height: 9, background: hue, transform: 'rotate(45deg)' }} />)}
        </div>
        <div className="font-display text-xl tracking-wide" style={{ color: hue }}>{t(`fish.${c.id}`)}</div>
        <div className="mt-0.5 text-sm text-text">
          {c.cm > 0 && <span className="font-bold">{t('fish.cm', { cm: c.cm })}</span>}
          {c.cm > 0 && ' \u00B7 '}
          <span className="text-accent">{t('fish.coins', { coins: c.coins })}</span>
        </div>
        {(c.first || c.record) && <div className="mt-1 text-xs font-bold uppercase tracking-widest text-accent">{t(c.first ? 'fish.first' : 'fish.record')}</div>}
      </Panel>
    </div>
  );
}
