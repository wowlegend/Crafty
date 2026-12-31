// tally.ts: how many came how far today (src/utils/counts.ts), added up. One row a day and word: no player, no address, no time but the day.
// Who looks after the site reads it by Cloudflare's own door: `SELECT * FROM counts` on the one object of this class, by POST /accounts/{account}/workers/
// durable_objects/namespaces/{the namespace of Tally}/query/v2.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';

/** The most that is written in a day: some ten cents' worth past what the plan holds, and far inside it. Nothing more is counted that day. */
const MOST = 20_000;

export class Tally extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS counts (day TEXT, word TEXT, n INTEGER, PRIMARY KEY (day, word)) WITHOUT ROWID');
  }
  /** So many more said each word. False when the day has had all it may. */
  add(words: Record<string, number>): boolean {
    const { sql } = this.ctx.storage, day = new Date().toISOString().slice(0, 10), one = (word: string, n: number) => sql.exec<{ n: number }>('INSERT INTO counts VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n RETURNING n', day, word, n).one().n;
    if ((sql.exec<{ n: number }>("SELECT n FROM counts WHERE day = ? AND word = 'writes'", day).toArray()[0]?.n ?? 0) >= MOST) return false;
    one('writes', 1);
    for (const [word, n] of Object.entries(words)) one(word, n);
    return true;
  }
}
