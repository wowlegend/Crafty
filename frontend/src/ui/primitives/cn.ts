/** Class lists as one, without the falsy. Of two that set the same property the stylesheet's order decides, not theirs here: so a default that a
 *  caller may replace is a prop by name (Button's `text`), and a className must not set it again. */
export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');
