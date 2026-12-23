// The vitals: health, mana and the fire carried (the ember meter, game/ember.js) with the verbs it pays for. A number stands
// beside a bar only when it says something: the bar is not full, or it has just moved.
import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { EMBER_MAX, emberMarks } from '../../game/ember.ts';
import { KEY_MAP, type AspectVerb } from '../../game/keyMap.ts';
import { weaponMoves } from '../../game/weapons.ts';
import { cooldownFraction } from '../../input/aspectWheel.js';
import { Icon } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { Flame } from '../title/Flame.tsx';
import { subscribeHudTick } from '../hudTicker.ts';
import { useHudMode } from '../hudLayout.ts';

const NUMBER_MS = 2600;
const LOW = 0.3;

function Vital({ kind, label, value, max }: { kind: 'health' | 'mana'; label: string; value: number; max: number }) {
  const frac = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const shown = Math.round(Math.max(0, Math.min(value, max)));
  const [moved, setMoved] = useState(false);
  const was = useRef(shown);
  useEffect(() => {
    if (was.current === shown) return undefined;
    was.current = shown;
    setMoved(true);
    const id = setTimeout(() => setMoved(false), NUMBER_MS);
    return () => clearTimeout(id);
  }, [shown]);
  const says = frac < 1 || moved;
  return (
    <div className={`vital vital-${kind} ${kind === 'health' && frac <= LOW ? 'vital-low' : ''}`} data-testid={`stat-${kind}`}
      role="meter" aria-label={label} aria-valuenow={shown} aria-valuemin={0} aria-valuemax={max}>
      <div className="vital-track">
        <div className="vital-lost" style={{ transform: `scaleX(${frac})` }} />
        <div className="vital-fill" data-fill style={{ transform: `scaleX(${frac})` }} />
      </div>
      <span className="vital-num num halo" style={{ opacity: says ? 1 : 0 }}>{shown}</span>
    </div>
  );
}

/** The fire: cold stone when there is none to spend, and flame as high as the meter is full. */
function EmberFire() {
  const ember = useGameStore((s) => s.ember);
  const t = useT();
  const frac = Math.max(0, Math.min(1, (ember || 0) / EMBER_MAX));
  return (
    <div className="fire" data-testid="ember-bar" data-full={frac >= 1} role="meter" aria-label={t('hud.ember')} aria-valuenow={Math.round(ember || 0)} aria-valuemin={0} aria-valuemax={EMBER_MAX}>
      <svg viewBox="0 0 40 60" className="fire-cold" aria-hidden>
        <path fill="rgb(var(--ui-ink) / 0.5)" stroke="rgb(var(--ui-text) / 0.8)" strokeWidth="1.8" strokeLinejoin="round" d="M20 0 L25 13 L32 9 L33 24 L39 32 L36 48 L28 60 H12 L4 49 L1 33 L8 22 L9 10 L15 16Z" />
        <path fill="rgb(var(--ui-accent-deep))" d="M20 41 L25 49 L23 56 H17 L15 49Z" />
      </svg>
      {/* the clip leaves room above a full fire for its tongues to move in */}
      <div className="fire-lit" style={{ clipPath: `inset(${frac >= 1 ? -20 : (1 - frac) * 100}% -20% 0 -20%)` }}><Flame /></div>
    </div>
  );
}

const VERB_ICON: Readonly<Record<AspectVerb, IconName>> = { grab: 'grab', snare: 'tether', imbue: 'imbue', roar: 'paw' };

/** The unlocked verbs on a keyboard: each lit once the fire pays for it, its key at its foot, its cooldown swept off by the
 *  HUD ticker. A thumb screen's Aspect ring says the same on the buttons themselves (ui/TouchControlsSurface.jsx). */
export const EmberVerbs = React.memo(function EmberVerbs() {
  const ember = useGameStore((s) => s.ember);
  const talents = useGameStore((s) => s.unlockedTalents);
  const t = useT();
  const sweeps = useRef<Partial<Record<AspectVerb, HTMLSpanElement | null>>>({});
  useEffect(() => subscribeHudTick(() => {
    const cds = useGameStore.getState().abilityCooldowns || {};
    for (const [verb, el] of Object.entries(sweeps.current) as [AspectVerb, HTMLSpanElement | null][]) {
      if (!el) continue;
      const frac = cooldownFraction(cds[verb]);
      const v = frac === null ? '' : frac.toFixed(2);
      if (el.dataset.sweep === v) continue;
      el.dataset.sweep = v;
      el.style.opacity = v ? '1' : '0';
      if (v) el.style.setProperty('--sweep', v);
    }
  }), []);
  // The fuse rides the snare's key and price, so it has no round of its own.
  return emberMarks(talents).map(({ verb, cost }) => {
    const row = KEY_MAP.find((r) => r.verb === verb);
    if (verb === 'fuse' || !row) return null;
    return (
      <span key={verb} className="power" data-testid="ember-verb" data-verb={verb} data-cost={cost} data-lit={ember >= cost} title={t(row.labelKey)}>
        <Icon name={VERB_ICON[verb]} size={22} />
        <span className="power-sweep" ref={(el) => { sweeps.current[verb] = el; }} />
        <b className="power-key halo">{row.key}</b>
      </span>
    );
  });
});

/** Everfrost's gathered cold while it is held (arms/strike.js): a crystal that fills from its foot as the player fights, and
 *  shines once a held blow would freeze everything. */
export const FrostCharge = React.memo(function FrostCharge() {
  const charge = useGameStore((s) => (weaponMoves(s.equipment?.weapon).art === 'freeze' && !s.beastFormActive ? s.frostCharge || 0 : null));
  const t = useT();
  if (charge === null) return null;
  return (
    <span className="power frost" data-testid="frost-charge" data-full={charge >= 1} role="meter" aria-label={t('hud.frost')} aria-valuenow={Math.round(charge * 100)} aria-valuemin={0} aria-valuemax={100}>
      <Icon name="ice" size={26} /><i style={{ clipPath: `inset(${(1 - Math.min(1, charge)) * 100}% 0 0 0)` }}><Icon name="ice" size={26} /></i>
    </span>
  );
});

/** The powers a quest has given (the store's `powers`, [{ id, icon, label }]), empty until one is earned. */
export const EarnedPowers = React.memo(function EarnedPowers() {
  const powers = useGameStore((s) => s.powers);
  if (!powers?.length) return null;
  return powers.map((p) => (
    <span key={p.id} className="power" data-earned data-testid="earned-power" data-power={p.id} role="img" aria-label={p.label} title={p.label}><Icon name={p.icon} size={22} /></span>
  ));
});

export const Vitals = ({ gameSystems }: { gameSystems: Record<'playerHealth' | 'maxHealth' | 'mana' | 'maxMana', number> }) => {
  const t = useT();
  const keys = useHudMode() === 'keys';
  return (
    <div data-testid="stat-stack" className="vitals">
      <EmberFire />
      <div className="vitals-bars">
        <div data-testid="powers" className="powers empty:hidden"><FrostCharge />{keys && <EmberVerbs />}<EarnedPowers /></div>
        {keys ? null : <Vital kind="mana" label={t('hud.mana')} value={gameSystems.mana} max={gameSystems.maxMana} />}
        <Vital kind="health" label={t('hud.health')} value={gameSystems.playerHealth} max={gameSystems.maxHealth} />
        {keys ? <Vital kind="mana" label={t('hud.mana')} value={gameSystems.mana} max={gameSystems.maxMana} /> : null}
      </div>
    </div>
  );
};
