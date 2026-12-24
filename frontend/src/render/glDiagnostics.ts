// glDiagnostics.ts: what the Show Stats (F3) readout names, in the build players get too: what draws, the pixel ratio in force, and how
// many times this session the browser took the graphics away. One game canvas a page, so it is module state.

import type { WebGLRenderer } from 'three';
import type { t as translate } from '../i18n/i18n.ts';
import type { Tier } from './tierGovernor.ts';

let _losses = 0;
let _gl: WebGLRenderer | null = null;

/**
 * The GL renderer string for a WebGL context: the UNMASKED renderer when the debug extension exists (Chrome and
 * Safari name the GPU there), else the plain RENDERER, else 'unknown'. Never throws — a lost context throws or
 * returns null from getParameter, and a diagnostics readout must not take the game down with it.
 */
export function rendererString(ctx: WebGLRenderingContext | WebGL2RenderingContext | null | undefined) {
  if (!ctx) return 'unknown';
  try {
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    const s = ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER);
    return typeof s === 'string' && s.length > 0 ? s : 'unknown';
  } catch {
    return 'unknown';
  }
}

interface Losing { onDeviceLost?(info?: object): void }
/**
 * Graphics the browser took back. three hears it from the card's device, or from its canvas under the WebGL 2 backend, and calls
 * `renderer.onDeviceLost`: this counts the loss and tells the game, once three's own handler has stopped the renders.
 */
export function watchDeviceLoss(gl: Losing | null | undefined, lost: () => void) {
  if (typeof gl?.onDeviceLost !== 'function') return;
  const three = gl.onDeviceLost;
  gl.onDeviceLost = function onDeviceLost(info) {
    three.call(this, info);
    _losses += 1;
    console.error('the graphics were lost');
    lost();
  };
}

/** Losses seen this session. */
export function contextLossCount() {
  return _losses;
}

/** Megabytes of pictures and buffers three holds on the card, by its own count. */
export function cardMemory() {
  const memory = _gl?.info.memory as { total?: number } | undefined;
  return Math.round((memory?.total ?? 0) / 1048576);
}

/** The game's renderer (GameScene's onCreated). */
export function trackRenderer(gl: WebGLRenderer) {
  _gl = gl;
}

/** PURE. 'WebGPU', with the adapter's vendor, architecture and description where the browser gives them. */
export function webgpuName(info?: { vendor?: string; architecture?: string; description?: string } | null) {
  const parts = [info?.vendor, info?.architecture, info?.description].filter((p) => typeof p === 'string' && p.trim());
  return parts.length ? `WebGPU (${parts.join(', ')})` : 'WebGPU';
}

/** What draws: WebGPU on the card its device names, or three's WebGL 2 backend on the one its context does. 'unknown' before the Canvas
 *  exists. The Show Stats readout and glInfo both read it here, so they cannot disagree. */
export function trackedRenderer() {
  if (!_gl) return 'unknown';
  const { device, gl } = (_gl.backend ?? {}) as { device?: { adapterInfo?: GPUAdapterInfo }; gl?: WebGL2RenderingContext };
  return device ? webgpuName(device.adapterInfo) : `WebGL 2 (${rendererString(gl)})`;
}

/** The tracked renderer's string, the pixel ratio IN FORCE now, and the canvas size in device pixels; null before the
 *  Canvas exists. The lookbook seam (render/lookbookSeam.js) records this per shot. */
export function glInfo() {
  if (!_gl) return null;
  return { renderer: trackedRenderer(), dpr: _gl.getPixelRatio(), canvas: [_gl.domElement.width, _gl.domElement.height] };
}

/**
 * PURE. The readout's lines. The frame count is ALSO published as the element's `data-fps` attribute
 * (render/FrameStats.jsx), which is what tests/e2e/frame-cap.spec.js reads: the first line's wording is localised
 * ("60 帧/秒（实际绘制）" does not match an English /^(\d+) FPS/), so no test parses the text for the number. Every label goes
 * through `t` (i18n), called with a LITERAL key so src/i18n/keyReachability.js sees each key used.
 * `capFps` is the store's real frame cap (it is shown when `capActive`; a test can set one the setting never admits).
 */
export function diagnosticsLines({ fps, ms, tier, dpr, renderer, losses, capActive, capFps }: { fps: number; ms: number | null; tier: Tier; dpr: number; renderer: string; losses: number; capActive: boolean; capFps: number }, t: typeof translate): string[] {
  const tierNames = { low: t('diag.tierLow'), med: t('diag.tierMed'), high: t('diag.tierHigh') };
  const tierName = tierNames[tier] ?? String(tier);
  const cap = capActive ? t('diag.capFps', { fps: capFps }) : t('panel.frameRateUncapped');
  return [
    t('diag.fpsDrawn', { fps }) + (ms === null ? '' : ` · ${ms} ms`),
    `${t('diag.tier')} ${tierName} · ${t('diag.dpr')} ${Number(dpr).toFixed(2)} · ${t('diag.frameCap')} ${cap}`,
    `${t('diag.gpu')} ${renderer}`,
    `${t('diag.contextLosses')} ${losses}`,
  ];
}

/** @internal Test seam: resets module state between cases. */
export function _resetGlDiagnosticsForTest() {
  _losses = 0;
  _gl = null;
}
