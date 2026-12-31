// dropped.ts: a page that the browser ends without a word while somebody plays on it: a phone does that to one behind another app, and to one that holds too
// much. The tab opens it again by itself, and it goes on where it was: the same world, held still until it is touched, with no title before it. What
// the next page needs to know is the tab's own (sessionStorage), written at each save in play and whenever the page goes out of sight or comes
// back, and taken away by every goodbye (game/autosave.ts), so that a refresh gives the title. A friend's page keeps its own note (leftOpen.ts).
import { BOOT_NOTE_KEY, leaveTabNote, saveWorldInPlay } from '../game/worldBoot.ts';
import { openLighter } from '../render/askDevice.ts';
import { noteGraphicsLost } from '../render/quality.ts';
import type { GameState, GameStore } from '../store/gameState.ts';
import { answerForNote, heldElsewhere } from './copiedTab.ts';
import { net } from './role.ts';

const KEY = 'crafty.inPlay', BACK_KEY = 'crafty.wentOn';
/** A game left longer ago than this is one to choose anew: the title has it, under Continue. */
const WITHIN_MS = 30 * 60_000;
/** A page that is ended again and again as it comes back would never be anything else: so often in so long, then the title. */
const TIMES = 2, AGAIN_MS = 5 * 60_000;

/** `page` is the one that wrote it, `world` null for one with no save yet; `away`: out of sight as it did; `opened`: the opening film has been seen. */
interface Note { page: string; world: string | null; at: number; away: boolean; opened: boolean; tier: GameState['qualityTier'] }
/** What the last page of this tab was in the middle of; `straight`: this one goes on with it unasked. */
export type LeftInPlay = Note & { straight: boolean };

let page: string | null = null, unanswer = () => {};
/** What a page that plays a world answers to besides its own name: another tab of it would write over it. */
const playing = (world: string) => `world ${world}`;

/** This page is going, or is no longer playing a world of its own. */
export function forgetInPlay(session: Storage | null) {
  unanswer(); unanswer = () => {}; page = null;
  try { session?.removeItem(KEY); } catch { /* storage refused: there is none */ }
}

export function noteInPlay(getState: () => GameState, session: Storage | null) {
  const { gameStarted, _sessionWorldId, isSpawnChunkLoaded, worldDrawn } = getState();
  if (gameStarted && !net.save && !_sessionWorldId && isSpawnChunkLoaded && worldDrawn) saveWorldInPlay(getState); // a new one they have seen: the next page would make another
  const state = getState();
  if (!state.gameStarted || net.save || state._slotDeleted || state.slotConflict) { forgetInPlay(session); return; }
  if (page === null) { page = `${Date.now()}-${Math.random()}`; unanswer = answerForNote(() => page, () => { const { gameStarted, _sessionWorldId } = getState(); return gameStarted && _sessionWorldId ? playing(_sessionWorldId) : null; }); }
  const note: Note = { page, world: state._sessionWorldId, at: Date.now(), away: document.visibilityState === 'hidden', opened: state.opened, tier: state.qualityTier };
  try { session?.setItem(KEY, JSON.stringify(note)); } catch { /* storage refused: the title, as ever */ }
}

/** Read once, whatever the page then opens. Null for nearly every visit. */
export function takeInPlay(session: Storage | null): LeftInPlay | null {
  try {
    const note = JSON.parse(session?.getItem(KEY) ?? 'null') as Partial<Note> | null;
    if (!note) return null;
    session!.removeItem(KEY);
    if (typeof note.page !== 'string' || typeof note.at !== 'number' || (note.world !== null && typeof note.world !== 'string')) return null;
    if (session!.getItem(BOOT_NOTE_KEY) !== null) return null; // the tab is on its way to a world
    const now = Date.now(), lately = [(JSON.parse(session!.getItem(BACK_KEY) ?? '[]') as unknown)].flat().filter((t) => typeof t === 'number' && Math.abs(now - t) < AGAIN_MS);
    const straight = Math.abs(now - note.at) < WITHIN_MS && lately.length < TIMES;
    if (straight) session!.setItem(BACK_KEY, JSON.stringify([...lately, now]));
    return { ...(note as Note), straight };
  } catch { return null; } // storage refused, or what is there is nobody's: a plain visit
}

/** Before the world is loaded: the one that was played, as after a refresh, a new one with nothing in it too. */
export const openLeft = ({ world }: LeftInPlay, session: Storage | null) => leaveTabNote({ _sessionWorldId: world, gameStarted: true, _slotDeleted: false, bootHeld: null } as GameState, session);

/** Once it is: on into play. Not where another world came of it, where the title has something to say or the opening film is still to be seen, and not in a
 *  tab that was copied from one that still plays, or beside one that plays the same world. */
export async function goOnFrom(left: LeftInPlay, { getState, setState }: GameStore) {
  if (await heldElsewhere(left.page, ...left.world ? [playing(left.world)] : [])) return;
  if (left.straight && !left.away) { noteGraphicsLost(left.tier); openLighter(); } // ended before the player's eyes a moment ago: it was too much
  const s = getState();
  if (!left.straight || s._sessionWorldId !== left.world || s.bootHeld || s.titleNotice || (s.hearthLit === false && !left.opened)) return;
  straightOn({ getState, setState }, left.opened);
}

/** On into play with no title before it, and held still until it is touched. */
export function straightOn({ getState, setState }: Pick<GameStore, 'getState' | 'setState'>, opened = true) {
  setState({ cameBack: true, opened: getState().opened || opened });
  getState().markGameStarted();
}
