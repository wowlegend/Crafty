// Every word the game can show, in one table: a part of play brings its words when it is first wanted, so a test that
// reads STRINGS as it stands reads half of them. A new table is in as soon as its file is called ...Strings, words or ...Words.
import { STRINGS } from '../../src/i18n/strings.ts';
import { TOUCH_STRINGS } from '../../src/i18n/touchStrings.ts';
import { mergeStrings } from '../../src/night/nightStrings.ts';

for (const file of Object.values(import.meta.glob('../../src/**/*{trings,ords}.ts', { eager: true }))) for (const table of Object.values(file)) if (table?.en && table['zh-CN'] && table !== TOUCH_STRINGS) mergeStrings(table);
export { STRINGS };
