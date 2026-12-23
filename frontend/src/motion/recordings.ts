// recordings.ts: which bodies move by recorded clips (motion/pack.ts), by the address of their model.
import huskUrl from '../render/models/mob-husk.glb?url';
import huskMoves from './packs/mob-husk.bin?url';
import { loadMotion, type Motion } from './pack.ts';

const RECORDED: Readonly<Record<string, string>> = { [huskUrl]: huskMoves };

/** The recorded moves of the model at `url`; null where it has none, or where they did not come: it then plays its own clips. */
export async function recordingOf(url: string): Promise<Motion | null> {
  const at = RECORDED[url];
  if (!at) return null;
  try { return await loadMotion(at); } catch (e) { console.warn('[character] moves failed', at, e); return null; }
}
