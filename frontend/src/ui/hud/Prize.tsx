// Prize.tsx: what the player has just won comes up as itself: its picture in its own light, its name, what it changes, and one press to put it on.
// The crown of the dragon once went into the bag without a word (playtest, 24 Dec 2026). It listens to the bag, so whatever pays, a chest, a boss or
// a quest, is told of; what is bought, forged or drawn from a crate comes with a page up, which shows it itself.
import { useEffect, useRef, useState } from 'react';
import type { BagKey, ItemName } from '../../data/items.ts';
import { opening } from '../../game/crateNews.ts';
import { getItemSlot } from '../../game/equipment.ts';
import { playerPoint } from '../../game/playerPoint.ts';
import { prizeOf, type Prize } from '../../game/prize.ts';
import { relicTier } from '../../game/relics.ts';
import { useT, type Line } from '../../i18n/i18n.ts';
import { keyOf } from '../../input/bindings.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { getInput } from '../../input/inputState.ts';
import { onTap } from '../../input/touchTap.ts';
import type { GameState } from '../../store/gameState.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useHudMode } from '../hudLayout.ts';
import { itemName } from '../menu/names.ts';
import { SuitLines } from '../menu/SuitLines.tsx';
import { isAnyPanelOpen } from '../panelState.ts';
import { ItemIcon } from '../panels/itemUi.tsx';
import { Icon, Key, RarityPips } from '../primitives/index.ts';
import { relicEffectText } from '../relicText.ts';
import { inTrouble } from '../../store/words.ts';
import { useShownNotices } from '../useNotices.ts';
import { useWonGear } from '../wonGear.ts';
import { useFriendNews } from '../friendNews.ts';
import { useWonderNews } from '../wonderNews.ts';
import { useCratesWon } from '../../store/crateWon.ts';

/** So long the place of one that has gone stays empty: the second press of a double tap on Wear put on the next, which nobody had read. */
const REST_MS = 600;
const SHOWN_S = 11, LOOK_MS = 200, MOST = 6;

const owned = (s: GameState, item: string) => (s.inventory.blocks[item as BagKey] ?? 0) + (Object.values(s.equipment) as unknown[]).filter((x) => x === item).length;
/** What there is more of than there was, of what is worn: something put on or off is neither more nor less. */
function won(s: GameState, was: GameState): ItemName[] {
  const out: ItemName[] = [];
  for (const [item, n] of Object.entries(s.inventory.blocks)) if ((n ?? 0) > (was.inventory.blocks[item as BagKey] ?? 0) && getItemSlot(item) && owned(s, item) > owned(was, item)) out.push(item as ItemName);
  return out;
}

/** Mounted for as long as the game is, pages and all: draws nothing. */
export function PrizeKeeper() {
  useEffect(() => useGameStore.subscribe((s, was) => {
    if (s.worldLoadedAt !== was.worldLoadedAt) { useWonGear.setState({ waiting: [], up: null }); return; }
    if (s.inventory === was.inventory || !s.gameStarted || s.atTitle || opening.quiet || isAnyPanelOpen(s) || isAnyPanelOpen(was)) return;
    const more = won(s, was);
    if (more.length) useWonGear.setState((w) => ({ waiting: [...w.waiting, ...more].slice(-MOST) }));
  }), []);
  return null;
}

const earsAt = (): [number, number, number] => { const { x, y, z } = playerPoint(useGameStore.getState().playerPosition); return [x, y, z]; };

/** Put on what is up, if anything is: the key's, and a finger's. */
export function wearPrize(): boolean {
  const { up } = useWonGear.getState(), slot = up && getItemSlot(up), s = useGameStore.getState();
  if (!up || !slot || !((s.inventory.blocks[up] ?? 0) > 0)) return false;
  s.equipItem(slot, up);
  s.playSpatialSound?.('clang', earsAt(), 1.5, 4);
  useWonGear.setState({ up: null });
  return true;
}

/** Whether there is room for it now: nobody to fight, no words up, nothing else in the middle of the screen, no news but what was picked up. */
const calm = (s: GameState) => !inTrouble() && !useFriendNews.getState().up && !useFriendNews.getState().waiting.length && !useCratesWon.getState().all.length && !useWonderNews.getState().up && !useWonderNews.getState().waiting.length && useShownNotices.getState().notices.every((n) => n.type === 'loot') && !s.missionCard && !s.spineCard && !s.missionShot && !s.coach && !s.fishing;

export function PrizeCard() {
  const t = useT(), keys = useHudMode() === 'keys';
  const { up } = useWonGear(), [prize, setPrize] = useState<Prize | null>(null), left = useRef(0), rest = useRef(0);
  const tiers = useGameStore((s) => s.relicTiers);
  useEffect(() => {
    const id = setInterval(() => {
      const s = useGameStore.getState(), w = useWonGear.getState();
      if (w.up) {
        if (inTrouble()) return; // it is told again once the fight is over
        left.current -= LOOK_MS / 1000;
        if (left.current <= 0) useWonGear.setState({ up: null });
        return;
      }
      if ((rest.current -= LOOK_MS) >= 0) return;
      const next = w.waiting[0];
      if (!next || !calm(s)) return;
      useWonGear.setState({ waiting: w.waiting.slice(1) });
      const p = prizeOf(next, s.equipment, s.weaponTemper);
      if (!p || p.worn === next && !p.gains.length || !((s.inventory.blocks[next] ?? 0) > 0)) return; // already on, or gone again
      if (!p.shouts) { s.addNotification?.('notice.prize.lesser', 'loot', { vars: { item: next, worn: p.worn! }, each: true }); return; }
      left.current = SHOWN_S;
      rest.current = REST_MS;
      setPrize(p);
      useWonGear.setState({ up: next });
      ring(p);
    }, LOOK_MS);
    const key = (e: KeyboardEvent) => { if (keyOf(e) === 'KeyU' && !e.repeat && !inTrouble() && isInputLive(useGameStore.getState(), getInput().active)) wearPrize(); };
    window.addEventListener('keydown', key);
    return () => { clearInterval(id); window.removeEventListener('keydown', key); };
  }, []);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { const id = setInterval(() => setHidden(inTrouble()), LOOK_MS); return () => clearInterval(id); }, []);
  if (!up || !prize || prize.item !== up || hidden) return null;
  const { item, rarity, slot, worn, gains } = prize, relic = slot === 'relic';
  return (
    <div data-testid="prize" data-prize={item} data-rarity={rarity} className={`prize text-rarity-${rarity}`}>
      <div className="prize-art"><i className="prize-beam" /><ItemIcon itemName={item} size={64} /></div>
      <div className="prize-told">
        <div className="prize-name">{itemName(t, item)}</div>
        <div className="prize-kind"><RarityPips rarity={rarity} />{t(`rarity.${rarity}`)}</div>
        {relic ? <p>{relicEffectText(t, item, relicTier(tiers, item))}</p> : (
          <p className="prize-gains">
            {gains.map(({ key, diff }) => <span key={key} className={diff > 0 ? 'stat-up' : 'stat-down'}>{diff > 0 ? `+${diff}` : `\u2212${-diff}`} {t((key === 'blow' ? 'stat.physicalHit' : `stat.${key}`) as Line)}</span>)}
          </p>
        )}
        <SuitLines name={item} />
        {worn && worn !== item && <small>{t(relic ? 'prize.instead' : 'prize.over', { worn: itemName(t, worn) })}</small>}
        <button type="button" data-touch-btn data-testid="prize-wear" className="prize-wear" {...onTap(() => { wearPrize(); })}>{keys && <Key>U</Key>}{t('prize.wear')}</button>
      </div>
      {!keys && <button type="button" data-touch-btn className="prize-shut" aria-label={t('prize.later')} {...onTap(() => useWonGear.setState({ up: null }))}><Icon name="close" size={18} /></button>}
    </div>
  );
}

const LOUD: Readonly<Partial<Record<Prize['rarity'], number>>> = { rare: 1.12, epic: 1, legendary: 0.86, mythic: 0.76 };
/** The rarer, the deeper and the longer it rings; the greatest with a fanfare over it. */
function ring({ rarity }: Prize) {
  const play = useGameStore.getState().playSpatialSound, rate = LOUD[rarity];
  play?.(rate ? 'rareDrop' : 'clang', earsAt(), rate ?? 1.25, 10);
  if (rarity === 'legendary' || rarity === 'mythic') play?.('fanfare', earsAt(), 0.9, 10);
}
