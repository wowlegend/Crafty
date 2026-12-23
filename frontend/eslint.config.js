// eslint.config.js: rules that each stop a way this game has broken, and no style.
//
// A rule about how code must be written lives here, not in prose and not in a test that reads source text: it answers at
// the line, in the commit hook. Add one when a mistake has happened twice and a selector can see it; put the fix in its
// message. Delete one that has only ever flagged good code.
import globals from 'globals';
import reactPlugin from 'eslint-plugin-react';

// Mistakes that throw or silently do nothing. An undefined name shipped four crashes (a symbol left behind by a file
// split), and the build does not catch it.
const BUGS = Object.fromEntries([
  'no-undef', 'no-const-assign', 'no-class-assign', 'no-func-assign', 'no-import-assign', 'no-ex-assign', 'no-this-before-super',
  'constructor-super', 'no-new-native-nonconstructor', 'no-obj-calls', 'no-setter-return', 'no-unsafe-finally',
  'no-unsafe-optional-chaining', 'no-unsafe-negation', 'no-dupe-args', 'no-dupe-class-members', 'no-dupe-else-if',
  'no-dupe-keys', 'no-duplicate-case', 'no-redeclare', 'no-self-assign', 'no-self-compare', 'no-compare-neg-zero',
  'no-loss-of-precision', 'no-cond-assign', 'no-constant-condition', 'no-unreachable', 'no-unreachable-loop',
  'no-fallthrough', 'no-sparse-arrays', 'no-async-promise-executor', 'no-invalid-regexp', 'no-empty-pattern',
  'no-unused-labels', 'no-unused-private-class-members', 'for-direction', 'getter-return', 'array-callback-return',
  'use-isnan', 'valid-typeof',
].map((r) => [r, 'error']));

const language = (extra = {}) => ({
  ecmaVersion: 2025,
  sourceType: 'module',
  parserOptions: { ecmaFeatures: { jsx: true } },
  globals: { ...globals.browser, ...globals.worker, ...globals.node, ...extra },
});

// Raw, a frame's delta runs through pauses and hitstops, and a long frame lets one mover outrun the rest. Follows the
// callback's second parameter, whatever it is called; a callback passed by name is not seen.
const FRAME_DELTA = {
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

// How the game's own code must be written. One array, because a later block's options replace an earlier one's.
const GAME = [
  // iOS has no Pointer Lock API, so a bare call throws there, and from an effect it takes the app to the crash page.
  {
    selector: "MemberExpression[object.name='document'][property.name='exitPointerLock']",
    message: 'release the pointer with releasePointerLock() from src/input/pointerLock.js: iOS has no exitPointerLock',
  },
  {
    selector: "MemberExpression[property.name='requestPointerLock'][object.type='MemberExpression'][object.object.name='document'][object.property.name='body']",
    message: 'lock the game canvas with requestGameLock() from src/input/pointerLock.js, never document.body',
  },
  // Above 60 Hz a bare write loses the moves of frames that took no physics step; Rapier's own flag counts a wall as ground.
  {
    selector: 'CallExpression[callee.property.name=/^(setNextKinematicTranslation|computedGrounded)$/]',
    message: 'use moveKinematic() (src/game/kinematicMove.js) or supportedGround() (src/game/grounding.js)',
  },
  // Capture turns on after boot, so a module-scope read is always false.
  {
    selector: "CallExpression[callee.name='isCaptureMode']:not(:function *)",
    message: 'read isCaptureMode() inside the callback: capture turns on after boot',
  },
  // Under WebGPU the world draws into several targets at once and three fills them only from colorNode: a fragmentNode
  // material is skipped with a console warning. The sky dome went missing this way.
  {
    selector: "AssignmentExpression[left.property.name='fragmentNode'], Property[key.name='fragmentNode']",
    message: 'set colorNode (and opacityNode): a material with a fragmentNode is not drawn under WebGPU',
  },
];

// Git exports GIT_DIR to every hook, and the commit hook runs tests: a test that shells out to git with it works on the
// CALLER's repository. One re-initialised the main checkout as bare.
const RAW_GIT = (() => {
  const exec = '/^(execFileSync|execSync|spawnSync|spawn|execFile|exec)$/';
  const git = '/^git(\\s|$)/';
  const message =
    "raw git in a test runs against the CALLER's repo inside a hook — use fixtureGit / isolatedGitEnv (tests/scripts/_isolatedGit.js)";
  const literal = `[arguments.0.type='Literal'][arguments.0.value=${git}]`;
  const template = `[arguments.0.type='TemplateLiteral'][arguments.0.quasis.0.value.raw=${git}]`;
  return [
    { selector: `CallExpression[callee.name=${exec}]${literal}`, message },
    { selector: `CallExpression[callee.property.name=${exec}]${literal}`, message },
    { selector: `CallExpression[callee.name=${exec}]${template}`, message },
    { selector: `CallExpression[callee.property.name=${exec}]${template}`, message },
  ];
})();

// A no-op put in place of a browser API makes a spec run a path no player runs: three probes stubbed exitPointerLock to
// look like iOS, and the death crash they hid shipped. Seen: an empty body, or one that only yields null, undefined or
// Promise.resolve(), assigned to a member or given to defineProperty. A function that returns a real value is left alone.
const NO_OP_STUB = (() => {
  const message =
    'a no-op stub hides the path the platform takes: delete an API the target lacks (tests/_support/iosDocument.js ' +
    'says how), keep a real one real, and wrap one you observe so it still calls through';
  const fn = ':matches(ArrowFunctionExpression, FunctionExpression)';
  const yieldsNothing = (at) => [
    `[${at}.type='Literal'][${at}.raw='null']`,
    `[${at}.type='Identifier'][${at}.name='undefined']`,
    `[${at}.type='UnaryExpression'][${at}.operator='void']`,
    `[${at}.type='CallExpression'][${at}.callee.object.name='Promise'][${at}.callee.property.name='resolve'][${at}.arguments.length=0]`,
  ];
  const onlyReturn = "[body.type='BlockStatement'][body.body.length=1][body.body.0.type='ReturnStatement']";
  const nothing = [
    "[body.type='BlockStatement'][body.body.length=0]",
    `${onlyReturn}[body.body.0.argument=null]`,
    ...yieldsNothing('body'),
    ...yieldsNothing('body.body.0.argument').map((n) => `${onlyReturn}${n}`),
  ];
  const assigned = nothing.map((n) => ({ selector: `AssignmentExpression[left.type='MemberExpression'] > ${fn}.right${n}`, message }));
  const described = nothing.map((n) => ({
    selector: `CallExpression[callee.object.name='Object'][callee.property.name='defineProperty'] > ObjectExpression > Property[key.name=/^(value|get)$/] > ${fn}.value${n}`,
    message,
  }));
  return [...assigned, ...described];
})();

export default [
  {
    files: ['src/**/*.{js,jsx}'],
    plugins: { react: reactPlugin },
    languageOptions: language(),
    settings: { react: { version: '19.0' } },
    rules: {
      ...BUGS,
      'react/jsx-no-undef': 'error',
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['src/**/*.{js,jsx}'],
    ignores: ['src/**/*.test.{js,jsx}'],
    plugins: { crafty: { rules: { 'frame-delta': FRAME_DELTA } } },
    rules: { 'no-restricted-syntax': ['error', ...GAME], 'crafty/frame-delta': 'error' },
  },
  // A crash in a probe or a CI script gives a false green as readily as one in the game.
  {
    files: ['api/**/*.js', 'scripts/**/*.{js,mjs}', 'tests/**/*.{js,jsx,mjs}'],
    languageOptions: language(Object.fromEntries(
      ['describe', 'it', 'test', 'expect', 'vi', 'beforeEach', 'afterEach', 'beforeAll', 'afterAll'].map((g) => [g, 'readonly']),
    )),
    rules: BUGS,
  },
  {
    files: ['tests/**/*.{js,jsx,mjs}', 'src/**/*.test.{js,jsx}'],
    ignores: ['tests/scripts/_isolatedGit.js'],
    rules: { 'no-restricted-syntax': ['error', ...RAW_GIT] },
  },
  // Real-browser harnesses only: jsdom lacks these APIs altogether, and tests/_support/iosDocument.js models them there.
  { files: ['scripts/visual/**/*.{js,mjs}'], rules: { 'no-restricted-syntax': ['error', ...NO_OP_STUB] } },
  { files: ['tests/e2e/**/*.{js,mjs}'], rules: { 'no-restricted-syntax': ['error', ...RAW_GIT, ...NO_OP_STUB] } },
];
