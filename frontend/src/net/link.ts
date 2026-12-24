// link.js — one friend's browser, connected straight to this one (WebRTC), as two pipes: `send` for things that must arrive
// in order, `sendFast` for state that the next packet replaces.
//
// Each side gathers its addresses first and swaps one offer for one answer (net/signal.js), so an introduction is two
// messages. A link that falls silent for SILENT_MS is closed here: a browser can take half a minute to notice, and an
// iPad that leaves the page never says so.

import type { Message } from './messages.ts';

const PIECE = 12000; // characters a reliable message is cut into: every browser's channel takes 16 KB
/** The longest word: a whole world. */
const MAX_TEXT = 8_000_000;
export const BEAT_MS = 1000;
export const SILENT_MS = 12000;
/** How long a page may say nothing while its browser still answers for it: a slow computer building the world is busy, not gone. */
export const BUSY_MS = 60000;
const GATHER_MS = 2500;
// What may still wait to leave when the next state is sent. The two pipes share one queue: 32 KB of old states on a link
// that loses one packet in twenty put everything, words that must arrive included, five seconds behind.
const WAITING = 1200;

/** The offers and answers wait for the addresses, but not for a STUN server that never replies. */
function gathered(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise<void>((done) => {
    const timer = setTimeout(done, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState !== 'complete') return;
      clearTimeout(timer);
      done();
    });
  });
}

/** What a link needs of an RTCDataChannel, so a test can stand in for one. */
export type Pipe = Pick<RTCDataChannel, 'readyState' | 'bufferedAmount' | 'binaryType'> & {
  send(data: string | ArrayBuffer): void;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: Event) => void) | null;
  onopen: ((event: Event) => void) | null;
};

export interface Link {
  send(msg: Message): void;
  sendFast(buf: ArrayBuffer): void;
  close(): void;
  /** Both pipes are up. */
  open: Promise<void>;
  /** The way there and back, ms. */
  rtt: number;
  /** When it was last sent a state (net/play.ts). */
  toldAt: number;
  /** The least time between two states, ms, where each one costs (net/relay.ts). */
  every?: number;
  /** It outlives a break of its line, after which all that was said meanwhile comes at once (net/relay.ts). */
  mends?: true;
  /** Its line is broken now, and it is at that. */
  mending?: boolean;
  /** It ended because the relay's day is used up. */
  spent?: boolean;
  /** The server put everybody out for a moment and has them back at once (an open world that ends for one line it could not close). */
  cut?: boolean;
  /** It never opened, and not for want of a way: nobody was at the other end. */
  alone?: boolean;
  /** What the wire itself says, for the browser spec: a page too busy to hear its messages looks like a slow network. */
  wire?(): Promise<{ ms: number; waiting: number[] }>;
  /** `msg` is whatever the other side sent that has a `t`. */
  onMessage: ((msg: { t: string }) => void) | null;
  onFast: ((buf: ArrayBuffer) => void) | null;
  onClose: (() => void) | null;
}

/** The two pipes over already made channels. */
export function makeLink({ safe, fast, end = () => {}, wired = () => false, server = false, now = () => performance.now(), longest = MAX_TEXT }: { safe: Pipe; fast: Pipe; end?: () => void; wired?: () => boolean; /** The other end is a server, which is never busy: its silence is a dead line, counted while this page was awake to hear it. */ server?: boolean; now?: () => number; longest?: number }): Link {
  let heardAt = now(), lookedAt = heardAt, quiet = 0;
  let closed = false, opened = false;
  let parts: string[] = [];
  let size = 0;
  fast.binaryType = 'arraybuffer';
  // What comes before anyone listens waits: the first word can arrive with the opening itself, ahead of the news of it.
  const early: { t: string }[] = [];
  let hear: Link['onMessage'] = null;
  const finish = () => {
    if (closed) return;
    closed = true;
    clearInterval(beat);
    try { end(); } catch { /* already gone */ }
    link.onClose?.();
  };
  const raw = (text: string) => {
    if (closed || safe.readyState !== 'open') return;
    try { safe.send(text); } catch { finish(); }
  };
  const beat = setInterval(() => {
    // An offer waits at the door for as long as the host takes to open it: that is no silence.
    if (!opened) return;
    const t = now();
    quiet = (heardAt > lookedAt ? 0 : quiet) + Math.min(t - Math.max(heardAt, lookedAt), BEAT_MS * 1.5);
    lookedAt = t;
    if ((server ? quiet : t - heardAt) > (wired() ? BUSY_MS : SILENT_MS)) finish();
    else raw(`p${now()}`);
  }, BEAT_MS);

  const link: Link = {
    rtt: 0, toldAt: -Infinity, onFast: null, onClose: null,
    get onMessage() { return hear; },
    set onMessage(fn) {
      hear = fn;
      for (let msg; hear && (msg = early.shift());) hear(msg);
    },
    send(msg) {
      const text = JSON.stringify(msg);
      for (let i = 0; i < text.length; i += PIECE) raw((i + PIECE < text.length ? '+' : '.') + text.slice(i, i + PIECE));
    },
    // Dropped, not queued, while the network has not taken the last ones: the next one says more.
    sendFast(buf) {
      if (closed || fast.readyState !== 'open' || fast.bufferedAmount > WAITING) return;
      try { fast.send(buf); } catch { /* the safe pipe decides when the link is over */ }
    },
    close: finish,
    open: new Promise((done) => {
      let left = 2;
      for (const ch of [safe, fast]) {
        const one = () => { if (--left === 0) { heardAt = now(); opened = true; done(); } };
        if (ch.readyState === 'open') one();
        else ch.onopen = one;
      }
    }),
  };

  // A piece starts with '+' when more follow and '.' when it is the last; a beat with 'p' and its echo with 'q'.
  safe.onmessage = ({ data }) => {
    heardAt = now();
    if (typeof data !== 'string') return;
    const tag = data[0];
    if (tag === 'p') { raw(`q${data.slice(1, 32)}`); return; }
    if (tag === 'q') {
      const ms = now() - Number(data.slice(1));
      if (ms >= 0 && ms < 60000) link.rtt = link.rtt ? link.rtt * 0.7 + ms * 0.3 : ms;
      return;
    }
    size += data.length;
    if (size > longest) { finish(); return; }
    parts.push(data.slice(1));
    if (tag === '+') return;
    const text = parts.join('');
    parts = [];
    size = 0;
    let msg = null;
    try { msg = JSON.parse(text); } catch { return; }
    if (msg && typeof msg === 'object' && typeof msg.t === 'string') { if (hear) hear(msg); else if (early.length < 100) early.push(msg); }
  };
  fast.onmessage = ({ data }) => {
    heardAt = now();
    if (data instanceof ArrayBuffer) link.onFast?.(data);
  };
  safe.onclose = finish;

  return link;
}

/** Both sides make both channels under agreed ids, so neither waits for the other to announce them. */
function connection(iceServers: RTCIceServer[]) {
  const pc = new RTCPeerConnection({ iceServers });
  const safe = pc.createDataChannel('safe', { negotiated: true, id: 0 });
  const fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  const link = makeLink({ safe, fast, end: () => pc.close(), wired: () => pc.connectionState === 'connected' });
  link.wire = async () => {
    const pair = [...(await pc.getStats()).values()].find((r) => r.type === 'candidate-pair' && r.nominated);
    return { ms: Math.round((pair?.currentRoundTripTime ?? 0) * 1000), waiting: [safe.bufferedAmount, fast.bufferedAmount] };
  };
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') link.close(); });
  return { pc, link };
}

/** A friend's side. */
export async function offerLink(iceServers: RTCIceServer[]) {
  const { pc, link } = connection(iceServers);
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  return { offer: pc.localDescription!.sdp, link, accept: (sdp: string) => pc.setRemoteDescription({ type: 'answer', sdp }) };
}

/** The host's side of an offer. */
export async function answerLink(iceServers: RTCIceServer[], offer: string) {
  const { pc, link } = connection(iceServers);
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: offer });
    await pc.setLocalDescription(await pc.createAnswer());
  } catch (err) {
    link.close();
    throw err;
  }
  await gathered(pc);
  return { answer: pc.localDescription!.sdp, link };
}
