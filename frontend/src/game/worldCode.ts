// worldCode.ts: worlds as one piece of text, to carry from one browser's storage to another's with no account and no server:
// from Safari to the home screen icon, which iOS gives a storage of its own, from one address of the game to the other, from
// a phone to a computer. It fits behind the `#` of the game's own address, which no browser sends anywhere: whoever opens
// that link has the worlds (game/worldArrival.ts). Or it is kept as a file. The worlds it was made from are never touched.
//
// `CRAFTY1.` and then the worlds as JSON, deflated, in base64url. A build that writes another shape writes another number.
import type { WorldEntry, WorldSave } from './worldSaves.ts';
import { emptyPlaceholder, listWorlds, mintWorldId, readWorld, writeWorld, deleteWorld } from './worldSaves.ts';
import { SETTINGS_KEY } from './settingsPersist.ts';

const HEAD = 'CRAFTY1.';
/** More than any browser lets a page keep: a code that opens into more than this is not one of ours. */
const MOST = 60e6;
/** What a player has set and been taught, which a new home has not: never over an answer already given there. */
const HABITS = [SETTINGS_KEY, 'crafty_onboarded', 'crafty_controls_seen', 'crafty_controls_card_done', 'crafty_helm_taught', 'crafty_kite_told', 'crafty_swim_told'];

interface Parcel { worlds: { entry: WorldEntry; save: WorldSave }[]; habits: Record<string, string> }

const kept = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const through = (bytes: BlobPart, by: CompressionStream | DecompressionStream) => new Response(new Blob([bytes]).stream().pipeThrough(by));

function toText(bytes: Uint8Array) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** The game's address with `code` behind it: the worlds as a link. */
export const linkOf = (code: string, address = `${location.origin}/`) => `${address}#${code}`;

/** The worlds worth taking: what a plain visit would continue first, and none that nobody named or earned anything in. */
export const worldsWorthTaking = () => listWorlds().filter((w) => { const save = readWorld(w.id); return !!save && !emptyPlaceholder(w, save); }).map((w) => w.id);

/** The worlds `ids` as a code, or null when none of them reads. */
export async function packWorlds(ids: readonly string[]): Promise<string | null> {
  const worlds = listWorlds().filter((w) => ids.includes(w.id)).flatMap((entry) => { const save = readWorld(entry.id); return save ? [{ entry, save }] : []; });
  if (!worlds.length) return null;
  const parcel: Parcel = { worlds, habits: Object.fromEntries(HABITS.flatMap((key) => { const v = kept(key); return v === null ? [] : [[key, v]]; })) };
  const bytes = await through(JSON.stringify(parcel), new CompressionStream('deflate-raw')).arrayBuffer();
  return HEAD + toText(new Uint8Array(bytes));
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** What a text carries, or null for one that is no code of ours, or a broken one. Anything may stand round the code: a
 *  message it was sent in, the line breaks a mail put into it. */
async function open(text: string): Promise<Parcel | null> {
  const at = text.indexOf(HEAD);
  if (at < 0) return null;
  const code = /^[\w\s-]+/.exec(text.slice(at + HEAD.length))?.[0].replace(/\s+/g, '').replaceAll('-', '+').replaceAll('_', '/') ?? '';
  try {
    const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
    let size = 0;
    const guard = new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, out) { size += chunk.length; if (size > MOST) throw new Error('too much'); out.enqueue(chunk); } });
    const json: unknown = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(guard)).json();
    if (!isRecord(json) || !Array.isArray(json.worlds)) return null;
    const worlds = json.worlds.filter((w): w is Parcel['worlds'][number] => isRecord(w) && isRecord(w.entry) && isRecord(w.save) && typeof w.entry.id === 'string' && /^[\w-]{1,80}$/.test(w.entry.id));
    return worlds.length ? { worlds, habits: isRecord(json.habits) ? json.habits as Record<string, string> : {} } : null;
  } catch { return null; }
}

const metaOf = ({ name, created_at, saved_at }: WorldEntry) => ({ name, created_at, saved_at, is_owner: true });

/** What came of a code: the worlds that are here now for it, newest first, how many of them were here already, and how many
 *  the browser had no room for. Null for a text that carries none. */
export interface Landed { ids: string[]; had: number; full: number }

/** Bring a code's worlds in beside the ones that are here. Nothing here is written over: a world that has moved on in both
 *  places is kept twice. */
export async function landWorlds(text: string): Promise<Landed | null> {
  const parcel = await open(text);
  if (!parcel) return null;
  const fresh = listWorlds().length === 0;
  const landed: Landed = { ids: [], had: 0, full: 0 };
  // The last first: each one written goes to the head of the list, so the newest ends there. With room for some, those are
  // the ones to go: room is asked for from the newest.
  const got: { id: string; entry: WorldEntry; save: WorldSave }[] = [];
  for (const { entry, save } of parcel.worlds) {
    const here = readWorld(entry.id);
    if (here && here.saved_at === save.saved_at) { landed.had++; landed.ids.push(entry.id); continue; }
    const id = here || listWorlds().some((w) => w.id === entry.id) ? mintWorldId() : entry.id;
    if (!writeWorld(id, metaOf(entry), { ...save, id })) { deleteWorld(id); landed.full++; continue; }
    landed.ids.push(id);
    got.push({ id, entry, save });
  }
  for (const { id, entry, save } of got.toReversed()) writeWorld(id, metaOf(entry), { ...save, id });
  if (fresh && got.length) for (const key of HABITS) {
    const v = parcel.habits[key];
    if (typeof v !== 'string' || v.length > 4000) continue;
    try { localStorage.setItem(key, v); } catch { /* full: the worlds matter more */ }
  }
  return landed;
}

/** The code as a file, handed to the phone's share sheet where a finger is at work, or saved. Call it inside a press. */
export async function keepAsFile(code: string, byFinger: boolean): Promise<boolean> {
  const file = new File([code], 'crafty-worlds.txt', { type: 'text/plain' });
  if (byFinger && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch { return false; }
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}
