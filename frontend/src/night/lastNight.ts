// lastNight.ts: the night this browser's world just had, kept so that it can be sent (sentNight.ts), beside the one a friend sent, to measure it by.
import { create } from 'zustand';
import type { StoreApi } from 'zustand';
import { EVENTS, on } from '../game/eventBus.ts';
import { tonight } from '../game/bloodMoon.ts';
import { plusOf } from '../game/plus.ts';
import { cellKeyParts } from '../utils/cellKey.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { GameState } from '../store/gameState.ts';
import type { Say } from '../i18n/i18n.ts';
import { leadsWorld } from '../net/role.ts';
import { players } from '../net/players.ts';
import { titleOf } from './lords/words.ts';
import { book } from './lords/run.ts';
import { packNight, readNight, WALLS_M, type SentNight } from './sentNight.ts';

/** `last`: the night that ended last. */
export const useLastNight = create<{ last: SentNight | null }>(() => ({ last: null }));

/** What stands round the fire, of what hands put there. */
const wallsOf = (blocks: GameState['worldBlocks']): SentNight['walls'] => [...blocks].filter((c): c is [string, number] => {
  const [key, v] = c, at = typeof v === 'number' && v > 0 && v <= 16 ? cellKeyParts(key) : null;
  return !!at && Math.hypot(at[0], at[2]) <= WALLS_M;
});

/** Watch the nights go by. Where somebody else leads the world the night is theirs to send. The link opens a night of the story, so one that is held (game/vigil.ts) is not sent. */
export function watchNights(store: Pick<StoreApi<GameState>, 'getState' | 'subscribe'> = useGameStore) {
  let dusk: SentNight | null = null, flame = 1;
  const offs = [
    on(EVENTS.nightfall, () => {
      const s = store.getState(), lord = book(s).coming;
      dusk = lord && !s.vigil && lord.night === tonight(s) && leadsWorld()
        ? { seed: s.worldSeed, landKept: !!s.landKept, lord, flame: 0, level: s.level, blade: s.equipment.weapon ?? 'Stone Sword', friends: Math.min(8, players().length - 1), step: s.dark.step, plus: plusOf(s.weaponTemper, s.equipment.weapon), walls: wallsOf(s.worldBlocks) } : null;
    }),
    // The dawn makes a fire that held whole again before it is told of, so what was left of it is read as the clock crosses.
    store.subscribe((s, was) => { if (!was.isDay) flame = was.hearthFlame; }),
    on(EVENTS.dawn, () => {
      const s = store.getState(), last = dusk && { ...dusk, flame: Math.round(flame * 4) }, theirs = readNight(s.sentNight, () => true); // how a friend held the one this world was made from
      dusk = null;
      if (!last) return;
      useLastNight.setState({ last });
      const answers = theirs?.lord.night === last.lord.night && theirs.seed === last.seed;
      s.addNotification?.(answers ? (last.flame > theirs.flame ? 'sent.better' : last.flame === theirs.flame ? 'sent.same' : 'sent.worse') : 'sent.can', 'quest');
    }),
  ];
  return () => { for (const off of offs) off(); };
}

/** The night in a line to paste, with the link that opens it under it. */
export function nightText(t: Say, n: SentNight, site = `${location.origin}/`): string {
  const how = t(n.flame ? `sent.flame${n.flame as 1 | 2 | 3 | 4}` : 'sent.out'), with_ = n.friends > 0 ? ` · ${t(n.friends === 1 ? 'sent.friend' : 'sent.friends', { n: n.friends })}` : '';
  const deep = n.step ? ` · ${t('sent.deep', { n: n.step })}` : '';
  return `${t('sent.line', { n: n.lord.night, lord: titleOf(t, n.lord), how })}${deep}${with_}\n${t('sent.dare')} ${site}?night=${packNight(n).code}`;
}
