// Loaded before each test file of a `npm run plant` run: says which planted bugs the file reaches, or makes one of them live.
import { afterAll, expect } from 'vitest';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.env.PLANT_DIR;
const { record, active } = JSON.parse(readFileSync(join(dir, 'now.json'), 'utf8'));
const ids = new Set();
let calls = 0;
globalThis.__planted = record
  ? (id) => { ids.add(id); return false; }
  : (id) => {
      if (id !== active) return false;
      if (++calls > 2e7) throw new Error('the planted bug loops for ever');
      return true;
    };
if (record) afterAll(() => appendFileSync(join(dir, 'reached.jsonl'), `${JSON.stringify({ test: expect.getState().testPath, ids: [...ids] })}\n`));
