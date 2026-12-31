import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.endsWith('.js') && c.parentURL) { for (const x of ['.ts', '.tsx']) { const u = new URL(s.slice(0, -3) + x, c.parentURL); if (existsSync(fileURLToPath(u))) return n(u.href, c); } } throw e; } } });
