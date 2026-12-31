// words.ts: what stands written on the film of a night: whose end it is over it, where it is played under it, and the last picture, which dares whoever sees it.
import { BRAND } from '../../theme/brand.ts';
import { UI } from '../../theme/tokens.ts';
import type { Say } from '../../i18n/i18n.ts';
import { nameOf, titleOf } from '../lords/words.ts';
import type { Lord } from '../lords/rules.ts';
import { HIGH, WIDE } from './camera.ts';

type Pen = OffscreenCanvasRenderingContext2D;
const FIRE = 'rgb(255 196 120)', BONE = 'rgb(250 240 224)', INK = '10 8 14';
const face = (px: number) => `600 ${px}px ${UI.type.family.display}`;
/** `text` in the middle at `y`, no wider than the picture. */
function line(c: Pen, text: string, y: number, px: number, colour: string) {
  let size = px;
  do { c.font = face(size); size -= 2; } while (size > 20 && c.measureText(text).width > WIDE - 72);
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.lineWidth = Math.max(4, px / 9);
  c.strokeStyle = `rgb(${INK} / 0.75)`;
  c.strokeText(text, WIDE / 2, y);
  c.fillStyle = colour;
  c.fillText(text, WIDE / 2, y);
}
const shade = (c: Pen, from: number, to: number, dark: number) => {
  const g = c.createLinearGradient(0, from, 0, to);
  g.addColorStop(0, `rgb(${INK} / ${dark})`);
  g.addColorStop(1, `rgb(${INK} / 0)`);
  c.fillStyle = g;
  c.fillRect(0, Math.min(from, to), WIDE, Math.abs(to - from));
};

export function over(t: Say, lord: Lord): OffscreenCanvas {
  const sheet = new OffscreenCanvas(WIDE, HIGH), c = sheet.getContext('2d')!;
  shade(c, 0, 260, 0.7);
  shade(c, HIGH, HIGH - 190, 0.7);
  line(c, t('film.night', { n: lord.night }), 104, 40, FIRE);
  line(c, nameOf(t, lord.name), 168, 64, BONE);
  line(c, location.host, HIGH - 62, 36, BONE);
  return sheet;
}
export function card(c: Pen, t: Say, lord: Lord, won: boolean) {
  c.fillStyle = `rgb(${INK} / 0.72)`;
  c.fillRect(0, 0, WIDE, HIGH);
  line(c, BRAND.name, 420, 132, FIRE);
  line(c, titleOf(t, lord), 545, 48, BONE);
  line(c, t(won ? 'film.won' : 'film.lost'), 610, 48, BONE);
  line(c, t('film.dare'), 770, 60, FIRE);
  line(c, location.host, 850, 46, BONE);
}
