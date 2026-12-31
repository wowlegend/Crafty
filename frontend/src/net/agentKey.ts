// agentKey.ts: a key by which somebody's AI agent plays in the open worlds (cloud/keep.ts agentKey). It is this browser's: whoever has it can stop the agent.
import { readCard } from './card.ts';

const KEPT = 'crafty.agentKey';
export type NoKey = 'offline' | 'slow' | 'busy' | 'spent';

/** Whether AI agents may play here. */
export const agentsPlay = () => fetch('/api/agent', { cache: 'no-store' }).then((r) => r.status === 405);
export function keptKey(): string | null { try { return localStorage.getItem(KEPT); } catch { return null; } }
const keep = (key: string | null) => { try { if (key) localStorage.setItem(KEPT, key); else localStorage.removeItem(KEPT); } catch { /* storage blocked: it is on the screen */ } };

async function ask(body: object): Promise<{ key?: unknown; error?: unknown; ok: boolean }> {
  const res = await fetch('/api/agent?own', { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { ...(await res.json().catch(() => ({})) as object), ok: res.ok };
}
export async function makeKey(): Promise<{ key: string } | { no: NoKey }> {
  try {
    const { key, error } = await ask({ make: true, card: readCard() });
    if (typeof key !== 'string') return { no: error === 'busy' || error === 'slow' || error === 'spent' ? error : 'offline' };
    keep(key);
    return { key };
  } catch { return { no: 'offline' }; }
}
/** It plays no more. False when the server did not hear it: the key stays good then, and stays here. `anew`: another is kept here already. */
export async function endKey(key: string, anew = false): Promise<boolean> {
  const ok = await ask({ stop: key }).then((r) => r.ok, () => false);
  if (ok && !anew) keep(null);
  return ok;
}
