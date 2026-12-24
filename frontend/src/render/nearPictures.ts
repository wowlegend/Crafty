// nearPictures.ts: the graphics chip holds a body's pictures whole only while somebody is near it. Of a kind that nobody has
// been near for a while it keeps the small steps, about a sixtieth of the whole, which are all that a body that far off
// shows; coming near brings the rest back from where the browser parks them (render/letGo.ts), and they are swapped in one go.
// A body asks for its own (wantPictures); a hand, a weapon and a hero never do, so theirs stay whole.
import type { CompressedTexture, CompressedTextureMipmap } from 'three';
import { letGo, type Copy } from './letGo.ts';

/** How near the camera has to be to a body, metres. Past it a grown man is under sixty pixels tall on a phone, and SMALL_PX has more than that. */
export const WHOLE_M = 50;
const SMALL_PX = 128;
/** Every LOOK_MS a look at who was asked for; a kind that wasn't for so many LOOKS goes small. A page out of sight doesn't count. */
const LOOK_MS = 5000, LOOKS = 4;

interface Picture { shown: CompressedTexture; whole: CompressedTextureMipmap[]; small: CompressedTextureMipmap[]; copy: Copy }
interface Kind { pictures: Picture[]; whole: boolean; coming: boolean; idle: number }
const kinds = new Map<object, Kind>();

const STAYS: Copy = { here: () => true, drop() {}, bring: async () => {} };
/** Another size is another texture to the card, so the old one goes at once. */
function show(t: CompressedTexture, steps: CompressedTextureMipmap[], copy: Copy) {
  t.dispose();
  t.mipmaps = steps;
  t.image = { width: steps[0]!.width, height: steps[0]!.height } as typeof t.image;
  letGo(t, copy);
  t.needsUpdate = true;
}

/** `shown`, a picture of `model` whose steps `copy` lets go and brings back, may go small. */
export function mayGoSmall(model: object, shown: CompressedTexture, copy: Copy) {
  const whole = shown.mipmaps as CompressedTextureMipmap[], small = whole.filter((s) => s.width <= SMALL_PX && s.height <= SMALL_PX).map((s) => ({ ...s }));
  let kind = kinds.get(model);
  if (!kind) kinds.set(model, kind = { pictures: [], whole: true, coming: false, idle: -Infinity });
  kind.pictures.push({ shown, whole, small, copy });
}

async function bringBack(kind: Kind) {
  kind.coming = true;
  try {
    await Promise.all(kind.pictures.map((p) => p.copy.bring()));
    for (const p of kind.pictures) show(p.shown, p.whole, p.copy);
    kind.whole = true;
    kind.coming = false;
  } catch (error) {
    console.warn('A body keeps its small pictures for now:', error);
    setTimeout(() => { kind.coming = false; }, 10_000); // asked again in the next frame it would be refused again
  }
}

let looking: ReturnType<typeof setInterval> | undefined;
/** Somebody is within WHOLE_M of a body of `model`: its pictures are wanted whole. */
export function wantPictures(model: object) {
  const kind = kinds.get(model);
  if (!kind) return;
  kind.idle = 0;
  if (!kind.whole && !kind.coming) void bringBack(kind);
  looking ??= setInterval(() => {
    if (globalThis.document?.hidden) return;
    for (const k of kinds.values()) if (++k.idle > LOOKS && k.whole) {
      k.whole = false;
      for (const p of k.pictures) show(p.shown, p.small, STAYS);
    }
  }, LOOK_MS);
}
