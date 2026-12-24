import { ViewportTextureNode, FramebufferTexture, DepthTexture, NodeUpdateType } from 'three/webgpu';
import { float } from 'three/tsl';
import type { Node, NodeFrame, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';

// The picture so far, for a surface that shows what stands behind it (the water). three's own viewportSharedTexture(uv)
// and viewportDepthTexture(uv) each copy the whole picture, and end and restart the pass to do it: the sea asked eleven
// times a frame. Here every read of one node shares one copy a render, and the temporal chain, which draws the opaque
// world on its own, hands both copies over between its two draws (handOver), so the second is never broken off.

/** three keeps the texture of a render target here; `referenceNode` is the node that a sampled copy reads through. */
class Behind extends ViewportTextureNode {
  declare getTextureForReference: (target: RenderTarget) => Texture & { image: { width: number; height: number } };
  /** Set when a surface asked for this frame's copy, until handOver has made the next one ahead of it. */
  asked = false;
  /** The target whose copy is already made. */
  given: RenderTarget | null = null;

  override updateBefore(frame: NodeFrame) {
    const base = this.getBase() as unknown as Behind;
    base.asked = true;
    const target = frame.renderer!.getRenderTarget();
    if (base.given !== null && base.given === target) return undefined;
    if (target) alike(base.getTextureForReference(target), target);
    return super.updateBefore(frame);
  }
}

/** A copy is made in the format of what it copies: three takes over the type and not this. */
const alike = (copy: Texture, { texture }: RenderTarget) => { if (!(copy as DepthTexture).isDepthTexture) copy.internalFormat = texture.internalFormat; };

const make = (texture: Texture | null = null) => {
  const node = new Behind(undefined, null, texture as FramebufferTexture | null);
  node.updateBeforeType = NodeUpdateType.RENDER;
  return node;
};
const colour = make(), depth = make(new DepthTexture(1, 1) as unknown as Texture), sunk = make();

/** The colour behind, before anything see-through was drawn. */
export const colourBehind = (uv: Node) => colour.sample(uv).level(float(0));
/** Its depth, as the buffer holds it. */
export const depthBehind = (uv: Node) => depth.sample(uv);
/** The colour behind with the water over the eye already in it: the surface seen from beneath is drawn after that. */
export const colourBehindSunk = (uv: Node) => sunk.sample(uv).level(float(0));

/** Copies `target`, the opaque world, for the surfaces about to draw over it. Call the result once they have. */
export function handOver(renderer: WebGPURenderer, target: RenderTarget): () => void {
  const three = renderer as unknown as { _currentRenderContext: object | null };
  const was = renderer.getRenderTarget(), context = three._currentRenderContext;
  renderer.setRenderTarget(target);
  three._currentRenderContext = null; // or three copies what the frame's last full-screen draw is drawing into
  try {
    for (const node of [colour, depth]) {
      if (!node.asked) continue;
      node.asked = false;
      const to = node.getTextureForReference(target);
      alike(to, target);
      if (to.image.width !== target.width || to.image.height !== target.height) {
        to.image.width = target.width;
        to.image.height = target.height;
        to.needsUpdate = true;
      }
      renderer.copyFramebufferToTexture(to as unknown as FramebufferTexture);
      node.given = target;
    }
  } finally {
    three._currentRenderContext = context;
    renderer.setRenderTarget(was);
  }
  return () => { colour.given = depth.given = null; };
}
