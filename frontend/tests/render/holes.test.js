import { expect, it } from 'vitest';
import { endAtHoles } from '../../src/render/holes.ts';

it('a point that is dropped is over, but beside an edge it goes on with its neighbours', () => {
  const flow = 'let a = 1.0;\n\tif ( ( ! ( texel.a > 0.5 ) ) ) {\n\n\t\tdiscard;\n\t\t\n\n\t}\n\n\toutput.color = lit();\n\treturn output;';
  const text = endAtHoles(flow);
  expect(text).toContain('let hole0 = ( ! ( texel.a > 0.5 ) );');
  expect(text.replace(/\s+/g, ' ')).toContain('if ( hole0 ) { discard; if ( ! hole0Edge ) { return output; } } output.color = lit();');
});
it('a shader without holes stays as it was', () => { expect(endAtHoles('if ( a ) {\n\tb = 1;\n}\nreturn output;')).toBe('if ( a ) {\n\tb = 1;\n}\nreturn output;'); });
