// standsStill.ts: a batch whose every piece lies where its corners say. three looks each corner's place up in two pictures of numbers and turns it by the
// matrix it finds there; the land's is the same for all and moves nothing. Without the look-ups its two programs are built a third of a second
// sooner on a Mac, and no corner of the land waits for them in any frame.
import { NodeMaterial, type NodeBuilder, type NodeFrame } from 'three/webgpu';
import { OnObjectUpdate } from 'three/tsl';
import type { BatchedMesh, Camera } from 'three';

/** `standsStill`: item 0's identity for all of its pieces (world/landMesh.ts). */
export type StillBatch = Omit<BatchedMesh, 'isBatchedMesh'> & { isBatchedMesh: boolean; readonly standsStill?: true; _updateDrawParameters(camera: Camera): void };

let installed = false;
export function installStandsStill() {
  if (installed) return;
  installed = true;
  const P = NodeMaterial.prototype as unknown as { setupPosition(builder: NodeBuilder): unknown }, real = P.setupPosition;
  P.setupPosition = function setupPosition(builder) {
    const batch = builder.object as unknown as StillBatch;
    if (!batch.standsStill) return real.call(this, builder);
    batch.isBatchedMesh = false;
    try { return real.call(this, builder); } finally {
      batch.isBatchedMesh = true;
      // What three's own look-up does besides, and must do there: after the shadow map this draw waited for, which has ranges of its own.
      OnObjectUpdate(({ object, camera }: NodeFrame) => { (object as unknown as StillBatch)._updateDrawParameters(camera!); });
    }
  };
}
