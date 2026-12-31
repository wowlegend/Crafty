// slip.ts: one small thing kept under a name that says nothing: whose a passkey or a code is, or that an answer was given already.
// The name is a keyed hash (cloud/keep.ts), so whoever reads what is kept here learns nothing from it.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';

export class Slip extends DurableObject<Env> {
  /** Keep `text`, for `ms` or until it is dropped. False when something is kept here already. */
  async put(text: string, ms?: number): Promise<boolean> {
    if (this.ctx.storage.kv.get('text') !== undefined) return false;
    this.ctx.storage.kv.put('text', text);
    if (ms) await this.ctx.storage.setAlarm(Date.now() + ms);
    return true;
  }
  async read(): Promise<string | null> { return this.ctx.storage.kv.get<string>('text') ?? null; }
  /** Change these fields of what is kept, and no other: two calls may be under way at once. With `ms` it is kept so long from now. */
  async mend(part: object, ms?: number) { const was = await this.read(); if (was !== null) this.ctx.storage.kv.put('text', JSON.stringify({ ...JSON.parse(was) as object, ...part })); if (was !== null && ms) await this.ctx.storage.setAlarm(Date.now() + ms); }
  async drop() { await this.ctx.storage.deleteAll(); }
  /** What is kept here, or `made` from now on when nothing was. */
  async once(made: string): Promise<string> { await this.put(made); return await this.read() ?? made; }
  /** One more, of at most `most` in `ms`; whether there was room. */
  async count(most: number, ms: number): Promise<boolean> {
    const n = this.ctx.storage.kv.get<number>('n') ?? 0;
    if (n >= most) return false;
    if (!n) await this.ctx.storage.setAlarm(Date.now() + ms);
    this.ctx.storage.kv.put('n', n + 1);
    return true;
  }
  override alarm() { return this.drop(); }
}
