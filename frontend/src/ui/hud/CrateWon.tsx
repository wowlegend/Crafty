// CrateWon.tsx: what the crates that were just broken open held (night/crateBreak.ts): the best of them as itself, with the wonder in it and one press to take it in
// hand; the others beside it, small. It comes once each has been seen to rise, and stays while more are being broken.
import { useEffect, useState } from 'react';
import { EVENTS, on } from '../../game/eventBus.ts';
import type { CrateHeld } from '../../game/crates.ts';
import { CRATE_RARITIES, TEMPER_MAX, giantOf } from '../../game/weapons.ts';
import { playerPoint } from '../../game/playerPoint.ts';
import { useT } from '../../i18n/i18n.ts';
import { keyOf } from '../../input/bindings.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { getInput } from '../../input/inputState.ts';
import { onTap } from '../../input/touchTap.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { inTrouble } from '../../store/words.ts';
import { useFriendNews } from '../friendNews.ts';
import { useWonGear } from '../wonGear.ts';
import '../crates/armsStrings.ts';
import { WonderCard } from '../crates/WonderCard.tsx';
import { Plus } from '../crates/weaponText.tsx';
import { useCratesWon } from '../../store/crateWon.ts';
import { useHudMode } from '../hudLayout.ts';
import { itemName } from '../menu/names.ts';
import { ItemIcon } from '../panels/itemUi.tsx';
import { Icon, Key, RarityPips } from '../primitives/index.ts';

/** So long it is up, seconds: on a phone it lies over the middle of the picture. */
const SHOWN_S = 11, SHOWN_TOUCH_S = 6.5, LOOK_MS = 200, MOST = 10;
/** The one to be shown large: the rarest, then one that is new, then one whose wonder is. */
const worth = (h: CrateHeld) => CRATE_RARITIES.indexOf(h.weapon.rarity) * 10 + (h.isNew ? 4 : 0) + (h.wonder?.isNew ? 2 : 0);
let left = 0;
/** Not in a fight, and not over another card of the same place: a prize's or a new friend's that is up goes on, and then it comes. A wonder's stands back for it (crateWon.ts). */
const waits = () => inTrouble() || !!useWonGear.getState().up || !!useFriendNews.getState().up;
/** Somebody who has something to say waits for it (store/words.ts), and not for long. */
const SPOKEN_S = 5;

/** Mounted for as long as the game is, pages and all: draws nothing. */
export function CrateKeeper() {
  useEffect(() => {
    const off = on(EVENTS.crateBroke, (held) => { left = isTouchDevice() ? SHOWN_TOUCH_S : SHOWN_S; useCratesWon.setState((w) => ({ all: [...w.all, held].slice(-MOST) })); });
    const load = useGameStore.subscribe((s, was) => { if (s.worldLoadedAt !== was.worldLoadedAt) useCratesWon.setState({ all: [] }); });
    return () => { off(); load(); };
  }, []);
  return null;
}
const best = () => { const { all } = useCratesWon.getState(); return all.length ? all.reduce((a, b) => (worth(b) > worth(a) ? b : a)) : null; };
/** The best of them is taken in hand: the key's, and a finger's. */
function takesUp(): boolean {
  const it = best(), s = useGameStore.getState();
  if (!it || !((s.inventory.blocks[it.weapon.name] ?? 0) > 0)) return false;
  s.equipItem('weapon', it.weapon.name);
  const { x, y, z } = playerPoint(s.playerPosition);
  s.playSpatialSound?.('clang', [x, y, z], 1.5, 4);
  useCratesWon.setState({ all: [] });
  return true;
}

export function CrateWon() {
  const t = useT(), keys = useHudMode() === 'keys', { all } = useCratesWon(), [hidden, setHidden] = useState(waits);
  const giants = useGameStore((s) => s.inventory.blocks), worn = useGameStore((s) => s.equipment.weapon), tempers = useGameStore((s) => s.weaponTemper);
  useEffect(() => {
    const id = setInterval(() => {
      const wait = waits();
      setHidden(wait);
      const { spineCard, missionCard } = useGameStore.getState();
      if (spineCard || missionCard) left = Math.min(left, SPOKEN_S);
      if (!wait && useCratesWon.getState().all.length && (left -= LOOK_MS / 1000) <= 0) useCratesWon.setState({ all: [] });
    }, LOOK_MS);
    const key = (e: KeyboardEvent) => { if (keyOf(e) === 'KeyU' && !e.repeat && !waits() && isInputLive(useGameStore.getState(), getInput().active)) takesUp(); };
    window.addEventListener('keydown', key);
    return () => { clearInterval(id); window.removeEventListener('keydown', key); };
  }, []);
  const it = all.length ? all.reduce((a, b) => (worth(b) > worth(a) ? b : a)) : null;
  if (!it || hidden) return null;
  const { weapon, isNew, copies, wonder } = it, giant = giantOf(weapon.name), hasGiant = !!giant && (worn === giant || !!giants[giant]), others = all.filter((h) => h !== it);
  const note = isNew ? t('crate.new') : hasGiant && giant && (tempers[giant] ?? 0) < TEMPER_MAX ? t('crate.temper') : giant && !hasGiant ? t(copies === 2 ? 'crate.pair' : 'crate.more', { n: copies }) : t('crate.spare', { n: copies, price: weapon.resale });

  return (
    <div data-testid="crate-card" data-weapon={weapon.name} data-rarity={weapon.rarity} data-n={all.length} className={`prize crate-card text-rarity-${weapon.rarity}`}>
      <div className="prize-art"><i className="prize-beam" /><ItemIcon itemName={weapon.name} size={72} /></div>
      <div className="prize-told">
        <div className="prize-name">{itemName(t, weapon.name)} <Plus name={weapon.name} /></div>
        <div className="prize-kind"><RarityPips rarity={weapon.rarity} />{t(`rarity.${weapon.rarity}`)}</div>
        <small>{note}</small>
        {worn !== weapon.name && <button type="button" data-touch-btn data-testid="crate-take" className="prize-wear" {...onTap(() => { takesUp(); })}>{keys && <Key>U</Key>}{t('crate.equip')}</button>}
      </div>
      {wonder && <WonderCard id={wonder.id} tier={wonder.tier}>{(wonder.isNew || !wonder.inIt) && <span className="wonder-note" data-new={wonder.isNew || undefined}>{wonder.isNew && t('wonder.new')}{!wonder.inIt && ` ${t('wonder.full')}`}</span>}</WonderCard>}
      {others.length > 0 && <div className="crate-others" data-testid="crate-others">{others.map((h, i) => <span key={i} className={`text-rarity-${h.weapon.rarity}`} data-wonder={h.wonder?.isNew || undefined}><ItemIcon itemName={h.weapon.name} size={30} /></span>)}</div>}
      {!keys && <button type="button" data-touch-btn className="prize-shut" aria-label={t('prize.later')} {...onTap(() => useCratesWon.setState({ all: [] }))}><Icon name="close" size={18} /></button>}
    </div>
  );
}
