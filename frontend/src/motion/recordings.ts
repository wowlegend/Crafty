// recordings.ts: which bodies move by recorded clips (motion/pack.ts), by the address of their model.
import bonepickerUrl from '../render/models/mob-bonepicker.glb?url';
import emberhuskUrl from '../render/models/mob-emberhusk.glb?url';
import huskUrl from '../render/models/mob-husk.glb?url';
import mossbruteUrl from '../render/models/mob-mossbrute.glb?url';
import bonepickerMoves from './packs/mob-bonepicker.bin?url';
import emberhuskMoves from './packs/mob-emberhusk.bin?url';
import huskMoves from './packs/mob-husk.bin?url';
import mossbruteMoves from './packs/mob-mossbrute.bin?url';
import { loadMotion, type Motion } from './pack.ts';

const RECORDED: Readonly<Record<string, string>> = {
  [huskUrl]: huskMoves, [bonepickerUrl]: bonepickerMoves, [emberhuskUrl]: emberhuskMoves, [mossbruteUrl]: mossbruteMoves,
};

/** The recorded moves of the model at `url`; null where it has none, or where they did not come: it then plays its own clips. */
export async function recordingOf(url: string): Promise<Motion | null> {
  const at = RECORDED[url];
  if (!at) return null;
  try { return await loadMotion(at); } catch (e) { console.warn('[character] moves failed', at, e); return null; }
}
