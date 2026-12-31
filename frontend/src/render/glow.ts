// glow.ts: the light that spreads from what is brighter than white. three's BloomNode draws it from half of the canvas, eleven passes with up to
// twenty-three reads a point, the finest of them for a blur that a quarter of the canvas holds as well: 57 MB of targets on a big laptop and 12 on a phone.
// This is the same glow, five rings of the same widths and weights each half as wide as the next, every one kept only as finely as its
// blur can show: a quarter of the memory and of the reads.
import { RenderTarget, Vector2, Vector3, Node, QuadMesh, NodeMaterial, NodeUpdateType, RendererUtils, HalfFloatType, type NodeBuilder, type NodeFrame, type Texture } from 'three/webgpu';
import { uniform, vec2, vec4, uv, texture, passTexture, context, luminance, smoothstep, min, max, float } from 'three/tsl';

// three's TSL types do not follow a chain of swizzles.
type N = any;

/** No point gives more than the sun's own face does (skyDriver.ts). The sun in a polished blade is hundreds of times as bright as white: with all of that
 *  let through, a sword held in the sun was a lamp. */
const BRIGHTEST = 4.2;
const quad = new QuadMesh(new NodeMaterial()), canvas = new Vector2();
/** Each ring: the share of the canvas it is kept at, how wide its blur is in texels of its own, and how much of the glow it is. BloomNode's are 4, 14, 40,
 *  104 and 256 points of the canvas wide; a texel's own width and the smoothing between texels are taken off here. */
const RINGS = [[1 / 4, 0.87, 1], [1 / 8, 1.6, 0.8], [1 / 16, 2.3, 0.6], [1 / 32, 3, 0.4], [1 / 64, 3.67, 0.2]] as const;

/** Reads for a blur `wide` texels wide: how far out each pair lies, and its weight. The first is the middle. One read lies between two texels and takes both,
 *  unless it is of a picture twice as fine (`singly`), where it would fall between two pairs and see neither. */
export function readsOf(wide: number, singly = false): [at: number, weight: number][] {
  const g = (i: number) => Math.exp(-0.5 * (i / wide) ** 2), reads: [number, number][] = [[0, g(0)]];
  for (let i = 1; i < wide * 3; i += singly ? 1 : 2) { const a = g(i), b = singly ? 0 : g(i + 1); reads.push([(i * a + (i + 1) * b) / (a + b), a + b]); }
  const all = reads.reduce((sum, [at, w]) => sum + (at ? 2 : 1) * w, 0);
  return reads.map(([at, w]) => [at, w / all]);
}

/** One way of a ring's blur: where its reads lie in texels, and the same as the shader takes them, (x, y, weight) in shares of the picture. */
interface Blur { material: NodeMaterial; to: RenderTarget; reads: [number, number][]; slots: { value: Vector3 }[] }
interface Ring { across: Blur; down: Blur }
/** The widest reads of the rings past the first: they are given as many, the spare ones weightless, so that all of them are one program and the card
 *  builds four in place of ten before the first picture. At an eighth of the canvas and less nobody can time a read. */
const MOST = [true, false].map((singly) => readsOf(RINGS.at(-1)![1], singly).length);

export class GlowNode extends Node {
  strength;
  threshold;
  /** Over how much more light the threshold opens. */
  smoothWidth = uniform(0.25);
  /** The frame it is taken from. */
  inputNode: N;
  private _bright = target('bright');
  private _rings: Ring[];
  private _full = uniform(new Vector2());
  private _pick = named('pick');
  private _join = named('join');
  /** Every pass's, for whoever builds them ahead. */
  materials: NodeMaterial[];
  /** How much of it shows: none until all its passes are built, for the frame to take. */
  shown = uniform(0);
  /** Not drawn, nor its passes asked for. */
  held = false;
  private _out: N;
  private _state: unknown;

  constructor(input: Node, strength: number, threshold: number) {
    super('vec4');
    this.inputNode = input;
    this.strength = uniform(strength);
    this.threshold = uniform(threshold);
    this.updateBeforeType = NodeUpdateType.FRAME;
    this._rings = RINGS.map((_, i) => {
      const way = (name: string, singly: boolean): Blur => {
        const reads = readsOf(RINGS[i]![1], singly);
        while (i > 0 && reads.length < MOST[singly ? 0 : 1]!) reads.push([1, 0]);
        return { material: named(`${name} ${i}`), to: target(`${name} ${i}`), reads, slots: reads.map(() => uniform(new Vector3()) as unknown as { value: Vector3 }) };
      };
      return { across: way('across', i > 0), down: way('down', false) };
    });
    this.materials = [this._pick, ...this._rings.flatMap(({ across, down }) => [across.material, down.material]), this._join];
    this._out = passTexture(this as N, this._rings[0].across.to.texture);
  }

  override updateBefore(frame: NodeFrame): undefined {
    if (this.held) return;
    const renderer = frame.renderer!;
    this._state = RendererUtils.resetRendererState(renderer, this._state as never);
    renderer.getDrawingBufferSize(canvas);
    this._full.value.set(1 / canvas.width, 1 / canvas.height);
    const sized = (t: RenderTarget, share: number) => t.setSize(Math.max(1, Math.round(canvas.width * share)), Math.max(1, Math.round(canvas.height * share)));
    sized(this._bright, RINGS[0][0]);
    RINGS.forEach(([share], i) => {
      const { across, down } = this._rings[i]!;
      sized(across.to, share); sized(down.to, share);
      across.reads.forEach(([at, w], k) => across.slots[k]!.value.set(at / across.to.width, 0, w));
      down.reads.forEach(([at, w], k) => down.slots[k]!.value.set(0, at / across.to.height, w));
    });
    const draw = (material: NodeMaterial, to: RenderTarget) => { quad.material = material; quad.name = material.name; renderer.setRenderTarget(to); quad.render(renderer); };
    draw(this._pick, this._bright);
    for (const { across, down } of this._rings) for (const { material, to } of [across, down]) draw(material, to);
    draw(this._join, this._rings[0]!.across.to); // which nobody reads any more this frame
    RendererUtils.restoreRendererState(renderer, this._state as never);
  }

  override setup(builder: NodeBuilder) {
    const shared = (builder as N).getSharedContext(), at: N = uv();
    const paints = (material: NodeMaterial, node: N) => {
      material.contextNode = context(shared) as N;
      // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
      material.fragmentNode = node;
      material.needsUpdate = true;
    };
    // Four reads over the sixteen points under a texel, each let through by its own light: one bright point among them still counts.
    const seen = ([x, y]: readonly [number, number]): N => {
      const c: N = this.inputNode.context({ getUV: () => at.add(vec2(x, y).mul(this._full as N)) }).rgb.toConst();
      const light: N = luminance(c).toConst();
      return c.mul(smoothstep(this.threshold as N, this.threshold.add(this.smoothWidth) as N, light)).mul(min(1, float(BRIGHTEST).div(max(light, 0.001))));
    };
    paints(this._pick, vec4(([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(seen).reduce((a, b) => a.add(b)).mul(0.25), 1));
    let from: Texture = this._bright.texture;
    for (const { across, down } of this._rings) {
      const blur = (what: Texture, { slots }: Blur): N => {
        const map: N = texture(what), [middle, ...pairs] = slots as unknown as N[];
        return pairs.reduce((sum: N, one) => sum.add(map.sample(at.add(one.xy)).rgb.add(map.sample(at.sub(one.xy)).rgb).mul(one.z)), map.sample(at).rgb.mul(middle.z));
      };
      paints(across.material, vec4(blur(from, across), 1));
      paints(down.material, vec4(blur(across.to.texture, down), 1));
      from = down.to.texture;
    }
    paints(this._join, vec4(this._rings.map(({ down }, i): N => (texture(down.to.texture) as N).sample(at).rgb.mul(RINGS[i]![2])).reduce((a, b) => a.add(b)).mul(this.strength), 1));
    return this._out;
  }

  override dispose() {
    super.dispose();
    this._bright.dispose();
    for (const { across, down } of this._rings) { across.to.dispose(); down.to.dispose(); }
    for (const m of this.materials) m.dispose();
  }
}

function target(name: string) {
  const t = new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
  t.texture.name = `Glow / ${name}`;
  return t;
}
function named(name: string) {
  const m = new NodeMaterial();
  m.name = `Glow.${name}`;
  return m;
}
