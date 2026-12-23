// link.js — one friend's browser, connected straight to this one (WebRTC), as two pipes: `send` for things that must arrive
// in order, `sendFast` for state that the next packet replaces.
//
// Each side gathers its addresses first and swaps one offer for one answer (net/signal.js), so an introduction is two
// messages. A link that falls silent for SILENT_MS is closed here: a browser can take half a minute to notice, and an
// iPad that leaves the page never says so.

const PIECE = 12000; // characters a reliable message is cut into: every browser's channel takes 16 KB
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
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((done) => {
    const timer = setTimeout(done, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState !== 'complete') return;
      clearTimeout(timer);
      done();
    });
  });
}

/**
 * The two pipes over already made channels. `safe` and `fast` are RTCDataChannels or anything shaped like them (tests).
 * @returns {{ send: (msg: object) => void, sendFast: (buf: ArrayBuffer) => void, close: () => void, rtt: number,
 *   onMessage: ?(msg: object) => void, onFast: ?(buf: ArrayBuffer) => void, onClose: ?() => void, open: Promise<void> }}
 */
export function makeLink({ safe, fast, end = () => {}, wired = () => false, now = () => performance.now() }) {
  let heardAt = now();
  let closed = false;
  let parts = [];
  let size = 0;
  fast.binaryType = 'arraybuffer';
  // What comes before anyone listens waits: the first word can arrive with the opening itself, ahead of the news of it.
  const early = [];
  let hear = null;
  const link = {
    rtt: 0, onFast: null, onClose: null,
    get onMessage() { return hear; },
    set onMessage(fn) { hear = fn; while (hear && early.length) hear(early.shift()); },
  };

  const finish = () => {
    if (closed) return;
    closed = true;
    clearInterval(beat);
    try { end(); } catch { /* already gone */ }
    link.onClose?.();
  };
  const raw = (text) => {
    if (closed || safe.readyState !== 'open') return;
    try { safe.send(text); } catch { finish(); }
  };
  const beat = setInterval(() => {
    if (now() - heardAt > (wired() ? BUSY_MS : SILENT_MS)) finish();
    else raw(`p${now()}`);
  }, BEAT_MS);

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
    if (size > MAX_TEXT) { finish(); return; }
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

  link.send = (msg) => {
    const text = JSON.stringify(msg);
    for (let i = 0; i < text.length; i += PIECE) raw((i + PIECE < text.length ? '+' : '.') + text.slice(i, i + PIECE));
  };
  // Dropped, not queued, while the network has not taken the last ones: the next one says more.
  link.sendFast = (buf) => {
    if (closed || fast.readyState !== 'open' || fast.bufferedAmount > WAITING) return;
    try { fast.send(buf); } catch { /* the safe pipe decides when the link is over */ }
  };
  link.close = finish;
  link.open = new Promise((done) => {
    let left = 2;
    for (const ch of [safe, fast]) {
      const one = () => { if (--left === 0) { heardAt = now(); done(); } };
      if (ch.readyState === 'open') one();
      else ch.onopen = one;
    }
  });
  return link;
}

/** Both sides make both channels under agreed ids, so neither waits for the other to announce them. */
function connection(iceServers) {
  const pc = new RTCPeerConnection({ iceServers });
  const safe = pc.createDataChannel('safe', { negotiated: true, id: 0 });
  const fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  const link = makeLink({ safe, fast, end: () => pc.close(), wired: () => pc.connectionState === 'connected' });
  /** What the wire itself says, for the browser spec: a page too busy to hear its messages looks like a slow network. */
  link.wire = async () => {
    const pair = [...(await pc.getStats()).values()].find((r) => r.type === 'candidate-pair' && r.nominated);
    return { ms: Math.round((pair?.currentRoundTripTime ?? 0) * 1000), waiting: [safe.bufferedAmount, fast.bufferedAmount] };
  };
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') link.close(); });
  return { pc, link };
}

/** A friend's side: { offer, link, accept(sdp) }. */
export async function offerLink(iceServers) {
  const { pc, link } = connection(iceServers);
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  return { offer: pc.localDescription.sdp, link, accept: (sdp) => pc.setRemoteDescription({ type: 'answer', sdp }) };
}

/** The host's side of an offer: { answer, link }. */
export async function answerLink(iceServers, offer) {
  const { pc, link } = connection(iceServers);
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: offer });
    await pc.setLocalDescription(await pc.createAnswer());
  } catch (err) {
    link.close();
    throw err;
  }
  await gathered(pc);
  return { answer: pc.localDescription.sdp, link };
}
