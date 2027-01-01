// Portrait.tsx: a creature, a monster or a hybrid as the Field Guide shows it, drawn from its own model (scripts/art/portraits). One not yet
// met is only its shadow, and a starlit one is the same picture in its own colours (game/starlit.ts), turned here once and kept.
import { useEffect, useState } from 'react';
import { starlitTurn, turned } from '../game/starlit.ts';

const PORTRAITS = import.meta.glob<string>('./creatures/*.webp', { query: '?url', import: 'default', eager: true });

const LIGHT = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const shown = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);

const made = new Map<string, Promise<string>>();
async function draw(id: string): Promise<string> {
  const plain = PORTRAITS[`./creatures/${id}.webp`]!, img = new Image();
  img.src = plain;
  await img.decode();
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  if (!g) return plain;
  g.drawImage(img, 0, 0);
  const all = g.getImageData(0, 0, c.width, c.height), { data } = all, by = starlitTurn(id);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const [r, gr, b] = turned([LIGHT[data[i]!]!, LIGHT[data[i + 1]!]!, LIGHT[data[i + 2]!]!], by);
    data[i] = shown(r); data[i + 1] = shown(gr); data[i + 2] = shown(b);
  }
  g.putImageData(all, 0, 0);
  return c.toDataURL();
}

const urlOf = (id: string, starlit: boolean) => { if (starlit && !made.has(id)) made.set(id, draw(id).catch(() => PORTRAITS[`./creatures/${id}.webp`]!)); return starlit ? made.get(id)! : PORTRAITS[`./creatures/${id}.webp`]; };
/** The portrait of `id` to draw with, or null where there is none. */
export async function portraitImage(id: string, starlit: boolean): Promise<HTMLImageElement | null> {
  const img = new Image(), src = PORTRAITS[`./creatures/${id}.webp`] && await urlOf(id, starlit);
  if (!src) return null;
  img.src = src;
  try { await img.decode(); return img; } catch { return null; }
}

/** The picture of a starlit `id`, or nothing till it is made. */
function useStarlit(id: string, starlit: boolean): string | undefined {
  const [url, setUrl] = useState<{ id: string; url: string }>();
  useEffect(() => {
    if (!starlit) return undefined;
    let here = true;
    void Promise.resolve(urlOf(id, true)).then((it) => { if (here) setUrl({ id, url: it }); });
    return () => { here = false; };
  }, [id, starlit]);
  return url?.id === id ? url.url : undefined;
}

export function Portrait({ id, shadow = false, starlit = false, size }: { id: string; shadow?: boolean; starlit?: boolean | undefined; size: number }) {
  const lit = starlit && !shadow, own = useStarlit(id, lit);
  return <img src={lit ? own : PORTRAITS[`./creatures/${id}.webp`]} width={size} height={size} alt="" draggable={false} className={shadow ? 'brightness-0 opacity-40' : undefined} />;
}
