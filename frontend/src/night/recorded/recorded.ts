// recorded.ts: the opening film's three cuts that are the same for everyone (night/opening.ts: the ring, the dragon, the dead fire), filmed from
// the running game (scripts/visual/media.mjs, shots `opening` and `opening-tall`) and played from the press on Start, while the world gets ready
// behind it. Made on the spot they were a new player's first wait: twelve seconds of one line on black, for a ring, a dragon and half a village to
// be read, packed and built first. The last cut is the player's own body where it stands, and the game makes that one itself.
import { create } from 'zustand';
import { getAudioBridge } from '../../audio/audioBridge.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import type { Line } from '../../i18n/i18n.ts';

const FILES = import.meta.glob<string>('./opening-*.mp4', { query: '?url', import: 'default', eager: true });
/** The smaller first, for whoever can draw it. */
const KINDS = [['av1', 'video/mp4; codecs="av01.0.09M.08, opus"'], ['avc', 'video/mp4; codecs="avc1.64002A, mp4a.40.2"']] as const;
/** Each cut's seconds (night/opening.ts), and its line. The last line stands as long as the last picture. */
export const CUTS: readonly { from: number; to: number; line: Line }[] = [
  { from: 0, to: 3.3, line: 'story.open.ring' }, { from: 3.3, to: 7, line: 'story.open.dragon' }, { from: 7, to: 9.8, line: 'story.open.fire' },
];
/** Not begun this long after the press, ms: the game films it itself, as it does where no browser can play it. */
const LATE_MS = 4000;
/** On a slow line it is still on its way by then, and what the game would film it with is larger: so long it is waited for. */
const SLOW_MS = 12_000;
/** A line that brings no more of it for so long: the picture that stands is its last. */
const STUCK_MS = 2500;

/** `plays`: from the press. `rolling`: there are pictures. `over`: its last picture stands until the player's own cut. `left`: they pressed on, or paused. `missing`: it never came. */
export type Recorded = 'none' | 'plays' | 'rolling' | 'over' | 'left' | 'missing';
export const useRecorded = create<{ is: Recorded }>(() => ({ is: 'none' }));
const go = (is: Recorded) => useRecorded.setState({ is });
/** It is over the whole picture: nobody sees the game under it. */
export const filmCovers = ({ is }: { is: Recorded }) => is === 'rolling' || is === 'over';
export const recorded = () => useRecorded.getState().is;
export const recordingRuns = () => ['plays', 'rolling'].includes(recorded());

let film: HTMLVideoElement | null = null, files: string[] = [];
/** The one element, there from the title on: a phone lets a film with sound begin only within the press itself. Once it is gone it covers
 *  nothing: seen to its end it went on being "over", and a new player's whole first game was drawn as if behind it, three times a second. */
export function keepFilm(el: HTMLVideoElement | null) {
  if (!el) leaveFilm();
  film = el;
  files = el ? filmFiles(el) : [];
}
/** The film as this browser can play it, the smaller first, upright or wide as the page is. */
export const filmFiles = (el: HTMLVideoElement) => KINDS.filter(([, type]) => el.canPlayType(type)).flatMap(([kind]) => FILES[`./opening-${innerHeight > innerWidth ? 'tall' : 'wide'}.${kind}.mp4`] ?? []);
/** Asked for once the page has all of its own, or at the press. */
export function fetchFilm() { if (film && !film.src && files[0]) film.src = files[0]; }

/** Whether it stands in for the game's own first cuts: it is shown, or was, or this browser has it ready for the press. */
export const isRecorded = () => (recorded() === 'none' ? files.length > 0 && !useGameStore.getState().gameStarted : recorded() !== 'missing');

let late: ReturnType<typeof setTimeout> | undefined, stuck: ReturnType<typeof setTimeout> | undefined;
/** Within the press on Start, `loud` from 0 to 1. True when it is there to be seen at once. */
export function playRecorded(loud: number): boolean {
  const el = film;
  if (!el || !files.length || recorded() !== 'none') return false;
  fetchFilm();
  go(el.readyState >= 3 ? 'rolling' : 'plays'); // there already, it needs no word of its own, which would stand in line behind the page's work
  const missed = (coming: boolean) => { if (el.currentTime > 0) filmRolls(); else if (coming) late = setTimeout(missed, SLOW_MS - LATE_MS, false); else if (recordingRuns()) go('missing'); };
  late = setTimeout(() => missed(el.networkState === el.NETWORK_LOADING), LATE_MS);
  soundsAt(el, loud);
  play(el);
  return recorded() === 'rolling';
}
let mixed: HTMLVideoElement | null = null;
/** As loud as the effects are. An iPhone keeps a film's volume to itself and goes on saying 1: turned down there, it goes out through the effects' own mix,
 *  whose gain is the slider's. That one runs by then, since the slider took a press of its own. */
function soundsAt(el: HTMLVideoElement, loud: number) {
  el.muted = !(loud > 0);
  el.volume = loud;
  if (Math.abs(el.volume - loud) < 0.01 || mixed === el) return;
  const { ctx, busInput } = getAudioBridge();
  if (ctx?.state === 'running' && busInput) { ctx.createMediaElementSource(el).connect(busInput); mixed = el; }
}
/** With its sound where the browser lets it, or without. */
const play = (el: HTMLVideoElement) => { el.play().catch(() => { el.muted = true; return el.play(); }).catch(() => {}); };
export const filmRolls = () => { clearTimeout(stuck); if (recorded() === 'plays') { clearTimeout(late); go('rolling'); } };
/** Lost before its first picture the game films it all; after it, the rest is let go. */
export const filmMissing = () => { clearTimeout(late); if (recordingRuns()) go(recorded() === 'plays' ? 'missing' : 'over'); };
/** It can't be read: the next kind may be. */
export function filmFails() {
  files.shift();
  if (!film || !files[0] || recorded() === 'rolling') { filmMissing(); return; }
  film.src = files[0];
  if (recorded() === 'plays') play(film);
}
export const filmWaits = () => { if (recorded() === 'rolling') { clearTimeout(stuck); stuck = setTimeout(filmOver, STUCK_MS); } };
export const filmOver = () => { if (recordingRuns()) go('over'); };
export const leaveFilm = () => { clearTimeout(late); if (recordingRuns() || recorded() === 'over') { film?.pause(); go('left'); } };
