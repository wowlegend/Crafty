import React, { forwardRef, useState, useLayoutEffect, useEffect } from 'react';
import * as THREE from 'three';
import { UI } from '../theme/tokens.js';

// The game's nametags. drei's <Text> (troika) asks cdn.jsdelivr.net which font holds each letter before it draws one, and
// suspends until it is answered: a player whose network refuses that host never got any ground, because the terrain waits
// under the same Suspense. It also draws through onBeforeCompile, which three's WebGPURenderer does not run. This draws
// the label into a canvas on a plane, in the game's display face, which its page has loaded already (theme/fonts.css). The props (font size in
// metres, the anchor, the outline) mean what they mean to troika.

// Canvas pixels per em: sharp at a nametag's size on screen, small enough to redraw when a label changes.
const FONT_PX = 64;
const FONT = `600 ${FONT_PX}px ${UI.type.family.display}`;
const ANCHOR_X = { left: 0.5, center: 0, right: -0.5 };
const ANCHOR_Y = { bottom: 0.5, middle: 0, top: -0.5 };

/**
 * A plane that shows `text` in `color`, outlined in `outlineColor`. Like troika's Text, `text` and `color` may be
 * written at any time and the label is redrawn before the next draw, once, and only if one of them changed.
 */
export class CanvasText extends THREE.Mesh {
  constructor() {
    const canvas = document.createElement('canvas');
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    // White, both sides, blended, and the same words in mist, at noon and at night.
    super(new THREE.PlaneGeometry(0, 0), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.canvas = canvas;
    this.fontSize = 0.1;
    this.anchorX = 'center';
    this.anchorY = 'middle';
    this.outlineWidth = 0;
    this.outlineColor = 0x000000;
    this._text = '';
    this._color = 0xffffff;
    this._drawn = null;
  }

  get text() { return this._text; }

  set text(v) { this._text = v == null ? '' : String(v); }

  get color() { return this._color; }

  set color(v) { this._color = v; }

  onBeforeRender() {
    this.sync();
  }

  /** Redraws the label if what it shows has changed since the last draw. */
  sync() {
    const c = new THREE.Color(this._color).getStyle();
    const o = new THREE.Color(this.outlineColor).getStyle();
    const key = [this._text, c, o, this.fontSize, this.outlineWidth, this.anchorX, this.anchorY].join('\u0001');
    if (key === this._drawn) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this._drawn = key;
    const outlinePx = (this.outlineWidth / this.fontSize) * FONT_PX;
    const pad = Math.ceil(outlinePx) + 2;
    ctx.font = FONT;
    const w = Math.ceil(ctx.measureText(this._text).width) + pad * 2;
    const h = Math.ceil(FONT_PX * 1.2) + pad * 2;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      // A texture keeps the size it was first uploaded at; a new size needs a new upload.
      this.material.map.dispose();
    }
    ctx.clearRect(0, 0, w, h);
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (outlinePx > 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = outlinePx * 2;
      ctx.strokeStyle = o;
      ctx.strokeText(this._text, w / 2, h / 2);
    }
    ctx.fillStyle = c;
    ctx.fillText(this._text, w / 2, h / 2);
    this.material.map.needsUpdate = true;
    const s = this.fontSize / FONT_PX;
    const geometry = new THREE.PlaneGeometry(w * s, h * s);
    geometry.translate((ANCHOR_X[this.anchorX] ?? 0) * w * s, (ANCHOR_Y[this.anchorY] ?? 0) * h * s, 0);
    this.geometry.dispose();
    this.geometry = geometry;
  }

  dispose() {
    this.geometry.dispose();
    this.material.map.dispose();
    this.material.dispose();
  }
}

/** drei's <Text>, as the game uses it, on a CanvasText: the label is `text` or the children. */
export const CanvasTextComponent = forwardRef(function CanvasTextComponent({
  children, text, fontSize = 1, anchorX = 'center', anchorY = 'middle', outlineWidth = 0, outlineColor = 0x000000,
  color, ...props
}, ref) {
  const [mesh] = useState(() => new CanvasText());
  useLayoutEffect(() => {
    Object.assign(mesh, { fontSize, anchorX, anchorY, outlineWidth, outlineColor });
    mesh.text = text ?? React.Children.toArray(children).join('');
    if (color != null) mesh.color = color;
    mesh.sync();
  });
  useEffect(() => () => mesh.dispose(), [mesh]);
  return <primitive object={mesh} ref={ref} {...props} />;
});
