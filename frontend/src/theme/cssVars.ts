// cssVars.ts: the interface's colours (tokens.ts UI.color) as the variables the style sheets and tailwind.config.cjs name. `panelRaise` is
// --ui-panel-raise and `rarity.epic` is --ui-rarity-epic, each as its three channels, so that rgb(var(--ui-panel) / 0.8) works.
import { UI } from './tokens.ts';

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export const CSS_VAR_MAP: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(UI.color).flatMap(([name, colour]) => (
  typeof colour === 'string' ? [[`--ui-${kebab(name)}`, channels(colour)]]
    : Object.entries(colour).map(([one, hex]) => [`--ui-${name}-${one}`, channels(hex)]))));

export function applyThemeVars() {
  for (const [name, value] of Object.entries(CSS_VAR_MAP)) document.documentElement.style.setProperty(name, value);
}
