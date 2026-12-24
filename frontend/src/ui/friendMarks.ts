// friendMarks.ts: a friend on a map (RadialMinimap.tsx, SeaMapPanel.tsx): the cut gem in their colour that stands for them everywhere, with their name by it;
// one who is off the map is held at its rim, with a point outward to say which way they are.
import { colourHex, shortText } from '../net/names.ts';
import type { Mate } from '../net/players.ts';
import { UI } from '../theme/tokens.ts';

const INK = 'rgb(7 13 18 / 0.9)';
/** How it is written: the size of the gem from its middle to a corner, the letters' size (0 for none) and their font and colours. */
export interface MateLook { r: number; letters: number; font?: string; paper?: string; ink?: string; /** The map is a round one, this far from its middle to its rim. */ round?: number }

/** What is written already, and what nothing may be written over: the middle of a word or a mark, and half its width and height. */
export interface Box { x: number; y: number; w: number; h: number }

/** `off`: the way to them where they are past the rim, radians on the paper; null where they are on it. Their name goes by the gem, clear of all that is `taken`, or is left out. */
export function drawMate(c: CanvasRenderingContext2D, x: number, y: number, mate: Pick<Mate, 'colour' | 'name' | 'alive' | 'agent'>, off: number | null, locale: string, look: MateLook, taken: Box[] = []) {
  const { r, letters } = look, colour = colourHex(mate.colour);
  c.save();
  c.globalAlpha = mate.alive ? 1 : 0.5;
  c.translate(x, y);
  c.lineJoin = 'round';
  if (off !== null) {
    c.save();
    c.rotate(off);
    c.beginPath(); c.moveTo(r * 2.5, 0); c.lineTo(r * 1.35, -r * 0.8); c.lineTo(r * 1.35, r * 0.8); c.closePath();
    c.strokeStyle = INK; c.lineWidth = r * 0.5; c.stroke();
    c.fillStyle = colour; c.fill();
    c.restore();
  }
  const gem = (k: number) => { c.beginPath(); c.moveTo(0, -k); c.lineTo(k * 0.86, 0); c.lineTo(0, k); c.lineTo(-k * 0.86, 0); c.closePath(); };
  gem(r * 1.35); c.fillStyle = INK; c.fill();
  gem(r); c.fillStyle = colour; c.fill();
  // The light on its upper half, as the gem beside their name has.
  c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.86, 0); c.lineTo(-r * 0.86, 0); c.closePath(); c.fillStyle = 'rgb(255 255 255 / 0.36)'; c.fill();
  if (letters) {
    c.font = look.font ?? `700 ${letters}px ${UI.type.family.body}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = letters * 0.3; c.strokeStyle = look.ink ?? INK; c.fillStyle = look.paper ?? '#FFF9EC';
    const text = shortText(mate, locale), w = c.measureText(text).width / 2 + 2, h = letters * 0.45, size = c.canvas.width / (c.getTransform?.().a || 1);
    // Outward of their gem, away from what stands in the middle; at the rim inward, and never where the point is.
    const out = y < size / 2 ? -1 : 1, up = off === null ? 0 : Math.sin(off);
    for (const side of off === null ? [out, -out] : [-out, out]) {
      if (up * side > 0.7) continue;
      const ty = y + (r * 1.35 + letters * 0.62) * side;
      // Whole on the map, though its gem stands at the rim.
      const slack = look.round ? look.round - Math.sqrt(Math.max(0, look.round ** 2 - (Math.abs(ty - look.round) + h) ** 2)) : 0, tx = Math.max(slack + w, Math.min(size - slack - w, x));
      if (slack + w > size / 2 || ty < h || ty > size - h || Math.abs(tx - x) > w || taken.some((b) => Math.abs(b.x - tx) < b.w + w && Math.abs(b.y - ty) < b.h + h)) continue;
      taken.push({ x: tx, y: ty, w, h });
      c.strokeText(text, tx - x, ty - y); c.fillText(text, tx - x, ty - y);
      break;
    }
  }
  c.restore();
}
