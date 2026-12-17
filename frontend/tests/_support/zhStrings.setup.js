// The zh-CN table is a lazy chunk in the game (i18n/strings.js loadZhStrings). A test that flips the locale or reads
// STRINGS['zh-CN'] means the loaded table, so every test file starts with it in place, as a player's game has it a
// moment after the flip; tests/i18n/lazy-zh.test.js resets the modules to read a fresh, unloaded table.
import { loadZhStrings } from '../../src/i18n/strings.js';

await loadZhStrings();
