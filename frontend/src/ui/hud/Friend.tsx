// Friend.tsx: a creature that has come to the player, grown into another or been made of two has its moment: its picture in the light of its element, its
// name, what it does. One of the four great ones was bound, a newt became a lizard, and all the game said was one line at the side (playtests, 31 Dec 2026).
// It waits until nobody is left to fight. One of a kind they have already is a line.
import { useEffect, useState } from 'react';
import { CREATURES, isCreature } from '../../game/creatures.ts';
import { EVENTS, on, type FriendNews } from '../../game/eventBus.ts';
import { halfOf } from '../../game/hybrids.ts';
import { whoStays } from '../../game/homeRoster.ts';
import { playerPoint } from '../../game/playerPoint.ts';
import { carries } from '../../pets/mounts.ts';
import { squadCap } from '../../game/soulbind.ts';
import { useT, type Line, type Say } from '../../i18n/i18n.ts';
import { keyOf } from '../../input/bindings.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { getInput } from '../../input/inputState.ts';
import { onTap } from '../../input/touchTap.ts';
import type { GameState } from '../../store/gameState.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { inTrouble, spokenTo } from '../../store/words.ts';
import { comesAlong, named } from '../../world/squadChoices.ts';
import { useFriendNews } from '../friendNews.ts';
import { kindName } from '../../game/creatureName.ts';
import { ONE_IN } from '../../game/starlit.ts';
import { useHudMode } from '../hudLayout.ts';
import { Portrait } from '../Portrait.tsx';
import { Key } from '../primitives/index.ts';
import { ASIDE_AT } from '../touch/fightPad.ts';
import { useShownNotices } from '../useNotices.ts';
import { useWonGear } from '../wonGear.ts';
import { useWonderNews } from '../wonderNews.ts';
import { useCratesWon } from '../../store/crateWon.ts';

/** With a choice on it the card stands aside after its moment: for ten seconds it covered what a boy walked through (playtest, 1 Jan 2027). */
const SHOWN_S = 5, WITH_A_CHOICE_S = 11, ASIDE_S = 7, LOOK_MS = 200, MOST = 6;
/** What a line of the creatures' own words says, or nothing while they have not come (creatures/creatureChunk.ts). */
const said = (t: Say, key: string, vars?: Record<string, string | number>) => { const line = t(key as Line, vars); return line === key ? '' : line; };

/** How long the card that is up still stands, seconds: not the card's own, or a page opened over it would end it. */
let left = 0;

/** Mounted for as long as the game is: draws nothing. */
export function FriendKeeper() {
  useEffect(() => {
    const off = on(EVENTS.friendNews, (news) => {
      const s = useGameStore.getState();
      // Its card waits for the end of a fight, and a word does not: one caught in the thick of it was thought lost.
      if (!news.first || (news.kind === 'joined' && inTrouble())) s.addNotification?.(news.home ? 'notice.squad.home' : 'notice.squad.joined', 'success', { vars: { name: named(news.type) }, each: true });
      if (news.first) useFriendNews.setState((w) => ({ waiting: [...w.waiting, news].slice(-MOST) }));
    });
    const load = useGameStore.subscribe((s, was) => { if (s.worldLoadedAt !== was.worldLoadedAt) useFriendNews.setState({ waiting: [], up: null }); });
    return () => { off(); load(); };
  }, []);
  return null;
}

/** The place at home of the one the card tells of, the last of its kind to come. */
const atHome = (s: Pick<GameState, 'home'>, { type, starlit }: FriendNews) => s.home.findLastIndex((m) => m.type === type && !!m.starlit === !!starlit);
/** The one on the card comes along now: the key's, and a finger's. */
function along(): boolean {
  const { up } = useFriendNews.getState(), s = useGameStore.getState();
  if (!up?.home || comesAlong(useGameStore, atHome(s, up)) === undefined) return false;
  useFriendNews.setState({ up: null });
  return true;
}

const calm = (s: GameState) => !inTrouble() && !useWonGear.getState().up && !useCratesWon.getState().all.length && !useWonderNews.getState().up && useShownNotices.getState().notices.every((n) => n.type === 'loot') && !spokenTo(s);

export function FriendCard() {
  const t = useT(), hud = useHudMode(), keys = hud === 'keys', { up } = useFriendNews();
  const home = useGameStore((s) => s.home), squad = useGameStore((s) => s.squad), binds = useGameStore((s) => s.binds);
  const [hidden, setHidden] = useState(inTrouble), [aside, setAside] = useState(false);
  useEffect(() => {
    const id = setInterval(() => {
      const w = useFriendNews.getState(), trouble = inTrouble();
      setHidden(trouble);
      if (w.up) {
        if (trouble) return; // it is told again once the fight is over: it is news once in a life
        left -= LOOK_MS / 1000;
        setAside(!!w.up.home && left < ASIDE_S);
        if (left <= 0) useFriendNews.setState({ up: null });
        return;
      }
      const [next, ...waiting] = w.waiting;
      if (!next || !calm(useGameStore.getState())) return;
      left = next.home ? WITH_A_CHOICE_S : SHOWN_S;
      setAside(false);
      useFriendNews.setState({ waiting, up: next });
      const { x, y, z } = playerPoint(useGameStore.getState().playerPosition), play = useGameStore.getState().playSpatialSound;
      play?.('rareDrop', [x, y, z], isCreature(next.type) && CREATURES[next.type].legend ? 0.8 : 1, 10);
      if (next.kind !== 'joined' || next.starlit || (isCreature(next.type) && CREATURES[next.type].legend)) play?.('fanfare', [x, y, z], 0.95, 10);
    }, LOOK_MS);
    const key = (e: KeyboardEvent) => { if (keyOf(e) === 'KeyU' && !e.repeat && !inTrouble() && isInputLive(useGameStore.getState(), getInput().active)) along(); };
    window.addEventListener('keydown', key);
    return () => { clearInterval(id); window.removeEventListener('keydown', key); };
  }, []);
  if (!up || hidden) return null;
  const c = isCreature(up.type) ? CREATURES[up.type] : null, kindOf = kindName(t, up.type, up.starlit), given = (up.home ? home : squad).findLast((m) => m.type === up.type && !!m.starlit === !!up.starlit)?.name, name = given ?? kindOf;
  const does = said(t, c ? `creature.${c.id}.skill` : `squad.is.${up.type}`), title = c?.legend ? said(t, `creature.${c.id}.title`) : given ? kindOf : '';
  // What it may still become: with one they have already, or by itself, or with one they have not met. Of two who bound both halves of a pale hound neither knew that two can become one.
  const one = (type: string) => t(`mob.${type}.one` as Line), other = (h: { of: readonly string[] }) => h.of.find((type) => type !== up.type) ?? up.type, halves = halfOf(up.type);
  const has = halves.find((h) => [...squad, ...home].some((m) => m.type === other(h))), half = has ?? (c?.evolvesTo ? null : halves[0]);
  const may = half ? said(t, 'squad.half', { other: one(other(half)), name: one(half.id) }) : c?.evolvesTo && !up.home ? said(t, 'squad.wins', { n: 0, all: c.evolveWins ?? 0, name: one(c.evolvesTo) }) : '';
  const stays = up.home && squad.length >= squadCap(binds) ? squad[whoStays(squad)] : null;
  const kind = up.kind === 'grown' ? t('friend.grown', { from: t(`mob.${up.from}.one` as Line) }) : up.kind === 'fused' ? t('friend.fused') : c?.legend ? t('friend.legend') : up.starlit ? t('friend.starlit', { n: ONE_IN }) : t(up.home ? 'friend.home' : 'friend.joined');
  return (
    <div data-testid="friend-card" data-friend={up.type} data-kind={up.kind} data-legend={c?.legend || up.starlit || undefined} data-aside={aside || undefined} className={`friend ${c ? `text-spell-${c.element}` : 'text-[rgb(var(--ui-magic))]'}`} style={aside ? ASIDE_AT[hud] : undefined}>
      <div className="friend-art">
        <i className="friend-rays" />
        {up.from && <div className="friend-was"><Portrait id={up.from} starlit={up.starlit} size={240} /></div>}
        <div className="friend-is"><Portrait id={up.type} starlit={up.starlit} size={240} /></div>
      </div>
      <div className="friend-told halo">
        <div className="friend-kind">{kind}</div>
        <div className="friend-name">{name}</div>
        {title && <div className="friend-title">{title}</div>}
        {does && <p>{does}</p>}
        {may && <p data-testid="friend-may">{may}</p>}
        {!up.home && carries(up.type) && <p>{t('friend.rides')}</p>}
        {up.home && atHome({ home }, up) >= 0 && (
          <button type="button" data-touch-btn data-testid="friend-along" className="prize-wear" {...onTap(() => { along(); })}>
            {keys && <Key>U</Key>}{stays ? t('friend.along', { name: stays.name ?? t(`mob.${stays.type}.one` as Line) }) : t('friend.along.free')}
          </button>
        )}
      </div>
    </div>
  );
}
