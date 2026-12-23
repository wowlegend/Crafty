import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PNG } from 'pngjs';

// What a shared link and a home screen show is decided by the page's head and never seen by anyone playing: the share
// card was blank for months, an SVG behind a relative path. So: every file the head names ships, and the two pictures
// other programs draw are ones they can draw.
const PUBLIC = resolve(import.meta.dirname, '../../public');
const html = readFileSync(resolve(PUBLIC, '../index.html'), 'utf8');
const head = new Map([...html.matchAll(/<(?:meta|link)\s[^>]*?(?:property|name|rel)="([^"]+)"[^>]*?(?:content|href)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const opaquePng = (path) => {
  const png = PNG.sync.read(readFileSync(resolve(PUBLIC, path.replace(/^\//, ''))));
  expect(png.data.every((v, i) => i % 4 !== 3 || v === 255), `${path} has see-through pixels`).toBe(true);
  return [png.width, png.height];
};

describe('the page\'s head', () => {
  it('names only files that ship', () => {
    const local = [...head.values()].filter((v) => /^\/[^/]/.test(v));
    expect(local).toEqual(expect.arrayContaining(['/favicon.svg', '/apple-touch-icon.png', '/manifest.webmanifest']));
    expect(local.filter((v) => !existsSync(resolve(PUBLIC, v.slice(1))))).toEqual([]);
  });

  it('the share card is an absolute address of an opaque picture, at the size it claims', () => {
    const card = new URL(head.get('og:image'));
    expect(head.get('twitter:image')).toBe(card.href);
    expect(head.get('twitter:card')).toBe('summary_large_image');
    expect(opaquePng(card.pathname)).toEqual([Number(head.get('og:image:width')), Number(head.get('og:image:height'))]);
  });

  it('the iPad home-screen icon is an opaque 180 px picture', () => {
    expect(opaquePng(head.get('apple-touch-icon'))).toEqual([180, 180]);
  });
});
