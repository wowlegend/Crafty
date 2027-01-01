// words.ts: how long what somebody says, and a card that tells of something, keep the middle of the screen. One keeper in play decides
// for both (WordKeeper in ui/HUD.tsx) and the cards only draw. Each used to hold a timer of its own, which began anew whenever a page
// was opened over it: what Mara said once lay over a fight four minutes later and forty metres away from her.
import { useEffect, useLayoutEffect } from 'react';
import { create } from 'zustand';
import { GameMethods } from '../GameMethods.ts';
import { useCratesWon } from './crateWon.ts';
import { useGameStore } from './useGameStore';
import type { GameState } from './gameState.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { stance } from '../game/stanceState.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { playNow } from '../game/clock.ts';
import type { Flat } from '../types/place.ts';

/** Drawn whole; one line under the compass; or not at all for now. */
export type Stand = 'whole' | 'line' | 'waits';
/** How the two stand: somebody's speech, and a mission's card. Whole until the keeper says otherwise. */
export const useWords = create<{ says: Stand; card: Stand; /** Something greater has the middle of the screen: a lord that fell. All else waits as it does in a fight. */ taken: boolean }>()(() => ({ says: 'whole', card: 'whole', taken: false }));

/** What a card has told so far: seconds it stood whole, as a line, and out of sight, and where the player was when it came. */
export interface Told { whole: number; line: number; waited: number; from: Flat | null }
export const nothingTold = (from: Flat | null): Told => ({ whole: 0, line: 0, waited: 0, from });

/** Whoever goes this far from where they were spoken to has stopped listening, metres. */
export const EARSHOT_M = 8;
const LINE_S = 5, STALE_S = 60, DRAGON_M = 70;

/** PURE. The seconds a child of ten takes over `text` and a look up: thirteen letters a second, five Chinese characters. */
export function readingTime(text: string): number {
  let letters = 0;
  for (let i = 0; i < text.length; i++) letters += text.charCodeAt(i) > 0x2e7f ? 2.6 : 1;
  return Math.min(13, Math.max(4.5, 2 + letters / 13));
}

/** PURE. How a card stands after `dt` more seconds of play, or null when it is over. `told` is brought up to date in place. Read half
 *  through, it is not worth the way back once a fight has begun; sooner than that it comes again when the fight is over. */
export function stands(kind: 'says' | 'card', told: Told, need: number, fight: boolean, here: Flat | null, dt: number): Stand | null {
  if (kind === 'says' && told.from && here && Math.hypot(here.x - told.from.x, here.z - told.from.z) > EARSHOT_M) return null;
  if (fight) {
    if (told.whole >= need / 2) return null;
    if (kind === 'card' && told.line < LINE_S) { told.line += dt; return 'line'; }
    told.waited += dt;
    return told.waited > STALE_S ? null : 'waits';
  }
  told.whole += dt;
  return told.whole > need ? null : 'whole';
}

/** Somebody to fight is near, or the dragon is. The giant's own cards tell of his fight and stand in it. */
const fighting = (s: GameState, here: Flat | null) => stance.engaged || useWords.getState().taken || (!!s.giantFight && s.missionHere === 'giant' && !s.missionCard?.id.startsWith('mission.giant'))
  || (bossCombat.active && !!here && Math.hypot(bossCombat.position.x - here.x, bossCombat.position.z - here.z) < DRAGON_M);

/** The same, for whatever else waits for a calm moment (ui/hud/Prize.tsx). */
export const inTrouble = () => fighting(useGameStore.getState(), playerPoint(null));

/** For the other cards of the same place: they are not seen, and wait, in a fight and while the crates' is up. */
export const standsBack = () => inTrouble() || !!useCratesWon.getState().all.length;
/** Whether the middle of the screen has somebody's words, a film, a fish or a choice: what was won comes after it, one thing at a time. */
export const spokenTo = (s: GameState) => !!s.missionCard || !!s.spineCard || !!s.missionShot || !!s.coach || s.fishing || !!GameMethods.stones?.here();

const told = new WeakMap<object, Told>(), lengths = new WeakMap<object, number>();
/** A card tells the keeper how much there is to read on it: hand this to its element's `ref`. */
export const measured = (card: object | null) => (el: HTMLElement | null) => { if (card && el) lengths.set(card, readingTime(el.textContent ?? '')); };

const EVERY_MS = 200;
function look(dt: number) {
  const s = useGameStore.getState(), here = playerPoint(null), was = useWords.getState();
  const one = (kind: 'says' | 'card', card: object | null): Stand | null => {
    if (!card) return 'whole';
    const t = told.get(card) ?? nothingTold(here && { x: here.x, z: here.z });
    told.set(card, t);
    return stands(kind, t, lengths.get(card) ?? 9, fighting(s, here), here, dt);
  };
  // A card waits for what somebody says, read at the same place, and for a film, which hides it; and both for what has just come out of a crate.
  const held = !!s.missionShot || (useCratesWon.getState().all.length > 0 && !inTrouble());
  const says = held ? 'waits' : one('says', s.spineCard), card = s.spineCard || held ? 'waits' : one('card', s.missionCard);
  if (says === null) useGameStore.setState({ spineCard: null });
  if (card === null) useGameStore.setState({ missionCard: null });
  const next = { says: says ?? 'whole', card: card ?? 'whole' };
  if (next.says !== was.says || next.card !== was.card) useWords.setState(next);
}

/** Mounted with what is drawn in play, so that a card spends no time behind a page. */
export function WordKeeper() {
  const says = useGameStore((s) => s.spineCard), card = useGameStore((s) => s.missionCard), film = useGameStore((s) => !!s.missionShot), where = useGameStore((s) => s.missionHere);
  const up = !!says || !!card;
  useLayoutEffect(() => { look(0); }, [says, card, film, where]);
  useEffect(() => {
    if (!up) return undefined;
    let last = playNow();
    const id = setInterval(() => { const now = playNow(); look(Math.min(1, Math.max(0, now - last) / 1000)); last = now; }, EVERY_MS);
    return () => clearInterval(id);
  }, [up]);
  return null;
}
