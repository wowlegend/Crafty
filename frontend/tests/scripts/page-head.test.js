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
  it('a page whose first script is not there yet opens itself again for half a minute, each time after a longer wait, and then no more', () => {
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('crafty_blank')), kept = new Map(), waits = [];
    let reloads = 0;
    const opens = () => { // one page, whose first script fails
      let failed = null;
      const page = { sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) }, location: { reload: () => { reloads += 1; } }, document: { getElementById: () => null }, window: {},
        addEventListener: (_, on) => { failed = on; }, setTimeout: (go, ms) => { waits.push(ms); go(); }, setInterval: () => 0, performance };
      new Function(...Object.keys(page), script)(...Object.values(page));
      failed({ target: { tagName: 'SCRIPT' } });
    };
    for (let i = 0; i < 7; i++) opens();
    expect(reloads).toBe(5);
    expect(waits.slice(0, 5)).toEqual([1500, 3000, 6000, 12000, 24000]);
  });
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
