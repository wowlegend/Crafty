// signal.js — how a browser finds a friend's: the client of /api/coop (api/_coop/rooms.js). The host opens a room and
// reads out its code; a friend knocks with a WebRTC offer; the host answers it or turns it away. Each call here is one
// request, and the session decides when to ask again.
import { CODE_SHAPE, STUN_SERVERS } from '../../api/_coop/rooms.js';

const API = '/api/coop';
// Longer than the service ever takes: it looks again for a while when a write is slow to show.
const TIMEOUT = 10000;

/**
 * Why a call failed, as `kind`:
 *  - `gone`: no such room, or it closed, or it is no longer yours, or the knock ran out;
 *  - `busy`: three friends are already at the door, or this browser asked too often;
 *  - `offline`: the service could not be reached or could not do it.
 */
export class SignalError extends Error {
  constructor(kind, detail = kind) {
    super(`signal: ${detail}`);
    this.name = 'SignalError';
    this.kind = kind;
  }
}

const KIND = { gone: 'gone', full: 'busy', slow: 'busy' };

async function call(op, args, options) {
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
    throw new SignalError('offline', err?.name);
  }
  throw new SignalError(KIND[body?.error] ?? 'offline', body?.error);
}

// A knock stays listed for a moment after it is answered, because the service's store shows a change late.
const answered = new Set();

/** @returns {Promise<{ code: string, secret: string }>} the room; `secret` is the host's alone */
export const openRoom = () => call('open');

/** Keep the room open: it closes about ten minutes after the last call. */
export const renewRoom = async ({ code, secret }) => { await call('renew', { code, secret }); };

/** @returns {Promise<{ id: string, slot: number, name: { first, second, colour }, offer: string }[]>} who is at the door */
export async function pollRoom({ code, secret }) {
  const { knocks } = await call('poll', { code, secret });
  return knocks.filter((k) => !answered.has(k.id));
}

/** Let a friend in with this browser's answer, or turn them away with null. */
export async function answerKnock({ code, secret }, { id, slot }, sdp) {
  await call('answer', { code, secret, id, slot, sdp: sdp ?? null });
  answered.add(id);
}

/** Close the room. Never throws, and outlives the page: a room nobody closes runs out by itself. */
export const closeRoom = ({ code, secret }) => call('close', { code, secret }, { keepalive: true }).then(() => {}, () => {});

/**
 * @param {string} code
 * @param {{ name: { first: number, second: number, colour: number }, offer: string }} knock `name` is list indexes
 * @returns {Promise<object>} the ticket waitAnswer takes
 */
export async function knock(code, { name, offer }) {
  return (await call('knock', { code: normalizeCode(code), name, offer })).ticket;
}

/** @returns {Promise<{ state: 'waiting' | 'answer' | 'refused' | 'gone', sdp?: string }>} on `gone`, knock again */
export const waitAnswer = (ticket) => call('wait', ticket);

/** What to give RTCPeerConnection. Inside a live room it may hold a relay; it never fails, STUN alone is the least. */
export async function iceServers(code) {
  if (!code) return STUN_SERVERS;
  try {
    return (await call('ice', { code: normalizeCode(code) })).iceServers;
  } catch {
    return STUN_SERVERS;
  }
}

/** A typed or pasted code as the service knows it, or null when it cannot be one. */
export function normalizeCode(text) {
  const code = String(text ?? '').toUpperCase().replace(/[\s\p{Pd}]/gu, '');
  return CODE_SHAPE.test(code) ? code : null;
}

export const inviteLink = (code) => `${location.origin}/?join=${code}`;
