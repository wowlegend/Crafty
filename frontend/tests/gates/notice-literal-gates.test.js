import { describe, it, expect } from 'vitest';
import { parse } from '@babel/parser';
import { readSourceTree } from '../_support/primitiveCallSites.js';
import { STRINGS } from '../../src/i18n/strings.js';
import { NIGHT_STRINGS } from '../../src/night/nightStrings.js';
import { CREATURE_STRINGS } from '../../src/i18n/creatureStrings.js';

// EVERY NOTICE A CALL SITE RAISES IS A DICTIONARY KEY (registry REVIEW:w2d:notifications-english-literals). The
// notification channel renders a key through t() when the toast is shown (ui/notifications.js), so a key reads in the
// language the player has now; a string that is not a key shows as written, and an English sentence passed that way
// reads in English under zh-CN. The i18n ratchet reads JSX text only, so it never saw these. This reads the syntax tree
// of every source file and fails any call named addNotification whose message is a template literal, or a string
// literal that is not a key, on either side of a condition.
//
// WHAT THIS DOES NOT CHECK: a message built in a variable first and passed by name (reported as a count, not judged:
// the key a variable holds is the call site's own, as DuskWarning's n.key is), and whether each key is translated (the
// i18n parity gates; hud-zh-gates reads each notice in zh-CN).
//
// Mutation-Proof: see the commit trailer.

// The game's tables and the lazy chunks' (night/night.js and creatures/creatureChunk.js merge theirs when they load).
const TABLES = [STRINGS.en, NIGHT_STRINGS.en, CREATURE_STRINGS.en];
const isKey = (s) => TABLES.some((t) => Object.prototype.hasOwnProperty.call(t, s));

/** Every node under `node`, depth first. */
function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, visit);
    else if (v && typeof v.type === 'string') walk(v, visit);
  }
}

const calleeName = (c) => (c.type === 'Identifier' ? c.name
  : (c.type === 'MemberExpression' || c.type === 'OptionalMemberExpression') && !c.computed ? c.property.name : null);

/** The literal messages an argument can be: each branch of a condition, or [] for anything not written as a literal. */
function literalsOf(arg) {
  if (!arg) return [];
  if (arg.type === 'ConditionalExpression') return [...literalsOf(arg.consequent), ...literalsOf(arg.alternate)];
  if (arg.type === 'LogicalExpression') return [...literalsOf(arg.left), ...literalsOf(arg.right)];
  if (arg.type === 'StringLiteral') return [{ text: arg.value, key: isKey(arg.value) }];
  if (arg.type === 'TemplateLiteral') return [{ text: arg.quasis.map((q) => q.value.cooked).join('${}'), key: false }];
  return [];
}

/** Every addNotification call in `files`: where it is and the literal messages it can raise. */
function noticeCalls(files) {
  const calls = [];
  for (const { file, text } of files) {
    const ast = parse(text, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
    walk(ast.program, (n) => {
      if ((n.type === 'CallExpression' || n.type === 'OptionalCallExpression') && calleeName(n.callee) === 'addNotification') {
        calls.push({ at: `${file}:${n.loc.start.line}`, literals: literalsOf(n.arguments[0]) });
      }
    });
  }
  return calls;
}

const englishAt = (calls) => calls.flatMap((c) => c.literals.filter((l) => !l.key).map((l) => `${c.at} "${l.text}"`));

describe('every notice a call site raises is a dictionary key', () => {
  it('no addNotification passes an English literal', () => {
    const calls = noticeCalls(readSourceTree());
    // The denominator: the scan saw the game's notices, keys among them, before it judged them.
    expect(calls.length, 'SETUP: the scan found too few addNotification calls').toBeGreaterThan(25);
    expect(calls.filter((c) => c.literals.some((l) => l.key)).length, 'SETUP: the scan read no key literal').toBeGreaterThan(15);
    expect(englishAt(calls), 'a notice is raised as an English sentence, not a key a language can translate').toEqual([]);
  });

  it('the scan catches a template, a non-key string and a non-key branch, and passes a key and a name', () => {
    const calls = noticeCalls([{ file: 'probe.js', text: [
      's.addNotification(`Looted: ${item}`, "loot");',
      'store.addNotification?.("A dry dust storm", "info");',
      'addNotification(paid ? "notice.looted" : "Chest dropped", "loot");',
      'addNotification("notice.looted", "loot", { vars: { items } });',
      'addNotification(n.key, "warn");',
    ].join('\n') }]);
    expect(calls, 'the probe calls were not all found').toHaveLength(5);
    expect(englishAt(calls)).toEqual(['probe.js:1 "Looted: ${}"', 'probe.js:2 "A dry dust storm"', 'probe.js:3 "Chest dropped"']);
  });
});
