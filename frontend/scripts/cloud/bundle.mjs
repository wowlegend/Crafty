#!/usr/bin/env node
/**
 * bundle.mjs: the game's own rules as one function, for a place that has no page: a world that leads itself on Cloudflare
 * (src/open/leader.ts) and the crowd that tries it (scripts/cloud/crowd.mjs).
 *
 * The game keeps its state in modules, since a page is one game. A server holds many worlds in one process, so what is built here
 * is a function: each call of it runs every module anew and answers with a game of its own (about 20 ms and half a megabyte).
 *   node scripts/cloud/bundle.mjs        writes cloud/made/leader.js, which wrangler.jsonc's build does before it deploys
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** A server draws nothing and plays nothing: a model, a picture or a sound is an empty name there. */
const noFiles = { name: 'crafty:no-files', enforce: 'pre', load: { filter: { id: /\.(glb|bin|webp|avif|png|jpg|gz|ogg|mp3|wav|woff2|css|wasm)(\?|$)/ }, handler: () => ({ code: 'export default ""', moduleType: 'js' }) } };

export async function bundleGame(entry) {
  const out = await build({
    root: ROOT, configFile: false, logLevel: 'error', publicDir: false, mode: 'production',
    plugins: [noFiles],
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false, minify: true, target: 'es2024',
      lib: { entry: join(ROOT, entry), formats: ['iife'], name: '__game' },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const { code } = [out].flat()[0].output.find((o) => o.type === 'chunk');
  return `export default function newGame() {\n${code}\nreturn __game;\n}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const to = join(ROOT, 'cloud/made');
  mkdirSync(to, { recursive: true });
  const code = await bundleGame('src/open/leader.ts');
  writeFileSync(join(to, 'leader.js'), code);
  console.log(`cloud/made/leader.js: ${Math.round(code.length / 1024)} KB`);
}
