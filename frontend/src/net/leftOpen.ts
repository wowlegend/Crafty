// leftOpen.ts: what a tab leaves itself when the page of whoever leads a visit goes and may be back: a new version, F5, a phone that dropped
// the tab. The host's keeps its door, the invite and who was in, and opens it again (session.ts comeBack). A friend's keeps whose door to
// wait at. Both are the tab's own (sessionStorage).
import { CODE_SHAPE } from '../../api/_coop/rooms.js';
import { OPEN_DOOR_KEY } from './invited.ts';
import type { SavedSpot } from '../types/place.ts';
import { isInt, isObject, isPlace } from './messages.ts';
import type { Room } from './signal.ts';

const WAIT_KEY = 'crafty.hostGone', DOORS = 'crafty.doors';
/** A door left longer ago than this is nobody's to wait at: the service keeps a room for ten minutes after it was last asked to, which the
 *  host's page does every four. */
const DOOR_MS = 5 * 60_000;
/** And one that a friend's page left longer ago than this is no more on its way back: as long as the host lets them in unasked (session.ts). */
const WAIT_MS = 3 * 60_000;

export interface OpenDoor {
  room: Room;
  /** The world it opens on, by the id of its save. */
  slot: string | null;
  /** The browsers of the friends who were in, and those the host has sent away for good (session.ts readWho). */
  inside: string[];
  out: string[];
}

const tab = () => { try { return window.sessionStorage; } catch { return null; } };
const put = (key: string, note: object) => { try { tab()?.setItem(key, JSON.stringify({ ...note, at: Date.now() })); } catch { /* storage refused: the visit ends as it always could */ } };
const drop = (key: string) => { try { tab()?.removeItem(key); } catch { /* it runs out */ } };
function read(key: string, within: number): Record<string, unknown> | null {
  let note: unknown = null;
  try { note = JSON.parse(tab()?.getItem(key) ?? 'null'); } catch { /* another's, or cut short */ }
  return isObject(note) && isInt(note.at) && Math.abs(Date.now() - note.at) < within ? note : null;
}
const words = (v: unknown) => (Array.isArray(v) ? v.filter((w): w is string => typeof w === 'string' && w.length < 40).slice(0, 100) : []);

export const keepDoor = (door: OpenDoor) => put(OPEN_DOOR_KEY, door);
export const dropDoor = () => drop(OPEN_DOOR_KEY);
export function takeDoor(): OpenDoor | null {
  const note = read(OPEN_DOOR_KEY, DOOR_MS), room = isObject(note?.room) ? note.room : {}, { code, secret } = room;
  dropDoor();
  if (!note || typeof code !== 'string' || typeof secret !== 'string') return null;
  return { room: { code, secret }, slot: typeof note.slot === 'string' ? note.slot : null, inside: words(note.inside), out: words(note.out) };
}

/** The friend's: wait at `code`, whose host is loading the game again; `asked`: the line broke, and the friend has pressed to try again. `by` is
 *  the code they first came in by, whose mark that host knows them by (session.ts readWho). */
export const keepWait = (code: string, asked = false, at: Left | null = null, by = code) => put(WAIT_KEY, { code, asked, spot: at, by });
/** They are in, or on their way home. Until then the note stays: a page may load twice before it is let in. */
export const dropWait = () => drop(WAIT_KEY);
/** Where a friend stood, for them to stand there again; `aboard`: on the ship, which has sailed on since. */
export type Left = SavedSpot & { aboard?: true };
export function readWait(code: string): { asked: boolean; at: Left | null; by: string } | null {
  const note = read(WAIT_KEY, WAIT_MS);
  if (!note || note.code !== code || !CODE_SHAPE.test(code)) { dropWait(); return null; }
  const { x, y, z, stood, aboard } = isObject(note.spot) ? note.spot : {}, at = [x, y, z];
  return { asked: note.asked === true, by: typeof note.by === 'string' && CODE_SHAPE.test(note.by) ? note.by : code, at: isPlace(at) ? { x: at[0], y: at[1], z: at[2], ...(stood === true && { stood }), ...(aboard === true && { aboard }) } : null };
}

/** A tab that was copied carries the note of the one it was copied from, whose door is still its own. */
export function answerForDoor(code: () => string | null): () => void {
  if (typeof BroadcastChannel !== 'function') return () => {};
  const bell = new BroadcastChannel(DOORS);
  bell.onmessage = ({ data }) => { const mine = code(); if (mine && data === `whose ${mine}`) bell.postMessage(`mine ${mine}`); };
  return () => bell.close();
}
export async function heldElsewhere(code: string): Promise<boolean> {
  if (typeof BroadcastChannel !== 'function') return false;
  const bell = new BroadcastChannel(DOORS);
  const said = new Promise<boolean>((done) => { bell.onmessage = ({ data }) => { if (data === `mine ${code}`) done(true); }; });
  bell.postMessage(`whose ${code}`);
  const held = await Promise.race([said, new Promise<boolean>((done) => { setTimeout(() => done(false), 300); })]);
  bell.close();
  return held;
}
