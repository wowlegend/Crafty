// oxlint.config.ts: rules that each stop a way this game has broken, and no style.
//
// A rule about how code must be written lives here, not in prose and not in a test that reads source text: it answers at
// the line, in the commit hook. Add one when a mistake has happened twice and a selector can see it; put the fix in its
// message. Delete one that has only ever flagged good code. What a type can say goes in the types instead (npm run types).
import { defineConfig } from 'oxlint';

// Mistakes that throw or silently do nothing. An undefined name shipped four crashes (a symbol left behind by a file
// split), and the build does not catch it.
const BUGS = Object.fromEntries([
  'no-undef', 'no-const-assign', 'no-class-assign', 'no-func-assign', 'no-import-assign', 'no-ex-assign', 'no-this-before-super',
  'constructor-super', 'no-new-native-nonconstructor', 'no-obj-calls', 'no-setter-return', 'no-unsafe-finally',
  'no-unsafe-optional-chaining', 'no-unsafe-negation', 'no-dupe-class-members', 'no-dupe-else-if',
  'no-dupe-keys', 'no-duplicate-case', 'no-redeclare', 'no-self-assign', 'no-self-compare', 'no-compare-neg-zero',
  'no-loss-of-precision', 'no-cond-assign', 'no-constant-condition', 'no-unreachable', 'no-unreachable-loop',
  'no-fallthrough', 'no-sparse-arrays', 'no-async-promise-executor', 'no-invalid-regexp', 'no-empty-pattern',
  'no-unused-labels', 'no-unused-private-class-members', 'for-direction', 'getter-return', 'array-callback-return',
  'use-isnan', 'valid-typeof',
].map((r) => [r, 'error']));

// How the game's own code must be written. One array, because a later block's options replace an earlier one's.
const GAME = [
  // The game was renamed once, and every line that spelled the name out had to be found.
  ...['Literal[value=/\\bCrafty\\b|The Last Fire/]', 'TemplateElement[value.raw=/\\bCrafty\\b|The Last Fire/]'].map((selector) => ({
    selector, message: "the game's name is BRAND.name (src/theme/brand.ts), and `{game}` in a line of a table",
  })),
  // iOS has no Pointer Lock API, so a bare call throws there, and from an effect it takes the app to the crash page.
  {
    selector: "MemberExpression[object.name='document'][property.name='exitPointerLock']",
    message: 'release the pointer with releasePointerLock() from src/input/pointerLock.ts: iOS has no exitPointerLock',
  },
  {
    selector: "MemberExpression[property.name='requestPointerLock'][object.type='MemberExpression'][object.object.name='document'][object.property.name='body']",
    message: 'lock the game canvas with requestGameLock() from src/input/pointerLock.ts, never document.body',
  },
  // Above 60 Hz a bare write loses the moves of frames that took no physics step; Rapier's own flag counts a wall as ground.
  {
    selector: 'CallExpression[callee.property.name=/^(setNextKinematicTranslation|computedGrounded)$/]',
    message: 'use moveKinematic() (src/game/kinematicMove.ts) or groundUnder() (src/game/grounding.ts)',
  },
  // Both move the frame clock's last reading to now, so the next frame's delta comes up short by all the work done since
  // this frame began: with 4 ms of it the whole game ran a quarter slow.
  {
    selector: "CallExpression[callee.property.name=/^(getElapsedTime|getDelta)$/]:matches([callee.object.name='clock'], [callee.object.property.name='clock'])",
    message: "read clock.elapsedTime (the frame has already advanced it): this call takes the time since the frame's start out of the next frame's delta",
  },
  // Under WebGPU the world draws into several targets at once and three fills them only from colorNode: a fragmentNode
  // material is skipped with a console warning. The sky dome went missing this way.
  {
    selector: "AssignmentExpression[left.property.name='fragmentNode'], Property[key.name='fragmentNode']",
    message: 'set colorNode (and opacityNode): a material with a fragmentNode is not drawn under WebGPU',
  },
  // To WebGPURenderer this is no hint: it uploads the whole attribute every frame, changed or not. It sent 2.4 MB a frame.
  {
    selector: "MemberExpression[property.name='DynamicDrawUsage']",
    message: 'leave the usage alone and set needsUpdate when the data changes: WebGPU re-uploads a DynamicDrawUsage attribute every frame',
  },
  // The grass, the flowers and the stones each put a new userData in the place of the one that said they stand under the open sky: seen from the mouth of
  // a cave they stood dark in a bright meadow.
  {
    selector: "AssignmentExpression[left.property.name='userData'][right.type='ObjectExpression']:not([right.properties.0.type='SpreadElement'])",
    message: 'add to it with Object.assign(it.userData, { ... }): a new one throws away what its maker wrote there',
  },
  // A copy of a canvas on the card waits for all the card has been asked for: half a second while shaders are being built.
  {
    selector: "NewExpression[callee.property.name='CanvasTexture'], NewExpression[callee.name='CanvasTexture']",
    message: 'paint a PaintedTexture (src/render/paintedTexture.ts): a CanvasTexture holds the page until the graphics card is idle',
  },
  // On the card a number below 0 is 0 to it: handed the cell of a grid, it gave all the ice, and all that shines in the water by night, of the northern half of
  // the world one number, and the ice lay there in rows.
  {
    selector: "ImportDeclaration[source.value='three/tsl'] > ImportSpecifier[imported.name='hash']",
    message: 'use cellHash() (src/render/cellHash.ts): three\'s hash takes every number below 0 for 0, and half the world lies there',
  },
  // React.lazy keeps its failure for good: one lost request took a player's magic away until they reloaded the page.
  {
    selector: "CallExpression[callee.name='lazy'], CallExpression[callee.object.name='React'][callee.property.name='lazy']",
    message: 'fetch it with lazySlot() (src/utils/late.ts), which asks again; a panel goes in ui/panels/lazyPanels.ts',
  },
  // R3F never disposes a geometry or material handed over as a prop, so this saves nothing; all it stops is object.dispose(), the
  // one thing that makes WebGPURenderer let go of a mesh whose material is shared. 113 of these kept every stone and elite for good.
  {
    selector: "JSXOpeningElement[name.name!='primitive'] > JSXAttribute[name.name='dispose']",
    message: 'leave dispose out: shared geometry and materials are safe without it, and with it the graphics card never lets go of the mesh',
  },
  // three writes a program by the picture that is there at that moment, and this one is read point by point: every cloud had steps, and no footprint showed.
  {
    selector: "NewExpression:matches([callee.property.name='DataTexture'], [callee.name='DataTexture'])[arguments.1.value=1][arguments.2.value=1]",
    message: 'let standIn() (src/render/standIn.ts) stand in for a picture that is still to come: what takes the place of a plain DataTexture is read in steps, as that was',
  },
  // The offline copy answers a file under a name that never changes with the one it has: the ground, the leaves, the stone and the Rift were drawn with
  // the last version's sheets on the first visit after an update.
  {
    selector: 'CallExpression > Literal[value=/^\\/.*\\.(avif|webp|png|jpg|bin)$/], CallExpression > TemplateLiteral > TemplateElement[value.raw=/\\.(avif|webp|png|jpg|bin)$/]',
    message: "import the file with '?url' (or import.meta.glob) from beside its code: its name then changes with what is in it",
  },
  // Light that comes and goes more than three times a second can set off a fit: a fuse drew new light every frame, a ghost ship and a warning
  // on the ground blinked four to six times a second. On a clock of ms 0.0189 is three a second, on one of seconds 18.8.
  {
    selector: "AssignmentExpression[left.property.name=/^(intensity|opacity|emissiveIntensity)$/] :matches(CallExpression[callee.object.name='Math'][callee.property.name='random'], CallExpression[callee.property.name='sin'] BinaryExpression[operator='*'] > :matches(Literal[value>0.0188][value<0.15], Literal[value>18.8]))",
    message: 'let it swell twice a second at most, slower or steady: light that blinks faster can set off a fit. A flash asks mayLight() (src/game/flashes.ts) first',
  },
  // Seven controls each heard in a way of their own that a lift would not be told, and two of them forgot the phone that is turned: the
  // hero stood behind the shield for good.
  {
    selector: "CallExpression[callee.property.name='addEventListener'][arguments.0.value='blur']",
    message: 'hear it with onAway() or, for what a finger holds, onFingerLost() (src/input/letGo.ts): a page put away and a phone turned lose the lift too',
  },
  // Eight frames of a film threw: three moves the ears by a time of the page's clock, which had been set back.
  {
    selector: "CallExpression[callee.property.name='linearRampToValueAtTime'], NewExpression[callee.property.name='AudioListener'], NewExpression[callee.name='AudioListener']",
    message: "use glide(), makeEar() or, for a sound just made, course() (src/audio/glide.ts), which start from now and never say a time before it: that throws in the middle of a frame",
  },
  // A --ui-* colour is three bare numbers, so rgba(var(--ui-x), 0.5) is invalid CSS and the browser drops the whole line in silence.
  {
    selector: 'Literal[value=/rgba\\(\\s*var\\(/], TemplateElement[value.raw=/rgba\\(\\s*var\\(/]',
    message: 'write rgb(var(--ui-name) / 0.5): a --ui-* colour is space-separated numbers, which rgba( , ) does not take',
  },
  {
    selector: 'Literal[value=/(^|[^(])var\\(--ui-/]',
    message: 'write rgb(var(--ui-name)): a --ui-* colour is three bare numbers, no colour until rgb() is round it',
  },
];

// Every word on screen comes from t(), or a Chinese player reads English. Not seen: a word kept in a table or a state
// (`name: 'Wall'`, `setMessage('Saved')`); keep its key there, or call t() where it is set.
const COPY = (() => {
  const message = "say it through t(): a key in src/i18n/strings.ts and zhStrings.ts, or for a panel in src/i18n/menuStrings.ts. "
    + "A name that is the same in every language goes in as {'Safari'}";
  const words = '/[A-Za-z]{2}/';
  const said = 'JSXAttribute[name.name=/^(aria-label|label|title|alt|placeholder)$/]';
  const shown = `:matches(JSXElement, JSXFragment, ${said}) > JSXExpressionContainer`;
  return [
    { selector: `JSXText[value=${words}]`, message },
    { selector: `${said} > Literal[value=${words}]`, message },
    { selector: `${shown} > :matches(ConditionalExpression, LogicalExpression) > Literal[value=${words}]`, message },
    { selector: `${shown} > TemplateLiteral > TemplateElement[value.raw=${words}]`, message },
  ];
})();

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

// These give up after a second of the wall's clock, or whatever they are told. What they wait for in the logic tests is
// mostly a file being read, which a busy machine takes longer over: with every file made slow to read, seven test files went red on it.
const WALL_CLOCK_WAIT = [{
  selector: 'CallExpression:matches([callee.name=/^waitFor/], [callee.property.name=/^(waitFor|waitUntil|find(All)?By[A-Z]\\w*)$/])',
  message: 'await whenLoaded(() => screen.queryBy...) (tests/_support/whenLoaded.js) for what an import() brings, or step the clock it runs on: this gives up on a busy machine',
}];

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

export default defineConfig({
  plugins: ['import'],
  categories: { correctness: 'off' },
  jsPlugins: [{ name: 'crafty', specifier: new URL('./scripts/dev/lintRules.js', import.meta.url).pathname }],
  env: { builtin: true, browser: true, worker: true, node: true },
  rules: BUGS,
  overrides: [
    {
      files: ['src/**'],
      rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^(_|React$)', argsIgnorePattern: '^_', ignoreRestSiblings: true }] },
    },
    {
      files: ['src/**'],
      excludeFiles: ['src/**/*.test.*'],
      rules: {
        'crafty/never': ['error', ...GAME],
        'crafty/frame-delta': 'error',
        // Files that import each other in a ring load in an order nobody chose, and one of them reads another before it is there. Types do
        // not count. Out of one: move what both need to a file of its own that asks for neither (net/company.ts, game/clock.ts).
        'import/no-cycle': ['error', { ignoreTypes: true }],
        // Split by what changes together (.claude/rules/structure.md), never to pass this.
        'max-lines': ['error', { max: 900 }],
      },
    },
    // The capture tools are never drawn for a player.
    {
      files: ['src/**/*.{jsx,tsx}'],
      excludeFiles: ['src/**/*.test.*', 'src/devtest/**'],
      rules: { 'crafty/never': ['error', ...GAME, ...COPY] },
    },
    // The types already say these two of TypeScript, where a type's name is no value.
    { files: ['**/*.{ts,tsx}'], rules: { 'no-undef': 'off', 'no-redeclare': 'off' } },
    // A crash in a probe or a CI script gives a false green as readily as one in the game.
    {
      files: ['api/**', 'scripts/**', 'tests/**'],
      globals: Object.fromEntries(
        ['describe', 'it', 'test', 'expect', 'vi', 'beforeEach', 'afterEach', 'beforeAll', 'afterAll'].map((g) => [g, 'readonly']),
      ),
    },
    {
      files: ['tests/**', 'src/**/*.test.*'],
      excludeFiles: ['tests/scripts/_isolatedGit.js'],
      rules: { 'crafty/never': ['error', ...RAW_GIT] },
    },
    { files: ['tests/**/*.test.*', 'tests/_support/**', 'src/**/*.test.*'], rules: { 'crafty/never': ['error', ...RAW_GIT, ...WALL_CLOCK_WAIT] } },
    // Real-browser harnesses only: jsdom lacks these APIs altogether, and tests/_support/iosDocument.js models them there.
    { files: ['src/theme/brand.ts'], rules: { 'crafty/never': 'off' } }, // where the name is
    { files: ['scripts/visual/**'], rules: { 'crafty/never': ['error', ...NO_OP_STUB] } },
    { files: ['tests/e2e/**'], rules: { 'crafty/never': ['error', ...RAW_GIT, ...NO_OP_STUB] } },
  ],
});
