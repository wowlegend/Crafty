// CratePanel.jsx — the weapon crates: what is inside and how likely, the reel, and the weapon it stops on.
//
// The weapon is won and in the bag before the reel turns (store openCrate), so a skipped, closed or crashed reel loses
// nothing. The reel is honest: every tile that flies past was rolled at the odds printed beside it (game/crates.js
// reelStrip). The first few turn slowly; after that a crate opens in about a second, and a click always skips.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { m } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore';
import { Panel, Button, Icon, Modal, Slot } from '../primitives/index.js';
import { useT } from '../../i18n/i18n.js';
import { getItemIcon } from '../../data/items.js';
import { RARITY_FILL } from '../../theme/tokens.js';
import { getAudioBridge } from '../../audio/audioBridge.js';
import { CRATE, CRATE_PRICE, ODDS, cratesUntil, reelStrip } from '../../game/crates.js';
import { CRATE_RARITIES, giantOf, weaponByName } from '../../game/weapons.js';
import { RarityMark, WeaponLines } from './weaponText.jsx';

const TILE = 112; // px, the tile and its gap
const STOP = 37;
const SLOW_MS = 4600;
const QUICK_MS = 1250;
const SLOW_CRATES = 3; // the first this many take their time

/** A short wooden tick as a tile passes the pointer. */
function tick(rate = 1) {
  const { ctx, busInput } = getAudioBridge();
  if (!ctx || !busInput || ctx.state !== 'running') return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(900 * rate, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(260 * rate, ctx.currentTime + 0.035);
  g.gain.setValueAtTime(0.09, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 0.05);
  o.connect(g).connect(busInput);
  o.start();
  o.stop(ctx.currentTime + 0.06);
}
const sound = (name, volume = 1) => {
  const s = useGameStore.getState();
  const p = s.gameCamera?.position;
  s.playSpatialSound?.(name, p ? [p.x, p.y, p.z] : [0, 0, 0], volume, 30);
};
/** The slowing of a wheel that nearly stops, then does. */
const slowing = (u) => 1 - (1 - u) ** 4.2;

const Tile = ({ weapon }) => (
  <Slot rarity={weapon.rarity} className="w-[100px] h-[100px] flex-none">
    <Icon name={getItemIcon(weapon.name)} size={54} />
  </Slot>
);

function Reel({ winner, quick, onDone }) {
  const strip = useMemo(() => reelStrip(winner, Math.random, 42, STOP), [winner]);
  const belt = useRef(null);
  const frame = useRef(null);
  const done = useRef(false);
  const finish = useCallback(() => { if (!done.current) { done.current = true; onDone(); } }, [onDone]);
  useEffect(() => {
    const ms = quick ? QUICK_MS : SLOW_MS;
    const wide = frame.current?.clientWidth || 640;
    // It rests somewhere on the winner, never dead centre: the last tile creeping past is the suspense.
    const rest = STOP * TILE + 50 - wide / 2 + (Math.random() - 0.5) * 70;
    const from = Math.max(0, rest - (quick ? 14 : 34) * TILE);
    const start = performance.now();
    let last = -1;
    let id = 0;
    const step = () => {
      const u = Math.min(1, (performance.now() - start) / ms);
      const x = from + (rest - from) * slowing(u);
      if (belt.current) belt.current.style.transform = `translateX(${-x}px)`;
      const at = Math.floor((x + wide / 2) / TILE);
      if (at !== last) { if (last >= 0) tick(0.8 + 0.5 * u); last = at; }
      if (u < 1) id = requestAnimationFrame(step);
      else id = setTimeout(finish, quick ? 160 : 520);
    };
    id = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(id); clearTimeout(id); };
  }, [quick, finish]);
  const t = useT();
  return (
    <button type="button" onClick={finish} aria-label={t('crate.skip')} data-testid="crate-reel" className="block w-full text-left cursor-pointer">
      <div ref={frame} className="cut cut-inset relative overflow-hidden h-[140px]" style={{ WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent)', maskImage: 'linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent)' }}>
        <div ref={belt} className="absolute top-[20px] left-0 flex gap-[12px] will-change-transform">
          {strip.map((w, i) => <Tile key={i} weapon={w} />)}
        </div>
        <i className="absolute left-1/2 top-0 bottom-0 w-[3px] -ml-[1.5px] bg-accent-raise" style={{ boxShadow: '0 0 14px rgb(var(--ui-ember))' }} />
      </div>
      <span className="block text-center text-xs text-text-muted mt-2">{t('crate.skip')}</span>
    </button>
  );
}

function Reveal({ won }) {
  const t = useT();
  const { weapon, isNew, copies } = won;
  const fill = RARITY_FILL[weapon.rarity];
  const tier = CRATE_RARITIES.indexOf(weapon.rarity);
  const hasGiant = useGameStore((s) => s.equipment.weapon === giantOf(weapon.name) || s.inventory.blocks[giantOf(weapon.name)] > 0);
  const note = isNew ? t('crate.new') : hasGiant ? t('crate.temper') : copies === 2 ? t('crate.pair') : t('crate.spare', { n: copies, price: weapon.resale });
  return (
    <m.div initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      className="relative flex items-center gap-5 min-h-[164px] px-2" data-testid="crate-won" data-weapon={weapon.name} data-rarity={weapon.rarity}>
      {/* The light behind it: wider and brighter with every step of rarity. */}
      <i className="absolute left-[74px] top-1/2 pointer-events-none" style={{
        width: 190 + tier * 90, height: 190 + tier * 90, transform: 'translate(-50%, -50%)', opacity: 0.3 + tier * 0.15,
        background: `radial-gradient(circle, ${fill.ring}, transparent 66%)`,
      }} />
      <Slot rarity={weapon.rarity} className="relative w-[132px] h-[132px] flex-none"><Icon name={getItemIcon(weapon.name)} size={86} /></Slot>
      <div className="relative min-w-0">
        <RarityMark rarity={weapon.rarity} />
        <h3 className="font-display text-xxl leading-tight" style={{ color: fill.icon }}>{weapon.name}</h3>
        <WeaponLines name={weapon.name} className="text-sm mt-1" />
        <p className="text-sm font-bold text-accent mt-2" data-testid="crate-note">{note}</p>
      </div>
    </m.div>
  );
}

function Odds({ crates }) {
  const t = useT();
  const until = cratesUntil(crates);
  return (
    <Panel variant="inset" className="p-3" data-testid="crate-odds">
      <h3 className="font-display text-sm font-bold text-text-muted mb-2">{t('crate.odds')}</h3>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {CRATE_RARITIES.map((r) => (
          <span key={r} className="inline-flex items-baseline gap-2"><RarityMark rarity={r} /><b className="tabular-nums">{ODDS[r]}%</b></span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-5 text-xs text-text-muted mt-2">
        {['rare', 'legendary', 'mythic'].map((k) => (
          <span key={k} data-testid={`crate-until-${k}`}>{t('crate.until', { rarity: t(`rarity.${k}`).toLowerCase(), n: until[k] })}</span>
        ))}
      </div>
    </Panel>
  );
}

export const CratePanel = React.memo(({ onClose }) => {
  const t = useT();
  const s = useGameStore(useShallow((st) => ({
    have: Math.floor(st.inventory.blocks[CRATE] || 0), coins: st.coins, crates: st.crates,
    buyCrate: st.buyCrate, openCrate: st.openCrate, equipItem: st.equipItem, weapon: st.equipment.weapon,
  })));
  const [won, setWon] = useState(null); // what the last crate held
  const [turning, setTurning] = useState(false);
  const [quick, setQuick] = useState(false);

  const open = () => {
    if (turning) return;
    if (s.have < 1 && !s.buyCrate()) return;
    setQuick(s.crates.opened >= SLOW_CRATES);
    const r = s.openCrate();
    if (!r) return;
    sound('anvilHit', 0.5);
    setWon(r);
    setTurning(true);
  };
  const landed = useCallback(() => {
    setTurning(false);
    const tier = won ? CRATE_RARITIES.indexOf(won.weapon.rarity) : 0;
    sound(tier >= 3 ? 'victory' : tier === 2 ? 'fanfare' : 'pickup', tier >= 3 ? 0.9 : 0.7);
  }, [won]);
  const price = s.crates.gift ? 0 : CRATE_PRICE;
  const short = Math.max(0, price - s.coins);
  const held = won && s.weapon === won.weapon.name;

  return (
    <Modal className="fixed inset-0 z-modal flex items-center justify-center bg-ink/75 p-3" label={t('crate.title')} onClose={onClose} testId="crate-panel">
      <m.div initial={{ opacity: 0, scale: 0.94, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.94, y: 16 }} onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl">
        <Panel variant="raise" className="relative overflow-hidden max-h-[94vh] overflow-y-auto scroll">
          <div className="flex items-center justify-between px-5 py-3">
            <h2 className="font-display text-xl text-text">{t('crate.title')}</h2>
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 text-base font-bold tabular-nums" data-testid="crate-coins"><Icon name="coins" size={18} className="text-warn" />{Math.floor(s.coins)}</span>
              <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9"><Icon name="close" size={18} /></Button>
            </div>
          </div>
          <div className="px-5 pb-5 space-y-4">
            {turning ? <Reel key={s.crates.opened} winner={won.weapon} quick={quick} onDone={landed} />
              : won ? <Reveal won={won} />
              : (
                <div className="flex items-center gap-5 min-h-[164px] px-2">
                  <Slot rarity="legendary" className="w-[132px] h-[132px] flex-none"><Icon name="chest-closed" size={86} /></Slot>
                  <p className="text-base text-text">{t('crate.bramMore')}</p>
                </div>
              )}
            <div className="flex flex-wrap items-center gap-3">
              <Button size="lg" disabled={turning || (s.have < 1 && short > 0)} onClick={open} data-testid="crate-open">
                {s.have > 0 ? t(won ? 'crate.again' : 'crate.open') : price ? t('crate.buy', { price }) : t('crate.gift')}
              </Button>
              {won && !turning && !held && weaponByName(won.weapon.name) && (
                <Button variant="secondary" size="lg" onClick={() => { s.equipItem('weapon', won.weapon.name); sound('grab', 0.8); }} data-testid="crate-equip">{t('crate.equip')}</Button>
              )}
              {s.have > 0 && <span className="text-sm text-text-muted" data-testid="crate-have">{t('crate.have', { n: s.have })}</span>}
              {short > 0 && s.have < 1 && <span className="text-sm text-danger basis-full" data-testid="crate-short">{t('crate.short', { n: short })}</span>}
            </div>
            <Odds crates={s.crates} />
          </div>
        </Panel>
      </m.div>
    </Modal>
  );
});
