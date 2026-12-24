// pair.ts: carries two friends' words when their networks let no straight link through (src/net/relay.ts is their end). Both
// dial the same object, so they always find each other, and it lives as long as they talk: nobody has to turn to another server.
import { DurableObject } from 'cloudflare:workers';
import { ENDS } from '../api/_coop/relayEnds.js';
import { allowance, WORDS_PER_S } from '../src/net/allowance.ts';
import { cost, PRICE } from './budget.ts';
import type { Env } from './env.ts';
import { pay } from './purse.ts';

type Side = 'host' | 'friend';
const HELLO_MS = 6000;
/** One alone waits this long for the other, then is told to try again: before its page gives the socket up (src/net/relay.ts LATE_MS). */
const WAIT_MS = 6000;
/** The page takes a server that has said nothing for six seconds for dead. */
const HERE_MS = 2000;
/** One who has said nothing for this long is gone, as on Vercel (api/_coop/relay.js). There the browser is asked by a ping, which a
 *  server cannot send here, so it goes by the page, which says a beat a second: one that stood still for longer dials again. */
const DEAD_MS = 7000;
const MAX_WORD = 65536, MAX_STATE = 2048;
/** The day's carrying is counted in shares of this long, over everybody (Day). */
export const SHARE_MS = 5 * 60_000;
/** Twelve hours of pairs a day: under half of what the free plan's objects may run, so the worlds have the rest. */
export const SHARES_A_DAY = 144;

/** What a share is awake for costs, paid when it is taken; what is said in it is paid by so many words. */
const AWAKE = cost({ ms: SHARE_MS, asks: 4, rows: 6 }), WORDS = 20_000;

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
  /** Both have been told that the other is here. */
  #open = false;
  #look: ReturnType<typeof setInterval> | null = null;
  #share = 0;
  #words = 0;
  /** When each last said anything, and what it may still say. That is a side's, not a socket's: one shut out for a flood comes back to what it left. */
  #heard = { host: 0, friend: 0 };
  #past = { host: allowance(WORDS_PER_S, () => true), friend: allowance(WORDS_PER_S, () => true) };

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 });
    const { 0: theirs, 1: ws } = new WebSocketPair();
    ws.accept();
    ws.binaryType = 'arraybuffer';
    let side: Side | null = null, asked = false;
    const place = new URL(request.url).searchParams.get('to');
    const late = setTimeout(() => shut(ws, ENDS.again), HELLO_MS);
    const gone = (code: number) => { if (side && this.#at.get(side) === ws) { this.#at.delete(side); this.#end(code === ENDS.over ? code : ENDS.again); } };
    ws.addEventListener('close', ({ code }) => { clearTimeout(late); gone(code); });
    ws.addEventListener('error', () => gone(ENDS.again));
    ws.addEventListener('message', async ({ data }: MessageEvent) => {
      const long = typeof data === 'string' ? data.length > MAX_WORD : data.byteLength > MAX_STATE;
      if (side) {
        if (this.#at.get(side) !== ws) return;
        if (long || this.#past[side]() > 0) { shut(ws, ENDS.no); gone(ENDS.no); return; }
        this.#heard[side] = Date.now();
        if ((this.#words += 1) % WORDS === 0) void pay(this.env, 'friends', WORDS * PRICE.words).then((paid) => { if (!paid) this.#end(ENDS.spent, 'full'); });
        const other = this.#open && this.#at.get(side === 'host' ? 'friend' : 'host');
        if (other) say(other, data);
        return;
      }
      if (asked || long) { shut(ws, ENDS.no); return; }
      asked = true;
      clearTimeout(late);
      const hello = readHello(data);
      // One that could not be looked up may well have been let in: they come again.
      // One knock is one pair: the place they dialled is made of it, or one knock could open pairs until the day's carrying is used up.
      const mayMeet = !!hello && await placeOf(hello.code, hello.id) === place && await orNull(() => this.#door(hello.code).mayMeet(hello.code, hello.id));
      if (mayMeet === null) { shut(ws, ENDS.again, 'down'); return; }
      if (!mayMeet) { shut(ws, ENDS.no); return; }
      if (ws.readyState !== WebSocket.OPEN) return;
      // One of the two is back, so its line was dead, and nobody told the other: both begin again, and say what was not heard.
      if (this.#open) this.#end(ENDS.again);
      side = hello.side;
      const old = this.#at.get(side);
      this.#at.set(side, ws);
      if (old) shut(old, ENDS.again);
      await this.#meet(hello.code, hello.id, side, ws);
    });
    return new Response(null, { status: 101, webSocket: theirs });
  }

  #door(code: string) { return this.env.DOORS.get(this.env.DOORS.idFromName(code)); }

  async #meet(code: string, id: string, side: Side, ws: WebSocket) {
    if (this.#at.size < 2) {
      setTimeout(() => { if (this.#at.size < 2 && this.#at.get(side) === ws) this.#end(ENDS.again); }, WAIT_MS);
      return;
    }
    await this.#pay(code, id);
    if (this.#at.size < 2) return;
    this.#open = true;
    this.#heard.host = this.#heard.friend = Date.now();
    for (const to of this.#at.values()) say(to, '!ready');
    clearInterval(this.#look);
    this.#look = setInterval(() => {
      const now = Date.now();
      if (now - Math.min(this.#heard.host, this.#heard.friend) > DEAD_MS) { this.#end(ENDS.again); return; }
      for (const to of this.#at.values()) say(to, '!here');
      if (now - this.#share > SHARE_MS) void this.#pay(code, id);
    }, HERE_MS);
  }

  /** Theirs is a share of the day, or they are sent away. */
  async #pay(code: string, id: string) {
    if (Date.now() - this.#share > SHARE_MS) {
      this.#share = Date.now();
      const taken = await orNull(() => pay(this.env, 'friends', AWAKE)) && await orNull(() => this.env.DAYS.get(this.env.DAYS.idFromName(new Date().toISOString().slice(0, 10))).take());
      if (!taken) {
        this.#share = 0;
        if (taken === null) this.#end(ENDS.again, 'down'); else this.#end(ENDS.spent, 'full');
        return;
      }
    }
    // Known here for as long as they may come back, though the door is shut or has a new code by then.
    this.ctx.waitUntil(this.#door(code).met(code, id));
  }

  #end(why: number, because?: string) {
    this.#open = false;
    clearInterval(this.#look);
    for (const [side, ws] of [...this.#at]) { this.#at.delete(side); shut(ws, why, because); }
  }
}

/** What another object says, or null when it has a bad moment. */
async function orNull<T>(ask: () => Promise<T>): Promise<T | null> { try { return await ask(); } catch { return null; } }
const say = (ws: WebSocket, data: string | ArrayBuffer) => { try { ws.send(data); } catch { /* its close is on the way */ } };
const shut = (ws: WebSocket, why: number, because?: string) => { try { ws.close(why, because); } catch { /* closed already */ } };

/** The name of the place where the two of knock `id` meet (src/net/relay.ts placeOf). */
async function placeOf(code: string, id: string): Promise<string> {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${id}`)));
  return btoa(String.fromCharCode(...sum)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function readHello(data: unknown): { code: string; id: string; side: Side } | null {
  if (typeof data !== 'string' || data.length > 200) return null;
  try {
    const { code, id, side } = JSON.parse(data) ?? {};
    return typeof code === 'string' && typeof id === 'string' && (side === 'host' || side === 'friend') ? { code, id, side } : null;
  } catch { return null; }
}
