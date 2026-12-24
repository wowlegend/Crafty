// pair.ts: carries two friends' words when their networks let no straight link through (src/net/relay.ts is their end). Both
// dial the same object, so they always find each other, and it lives as long as they talk: nobody has to turn to another server.
import { DurableObject } from 'cloudflare:workers';
import { ENDS } from '../api/_coop/relayEnds.js';
import type { Env } from './env.ts';

type Side = 'host' | 'friend';
const HELLO_MS = 6000;
/** One alone waits this long for the other, then is told to try again. */
const WAIT_MS = 8000;
/** The page takes a server that has said nothing for six seconds for dead. */
const HERE_MS = 2000;
const MAX_WORD = 65536, MAX_STATE = 2048, MOST_A_SECOND = 400;
/** The day's carrying is counted in shares of this long, over everybody (Day). */
export const SHARE_MS = 5 * 60_000;
/** Twelve hours of pairs a day: under half of what the free plan's objects may run, so the worlds have the rest. */
export const SHARES_A_DAY = 144;

/** How much of today the relay has carried. One object a day. */
export class Day extends DurableObject<Env> {
  async take(): Promise<boolean> {
    const { kv } = this.ctx.storage, n = kv.get<number>('n') ?? 0;
    if (!n) await this.ctx.storage.setAlarm(Date.now() + 2 * 86_400_000);
    if (n >= SHARES_A_DAY) return false;
    kv.put('n', n + 1);
    return true;
  }
  override async alarm() { await this.ctx.storage.deleteAll(); }
}

export class Pair extends DurableObject<Env> {
  #at = new Map<Side, WebSocket>();
  #open = false;
  #timers: ReturnType<typeof setTimeout>[] = [];
  #share = 0;

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 });
    const { 0: theirs, 1: ws } = new WebSocketPair();
    ws.accept();
    ws.binaryType = 'arraybuffer';
    let side: Side | null = null, second = 0, n = 0, asked = false;
    const late = setTimeout(() => shut(ws, ENDS.again), HELLO_MS);
    ws.addEventListener('close', ({ code }) => { clearTimeout(late); if (side && this.#at.get(side) === ws) this.#gone(side, code); });
    ws.addEventListener('error', () => { if (side && this.#at.get(side) === ws) this.#gone(side, ENDS.again); });
    ws.addEventListener('message', async ({ data }: MessageEvent) => {
      const now = Date.now();
      if (now - second > 1000) { second = now; n = 0; }
      if ((n += 1) > MOST_A_SECOND || (typeof data === 'string' ? data.length > MAX_WORD : data.byteLength > MAX_STATE)) { shut(ws, ENDS.no); return; }
      if (side) { this.#other(side)?.send(data); return; }
      if (asked) return;
      asked = true;
      clearTimeout(late);
      const hello = readHello(data);
      if (!hello || !await this.env.DOORS.get(this.env.DOORS.idFromName(hello.code)).mayMeet(hello.code, hello.id)) { shut(ws, ENDS.no); return; }
      if (ws.readyState !== WebSocket.OPEN) return;
      side = hello.side;
      const old = this.#at.get(side);
      this.#at.set(side, ws);
      if (old) shut(old, ENDS.again); // the same browser again: its old way is dead, or about to be
      await this.#meet(hello.code, hello.id);
    });
    return new Response(null, { status: 101, webSocket: theirs });
  }

  #other(side: Side) { return this.#open ? this.#at.get(side === 'host' ? 'friend' : 'host') : undefined; }

  async #meet(code: string, id: string) {
    if (this.#at.size < 2) {
      const [ws] = this.#at.values();
      setTimeout(() => { if (this.#at.size < 2 && [...this.#at.values()].includes(ws)) shut(ws, ENDS.again); }, WAIT_MS);
      return;
    }
    const today = () => this.env.DAYS.get(this.env.DAYS.idFromName(new Date().toISOString().slice(0, 10))).take();
    if (Date.now() - this.#share > SHARE_MS) {
      if (!await today()) { this.#end(ENDS.spent); return; }
      this.#share = Date.now();
    }
    // Known here for as long as they may come back, though the door is shut or has a new code by then.
    this.ctx.waitUntil(this.env.DOORS.get(this.env.DOORS.idFromName(code)).met(code, id));
    if (this.#at.size < 2) return;
    this.#open = true;
    for (const ws of this.#at.values()) ws.send('!ready');
    this.#stop();
    this.#timers = [
      setInterval(() => { for (const ws of this.#at.values()) ws.send('!here'); }, HERE_MS),
      setInterval(async () => { if (await today()) this.#share = Date.now(); else this.#end(ENDS.spent); this.ctx.waitUntil(this.env.DOORS.get(this.env.DOORS.idFromName(code)).met(code, id)); }, SHARE_MS),
    ];
  }

  #gone(side: Side, code: number) {
    this.#at.delete(side);
    this.#open = false;
    this.#stop();
    this.#end(code === ENDS.over ? ENDS.over : ENDS.again);
  }
  #end(why: number) {
    this.#open = false;
    this.#stop();
    for (const [side, ws] of [...this.#at]) { this.#at.delete(side); shut(ws, why); }
  }
  #stop() { for (const t of this.#timers) clearInterval(t); this.#timers = []; }
}

const shut = (ws: WebSocket, why: number) => { try { ws.close(why); } catch { /* closed already */ } };

function readHello(data: unknown): { code: string; id: string; side: Side } | null {
  if (typeof data !== 'string' || data.length > 200) return null;
  try {
    const { code, id, side } = JSON.parse(data) ?? {};
    return typeof code === 'string' && typeof id === 'string' && (side === 'host' || side === 'friend') ? { code, id, side } : null;
  } catch { return null; }
}
