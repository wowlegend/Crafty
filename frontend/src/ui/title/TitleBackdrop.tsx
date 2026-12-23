// What the title stands on until the world behind it is drawn, and what a player waits on when they start before it is: the
// frontier at first light, painted from a few hundred numbers so it is there with the first word. Ridges fade into the
// haze, a shrine's light stands on the far one, and the Hearth burns in the foreground.
import type { CSSProperties } from 'react';
import { Flame } from './Flame.tsx';

const W = 1600, H = 900;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
/** A ridge's skyline: `amp` high over `base`, `freq` bumps a unit, its own `seed`; cut in straight facets `step` wide. */
const skyline = (base: number, amp: number, freq: number, seed: number, step: number) => Array.from({ length: Math.ceil(W / step) + 1 }, (_, i) => {
  const x = i * step;
  const n = noise(x * freq + seed) * 0.65 + noise(x * freq * 2.7 + seed * 3) * 0.25 + noise(x * freq * 7 + seed * 7) * 0.1;
  return [x, Math.round(base - amp * n)] as const;
});
const area = (pts: readonly (readonly [x: number, y: number])[]) => `M0 ${H}L${pts.map((p) => p.join(' ')).join('L')}L${W} ${H}Z`;
const pine = (x: number, y: number, h: number) => { const w = h * 0.36; return `M${x} ${y - h}l${w * 0.6} ${h * 0.42}h${-w * 0.25}l${w * 0.65} ${h * 0.4}h${-w * 2}l${w * 0.65} ${-h * 0.4}h${-w * 0.25}Z`; };

const RIDGES = [
  { d: area(skyline(660, 330, 0.0042, 3.1, 40)), fill: 'url(#tb-far)' },
  { d: area(skyline(690, 240, 0.0055, 9.4, 32)), fill: '#5C5570' },
  { d: area(skyline(735, 190, 0.0061, 21.7, 27)), fill: '#34455C' },
];
const NEAR = skyline(800, 150, 0.0048, 40.2, 23);
const WOOD = NEAR.flatMap(([x, y], i) => (i % 1 === 0 && hash(i + 5) > 0.22 ? [pine(x + hash(i) * 14, y + 14, 44 + hash(i * 3) * 62)] : [])).join('');
const FORE = skyline(888, 70, 0.0026, 71.3, 60);
const STARS = Array.from({ length: 46 }, (_, i) => [hash(i + 1) * W, hash(i + 60) * 330, 1.5 + hash(i + 9) * 2]);

export function TitleBackdrop({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id="tb-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0A1C2B" /><stop offset=".38" stopColor="#24486A" /><stop offset=".6" stopColor="#8A6480" /><stop offset=".74" stopColor="#F0946A" /><stop offset=".84" stopColor="#FFD08E" />
        </linearGradient>
        <linearGradient id="tb-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#80688A" /><stop offset="1" stopColor="#D88E7C" /></linearGradient>
        <linearGradient id="tb-beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#B9FFF0" stopOpacity=".9" /><stop offset="1" stopColor="#7FE9D3" stopOpacity="0" /></linearGradient>
        <radialGradient id="tb-sun" cx=".66" cy=".72" r=".5"><stop offset="0" stopColor="#FFE9B8" stopOpacity=".95" /><stop offset=".25" stopColor="#FFC07A" stopOpacity=".5" /><stop offset="1" stopColor="#FFB070" stopOpacity="0" /></radialGradient>
        <radialGradient id="tb-fire"><stop offset="0" stopColor="#FFA040" stopOpacity=".6" /><stop offset="1" stopColor="#FF7A20" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width={W} height={H} fill="url(#tb-sky)" />
      {STARS.map(([x, y, s]) => <rect key={x} x={x} y={y} width={s} height={s} fill="#EAF6FF" opacity={0.75 - y / 480} />)}
      <rect width={W} height={H} fill="url(#tb-sun)" />
      <path d={RIDGES[0].d} fill={RIDGES[0].fill} />
      <path d={RIDGES[1].d} fill={RIDGES[1].fill} />
      <path d="M1216 40h20v640h-20z" fill="url(#tb-beam)" />
      <path d="M1192 470h16v230h-16zM1244 446h16v250h-16zM1186 462h28v10h-28zM1238 438h28v10h-28z" fill="#3B4760" />
      <path d={RIDGES[2].d} fill={RIDGES[2].fill} />
      <path d={area(NEAR) + WOOD} fill="#172F3A" />
      <ellipse cx="1090" cy="800" rx="360" ry="150" fill="url(#tb-fire)" />
      <path d={area(FORE)} fill="#0B171E" />
      <g transform="translate(1050 742)">
        <path d="M6 100l10-28H-2l-8-14h100l-8 14H64l10 28H56l-8-28H32l-8 28z" fill="#050B0F" />
        <foreignObject x="6" y="-32" width="68" height="94"><Flame style={{ width: 68, height: 94 }} /></foreignObject>
      </g>
    </svg>
  );
}
