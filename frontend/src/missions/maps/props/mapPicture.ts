// mapPicture.ts: the torn treasure map as a picture: one parchment, inked with a coast, islands, a sea serpent and a way across, and torn
// in three along two lines, so that any two pieces held together meet. It is no real chart: the true one is drawn from the world
// when the three are joined.
import * as THREE from 'three';

/** The whole sheet in metres; piece 0 is its left, 1 its middle and 2 its right. */
export const SHEET: readonly [number, number] = [1.5, 0.82];
const PX = 512, W = PX * SHEET[0] / SHEET[1], H = PX;
/** The two tears, as x (a share of the sheet) at a height 0 (foot) to 1. */
const rag = (v: number, k: number) => 0.016 * Math.sin(v * 31 + k) + 0.011 * Math.sin(v * 73 + k * 2) + 0.006 * Math.sin(v * 151 + k * 3);
const TEARS = [(v: number) => 0.33 + 0.075 * Math.sin(v * 4.4 + 0.4) + rag(v, 1), (v: number) => 0.665 + 0.07 * Math.sin(v * 5.1 + 2.6) + rag(v, 5)];
/** Where each piece is cut out of the sheet, as shares of its width: all are as wide. */
export const PIECE_W = 0.52;
export const pieceFrom = (i: 0 | 1 | 2) => [0, 0.24, 0.48][i];

let sheet: HTMLCanvasElement | null = null;
function draw(): HTMLCanvasElement {
  if (sheet) return sheet;
  const c = document.createElement('canvas'); c.width = Math.round(W); c.height = H;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  g.fillStyle = '#ecd29a'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { const x = rnd() * W, y = rnd() * H, r = 8 + rnd() * 70, a = g.createRadialGradient(x, y, 0, x, y, r); const dark = rnd() < 0.55; a.addColorStop(0, dark ? 'rgba(150,92,38,0.10)' : 'rgba(255,240,200,0.16)'); a.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = a; g.fillRect(x - r, y - r, r * 2, r * 2); }
  const edge = (x0: number, y0: number, x1: number, y1: number) => { const a = g.createLinearGradient(x0, y0, x1, y1); a.addColorStop(0, 'rgba(110,58,20,0.62)'); a.addColorStop(1, 'rgba(110,58,20,0)'); g.fillStyle = a; g.fillRect(0, 0, W, H); };
  edge(0, 0, 60, 0); edge(W, 0, W - 60, 0); edge(0, 0, 0, 52); edge(0, H, 0, H - 52);
  g.lineJoin = g.lineCap = 'round';
  const INK = '#4a2a17', isle = (x: number, y: number, r: number, k: number, fill = '#c9b26a') => {
    const path = (o: number) => { g.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2, q = (r + o) * (1 + 0.16 * Math.sin(a * 3 + k) + 0.09 * Math.sin(a * 5 + k * 2) + 0.05 * Math.sin(a * 9 + k)); g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q * 1.18, y + Math.sin(a) * q * 0.86); } g.closePath(); };
    g.strokeStyle = 'rgba(40,120,130,0.35)'; for (const o of [18, 11, 5]) { path(o); g.lineWidth = 2; g.stroke(); }
    path(0); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = 4.5; g.stroke();
  };
  // the home shore along the foot, with hills and a dock
  g.beginPath(); g.moveTo(0, H); g.lineTo(0, H * 0.8); for (let i = 0; i <= 80; i++) { const u = i / 80; g.lineTo(u * W, H * (0.83 + 0.05 * Math.sin(u * 14) + 0.022 * Math.sin(u * 41 + 1) - 0.07 * Math.exp(-(((u - 0.52) / 0.05) ** 2)))); } g.lineTo(W, H); g.closePath(); g.fillStyle = '#b9b562'; g.fill(); g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
  isle(W * 0.18, H * 0.5, 44, 1, '#cdb873'); isle(W * 0.47, H * 0.36, 52, 4, '#a7ab63'); isle(W * 0.84, H * 0.42, 60, 2.2, '#c2aa62'); isle(W * 0.66, H * 0.62, 24, 5); isle(W * 0.33, H * 0.2, 22, 3); isle(W * 0.93, H * 0.17, 20, 6);
  // palms and a skull-shaped hill
  const palm = (x: number, y: number, s: number) => { g.strokeStyle = INK; g.lineWidth = 4 * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6 * s, y - 18 * s, x + 2 * s, y - 34 * s); g.stroke(); g.strokeStyle = '#3e6b3a'; g.lineWidth = 5 * s; for (const a of [-2.9, -2.3, -0.8, -0.2, -1.5]) { g.beginPath(); g.moveTo(x + 2 * s, y - 34 * s); g.quadraticCurveTo(x + 2 * s + Math.cos(a) * 14 * s, y - 38 * s + Math.sin(a) * 10 * s, x + 2 * s + Math.cos(a) * 24 * s, y - 28 * s + Math.sin(a) * 8 * s); g.stroke(); } };
  palm(W * 0.16, H * 0.5, 1); palm(W * 0.205, H * 0.53, 0.8); palm(W * 0.82, H * 0.38, 1.1); palm(W * 0.87, H * 0.44, 0.9); palm(W * 0.66, H * 0.63, 0.7);
  g.fillStyle = '#efe6cf'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.ellipse(W * 0.47, H * 0.34, 30, 27, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = INK; for (const q of [-1, 1]) { g.beginPath(); g.ellipse(W * 0.47 + q * 11, H * 0.335, 7, 8, 0, 0, 7); g.fill(); } for (const q of [-9, -3, 3, 9]) g.fillRect(W * 0.47 + q - 1.5, H * 0.385, 3, 11);
  // the serpent
  g.strokeStyle = '#1f7f88'; g.lineWidth = 10; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(W * 0.3 + i * 34, H * 0.68, 14 - i * 2, Math.PI, 0); g.stroke(); } g.beginPath(); g.arc(W * 0.27, H * 0.66, 11, 0.4, 4.6); g.stroke();
  // the compass
  g.save(); g.translate(W * 0.075, H * 0.2); for (let i = 0; i < 8; i++) { const long = i % 2 ? 20 : 40; g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, -long); g.lineTo(6, -6); g.lineTo(-6, -6); g.closePath(); g.fillStyle = i === 7 ? '#c8331f' : INK; g.fill(); } g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fillStyle = '#ecd29a'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); g.restore();
  // the way across, and the X
  g.strokeStyle = '#c8331f'; g.lineWidth = 6; g.setLineDash([16, 14]); g.beginPath(); g.moveTo(W * 0.52, H * 0.76); g.bezierCurveTo(W * 0.42, H * 0.6, W * 0.24, H * 0.72, W * 0.19, H * 0.58); g.bezierCurveTo(W * 0.24, H * 0.3, W * 0.36, H * 0.3, W * 0.44, H * 0.46); g.bezierCurveTo(W * 0.55, H * 0.6, W * 0.68, H * 0.3, W * 0.82, H * 0.45); g.stroke(); g.setLineDash([]);
  g.lineWidth = 13; g.beginPath(); g.moveTo(W * 0.825, H * 0.43); g.lineTo(W * 0.875, H * 0.53); g.moveTo(W * 0.878, H * 0.425); g.lineTo(W * 0.822, H * 0.535); g.stroke();
  return sheet = c;
}
const pieces = new Map<number, THREE.CanvasTexture>();
/** One torn piece's picture; what is not paper is clear. */
export function piecePicture(i: 0 | 1 | 2): THREE.CanvasTexture {
  let t = pieces.get(i);
  if (t) return t;
  const whole = draw(), w = Math.round(PIECE_W * W), x0 = pieceFrom(i) * W, c = document.createElement('canvas'); c.width = w; c.height = H;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const line = (tear: number | null, back: boolean) => { const pts: [number, number][] = []; for (let k = 0; k <= 120; k++) { const v = k / 120; pts.push([(tear === null ? (back ? 1 + rag(v, 9) * 0.4 - 0.008 : 0.008 + rag(v, 8) * 0.4) : TEARS[tear](v)) * W - x0, H * (1 - v)]); } return back ? pts.reverse() : pts; };
  g.beginPath();
  [...line(i === 0 ? null : i - 1, false), ...line(i === 2 ? null : i, true)].forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](x, Math.min(H - 5 + 3 * Math.sin(x * 0.11), Math.max(5 + 3 * Math.sin(x * 0.13), y))));
  g.closePath(); g.save(); g.clip(); g.drawImage(whole, -x0, 0); g.restore();
  // torn fibre: pale at the very edge
  g.globalCompositeOperation = 'source-atop'; g.strokeStyle = 'rgba(255,246,222,0.9)'; g.lineWidth = 7; g.stroke(); g.strokeStyle = 'rgba(120,70,30,0.35)'; g.lineWidth = 16; g.stroke(); g.globalCompositeOperation = 'source-over';
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  pieces.set(i, t);
  return t;
}
