// The vitals: health, mana and the fire carried (the ember meter, game/ember.js), which wakes the Heart when it is full. A number stands
// beside a bar only when it says something: the bar is not full, or it has just moved.
import React, { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { settled } from '../../game/road.ts';
import { entityName } from '../../game/creatureName.ts';
import { EVENTS, on } from '../../game/eventBus.ts';
import { whoStruck } from '../../game/whoStruck.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { choicesNow } from '../../powers/book.ts';
import { dryFor } from '../../powers/build.ts';
import { SPELL as SPELL_OF } from '../../powers/elements.ts';
import { ELEMENTS, ELEMENT_LOOK } from '../powers/roster.ts';
import { openOnly } from '../panelGroups.ts';
import { onTap } from '../../input/touchTap.ts';
import { useT } from '../../i18n/i18n.ts';
import { EMBER_MAX } from '../../game/ember.ts';
import { weaponMoves } from '../../game/weapons.ts';
import { keyName, padForKey, usePad, type PadButton } from '../../input/pad.ts';
import { Icon, Key } from '../primitives/index.ts';
import { Flame } from '../title/Flame.tsx';
import { Flasks } from './Flasks.tsx';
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

/** The fire: cold stone when there is none to spend, and flame as high as the meter is full. While the Heart it woke is awake it burns down
 *  with the time that is left. */
function EmberFire() {
  const ember = useGameStore((s) => s.ember), left = useGameStore((s) => s.heartLeft);
  const t = useT();
  const full = (ember || 0) >= EMBER_MAX, frac = left ?? Math.max(0, Math.min(1, (ember || 0) / EMBER_MAX));
  return (
    <div className="fire" data-testid="ember-bar" data-full={full} role="meter" aria-label={t(left === null ? 'hud.ember' : 'hud.heartLeft')} aria-valuenow={Math.round(left === null ? ember || 0 : left * 100)} aria-valuemin={0} aria-valuemax={EMBER_MAX}>
      <svg viewBox="0 0 40 60" className="fire-cold" aria-hidden>
        <path fill="rgb(var(--ui-ink) / 0.5)" stroke="rgb(var(--ui-text) / 0.8)" strokeWidth="1.8" strokeLinejoin="round" d="M20 0 L25 13 L32 9 L33 24 L39 32 L36 48 L28 60 H12 L4 49 L1 33 L8 22 L9 10 L15 16Z" />
        <path fill="rgb(var(--ui-accent-deep))" d="M20 41 L25 49 L23 56 H17 L15 49Z" />
      </svg>
      {/* the clip leaves room above a full fire for its tongues to move in */}
      <div className="fire-lit" style={{ clipPath: `inset(${frac >= 1 ? -20 : (1 - frac) * 100}% -20% 0 -20%)` }}><Flame /></div>
    </div>
  );
}

/** What a controller does with two buttons has them beside it, where a key has its corner. */
const Beside = ({ k, children }: { k: string | false; children: React.ReactNode }) => (k ? <span className="pad-press">{children}<Key>{k}</Key></span> : children);

/** The elements on a keyboard: each with its key, the one in hand bright, dark while the mana is short for it. A choice of three that waits stands
 *  beside them with the key that opens it, and the full fire's key beside the fire. A controller's take two buttons each: the trigger stands
 *  before the four, and each wears the button it takes with it. */
export const Elements = React.memo(function Elements({ keys }: { keys: boolean }) {
  const { open, owed, heart } = useGameStore(useShallow((s) => ({ open: s.runeBook.open, owed: choicesNow(s.runeBook, s.level), heart: s.runeBook.heart })));
  const calm = useGameStore(settled); // a new player's runes keep till the first night is over
  const inHand = useGameStore((s) => s.activeSpell);
  const short = useGameStore((s) => dryFor(s).join());
  const full = useGameStore((s) => (s.ember || 0) >= EMBER_MAX && !s.beastFormActive);
  const t = useT();
  const pad = usePad() !== null && keys;
  return (
    <>
      {pad && open.length > 0 && <Key pad="l2" className="self-center" />}
      {keys && ELEMENTS.map((e, i) => open.includes(e) && (
        <span key={e} className="power element-key" data-testid={`element-${e}`} data-inhand={SPELL_OF[e] === inHand} data-lit={!short.split(',').includes(e)} style={{ '--tone': ELEMENT_LOOK[e].tone } as React.CSSProperties}>
          <Icon name={ELEMENT_LOOK[e].icon} size={22} />{pad ? <Key pad={padForKey(`${i + 1}`)?.at(-1) as PadButton} className="power-key" /> : <b className="power-key halo">{keyName(`${i + 1}`)}</b>}
        </span>
      ))}
      {full && heart && keys && <Beside k={pad && 'R'}><span className="power" data-lit data-testid="awaken-key"><Icon name="ember" size={22} />{!pad && <b className="power-key halo">{keyName('R')}</b>}</span></Beside>}
      {calm && owed > 0 && (
        <Beside k={pad && 'K'}>
          <button type="button" data-hud-interactive data-testid="rune-waiting" className="power rune-waiting" title={t('hud.runeWaiting')} aria-label={t('hud.runeWaiting')} {...onTap(() => openOnly('showPowers'))}>
            <Icon name="magic" size={22} />{keys && !pad && <b className="power-key halo">{keyName('K')}</b>}{owed > 1 && <i className="num">{owed}</i>}
          </button>
        </Beside>
      )}
    </>
  );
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

/** A blow that takes so much of the whole health says whose it was, for so long. A player who read everything lost a third of his at a time and never saw to whom (playtest, 31 Dec 2026). */
const HEAVY = 0.14, SAID_MS = 2000;
function HurtBy() {
  const t = useT(), [by, setBy] = useState<{ who: string; at: number } | null>(null);
  useEffect(() => {
    let was = useGameStore.getState().playerHealth, lost = 0, id: ReturnType<typeof setTimeout> | undefined;
    const offs = [
      useGameStore.subscribe((s) => { if (s.playerHealth !== was) { lost = was - s.playerHealth; was = s.playerHealth; } }),
      on(EVENTS.playerHurt, (key) => {
        const it = lost >= useGameStore.getState().maxHealth * HEAVY ? whoStruck(key) : null;
        if (!it) return;
        setBy({ who: 'type' in it ? entityName(t, it) : t('boss.dragon'), at: performance.now() });
        clearTimeout(id);
        id = setTimeout(() => setBy(null), SAID_MS);
      }),
    ];
    return () => { clearTimeout(id); for (const off of offs) off(); };
  }, [t]);
  return by && <div key={by.at} className="hurt-by halo" data-testid="hurt-by">{t('hud.hurtBy', { who: by.who })}</div>;
}

export const Vitals = () => {
  const { mana, maxMana, playerHealth, maxHealth } = useGameStore(useShallow((s) => ({ mana: s.mana, maxMana: s.maxMana, playerHealth: s.playerHealth, maxHealth: s.maxHealth })));
  const t = useT();
  const mode = useHudMode(), keys = mode === 'keys';
  return (
    <div data-testid="stat-stack" className="vitals">
      <HurtBy />
      <EmberFire />
      <div className="vitals-bars">
        <div data-testid="powers" className="powers empty:hidden"><FrostCharge /><Elements keys={keys} /><EarnedPowers /></div>
        {keys ? null : <Vital kind="mana" label={t('hud.mana')} value={mana} max={maxMana} />}
        <div className="vital-row"><Vital kind="health" label={t('hud.health')} value={playerHealth} max={maxHealth} />{keys || mode === 'tall' ? <Flasks keys={keys} /> : null}</div>{/* a phone has no room: its own button says how many */}
        {keys ? <Vital kind="mana" label={t('hud.mana')} value={mana} max={maxMana} /> : null}
      </div>
    </div>
  );
};
