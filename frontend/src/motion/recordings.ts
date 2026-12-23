// recordings.ts: which bodies move by recorded clips (motion/pack.ts): a model with a pack of its own name in packs/.
import { loadMotion, type Motion } from './pack.ts';

const MODELS = import.meta.glob('../render/models/{boss,creature,form,hub,mob,pet}-*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const PACKS = import.meta.glob('./packs/{boss,creature,form,hub,mob,pet}-*.bin', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const named = (file: string) => file.slice(file.lastIndexOf('/') + 1, file.lastIndexOf('.'));
const MODEL_AT = new Map(Object.entries(MODELS).map(([file, url]) => [named(file), url]));
const RECORDED = new Map(Object.entries(PACKS).map(([file, pack]) => [MODEL_AT.get(named(file)), pack]));

/** The recorded moves of the model at `url`; null where it has none, or where they did not come: it then plays its own clips. */
export async function recordingOf(url: string): Promise<Motion | null> {
  const at = RECORDED.get(url);
  if (!at) return null;
  try { return await loadMotion(at); } catch (e) { console.warn('[character] moves failed', at, e); return null; }
}
