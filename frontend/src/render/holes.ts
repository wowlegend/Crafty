import type { WebGPURenderer } from 'three/webgpu';

// Leaves, far trees and cloth are pictures with holes in them, and a point that falls in a hole is dropped. But a card that drops a
// point goes on working it out, shadows, sky, lamps and fog, and throws the answer away: most of a leafy card is hole, so most
// of a tree's price was for nothing. So the shader ends where it drops a point. Beside an edge it still goes on: a texture finds
// its size by comparing a point with its neighbours in a square of four, so those four stop together or not at all.

const DROP = /if \( (.*) \) \{\s*discard;\s*\}/g;

/** A shader's text in which a point that is dropped is over. */
export function endAtHoles(flow: string) {
  let n = 0;
  return flow.replace(DROP, (_, gone: string) => {
    const hole = `hole${n++}`;
    return `let ${hole} = ${gone};
	let ${hole}Edge = fwidth( f32( ${hole} ) ) > 0.0;
	if ( ${hole} ) {
		discard;
		if ( ! ${hole}Edge ) { return output; }
	}`;
  });
}

/** What of three's WGSL builder is touched. */
interface Builder { _getWGSLFragmentCode(shader: { flow: string }): string }

/** Make three's WebGPU backend end every fragment shader where it drops its point. */
export function installHoles(renderer: WebGPURenderer) {
  const backend = renderer.backend as unknown as { createNodeBuilder(object: object, renderer: object): Builder };
  const make = backend.createNodeBuilder.bind(backend);
  backend.createNodeBuilder = (object, r) => {
    const b = make(object, r), plain = b._getWGSLFragmentCode.bind(b);
    b._getWGSLFragmentCode = (shader) => plain({ ...shader, flow: endAtHoles(shader.flow) });
    return b;
  };
}
