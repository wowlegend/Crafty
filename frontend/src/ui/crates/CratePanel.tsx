// CratePanel.tsx: the weapon crates. The weapon is won and in the bag before the reel turns (store openCrate), so a reel that is skipped or closed loses
// nothing, and every tile that flies past was rolled at the odds printed under it. The first few turn slowly, then a crate opens in about a second.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { settled } from '../../game/road.ts';
import { EVENTS, emit } from '../../game/eventBus.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { Button, RarityPips, Slot } from '../primitives/index.ts';
import { useT } from '../../i18n/i18n.ts';
import { RARITY_ORDER, RARITY_FILL } from '../../theme/tokens.ts';
import { getAudioBridge } from '../../audio/audioBridge.ts';
import { atTheEar } from '../../audio/atTheEar.ts';
import { ownPress } from '../../input/ownPress.ts';
import { CRATE, CRATE_PRICE, ODDS, GUARANTEE, cratesUntil, reelStrip, type Crates } from '../../game/crates.ts';
import { CRATE_RARITIES, TEMPER_MAX, giantOf, type Rarity, type Weapon } from '../../game/weapons.ts';
import { GameMethods } from '../../GameMethods.ts';
import { Counter } from '../menu/Counter.tsx';
import { itemName } from '../menu/names.ts';
import { ItemIcon } from '../panels/itemUi.tsx';
import { itemPicture } from '../panels/itemPictures.ts';
import { CrateFilm, LID_MS } from './CrateFilm.tsx';
import { Plus, WeaponLines } from './weaponText.tsx';
import { WonderCard } from './WonderCard.tsx';
import type { WonderWon } from '../../game/wonders.ts';

const STOP = 37;
const SLOW_MS = 4600;
const QUICK_MS = 1250;
const SLOW_CRATES = 3; // the first this many take their time
const WARM = '#FFC46B'; // the crate's own light, until it has something to show
const still = () => useGameStore.getState().reducedMotion;

/** A short wooden tick as a tile passes the needle. */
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
/** What a weapon sounds like as it is shown, by how rare it is. */
const cheer = ({ rarity }: Weapon) => { const tier = CRATE_RARITIES.indexOf(rarity); atTheEar(tier >= 3 ? 'victory' : tier === 2 ? 'fanfare' : 'pickup'); };
/** The slowing of a wheel that nearly stops, then does. */
const slowing = (u: number) => 1 - (1 - u) ** 4.2;

/** What an opened crate held, and how many of it the player has now. */
interface Won { weapon: Weapon; isNew: boolean; copies: number; wonder: WonderWon | null }
interface Turning { quick: boolean; onDone: () => void }

const Tile = ({ weapon }: { weapon: Weapon }) => (
  <Slot rarity={weapon.rarity} className="crate-tile"><ItemIcon itemName={weapon.name} size={72} /><RarityPips rarity={weapon.rarity} /></Slot>
);

/** The crate rattles and throws its lid up before the reel turns. The button that opened it rests meanwhile and has let the focus go: this takes
 *  it, and the reel after it, so that the same key or button pressed again skips on. */
function LidUp({ quick, onDone }: Turning) {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (still()) { onDone(); return undefined; }
    const rattle = quick ? 90 : 420;
    const up = setTimeout(() => { setOpen(true); atTheEar('crate'); }, rattle);
    const done = setTimeout(onDone, rattle + LID_MS + (quick ? 40 : 320));
    return () => { clearTimeout(up); clearTimeout(done); };
  }, [quick, onDone]);
  return (
    <button type="button" autoFocus onClick={onDone} aria-label={t('crate.skip')} data-testid="crate-lid" className={`crate-box ${open ? 'crate-box-open' : 'crate-box-rattle'}`}>
      <i className="crate-glow" /><CrateFilm open={open} light={WARM} />
    </button>
  );
}

function Reel({ winner, quick, onDone }: Turning & { winner: Weapon }) {
  const t = useT();
  const strip = useMemo(() => reelStrip(winner, Math.random, 44, STOP), [winner]);
  const belt = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  const finish = useCallback(() => { if (!done.current) { done.current = true; onDone(); } }, [onDone]);
  useEffect(() => {
    if (still()) { finish(); return undefined; }
    const ms = quick ? QUICK_MS : SLOW_MS;
    if (!belt.current) return undefined;
    const [a, b] = [...belt.current.children] as HTMLElement[];
    const pitch = b.offsetLeft - a.offsetLeft || 112;
    // It rests somewhere on the winner, never dead centre: the last tile creeping past is the suspense. The belt's own
    // padding puts tile 0 under the needle.
    const rest = STOP * pitch + (Math.random() - 0.5) * 0.7 * a.offsetWidth;
    const from = Math.max(0, rest - (quick ? 14 : 34) * pitch);
    const start = performance.now();
    let last = -1;
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = () => {
      const u = Math.min(1, (performance.now() - start) / ms);
      const x = from + (rest - from) * slowing(u);
      if (belt.current) belt.current.style.transform = `translateX(${-x}px)`;
      const at = Math.floor(x / pitch + 0.5);
      if (at !== last) { if (last >= 0) tick(0.8 + 0.5 * u); last = at; }
      if (u < 1) raf = requestAnimationFrame(step);
      else timer = setTimeout(finish, quick ? 160 : 520);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [quick, finish]);
  return (
    <button type="button" autoFocus onClick={finish} aria-label={t('crate.skip')} data-testid="crate-reel" className="crate-window">
      <span ref={belt} className="crate-reel">{strip.map((w, i) => <Tile key={i} weapon={w} />)}</span>
      <span className="crate-needle" />
    </button>
  );
}

const noise = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };

/** The weapon, and a burst of cubes that grows with how rare it is. */
function Reveal({ won }: { won: Won }) {
  const t = useT();
  const { weapon, isNew, copies, wonder } = won;
  const step = RARITY_ORDER.indexOf(weapon.rarity);
  const giant = giantOf(weapon.name);
  const hasGiant = useGameStore((s) => giant !== null && (s.equipment.weapon === giant || !!s.inventory.blocks[giant]));
  const tempered = useGameStore((s) => giant !== null && (s.weaponTemper?.[giant] ?? 0) >= TEMPER_MAX);
  const note = isNew ? t('crate.new') : hasGiant && !tempered ? t('crate.temper') : giant && !hasGiant ? t(copies === 2 ? 'crate.pair' : 'crate.more', { n: copies }) : t('crate.spare', { n: copies, price: weapon.resale });
  return (
    <div className={`crate-reveal text-rarity-${weapon.rarity}`} data-testid="crate-won" data-weapon={weapon.name} data-rarity={weapon.rarity} style={{ '--step': step }}>
      <div className="crate-light" aria-hidden />
      <div className="crate-burst" aria-hidden>
        {Array.from({ length: 10 + step * 12 }, (_, i) => {
          const a = noise(i, 1) * Math.PI * 2;
          const d = (90 + noise(i, 2) * 150) * (1 + step * 0.16);
          return <i key={i} style={{ '--x': `${Math.round(Math.cos(a) * d)}px`, '--y': `${Math.round(Math.sin(a) * d)}px`, '--s': `${5 + Math.round(noise(i, 4) * (4 + step * 2))}px`, '--l': `${0.7 + noise(i, 5) * 0.9}s` }} />;
        })}
      </div>
      <div className="crate-prize">
        <CrateFilm open light={RARITY_FILL[weapon.rarity].ring} className="crate-under" />
        <img src={itemPicture(weapon.name) ?? undefined} alt="" draggable={false} />
      </div>
      <div className="crate-told">
        <div className="crate-rarity"><RarityPips rarity={weapon.rarity} />{t(`rarity.${weapon.rarity}`)}</div>
        <h3>{itemName(t, weapon.name)} <Plus name={weapon.name} /></h3>
        <WeaponLines name={weapon.name} className="crate-lines" />
        <p className="crate-note" data-testid="crate-note">{note}</p>
        {wonder && <WonderCard id={wonder.id} tier={wonder.tier}>
          <span className="wonder-note" data-new={wonder.isNew || undefined}>{wonder.isNew ? t('wonder.new') : t('wonder.grew')}{!wonder.inIt && ` ${t('wonder.full')}`}</span>
        </WonderCard>}
      </div>
    </div>
  );
}

/** The chances, and how near each promise is: a bar that fills with every crate that held nothing so good. */
function Odds({ crates, lit }: { crates: Crates; lit: Rarity | null }) {
  const t = useT();
  const until = cratesUntil(crates);
  return (
    <div className="crate-foot" data-testid="crate-odds">
      <ul className="crate-odds" aria-label={t('crate.odds')}>
        {CRATE_RARITIES.map((r) => (
          <li key={r} className={`text-rarity-${r}`} data-lit={lit === r ? 'true' : undefined}><RarityPips rarity={r} /><b>{t(`rarity.${r}`)}</b><span>{ODDS[r]}%</span></li>
        ))}
      </ul>
      <ul className="crate-until">
        {(['legendary', 'mythic'] as const).map((k) => (
          <li key={k} className={`text-rarity-${k}`} data-testid={`crate-until-${k}`}>
            <span>{t('crate.until', { rarity: t(`rarity.${k}`).toLowerCase(), n: until[k] })}</span>
            <i><b style={{ transform: `scaleX(${1 - (until[k] - 1) / GUARANTEE[k]})` }} /></i>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const CratePanel = React.memo(({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const s = useGameStore(useShallow((st) => ({
    have: Math.floor(st.inventory.blocks[CRATE] || 0), coins: st.coins, crates: st.crates, sure: st.sureCrates[0]?.least,
    buyCrate: st.buyCrate, openCrate: st.openCrate, equipItem: st.equipItem, weapon: st.equipment.weapon,
  })));
  const [won, setWon] = useState<Won | null>(null); // what the last crate held
  const [turning, setTurning] = useState(false);
  const [lid, setLid] = useState(false); // the crate is opening, the reel not turning yet
  const [quick, setQuick] = useState(false);

  // The weapon is theirs from the press on, so whoever leaves while the reel turns is told what it was going to stop at.
  const untold = useRef<Won | null>(null);
  useEffect(() => () => {
    if (!untold.current) return;
    const { weapon: w, wonder } = untold.current;
    if (wonder) emit(EVENTS.wonderWon, { ...wonder, weapon: w.name, from: 'crate' });
    cheer(w);
    useGameStore.getState().addNotification?.('crate.left', 'reward', { vars: { item: w.name }, each: true });
  }, []);

  const open = () => {
    if (turning) return;
    if (s.have < 1 && !s.buyCrate()) return;
    setQuick(s.crates.opened >= SLOW_CRATES);
    const r = s.openCrate();
    if (!r) return;
    untold.current = r;
    setWon(r);
    setLid(true);
    setTurning(true);
  };
  /** Down before the player, to be broken open: the bag's, or one bought for it. */
  const [noRoom, setNoRoom] = useState(false);
  const lay = () => {
    if (s.have < 1 && !s.buyCrate()) return;
    if (GameMethods.layCrates?.()) onClose(); else setNoRoom(true); // said here: a line beside the game is not seen behind a page, and the button seemed dead
  };
  const lidUp = useCallback(() => setLid(false), []);
  const landed = useCallback(() => {
    untold.current = null;
    setTurning(false);
    if (won) cheer(won.weapon);
  }, [won]);
  const price = s.crates.gift ? 0 : CRATE_PRICE, next = s.crates.owed?.[0] ?? s.sure;
  const short = Math.max(0, price - s.coins);
  const held = won && s.weapon === won.weapon.name;
  const shown = turning ? null : won;
  // A new player's first, which opened by itself: what it is and what it held, and no shop around it. Bram's page is one on any day.
  const [first] = useState(() => { const st = useGameStore.getState(); return !settled(st) && st.crates.opened === 0 && (st.inventory.blocks[CRATE] || 0) > 0; });

  return (
    <Counter label={t('crate.title')} testId="crate-panel" icon="chest-closed" title={t('crate.title')} who={next ? t('crate.owed', { rarity: t(`rarity.${next}`) }) : t('crate.bramMore')} coins={Math.floor(s.coins)} coinsTestId="crate-coins" onClose={onClose} className="crate">
      <div className="crate-stage">
        {lid ? <LidUp key={s.crates.opened} quick={quick} onDone={lidUp} />
          : turning && won ? <Reel key={s.crates.opened} winner={won.weapon} quick={quick} onDone={landed} />
          : won ? <Reveal key={s.crates.opened} won={won} />
          : <div className="crate-box"><i className="crate-glow" /><CrateFilm open={false} light={WARM} /></div>}
      </div>
      {!first && <Odds crates={s.crates} lit={shown ? shown.weapon.rarity : null} />}
      <div className="crate-do">
        {(!first || s.have > 0) && <Button size="lg" variant={(shown && !held) || !first ? 'secondary' : 'primary'} disabled={turning || (s.have < 1 && short > 0)} onClick={open} data-testid="crate-open" {...ownPress(`crate ${s.crates.opened}`)}>
          {s.have > 0 ? t(won ? 'crate.again' : 'crate.open') : price ? t('crate.buy', { price }) : t('crate.gift')}
        </Button>}
        {shown && !held && <Button size="lg" autoFocus onClick={() => { s.equipItem('weapon', shown.weapon.name); atTheEar('grab'); if (first) onClose(); }} data-testid="crate-equip">{t('crate.equip')}</Button>}
        {!first && !turning && <Button size="lg" variant={shown ? 'secondary' : 'primary'} disabled={s.have < 1 && short > 0} onClick={lay} data-testid="crate-lay">{s.have > 0 ? t(s.have > 1 ? 'crate.lay.all' : 'crate.lay') : price ? t('crate.lay.buy', { price }) : t('crate.lay.gift')}</Button>}
        {s.have > 0 && <span className="crate-have" data-testid="crate-have">{t('crate.have', { n: s.have })}</span>}
        {noRoom && !turning && <p className="text-danger" role="status">{t('crate.noRoom')}</p>}
        {!first && short > 0 && s.have < 1 && !turning && <p className="text-danger" data-testid="crate-short">{t('crate.short', { n: short })}</p>}
      </div>
    </Counter>
  );
});
