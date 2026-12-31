// hud.tsx: what fishing says on screen: the line's gauge under the sight while a fish is on, and the card of what came up. The
// offer to cast is the HUD's own prompt (ui/hud/ActPrompt.tsx).
import React, { useEffect, useRef } from 'react';
import { usePad } from '../input/pad.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { Coin, Key, RarityPips } from '../ui/primitives/index.ts';
import { fishPose } from './fishPose.ts';
import type { FishingLine } from './strings.ts';

/** Written every frame to the elements themselves: the gauge is the line's strain, and a React render a frame is not. */
export function LineGauge() {
  const t = useT();
  const pad = usePad(), root = useRef<HTMLDivElement>(null), bar = useRef<HTMLElement>(null), word = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0, was: FishingLine | '' = '';
    const say = (key: FishingLine | '') => { if (key !== was && word.current) { was = key; word.current.textContent = key ? t(key) : ''; } };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = fishPose.cast;
      if (!root.current || !bar.current || !word.current) return;
      const biting = c?.phase === 'bite', fighting = c?.phase === 'fight';
      root.current.style.opacity = biting || fighting ? '1' : '0';
      if (!c || (!biting && !fighting)) { say(''); return; }
      say(biting ? 'fish.now' : c.pullOut ? 'fish.hold' : c.rear > 0 ? 'fish.jump' : c.running && c.tension > 0.3 ? 'fish.ease' : 'fish.reel');
      const k = fighting ? Math.min(1, c.tension) : 0;
      bar.current.style.transform = `scaleX(${k.toFixed(3)})`;
      root.current.dataset.taut = String(k > 0.7);
      word.current.style.transform = `scale(${biting ? 1.35 + 0.15 * Math.sin(c.t * 22) : 1})`;
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [t]);
  return (
    <div ref={root} data-testid="fishing-gauge" className="line-gauge halo" style={{ opacity: 0 }}>
      <div className="hold-line"><i ref={bar} /></div>
      <div className="line-say">{pad ? <Key>G</Key> : !isTouchDevice() && <Key>{'LMB'}</Key>}<span ref={word} role="status" /></div>
    </div>
  );
}

export function CatchCard() {
  const t = useT();
  const c = useGameStore((s) => s.fishCard);
  if (!c) return null;
  return (
    <div data-testid="catch-card" role="status" className={`catch halo text-rarity-${c.rarity}`}>
      {(c.first || c.record) && <small>{t(c.first ? 'fish.first' : 'fish.record')}</small>}
      <h3>{t(`fish.${c.id}`)}</h3>
      <RarityPips rarity={c.rarity} />
      <p>{c.cm > 0 && <span>{t('fish.cm', { cm: c.cm })}</span>}<span aria-label={t('fish.coins', { coins: c.coins })}><Coin size={22} />+{c.coins}</span></p>
    </div>
  );
}
