import React, { type Ref, type ReactNode, useState, useLayoutEffect, useEffect } from 'react';
import * as THREE from 'three';
import type { ThreeElements } from '@react-three/fiber';
import { UI } from '../theme/tokens.ts';
import { PaintedTexture } from './paintedTexture.ts';
import { unseen } from '../utils/turns.ts';

// The game's nametags. drei's <Text> (troika) asks cdn.jsdelivr.net which font holds each letter before it draws one, and
// suspends until it is answered: a player whose network refuses that host never got any ground, because the terrain waits
// under the same Suspense. It also draws through onBeforeCompile, which three's WebGPURenderer does not run. This draws
// the label into a canvas on a plane, in the game's display face, which its page has loaded already (theme/fonts.css). The props (font size in
// metres, the anchor, the outline) mean what they mean to troika.

// Canvas pixels per em: sharp at a nametag's size on screen, small enough to redraw when a label changes.
const FONT_PX = 64;
const FONT = `600 ${FONT_PX}px ${UI.type.family.display}`;
type AnchorX = 'left' | 'center' | 'right';
type AnchorY = 'bottom' | 'middle' | 'top';
const ANCHOR_X: Record<AnchorX, number> = { left: 0.5, center: 0, right: -0.5 };
const ANCHOR_Y: Record<AnchorY, number> = { bottom: 0.5, middle: 0, top: -0.5 };

/**
 * A plane that shows `text` in `color`, outlined in `outlineColor`. Like troika's Text, `text` and `color` may be
 * written at any time and the label is redrawn before the next draw, once, and only if one of them changed.
 */
type Shown = THREE.MeshBasicMaterial & { map: PaintedTexture };
export class CanvasText extends THREE.Mesh<THREE.PlaneGeometry, Shown> {
  readonly canvas: HTMLCanvasElement;
  fontSize = 0.1;
  anchorX: AnchorX = 'center';
  anchorY: AnchorY = 'middle';
  outlineWidth = 0;
  outlineColor: THREE.ColorRepresentation = 0x000000;
  private _text = '';
  private _color: THREE.ColorRepresentation = 0xffffff;
  /** What the label showed when it was last drawn. */
  private _drawn: string | null = null;

  constructor() {
    const map = new PaintedTexture(1, 1);
    // White, both sides, blended, and the same words in mist, at noon and at night.
    super(new THREE.PlaneGeometry(0, 0), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, toneMapped: false }) as Shown);
    this.canvas = map.canvas;
  }

  get text(): string { return this._text; }

  set text(v: string | number | null | undefined) { this._text = v == null ? '' : String(v); }

  get color(): THREE.ColorRepresentation { return this._color; }

  set color(v: THREE.ColorRepresentation) { this._color = v; }

  override onBeforeRender() {
    this.sync();
  }

  /** Redraws the label if what it shows has changed since the last draw. */
  sync() {
    if (unseen()) return; // the first word of a visit has the browser read the font: a quarter of a second of the first picture's wait
    const c = new THREE.Color(this._color).getStyle();
    const o = new THREE.Color(this.outlineColor).getStyle();
    const key = [this._text, c, o, this.fontSize, this.outlineWidth, this.anchorX, this.anchorY].join('\u0001');
    if (key === this._drawn) return;
    const { map } = this.material, { ctx } = map;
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
    map.take();
    const s = this.fontSize / FONT_PX;
    const geometry = new THREE.PlaneGeometry(w * s, h * s);
    geometry.translate(ANCHOR_X[this.anchorX] * w * s, ANCHOR_Y[this.anchorY] * h * s, 0);
    this.geometry.dispose();
    this.geometry = geometry;
  }

  override dispose() {
    this.geometry.dispose();
    this.material.map.dispose();
    this.material.dispose();
  }
}

/** drei's <Text>, as the game uses it, on a CanvasText: the label is `text` or the children. */
interface Label {
  children?: ReactNode; text?: string | number; fontSize?: number; anchorX?: AnchorX; anchorY?: AnchorY; outlineWidth?: number;
  outlineColor?: THREE.ColorRepresentation; color?: THREE.ColorRepresentation | null; ref?: Ref<CanvasText>;
}
export function CanvasTextComponent({
  children, text, fontSize = 1, anchorX = 'center', anchorY = 'middle', outlineWidth = 0, outlineColor = 0x000000,
  color, ref, ...props
}: Label & Omit<ThreeElements['mesh'], keyof Label>) {
  const [mesh] = useState(() => new CanvasText());
  useLayoutEffect(() => {
    Object.assign(mesh, { fontSize, anchorX, anchorY, outlineWidth, outlineColor });
    // Without words here they are the owner's to write (Nametags), and stand when it renders again.
    if (text != null || children != null) mesh.text = text ?? React.Children.toArray(children).join('');
    if (color != null) mesh.color = color;
    mesh.sync();
  });
  useEffect(() => () => mesh.dispose(), [mesh]);
  return <primitive object={mesh} ref={ref} {...props} />;
}
