// recordings.ts: which bodies move by recorded clips (motion/pack.ts), by the address of their model.
import boarUrl from '../render/models/mob-boar.glb?url';
import bonepickerUrl from '../render/models/mob-bonepicker.glb?url';
import duskhoundUrl from '../render/models/mob-duskhound.glb?url';
import emberhuskUrl from '../render/models/mob-emberhusk.glb?url';
import bullUrl from '../render/models/form-bull.glb?url';
import golemUrl from '../render/models/form-golem.glb?url';
import gloamUrl from '../render/models/boss-gloam.glb?url';
import huskUrl from '../render/models/mob-husk.glb?url';
import mossbruteUrl from '../render/models/mob-mossbrute.glb?url';
import oxUrl from '../render/models/mob-ox.glb?url';
import siltwardenUrl from '../render/models/mob-siltwarden.glb?url';
import stormGrownUrl from '../render/models/pet-storm-grown.glb?url';
import stormMotherUrl from '../render/models/pet-storm-mother.glb?url';
import stormPupUrl from '../render/models/pet-storm-pup.glb?url';
import stormYouthUrl from '../render/models/pet-storm-youth.glb?url';
import boarMoves from './packs/mob-boar.bin?url';
import bonepickerMoves from './packs/mob-bonepicker.bin?url';
import duskhoundMoves from './packs/mob-duskhound.bin?url';
import emberhuskMoves from './packs/mob-emberhusk.bin?url';
import bullMoves from './packs/form-bull.bin?url';
import golemMoves from './packs/form-golem.bin?url';
import gloamMoves from './packs/boss-gloam.bin?url';
import huskMoves from './packs/mob-husk.bin?url';
import mossbruteMoves from './packs/mob-mossbrute.bin?url';
import oxMoves from './packs/mob-ox.bin?url';
import siltwardenMoves from './packs/mob-siltwarden.bin?url';
import stormGrownMoves from './packs/pet-storm-grown.bin?url';
import stormMotherMoves from './packs/pet-storm-mother.bin?url';
import stormPupMoves from './packs/pet-storm-pup.bin?url';
import stormYouthMoves from './packs/pet-storm-youth.bin?url';
import { loadMotion, type Motion } from './pack.ts';

const RECORDED: Readonly<Record<string, string>> = {
  [bullUrl]: bullMoves, [golemUrl]: golemMoves,
  [boarUrl]: boarMoves, [bonepickerUrl]: bonepickerMoves, [duskhoundUrl]: duskhoundMoves,
  [emberhuskUrl]: emberhuskMoves, [gloamUrl]: gloamMoves, [huskUrl]: huskMoves, [mossbruteUrl]: mossbruteMoves,
  [oxUrl]: oxMoves, [siltwardenUrl]: siltwardenMoves, [stormGrownUrl]: stormGrownMoves, [stormMotherUrl]: stormMotherMoves,
  [stormPupUrl]: stormPupMoves, [stormYouthUrl]: stormYouthMoves,
};

/** The recorded moves of the model at `url`; null where it has none, or where they did not come: it then plays its own clips. */
export async function recordingOf(url: string): Promise<Motion | null> {
  const at = RECORDED[url];
  if (!at) return null;
  try { return await loadMotion(at); } catch (e) { console.warn('[character] moves failed', at, e); return null; }
}
