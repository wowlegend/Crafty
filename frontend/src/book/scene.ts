// scene.ts: a small picture of a place for a chapter that nobody took one of: a few shapes in a few colours, which the brush (paint.ts) then makes a painting of. So the book of
// somebody who played before pictures were kept is still a picture book.
import { dice } from '../utils/dice.ts';
import type { Sheet } from './page.ts';

export const SCENE = { w: 960, h: 620 } as const;
type Hue = string;
interface Look { sky: readonly [Hue, Hue, Hue]; far: Hue; near: Hue; ground: Hue; sun?: readonly [x: number, y: number, r: number, colour: Hue]; stars?: boolean; /** Under water, where no clouds are. */ under?: boolean; thing?: (c: Sheet, roll: () => number) => void }

const poly = (c: Sheet, fill: Hue, ...at: readonly [number, number][]) => { c.fillStyle = fill; c.beginPath(); at.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); };
const disc = (c: Sheet, fill: Hue, x: number, y: number, r: number, tall = r) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, r, tall, 0, 0, 7); c.fill(); };
/** Light about a place. */
const glow = (c: Sheet, colour: string, x: number, y: number, r: number) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, colour); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
/** Somebody small who stands there with a cloak and a light. */
function keeper(c: Sheet, x: number, y: number, k = 1, cloak = '#b23a34') {
  glow(c, 'rgba(255,190,96,0.75)', x + 17 * k, y - 26 * k, 74 * k);
  poly(c, cloak, [x - 13 * k, y], [x - 9 * k, y - 46 * k], [x + 9 * k, y - 46 * k], [x + 14 * k, y]);
  disc(c, '#4a3226', x, y - 54 * k, 9 * k, 11 * k); disc(c, '#ffe2a0', x + 18 * k, y - 26 * k, 5 * k, 7 * k);
}
const fire = (c: Sheet, x: number, y: number, k: number) => { glow(c, 'rgba(255,150,50,0.9)', x, y - 30 * k, 210 * k); for (const [d, s, f] of [[0, 1, '#f2792a'], [-12, 0.7, '#ffae3e'], [12, 0.66, '#ffae3e'], [0, 0.6, '#fff0bd']] as const) poly(c, f, [x + (d - 22 * s) * k, y], [x + (d - 15 * s) * k, y - 42 * s * k], [x + d * k, y - 96 * s * k], [x + (d + 15 * s) * k, y - 42 * s * k], [x + (d + 22 * s) * k, y]); };
const house = (c: Sheet, x: number, y: number, k: number, roof: Hue) => { poly(c, '#4b3a34', [x - 52 * k, y], [x - 52 * k, y - 46 * k], [x + 52 * k, y - 46 * k], [x + 52 * k, y]); poly(c, roof, [x - 74 * k, y - 42 * k], [x - 34 * k, y - 92 * k], [x + 34 * k, y - 92 * k], [x + 74 * k, y - 42 * k]); for (const d of [-26, 20]) poly(c, '#ffcf73', [x + d * k, y - 14 * k], [x + d * k, y - 34 * k], [x + (d + 15) * k, y - 34 * k], [x + (d + 15) * k, y - 14 * k]); };
const pine = (c: Sheet, x: number, y: number, k: number, fill: Hue) => { for (let i = 0; i < 4; i++) poly(c, fill, [x - (34 - i * 7) * k, y - i * 24 * k], [x, y - (52 + i * 24) * k], [x + (34 - i * 7) * k, y - i * 24 * k]); };

const night = ['#131c46', '#28356f', '#5a4d86'] as const, dusk = ['#3b3f86', '#b5628f', '#f59a5c'] as const, day = ['#3f86d6', '#86bdea', '#e9eecf'] as const, red = ['#1f0d1c', '#5d1626', '#b43a2a'] as const;
const SCENES: Readonly<Record<string, Look>> = {
  kindle: { sky: dusk, far: '#4b4677', near: '#36355c', ground: '#5b4a52', thing: (c) => { house(c, 170, 440, 1.2, '#2b4a6b'); house(c, 800, 430, 1.1, '#8a3b33'); fire(c, 480, 500, 1.5); keeper(c, 352, 540, 1.3); } },
  'dawn.1': { sky: ['#3a4a92', '#e58aa0', '#ffd08a'], far: '#7b6a9a', near: '#4f5a70', ground: '#6a7a4c', sun: [690, 300, 54, '#fff0b8'], thing: (c) => { fire(c, 300, 520, 1); keeper(c, 480, 545, 1.5); } },
  'dawn.': { sky: dusk, far: '#6b5790', near: '#43466e', ground: '#55603f', sun: [260, 300, 46, '#ffe6a6'], thing: (c) => { house(c, 740, 440, 1.2, '#2b4a6b'); fire(c, 560, 510, 0.9); keeper(c, 420, 548, 1.5); } },
  'mission.bell': { sky: ['#0d4d63', '#14788a', '#3fb3ac'], far: '#0f5a68', near: '#0b4452', ground: '#1d5a52', under: true, thing: (c, roll) => { glow(c, 'rgba(190,250,230,0.5)', 480, 40, 430); poly(c, '#b98d43', [392, 470], [410, 330], [440, 262], [520, 262], [550, 330], [568, 470]); disc(c, '#8a6427', 480, 470, 92, 17); disc(c, '#e6c377', 480, 250, 15); for (let i = 0; i < 26; i++) disc(c, '#c8f5ec', 300 + roll() * 380, 60 + roll() * 460, 2 + roll() * 6); keeper(c, 690, 380, 1, '#c8574a'); } },
  'mission.mirror': { sky: day, far: '#8fb3c9', near: '#6f9a72', ground: '#8aa356', sun: [790, 110, 46, '#fffbe0'], thing: (c) => { c.strokeStyle = 'rgba(255,248,196,0.95)'; c.lineWidth = 15; c.beginPath(); c.moveTo(790, 110); c.lineTo(250, 420); c.lineTo(520, 330); c.lineTo(700, 470); c.stroke(); for (const [x, y] of [[250, 420], [520, 330], [700, 470]]) { disc(c, '#9a8a74', x, y, 44, 56); disc(c, '#f4fbff', x, y, 32, 43); } keeper(c, 390, 540, 1.3); } },
  'mission.pup': { sky: ['#4a5d86', '#8ca3c0', '#d4dfe8'], far: '#9fb2c6', near: '#c3d2de', ground: '#eef3f6', thing: (c, roll) => { for (const [x, k] of [[90, 1.7], [200, 1.1], [830, 1.9], [720, 1.2]]) pine(c, x, 470, k, '#3c5a5e'); disc(c, '#5a7fb0', 560, 400, 128, 66); disc(c, '#5a7fb0', 672, 330, 44, 40); poly(c, '#5a7fb0', [648, 308], [650, 262], [676, 300]); poly(c, '#5a7fb0', [680, 300], [700, 262], [706, 312]); disc(c, '#bfe4ff', 690, 326, 6); for (const x of [470, 520, 610, 655]) poly(c, '#4a6c9a', [x, 430], [x + 24, 430], [x + 22, 520], [x + 2, 520]); keeper(c, 330, 535, 1.25); disc(c, '#7fb9f2', 380, 524, 17, 13); for (let i = 0; i < 90; i++) disc(c, '#ffffff', roll() * 960, roll() * 620, 1.5 + roll() * 3.5); } },
  'mission.tower': { sky: dusk, far: '#6a5a8e', near: '#4a4a70', ground: '#3f4a3c', thing: (c) => { poly(c, '#8d7f78', [452, 520], [508, 520], [548, 190], [412, 190]); poly(c, '#a2938a', [380, 196], [580, 196], [596, 128], [364, 128]); for (const y of [250, 320, 390]) poly(c, '#ffc46a', [470, y], [492, y], [490, y + 30], [472, y + 30]); keeper(c, 640, 548, 1.3); } },
  'mission.maps': { sky: ['#2f74c4', '#7fc1e6', '#f6e4b4'], far: '#4d8fb4', near: '#2f86a8', ground: '#e9cf94', sun: [180, 130, 48, '#fff5c9'], thing: (c) => { poly(c, '#6b4227', [560, 360], [800, 360], [760, 418], [600, 418]); poly(c, '#f3e7cc', [672, 346], [672, 196], [770, 330]); poly(c, '#e8d8b4', [660, 346], [660, 220], [590, 336]); c.strokeStyle = '#a8342a'; c.lineWidth = 15; c.beginPath(); c.moveTo(250, 515); c.lineTo(318, 560); c.moveTo(318, 512); c.lineTo(252, 563); c.stroke(); keeper(c, 410, 556, 1.35); } },
  'mission.dragon': { sky: red, far: '#3a1526', near: '#260f1c', ground: '#2c1a1e', thing: (c) => { glow(c, 'rgba(255,110,40,0.8)', 600, 250, 330); poly(c, '#130b16', [320, 250], [470, 120], [560, 230], [650, 110], [860, 210], [740, 250], [700, 330], [600, 360], [480, 320]); poly(c, '#130b16', [560, 240], [500, 190], [440, 214], [470, 236], [520, 262]); disc(c, '#ffd35a', 478, 216, 6); poly(c, '#ff8a2e', [440, 226], [300, 380], [360, 420], [470, 244]); keeper(c, 250, 548, 1.35); } },
  'mission.giant': { sky: day, far: '#7fb0cf', near: '#3d93b0', ground: '#2f86a6', thing: (c) => { disc(c, '#7c6a58', 520, 420, 270, 120); disc(c, '#5f8a4a', 520, 345, 230, 74); for (const [x, k] of [[400, 0.9], [480, 1.3], [590, 1.1], [660, 0.8]]) pine(c, x, 340, k, '#3e6b42'); for (const s of [-1, 1]) poly(c, '#8a745e', [520 + s * 220, 420], [520 + s * 360, 330], [520 + s * 390, 400], [520 + s * 250, 490]); disc(c, '#ffd35a', 440, 430, 11); disc(c, '#ffd35a', 600, 430, 11); poly(c, '#6b4227', [110, 520], [250, 520], [226, 556], [136, 556]); poly(c, '#f3e7cc', [180, 512], [180, 410], [244, 500]); } },
  lord: { sky: night, far: '#2c3466', near: '#1e2548', ground: '#2c3050', stars: true, thing: (c) => { fire(c, 200, 520, 1); poly(c, '#0f1228', [560, 530], [590, 300], [640, 190], [720, 170], [790, 200], [830, 320], [850, 530]); disc(c, '#ffb13e', 684, 250, 8); disc(c, '#ffb13e', 740, 250, 8); keeper(c, 400, 545, 1.35); } },
  blood: { sky: red, far: '#4a1626', near: '#2e101d', ground: '#3a1a20', sun: [620, 180, 78, '#f0583a'], thing: (c) => { keeper(c, 380, 545, 1.5); } },
  light: { sky: night, far: '#2c3466', near: '#1e2548', ground: '#262c4c', stars: true, thing: (c) => { house(c, 790, 440, 1, '#22304e'); glow(c, 'rgba(255,214,130,0.9)', 430, 480, 190); keeper(c, 420, 540, 1.6); } },
  fly: { sky: day, far: '#8fb8d2', near: '#79a86e', ground: '#6b9a58', sun: [800, 100, 40, '#fffbe0'], thing: (c) => { poly(c, '#c8574a', [380, 220], [480, 170], [590, 222], [482, 204]); keeper(c, 482, 270, 1); } },
  won: { sky: ['#3f5fb0', '#e9a0a8', '#ffdf9a'], far: '#7d7fb0', near: '#4f7f9a', ground: '#e6cf9a', sun: [480, 250, 20, '#ffffff'], thing: (c) => { c.strokeStyle = '#fff0b0'; c.lineWidth = 17; c.beginPath(); c.ellipse(480, 230, 190, 150, 0, 0, 7); c.stroke(); glow(c, 'rgba(255,230,150,0.6)', 480, 230, 320); keeper(c, 480, 560, 1.4); } },
};
/** Which of them is for a moment's key: its own, or its kind's. */
export const sceneOf = (key: string): string => (SCENES[key] ? key : key.startsWith('dawn.') ? 'dawn.' : key.startsWith('lord.') ? 'lord' : SCENES[key.split('.')[0]] ? key.split('.')[0] : 'dawn.');

/** Draws it on `c`, which is SCENE's size. */
export function drawScene(c: Sheet, key: string, seed: number) {
  const { w, h } = SCENE, s = SCENES[sceneOf(key)], roll = dice(seed * 31 + 7), sky = c.createLinearGradient(0, 0, 0, h * 0.72);
  s.sky.forEach((k, i) => sky.addColorStop(i / 2, k));
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  if (s.stars) for (let i = 0; i < 60; i++) disc(c, '#e8ecff', roll() * w, roll() * h * 0.5, 1 + roll() * 2.4);
  if (s.sun) { const [x, y, r, k] = s.sun; glow(c, `${k}aa`, x, y, r * 4); disc(c, k, x, y, r); }
  if (!s.under) for (let i = 0; i < 7; i++) { const x = roll() * w, y = 50 + roll() * 180, l = 70 + roll() * 130; c.globalAlpha = 0.28; for (let n = 0; n < 5; n++) disc(c, s.stars ? '#7c86c4' : '#ffffff', x + (n - 2) * l * 0.34, y + roll() * 16, l * 0.3, 11 + roll() * 15); c.globalAlpha = 1; }
  for (const [fill, base, high] of [[s.far, 0.6, 120], [s.near, 0.7, 76], [s.ground, 0.8, 26]] as const) {
    const a = roll() * 9, b = roll() * 9;
    c.fillStyle = fill; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, h * base - high * (0.5 + 0.34 * Math.sin(x / 150 + a) + 0.2 * Math.sin(x / 57 + b)) + (roll() - 0.5) * high * 0.07);
    c.lineTo(w, h); c.fill();
  }
  s.thing?.(c, roll);
}
