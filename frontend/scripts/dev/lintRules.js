// The lint rules of our own, for oxlint.config.ts. Each is an ESLint rule; oxlint runs them unchanged.

/** The options are { selector, message }: every node a selector matches is reported. Selectors are esquery's, over ESTree. */
const never = {
  meta: { schema: false },
  create: (context) => Object.fromEntries(context.options.map(({ selector, message }) => [
    selector, (node) => context.report({ node, message }),
  ])),
};

// Raw, a frame's delta runs through pauses and hitstops, and a long frame lets one mover outrun the rest. Follows the
// callback's second parameter, whatever it is called; a callback passed by name is not seen.
const frameDelta = {
  create: (context) => ({
    'CallExpression[callee.name="useFrame"] > :function.arguments'(fn) {
      const delta = fn.params[1];
      if (delta?.type !== 'Identifier') return;
      for (const { identifier: id } of context.sourceCode.getDeclaredVariables(fn).find((v) => v.name === delta.name).references) {
        if (id.parent.type === 'CallExpression' && /^(worldDelta|realDelta|step[A-Z]\w*)$/.test(id.parent.callee.name)) continue;
        context.report({ node: id, message: 'pass the frame delta only to worldDelta() or realDelta() (src/game/worldClock.js), or to a step function that does' });
      }
    },
  }),
};

export default { meta: { name: 'crafty' }, rules: { never, 'frame-delta': frameDelta } };
