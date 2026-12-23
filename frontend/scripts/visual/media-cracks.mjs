#!/usr/bin/env node
/**
 * media-cracks.mjs: the cracks between the parts of the README, docs/media/crack-1.svg to crack-8.svg. The first is all but open and the last is
 * joined in gold from end to end: the page mends as it is read, as the land does. A glint runs along what is joined.
 *
 *   node scripts/visual/media-cracks.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../docs/media');
const W = 1660, H = 64, MANY = 8;

/** A crack as stone breaks: long runs, short sharp turns, and side cracks that die out. */
function crack(seed) {
  let s = seed;
  const roll = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const main = [[-6, H / 2]], twigs = [];
  for (let a = 0, x = -6, y = H / 2; x < W + 4;) {
    const step = 9 + roll() * roll() * 58;
    a = a * 0.25 + (roll() - 0.5) * 1.8;
    x += Math.cos(a) * step;
    y = Math.max(7, Math.min(H - 7, y + Math.sin(a) * step - (y - H / 2) * 0.14));
    main.push([x, y]);
    if (roll() > 0.3) continue;
    const up = roll() < 0.5 ? -1 : 1, twig = [[x, y]];
    for (let k = 0, n = 1 + Math.floor(roll() * 3), px = x, py = y; k < n; k++) twig.push([px += 8 + roll() * 26, Math.max(2, Math.min(H - 2, py += up * (5 + roll() * 11)))]);
    twigs.push(twig);
  }
  // Its width changes from turn to turn, as gold run into a crack has it.
  const band = (pts, from, to) => {
    const left = [], right = [];
    pts.forEach(([x, y], i) => {
      const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(pts.length - 1, i + 1)], d = Math.hypot(bx - ax, by - ay) || 1;
      const w = (from + (to - from) * (i / (pts.length - 1))) * (0.55 + roll() * 0.75), dx = ((by - ay) / d) * w, dy = ((bx - ax) / d) * w;
      left.push([x - dx, y + dy]); right.unshift([x + dx, y - dy]);
    });
    return `M${path([...left, ...right])}Z`;
  };
  const path = (pts) => pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L');
  return { shape: band(main, 1.5, 1.5) + twigs.map((t) => band(t, 1.1, 0.12)).join(''), line: `M${path(main)}` };
}

for (let n = 1; n <= MANY; n++) {
  const { shape, line } = crack(n * 13), joined = Math.round(W * (n / MANY) ** 1.15);
  writeFileSync(resolve(OUT, `crack-${n}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><style>@keyframes run{from{stroke-dashoffset:.1}to{stroke-dashoffset:-1.6}}.l{fill:none;stroke:#fff3c4;stroke-width:3.4;stroke-linecap:round;stroke-dasharray:.08 3;animation:run 9s linear infinite}@media(prefers-reduced-motion:reduce){.l{display:none}}</style>`
    + `<defs><linearGradient id="e" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".05" stop-color="#fff"/><stop offset=".95" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="m"><rect width="${W}" height="${H}" fill="url(#e)"/></mask>`
    + `<linearGradient id="g" gradientUnits="userSpaceOnUse" x2="${W}"><stop stop-color="#d99a2b"/><stop offset=".28" stop-color="#f3c65a"/><stop offset=".52" stop-color="#e0a030"/><stop offset=".76" stop-color="#f6d06a"/><stop offset="1" stop-color="#d99a2b"/></linearGradient>`
    + `<clipPath id="j"><path d="M0-40H${joined}V${H + 40}H0Z"/></clipPath><path id="c" d="${shape}"/><filter id="b" x="-5%" y="-100%" width="110%" height="300%"><feGaussianBlur stdDeviation="5"/></filter></defs>`
    + `<g mask="url(#m)"><use href="#c" fill="#8b8f96" opacity=".55"/><g clip-path="url(#j)"><use href="#c" fill="#f0b63f" opacity=".55" filter="url(#b)"/><use href="#c" fill="url(#g)" stroke="url(#g)" stroke-width=".7"/><path class="l" pathLength="1" d="${line}"/></g></g></svg>\n`);
}
