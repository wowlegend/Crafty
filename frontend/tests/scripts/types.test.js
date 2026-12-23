import { describe, it, expect } from 'vitest';
import { added, isGuess } from '../../scripts/dev/types.mjs';

const e = (file, what, source, line = 1) => ({ file, line, what, source });
const KIND = e('src/world/worker.js', "TS2339 Property 'kind' does not exist on type '\"crack\" | \"stone\"'.", 'wardAt(x)?.kind');

describe('npm run types charges a change with its own mistakes only', () => {
  it('a mistake main has already is nobody\'s, wherever its line has moved to', () => {
    expect(added([KIND], [{ ...KIND, line: 90 }])).toEqual([]);
  });
  it('a new one is reported beside an old one of the same kind', () => {
    const mine = e(KIND.file, KIND.what, 'wardAt(y)?.kind', 7);
    expect(added([KIND], [KIND, mine])).toEqual([mine]);
  });
  it('an old mistake whose line was edited is still old', () => {
    expect(added([KIND], [e(KIND.file, KIND.what, 'wardAt(x, 1)?.kind')])).toEqual([]);
  });
  it('code moved to another file takes its old mistakes along, and no more', () => {
    const there = e('src/world/edits.js', KIND.what, KIND.source);
    expect(added([KIND], [there])).toEqual([]);
    expect(added([KIND], [KIND, there])).toEqual([there]);
  });
});

describe('what is said of JavaScript is a fact, not a guess at a shape nobody wrote down', () => {
  it.each([
    [KIND.what],
    ["TS2339 Property 'BodyType' does not exist on type 'typeof import(\"rapier\")'."],
    ["TS2339 Property 'playUISound' does not exist on type 'GameState'."],
    ["TS2322 Type '{ onClosee: () => void; }' is not assignable to type 'IntrinsicAttributes & { onClose: any; }'."],
    ["TS2554 Expected 2-3 arguments, but got 1."],
    ["TS2304 Cannot find name 'msg'."],
    ["TS2345 Argument of type '\"feat.miner\"' is not assignable to parameter of type 'Line'."],
    ["TS2353 Object literal may only specify known properties, and 'lenght' does not exist in type 'BlowOptions'."],
  ])('reported: %s', (what) => expect(isGuess(what)).toBe(false));
  it.each([
    ["TS2339 Property 'remote' does not exist on type '{ isMob: boolean; id: any; }'."],
    ["TS2339 Property 'at' does not exist on type 'object'."],
    ["TS2339 Property 'r' does not exist on type 'number | Color'."],
    ["TS2322 Type 'number[]' is not assignable to type 'number'."],
    ["TS2345 Argument of type 'any[]' is not assignable to parameter of type '[any, any, any]'."],
    ["TS2741 Property 'shadow' is missing in type '{ def: any; }' but required in type '{ def: any; shadow: any; }'."],
    ["TS2339 Property 'mul' does not exist on type 'ArrayElementNode<string>'."],
    ["TS2345 Argument of type '`feat.${any}.what`' is not assignable to parameter of type 'Line'."],
  ])('passed over: %s', (what) => expect(isGuess(what)).toBe(true));
});
