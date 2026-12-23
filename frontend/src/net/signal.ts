// signal.js — how a browser finds a friend's: the client of /api/coop (api/_coop/rooms.js). The host opens a room and
// reads out its code; a friend knocks with a WebRTC offer; the host answers it or turns it away. Each call here is one
// request, and the session decides when to ask again.
import { CODE_SHAPE, STUN_SERVERS } from '../../api/_coop/rooms.js';

const API = '/api/coop';
// Longer than the service ever takes: it looks again for a while when a write is slow to show.
const TIMEOUT = 10000;

/**
 * Why a call failed:
 *  - `gone`: no such room, or it closed, or it is no longer yours, or the knock ran out;
 *  - `busy`: three friends are already at the door, or this browser asked too often;
 *  - `offline`: the service could not be reached or could not do it.
 */
type Why = 'gone' | 'busy' | 'offline';

export interface Room {
  code: string;
  /** The host's alone. */
  secret: string;
}
/** A friend at the door: their name as list indexes, and a WebRTC offer. `who` is their browser, the same at every knock;
 *  `again` the knock of theirs that was let in and could not connect. */
export interface Knock { id: string; slot: number; who?: string; again?: string | null; name: { first: number; second: number; colour: number }; offer: string }
/** `id` names the knock to the service, and to nobody else but the host. */
export interface Ticket { code: string; slot: number; id: string; at: number }

export class SignalError extends Error {
  kind: Why;
  constructor(kind: Why, detail: string = kind) {
    super(`signal: ${detail}`);
    this.name = 'SignalError';
    this.kind = kind;
  }
}

const KIND: Record<string, Why> = { gone: 'gone', full: 'busy', slow: 'busy' };

async function call(op: string, args?: object, options?: RequestInit): Promise<any> {
  let body;
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op, ...args }),
      signal: AbortSignal.timeout(TIMEOUT),
      ...options,
    });
    body = await res.json();
    if (res.ok) return body;
  } catch (err) {
    throw new SignalError('offline', (err as Error | null)?.name);
  }
  throw new SignalError(KIND[body?.error] ?? 'offline', body?.error);
}

// A knock stays listed for a moment after it is answered, because the service's store shows a change late.
const answered = new Set<string>();

export const openRoom = (): Promise<Room> => call('open');

/** Keep the room open: it closes about ten minutes after the last call. */
export const renewRoom = async ({ code, secret }: Room) => { await call('renew', { code, secret }); };

/** Who is at the door. */
export async function pollRoom({ code, secret }: Room): Promise<Knock[]> {
  const { knocks } = await call('poll', { code, secret });
  return knocks.filter((k: Knock) => !answered.has(k.id));
}

/** Let a friend in with this browser's answer, or turn them away with null, and say when it is only for want of room. */
export async function answerKnock({ code, secret }: Room, { id, slot }: Knock, sdp: string | null, why?: 'full') {
  await call('answer', { code, secret, id, slot, sdp, why });
  answered.add(id);
}

/** Close the room. Never throws, and outlives the page: a room nobody closes runs out by itself. */
export const closeRoom = ({ code, secret }: Room): Promise<void> => call('close', { code, secret }, { keepalive: true }).then(() => {}, () => {});

/** Ask to be let in; the ticket is what waitAnswer takes. */
export async function knock(code: string, { name, offer, who, again }: Pick<Knock, 'name' | 'offer' | 'who' | 'again'>): Promise<Ticket> {
  return (await call('knock', { code: normalizeCode(code), name, offer, who, again: again ?? undefined })).ticket;
}

/** Go away from the door unanswered. Never throws, and outlives the page. */
export const leaveDoor = (ticket: Ticket): Promise<void> => call('leave', ticket, { keepalive: true }).then(() => {}, () => {});

/** What became of a knock. On `gone`, knock again. */
export const waitAnswer = (ticket: Ticket): Promise<{ state: 'waiting' } | { state: 'gone' } | { state: 'refused'; why?: 'full' } | { state: 'answer'; sdp: string }> => call('wait', ticket);

/** What to give RTCPeerConnection for a straight link. */
export const STRAIGHT: RTCIceServer[] = STUN_SERVERS;

/** A relay for the pair whose straight link failed after the host let knock `id` in. `spent`: today's are all lent. */
export async function lendRelay(code: string, id: string): Promise<{ servers: RTCIceServer[] | null; spent: boolean }> {
  try {
    const { iceServers, relay } = await call('ice', { code: normalizeCode(code), id });
    return { servers: relay === 'lent' ? iceServers : null, spent: relay === 'spent' };
  } catch {
    return { servers: null, spent: false };
  }
}

/** A typed or pasted code as the service knows it, or null when it cannot be one. */
export function normalizeCode(text: unknown): string | null {
  const code = String(text ?? '').toUpperCase().replace(/[\s\p{Pd}]/gu, '');
  return CODE_SHAPE.test(code) ? code : null;
}

export const inviteLink = (code: string) => `${location.origin}/?join=${code}`;
