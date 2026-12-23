// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { CanvasText, CanvasTextComponent } = await import('../../src/render/canvasText.jsx');

/**
 * NAMETAGS (render/canvasText.jsx): the label is drawn into a canvas on a plane, on both renderers. jsdom has no 2D
 * canvas, so the canvas's context is a recorder: this reads what was drawn, in what colour, and where the plane sits.
 */

let calls;
beforeEach(() => {
  calls = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function getContext() {
    const ctx = {
      measureText: (t) => ({ width: t.length * 30 }),
      clearRect() {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(7) }),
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
    // Handed over as pixels: a copy of the canvas on the card would wait for all the card has to do.
    expect(m.material.map.isDataTexture).toBe(true);
    expect([m.material.map.image.width, m.material.map.image.height, m.material.map.image.data[0]]).toEqual([m.canvas.width, m.canvas.height, 7]);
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
});
