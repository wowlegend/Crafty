#!/usr/bin/env node
/**
 * make-icons.mjs: render the app icons from src/theme/brand.ts and the title's own fire.
 *
 * The mark is the Hearth: a flame in one cube with a corner cut out, on the night ground. `iconSvg` is the one drawing;
 * public/favicon.svg is it written out, and every PNG is it drawn at its size in headless Chromium. The sizes, purposes
 * and mark radii come from ICONS in src/theme/brand.ts.
 *
 *   node scripts/visual/make-icons.mjs              write every icon into public/
 *   node scripts/visual/make-icons.mjs --out=<dir>  write them into <dir> instead
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { BRAND, ICONS } from '../../src/theme/brand.ts';
import { localChromium, softwareLaunch } from './local-eyes.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The icon on a 100-unit square. `radius` is the circle, as a share of the side, that holds the mark's corners;
 *  `round` cuts the square's own corners for a browser tab, which masks nothing itself. */
export function iconSvg({ radius, round = 0, ground = BRAND.ground }) {
  // The mark is drawn on 40 x 60 (Flame.jsx), so its half diagonal is 36.06.
  const k = (radius * 100) / 36.06;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <radialGradient id="g" cx="50%" cy="68%" r="62%">
      <stop offset="0" stop-color="#8A3A12"/><stop offset=".45" stop-color="#3A2030"/><stop offset="1" stop-color="${ground}"/>
    </radialGradient>
  </defs>
  <rect width="100" height="100" rx="${round}" fill="url(#g)"/>
  <g transform="translate(${(50 - 20 * k).toFixed(2)} ${(50 - 30 * k).toFixed(2)}) scale(${k.toFixed(4)})">
    <path fill="#E8641F" d="M20 0 L25 13 L32 9 L33 24 L39 32 L36 48 L28 60 H12 L4 49 L1 33 L8 22 L9 10 L15 16Z"/>
    <path fill="#FFA23A" d="M21 17 L25 28 L31 27 L31 43 L25 60 H15 L8 47 L10 33 L15 35Z"/>
    <path fill="#FFEAB0" d="M20 34 L24 42 L26 49 L22 60 H17 L13 50Z"/>
  </g>
</svg>
`;
}

async function main() {
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const outDir = outArg ? resolve(outArg.slice('--out='.length)) : join(APP, 'public');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'favicon.svg'), iconSvg({ radius: 0.47, round: 14 }));
  const browser = await chromium.launch(softwareLaunch(localChromium(), 'webgl'));
  try {
    const page = await browser.newPage();
    for (const icon of ICONS) {
      await page.setViewportSize({ width: icon.size, height: icon.size });
      await page.setContent(`<!doctype html><style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${iconSvg({ radius: icon.glyphRadius })}`);
      writeFileSync(join(outDir, icon.file), await page.screenshot());
      console.log(`make-icons: wrote ${icon.file} (${icon.size}x${icon.size}, ${icon.purpose})`);
    }
    console.log('make-icons: put apple-touch-icon.png down to 64 colours before it is committed: it rides in the page itself (vite.config.js iconInPage)');
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
