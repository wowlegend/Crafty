// lines.ts — how a power's words are broken over the face of its stone (scene.tsx), as wide as they are measured. Pure.
/** The face has room for this many lines of words, each this wide, in letters this tall: pixels of its 512 across. */
export const FACE = Object.freeze({ wide: 452, px: 50, lines: 4 });

// What stays whole on a line: a word, or one Chinese character, each with the stop that follows it, which no line may begin with.
const PIECE = /(?:[^\s\u3000-\u9fff\uff00-\uffef]+|[\u3000-\u9fff\uff00-\uffef])[\u3001\u3002\uff0c\uff01\uff1a\uff1b\uff1f]*\s*/g;

/** `text` in lines no wider than `wide`: broken at its spaces, and between any two Chinese characters. */
export function lines(measure: (text: string) => number, text: string, wide: number): string[] {
  const out = [''];
  for (const piece of text.match(PIECE) ?? []) {
    if (out.at(-1) && measure(out.at(-1)! + piece.trimEnd()) > wide) out.push('');
    out[out.length - 1] += piece;
  }
  return out.map((l) => l.trim());
}
