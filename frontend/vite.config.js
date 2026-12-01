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

// `command` is 'serve' for `vite dev` / `vite preview`'s server, and 'build' for a production build.
// The config is a FUNCTION so `esbuild.drop` can depend on it — see the block below for why that matters.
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
        // Vite 6's default target ('modules': es2020, edge88, firefox78, chrome87, safari14) with Chrome and Edge at 91.
        // esbuild 0.25 lowers every `?.` for Chrome and Edge below 91, whose only optional-chaining failure in the
        // compat-table is an optional call with a spread argument (`f?.(...args)`); the lowering cost the index chunk
        // 7,130 B, and no optional call in the build spreads its arguments (DECISIONS 2026-10-31 (lane L8, round 2)
        // item 350). Firefox and Safari already ran `?.` natively at these versions.
        target: ['es2020', 'edge91', 'firefox78', 'chrome91', 'safari14'],
        // Suppress chunk size warnings: 3D games (Three.js, Rapier) inherently produce large bundles.
        // For zero-stutter gameplay, we intentionally want these loaded upfront.
        chunkSizeWarningLimit: 4000,
        rolldownOptions: {
            output: {
                // Console and debugger calls are dropped by the BUILD's minifier only. A transform-level drop would
                // also reach the dev server, which almost every instrument in this repo drives, and every probe that
                // reads the console would report clean over a stream emptied at transform time
                // (tests/scripts/vite-console-drop.test.js).
                minify: command === 'build' ? { compress: { dropConsole: true, dropDebugger: true } } : undefined,
                // Peel the big STABLE leaf libs out of the app entry chunk. They still load upfront (no dynamic
                // import, so no gameplay stutter), but an app-code deploy no longer busts the multi-MB vendor
                // bytes and the browser fetches them in parallel. Each group names its packages exactly and
                // carries a priority: Rolldown pulls a matched module's dependencies into its group, so without
                // priorities three and rapier land inside r3f (measured on Vite 8.4 / Rolldown: one 3.6 MB chunk).
                // react/react-dom stay unbucketed so the bundler shares them and their init order is untouched.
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
}));
