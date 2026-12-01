import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The game-icon set is a lazy chunk so its ~75 KB of path data stays out of the boot chunk, but the title button's
// sword needs it by the end of the button's 0.9 s fade-in. A dynamic import is requested only once the boot chunk
// has downloaded and run; a modulepreload in index.html starts the fetch beside the boot chunk's own.
const GAME_ICONS_MODULE = '/src/ui/primitives/gameIcons.js';
function preloadGameIcons() {
    let base = '/';
    return {
        name: 'crafty:preload-game-icons',
        apply: 'build',
        configResolved(config) { base = config.base; },
        transformIndexHtml: {
            order: 'post',
            handler(html, ctx) {
                const chunk = Object.values(ctx.bundle ?? {}).find((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith(GAME_ICONS_MODULE));
                if (!chunk) throw new Error(`crafty:preload-game-icons: no chunk is built from ${GAME_ICONS_MODULE}, so there is nothing to preload`);
                return [{ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `${base}${chunk.fileName}` }, injectTo: 'head' }];
            },
        },
    };
}

// Console and debugger calls are dropped by the BUILD's minifier only. A transform-level drop would also reach the dev
// server, which almost every instrument in this repo drives, and every probe that reads the console would report clean
// over a stream emptied at transform time (tests/scripts/vite-console-drop.test.js). Vite bundles web workers in a pass
// of their own that reads `worker.rolldownOptions`, not `build.rolldownOptions`, so both carry it.
const buildMinify = (command) => (command === 'build' ? { compress: { dropConsole: true, dropDebugger: true } } : undefined);

// `command` is 'serve' for `vite dev` / `vite preview`'s server, and 'build' for a production build. The config is a
// FUNCTION so the console drop can depend on it.
export default defineConfig(({ command }) => ({
    plugins: [
        react(),
        preloadGameIcons(),
    ],
    server: {
        port: 3000,
        open: true,
    },
    build: {
        outDir: 'build',
        sourcemap: false,
        // The 'modules' baseline (es2020, edge88, firefox78, chrome87, safari14) with Chrome and Edge at 91. Below 91 the
        // transformer lowers every `?.`, though those versions' only optional-chaining gap in the compat-table is an
        // optional call with a spread argument (`f?.(...args)`), which no call in the build makes; the lowering cost the
        // index chunk 7,130 B (DECISIONS 2026-10-31 (lane L8, round 2) item 350). Firefox and Safari run `?.` natively
        // at these versions.
        target: ['es2020', 'edge91', 'firefox78', 'chrome91', 'safari14'],
        // Suppress chunk size warnings: 3D games (Three.js, Rapier) inherently produce large bundles.
        // For zero-stutter gameplay, we intentionally want these loaded upfront.
        chunkSizeWarningLimit: 4000,
        rolldownOptions: {
            output: {
                minify: buildMinify(command),
                // Peel the big STABLE leaf libs out of the app entry chunk. They still load upfront (no dynamic
                // import, so no gameplay stutter), but an app-code deploy no longer busts the multi-MB vendor
                // bytes and the browser fetches them in parallel. Each group names its packages exactly and
                // carries a priority: Rolldown pulls a matched module's dependencies into its group, so without
                // priorities three and rapier land inside r3f (measured on Vite 8.4 / Rolldown: one 3.6 MB chunk).
                // The same pull puts React, react-dom and zustand, which @react-three/* imports, in the r3f chunk: a
                // React bump moves that chunk's hash, and the r3f budget in scripts/ci/bundle-budget.mjs counts them.
                codeSplitting: {
                    groups: [
                        { name: 'rapier', test: /node_modules[\\/]@dimforge[\\/]/, priority: 30 },
                        { name: 'three', test: /node_modules[\\/](three|three-stdlib)[\\/]/, priority: 20 },
                        { name: 'r3f', test: /node_modules[\\/](@react-three[\\/][^\\/]+|postprocessing)[\\/]/, priority: 10 },
                    ],
                },
            },
        },
    },
    // Only for a build: the worker pass spreads this output over its own default minify, so an undefined would turn it off.
    worker: command === 'build' ? { rolldownOptions: { output: { minify: buildMinify(command) } } } : {},
}));
