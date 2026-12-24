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
const pngSize = (path) => {
  const png = PNG.sync.read(readFileSync(resolve(PUBLIC, path.replace(/^\//, ''))));
  return [png.width, png.height];
};

/** A JPEG's width and height, from its frame header; it has no see-through pixels to have. */
const jpegSize = (path) => {
  const b = readFileSync(resolve(PUBLIC, path.replace(/^\//, '')));
  expect(b.readUInt16BE(0), `${path} is no JPEG`).toBe(0xffd8);
  let at = 2;
  while (b[at + 1] < 0xc0 || b[at + 1] > 0xc2) at += 2 + b.readUInt16BE(at + 2);
  return [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)];
};

describe('the page\'s head', () => {
  it('names only files that ship', () => {
    const local = [...[...head.values()].filter((v) => /^\/[^/]/.test(v)), /'(\/[\w.]*webmanifest)'/.exec(html)[1]]; // the manifest's link is made by a script
    expect(local).toEqual(expect.arrayContaining(['/apple-touch-icon.jpg', '/manifest.webmanifest']));
    // A file of src/ is one the build ships under its own name.
    expect(local.filter((v) => !existsSync(resolve(PUBLIC, v.startsWith('/src/') ? `..${v}` : v.slice(1))))).toEqual([]);
  });

  it('the share card is an absolute address of an opaque picture, at the size it claims', () => {
    const card = new URL(head.get('og:image'));
    expect(head.get('twitter:image')).toBe(card.href);
    expect(head.get('twitter:card')).toBe('summary_large_image');
    expect(jpegSize(card.pathname)).toEqual([Number(head.get('og:image:width')), Number(head.get('og:image:height'))]);
  });

  it('the iPhone home-screen icon is an opaque 180 px picture', () => {
    expect(jpegSize(head.get('apple-touch-icon'))).toEqual([180, 180]);
  });

  it('every icon ships at the size it is said to have', () => {
    const tab = [...html.matchAll(/<link rel="icon"[^>]*sizes="(\d+)x\d+" href="([^"]+)"/g)];
    expect(tab.length, 'control: the head names icons for a tab').toBeGreaterThan(1);
    for (const [, size, file] of tab) expect(pngSize(file), file).toEqual([Number(size), Number(size)]);
    const { icons } = JSON.parse(readFileSync(resolve(PUBLIC, 'manifest.webmanifest'), 'utf8'));
    expect(icons.map((i) => i.purpose)).toContain('maskable');
    for (const { src, sizes } of icons) {
      const b = readFileSync(resolve(PUBLIC, src.slice(1))); // a WebP without see-through pixels: its frame says its size
      expect([b.toString('latin1', 8, 16), b.readUInt16LE(26), b.readUInt16LE(28)], src).toEqual(['WEBPVP8 ', ...sizes.split('x').map(Number)]);
    }
  });
});
