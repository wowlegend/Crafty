// WonderFound.tsx: a wonder that came with a deed (powers/finds.ts) comes up as itself, once nobody is left to fight: its sign, its name, what it does, and
// that it is in the hand already. It is news before anything else that was won: what it says to do can be done at once.
import { useEffect, useState } from 'react';
import { EVENTS, on } from '../../game/eventBus.ts';
import { playerPoint } from '../../game/playerPoint.ts';
import { useT } from '../../i18n/i18n.ts';
import { onTap } from '../../input/touchTap.ts';
import { show } from '../../powers/stage.ts';
import type { GameState } from '../../store/gameState.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { inTrouble } from '../../store/words.ts';
import { WonderPips, WonderSign } from '../crates/WonderCard.tsx';
import { nameKey, whatKey } from '../crates/wonderWords.ts';
import { useFriendNews } from '../friendNews.ts';
import { useHudMode } from '../hudLayout.ts';
import { itemName } from '../menu/names.ts';
import { Icon } from '../primitives/index.ts';
import { TIER_NUMERAL } from '../relicText.ts';
import { useShownNotices } from '../useNotices.ts';
import { useWonderNews } from '../wonderNews.ts';
import { standsBack, useCratesWon } from '../../store/crateWon.ts';
import { useWonGear } from '../wonGear.ts';

const SHOWN_S = 9, LOOK_MS = 200;
/** Of its seconds, for the one that is up: a page opened over it takes the card down, and not its time. */
let left = 0;
const calm = (s: GameState) => !inTrouble() && !useWonGear.getState().up && !useCratesWon.getState().all.length && !useFriendNews.getState().up && useShownNotices.getState().notices.every((n) => n.type === 'loot') && !s.missionCard && !s.spineCard && !s.missionShot && !s.coach && !s.fishing;

/** Mounted for as long as the game is, pages and all: draws nothing. */
export function WonderKeeper() {
  useEffect(() => {
    const off = on(EVENTS.wonderWon, (news) => useWonderNews.setState((w) => ({ waiting: [...w.waiting, news] })));
    const load = useGameStore.subscribe((s, was) => { if (s.worldLoadedAt !== was.worldLoadedAt) useWonderNews.setState({ waiting: [], up: null }); });
    return () => { off(); load(); };
  }, []);
  return null;
}

export function WonderFound() {
  const t = useT(), keys = useHudMode() === 'keys', { up } = useWonderNews(), [hidden, setHidden] = useState(standsBack);
  useEffect(() => {
    const id = setInterval(() => {
      const w = useWonderNews.getState(), s = useGameStore.getState(), back = standsBack();
      setHidden(back);
      if (w.up) {
        if (back) return; // told again once the fight is over, or what the crates held has been seen
        left -= LOOK_MS / 1000;
        if (left <= 0) useWonderNews.setState({ up: null });
        return;
      }
      const [next, ...waiting] = w.waiting;
      if (!next || !calm(s)) return;
      left = SHOWN_S;
      useWonderNews.setState({ waiting, up: next });
      const { x, y, z } = playerPoint(s.playerPosition);
      show('ring', 'gold', { x, y: y - 0.8, z }, 900, 3.4);
      s.playSpatialSound?.('rareDrop', [x, y, z], 0.9, 10);
      if (next.isNew) s.playSpatialSound?.('fanfare', [x, y, z], 1, 10);
    }, LOOK_MS);
    return () => clearInterval(id);
  }, []);
  if (!up || hidden) return null;
  const { id, tier, isNew, inIt, weapon } = up;
  return (
    <div data-testid="wonder-found" data-wonder={id} data-rarity="legendary" className="prize wonder-found">
      <div className="prize-art"><i className="prize-beam" /><WonderSign id={id} size={60} /></div>
      <div className="prize-told">
        <div className="prize-kind">{t(isNew ? 'wonder.new' : 'wonder.grown')}</div>
        <div className="prize-name">{t(nameKey(id))}{tier > 1 && ` ${TIER_NUMERAL[tier]}`}</div>
        <WonderPips tier={tier} />
        <p>{t(whatKey(id))}</p>
        <small>{inIt ? t('wonder.in', { weapon: itemName(t, weapon) }) : t('wonder.full')}</small>
      </div>
      {!keys && <button type="button" data-touch-btn className="prize-shut" aria-label={t('prize.later')} {...onTap(() => useWonderNews.setState({ up: null }))}><Icon name="close" size={18} /></button>}
    </div>
  );
}
