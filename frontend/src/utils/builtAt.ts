/** When the game this page runs was built (vite.config.js buildMark), as a date that sorts; undefined where no build made it: a test, a dev server, an open world's machine. */
export const builtAt = (): string | undefined => (typeof document === 'undefined' ? undefined : document.querySelector<HTMLMetaElement>('meta[name=build]')?.content.split(' ')[1]);
