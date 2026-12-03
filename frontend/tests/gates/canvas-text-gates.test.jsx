// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei's <Text> stands in as a named group: troika needs a font and a worker this environment does not have.
vi.mock('@react-three/drei', async () => {
  const R = await import('react');
  return { Text: R.forwardRef(function Text(_props, ref) { return R.createElement('group', { ref, name: 'drei-text' }); }) };
});
const { mountR3F } = await import('./_r3f.jsx');
const { CanvasText, CanvasTextComponent } = await import('../../src/render/canvasText.jsx');
const { Text, setTextComponent, textComponent } = await import('../../src/render/Text.jsx');

/**
 * NAMETAGS UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). drei's <Text>
 * is troika's SDF glyphs, drawn by an onBeforeCompile patch three's WebGPURenderer does not run: every mob's nametag
 * would be a blank quad. render/canvasText.jsx draws the label into a canvas on a plane. jsdom has no 2D canvas, so the
 * canvas's context is a recorder: the gate reads what was drawn, in what colour, and where the plane sits.
 */

let calls;
beforeEach(() => {
  calls = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function getContext() {
    const ctx = {
      measureText: (t) => ({ width: t.length * 30 }),
      clearRect() {},
      strokeText: (t, x, y) => calls.push({ op: 'stroke', t, style: ctx.strokeStyle, lineWidth: ctx.lineWidth, x, y }),
      fillText: (t, x, y) => calls.push({ op: 'fill', t, style: ctx.fillStyle, x, y }),
    };
    return ctx;
  });
});
afterEach(() => vi.restoreAllMocks());

const nametag = () => Object.assign(new CanvasText(), { fontSize: 0.34, anchorX: 'center', anchorY: 'bottom', outlineWidth: 0.02, outlineColor: '#1A1206' });

describe('the canvas text', () => {
  it('draws the label in its colour over its outline, centred in the canvas', () => {
    const m = nametag();
    m.text = 'Brute';
    m.color = '#FF6B6B';
    m.sync();
    const [stroke, fill, ...rest] = calls;
    expect(rest).toEqual([]);
    expect([stroke.op, stroke.t, stroke.style, fill.op, fill.t, fill.style]).toEqual(['stroke', 'Brute', new THREE.Color('#1A1206').getStyle(), 'fill', 'Brute', new THREE.Color('#FF6B6B').getStyle()]);
    // The outline is outlineWidth metres each side of the glyph, at the canvas's scale of 64 px per em of fontSize.
    expect(stroke.lineWidth).toBeCloseTo((0.02 / 0.34) * 64 * 2, 6);
    expect([fill.x, fill.y]).toEqual([m.canvas.width / 2, m.canvas.height / 2]);
    expect(m.material.map.image).toBe(m.canvas);
    expect([m.material.side, m.material.transparent]).toEqual([THREE.DoubleSide, true]);
  });

  it('is fontSize tall per em, centred across and standing on its anchor', () => {
    const m = nametag();
    m.text = 'Brute';
    m.sync();
    m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox;
    const perPx = 0.34 / 64;
    expect(max.x - min.x).toBeCloseTo(m.canvas.width * perPx, 6);
    expect(max.y - min.y).toBeCloseTo(m.canvas.height * perPx, 6);
    expect(min.x).toBeCloseTo(-max.x, 6);
    expect(min.y).toBeCloseTo(0, 6);
    expect(m.canvas.width).toBeGreaterThan(5 * 30);
  });

  it('redraws before the next draw when the game writes a new label or colour, and only then', () => {
    const m = nametag();
    m.text = 'Brute';
    m.color = '#FFFFFF';
    m.onBeforeRender();
    const version = m.material.map.version;
    calls.length = 0;
    m.onBeforeRender();
    m.text = 'Brute';
    m.onBeforeRender();
    expect(calls, 'an unchanged label is redrawn every frame').toEqual([]);
    m.color = '#FF6B6B';
    m.onBeforeRender();
    expect(calls.at(-1)).toMatchObject({ op: 'fill', t: 'Brute', style: new THREE.Color('#FF6B6B').getStyle() });
    expect(m.material.map.version).toBeGreaterThan(version);
    m.text = 'Brute Captain';
    m.onBeforeRender();
    expect(calls.at(-1)).toMatchObject({ op: 'fill', t: 'Brute Captain' });
  });
});

describe('the text component', () => {
  it('shows its children, takes the props, hands its mesh to a ref, and frees its texture when it goes', async () => {
    const ref = React.createRef();
    const h = await mountR3F(
      <CanvasTextComponent ref={ref} fontSize={0.34} anchorX="center" anchorY="bottom" outlineWidth={0.02} outlineColor="#1A1206" position={[0, 0.2, 0]}>
        skeleton
      </CanvasTextComponent>,
    );
    const m = ref.current;
    expect(m).toBeInstanceOf(CanvasText);
    expect(m.parent).toBe(h.three().scene);
    expect([m.text, m.fontSize, m.anchorY, m.position.y]).toEqual(['skeleton', 0.34, 'bottom', 0.2]);
    expect(calls.at(-1)).toMatchObject({ op: 'fill', t: 'skeleton' });
    const freed = vi.spyOn(m.material.map, 'dispose');
    await h.unmount();
    expect(freed).toHaveBeenCalled();
  });

  it('the game\'s <Text> is the canvas one only in a WebGPU canvas, once that renderer installs it', async () => {
    const dreiDefault = textComponent();
    const mount = async (webgpu) => {
      const ref = React.createRef();
      const h = await mountR3F(<Text ref={ref} fontSize={0.34}>wolf</Text>, { webgpu });
      const out = ref.current instanceof CanvasText ? 'canvas' : ref.current?.name;
      await h.unmount();
      return out;
    };
    expect([await mount(false), await mount(true)]).toEqual(['drei-text', 'drei-text']);
    setTextComponent(CanvasTextComponent);
    try {
      expect(await mount(true)).toBe('canvas');
      expect(await mount(false), 'a WebGL canvas draws troika\'s text, which it can').toBe('drei-text');
    } finally {
      setTextComponent(dreiDefault);
    }
  });
});
