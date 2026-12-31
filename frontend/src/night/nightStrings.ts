// nightStrings.ts — the night chunk's own lines, and how they join the game's string tables (i18n/strings.js), which t()
// and tIn() read at the call. It lives in the night chunk, its only caller, so the boot chunk pays nothing for it
// (DECISIONS 2026-11-01 (W3-A PR C) items 498 and 533). tests/i18n/key-resolution.test.js merges this table too before it
// looks for lines that nothing asks for.
// From strings.js, not i18n.js, which imports the store: scripts/ci/i18n-dead-keys.mjs runs this under plain node.
import { STRINGS, LOCALES } from '../i18n/strings.ts';

/**
 * The night's lines, en and zh-CN together, merged when the chunk installs (night/night.js). The units that speak add
 * theirs here (D2's kindle, R1's lend, H1's flame, D3's dawn). D2's Pike line and healer refusal are raised after their callers
 * await loadNight(), so they live here too. A line a player can need before the chunk arrives (it is fetched once
 * the world is built) belongs in i18n/strings.js instead, or its caller awaits night/nightLoader.js loadNight() first,
 * since t() of a key not yet merged shows the key itself.
 */
export const NIGHT_STRINGS = {
  en: {
    'notice.hearthLends': 'The Hearth lends you its fire. Press {R}!',
    'notice.emberSleeps': 'Your fire is spent. Fight with your magic to fill it again.',
    'notice.kindled': 'The Hearth burns again! But the dark has seen it: a pack is coming.',
    'coach.husk': 'A husk comes! Strike it, and its fire lights the Hearth',
    'coach.light': 'Its fire leaps to the Hearth',
    'coach.roar': 'Press {key}: become the fire’s own dragon',
    'coach.strike': 'Strike the monster!',
    'coach.cast': 'Now throw fire at one',
    'coach.beast': 'You are a dragon! Attack, and burn the pack',
    'coach.pack': 'Beat the pack before it puts out the fire',
    'coach.brute': 'Dodge the brute’s fists, then strike',
    'coach.brute.name': 'A moss brute has smelled the smoke',
    'coach.crate': 'It dropped a chest that rattles. Walk into it!',
    'notice.healerBusy': '{who} cannot mend you in a fight.',
    'notice.hearthDoused': 'The Hearth is out. Light it again ({G}).',
    'notice.hearthRelit': 'The Hearth burns again.',
    'notice.hearthHeld': 'The Hearth held through the night.',
    'notice.hearthOut': 'You came through the night, but the Hearth is out.',
    'notice.lanternHint': 'Mara can forge you a lantern for the next dusk.',
    'notice.hearthFar': 'They are at the Hearth and nobody is home. {n} of its 4 flames left: run!',
    'notice.hearthFarAll': 'They are at the Hearth and nobody is home: run!',
    'notice.holdBegun': 'The shrine wakes, and so do they. Three waves, and stay inside the ring',
    'notice.holdWave': 'More are coming for the shrine',
    'notice.holdKeeper': 'Here comes the one who put it out',
    'notice.shrineLit': 'The shrine burns. Fall nearby and you rise here.',
    'notice.holdLeft': 'You left the ring, and the shrine went dark. It can be tried again',
    'notice.holdFell': 'The shrine went dark when you fell. It will wait for you',
    'notice.holdDragon': 'The shrine will not wake while the dragon is abroad.',
    'notice.roomNear': 'Something guards an old stone room close by, to the {way}. Dig through to it!',
    'notice.roomWon': 'Its last guardian falls, and the altar gives up its treasure!',
    'notice.blood.dusk': 'The moon is rising red. Tonight\'s monsters are tougher, and they carry coins and crates.',
    'notice.blood.night': 'Night {n}: the blood moon! Beat its monsters for coins, and its lords for weapon crates.',
    'notice.blood.reward': 'Dawn! +{xp} XP, {item}!',
    'notice.blood.dawn': 'The blood moon sets. You felled {felled}, for {coins} coins and {crates}.',
    'notice.blood.dawnNoCrate': 'The blood moon sets. You felled {felled}, for {coins} coins. Its lords carry the crates: beat one next time!',
    'notice.blood.dawnNone': 'The blood moon sets. Its monsters carry the coins and the crates: beat one next time and they are yours.',
    'blood.crates.one': '{n} crate',
    'blood.crates.other': '{n} crates',
    'notice.blood.morning': 'A red sky this morning. Tonight the blood moon rises, and there are crates to win. Get ready!',
    'notice.blood.lord': 'A blood lord is here! Beat it for a weapon crate.',
    'notice.blood.lordFell': 'A blood lord falls. It drops a crate!',
    'notice.blood.crate': 'A weapon crate is in your bag. Open it whenever you like.',
    'blood.name': 'Blood {name}',
    'blood.lord': 'Blood Lord',
    'hud.bloodTally': 'Tonight: {felled} felled, {coins} coins, {crates} crates',
    'hud.holdLight': 'Clear the ring: {n} left',
    'hud.holdKeeper': 'Beat the keeper, and the shrine is yours',
    'hud.holdOutside': 'Back to the ring:',
    'spine.who.guide': 'Old Pike the Warden',
    'spine.who.smith': 'Mara the Smith',
    'spine.who.healer': 'Sister Wren',
    'spine.who.merchant': 'Bram the Trader',
  },
  'zh-CN': {
    'notice.hearthLends': '炉火借你一身火力。按 {R}！',
    'notice.emberSleeps': '火焰已用尽。用魔法战斗来重新积满。',
    'notice.kindled': '炉火重新燃起！可是黑暗也看见了它：一群怪物来了。',
    'coach.husk': '尸傀来了！打倒它，它的火能点燃炉火',
    'coach.light': '它的火跃向炉心',
    'coach.roar': '按 {key}：化身炉火之龙',
    'coach.strike': '攻击怪物！',
    'coach.cast': '再向它扔一团火',
    'coach.beast': '你就是巨龙！出击，烧光怪群',
    'coach.pack': '在怪群扑灭炉火前击败它们',
    'coach.brute': '躲开苔藓蛮兽的拳头，再反击',
    'coach.brute.name': '苔藓蛮兽闻到了烟味',
    'coach.crate': '它掉了一个会晃动的宝箱，走过去拿！',
    'notice.healerBusy': '{who}无法在战斗中为你疗伤。',
    'notice.hearthDoused': '火塘熄灭了。重新点燃它（{G}）。',
    'notice.hearthRelit': '火塘重新燃起。',
    'notice.hearthHeld': '火塘守住了整整一夜。',
    'notice.hearthOut': '你熬过了这一夜，但火塘已经熄灭。',
    'notice.lanternHint': '玛拉能为你打一盏灯笼，迎接下一个黄昏。',
    'notice.hearthFar': '它们围住了火塘，家里没人。四团火只剩 {n} 团了，快回去！',
    'notice.hearthFarAll': '它们围住了火塘，家里没人。快回去！',
    'notice.holdBegun': '神龛苏醒了，它们也醒了。撑过三波，别离开光圈',
    'notice.holdWave': '更多怪物正向神龛袭来',
    'notice.holdKeeper': '熄灭神龛的家伙来了',
    'notice.shrineLit': '神龛燃起来了。在附近倒下，会在这里醒来。',
    'notice.holdLeft': '你离开了光圈，神龛暗了下去。随时可以再试',
    'notice.holdFell': '你倒下时神龛暗了下去。它会等你回来',
    'notice.holdDragon': '巨龙在外时，神龛不会苏醒。',
    'notice.roomNear': '{way}面不远处有一间古老的石室，有守卫把守。挖过去看看！',
    'notice.roomWon': '最后一个守卫倒下了，祭坛交出了它的宝物！',
    'notice.blood.dusk': '月亮正泛起血红。今夜的怪物更凶猛，身上带着金币和武器箱。',
    'notice.blood.night': '第 {n} 夜：血月升起！击倒怪物得金币，击倒领主得武器箱。',
    'notice.blood.reward': '黎明！+{xp} 经验，{item}！',
    'notice.blood.dawn': '血月落下。你击倒了 {felled} 只怪物，赢得 {coins} 枚金币和 {crates}。',
    'notice.blood.dawnNoCrate': '血月落下。你击倒了 {felled} 只怪物，赢得 {coins} 枚金币。武器箱在领主身上，下次击倒一个！',
    'notice.blood.dawnNone': '血月落下。金币和武器箱都在怪物身上：下次击倒它们，就归你了。',
    'blood.crates.one': '{n} 个武器箱',
    'blood.crates.other': '{n} 个武器箱',
    'notice.blood.morning': '清晨的天空泛着红光。今夜血月升起，有武器箱等你来赢。做好准备！',
    'notice.blood.lord': '血月领主来了！击倒它，赢得武器箱。',
    'notice.blood.lordFell': '血月领主倒下了，掉出一个武器箱！',
    'notice.blood.crate': '武器箱已放进背包，随时可以打开。',
    'blood.name': '血月{name}',
    'blood.lord': '血月领主',
    'hud.bloodTally': '今夜：击倒 {felled}，金币 {coins}，武器箱 {crates}',
    'hud.holdLight': '清空光圈：还剩 {n} 个',
    'hud.holdKeeper': '打败守龛者，神龛就归你了',
    'hud.holdOutside': '回到光圈：',
    'spine.who.guide': '守望者老派克',
    'spine.who.smith': '铁匠玛拉',
    'spine.who.healer': '雷恩修女',
    'spine.who.merchant': '商人布拉姆',
  },
};

type Table = Record<string, string>;
/**
 * Add `tables` (en and zh-CN with the same keys) to the game's tables, or throw, so a line never ships in one language
 * only. A key the tables already hold keeps its text: the same text is skipped (a chunk loaded again), a different one
 * throws. Nothing is added unless every key passes. Returns the keys added.
 */
export function mergeStrings(tables: Readonly<Record<string, Readonly<Table>>>): string[] {
  const into: Record<string, Table> = STRINGS;
  const [en, zh] = LOCALES.map((loc) => tables[loc] || {});
  const keys = Object.keys(en);
  const bad = [...Object.keys(zh), ...keys].filter((k) => !(k in en && k in zh)
    || (k in into.en && (into.en[k] !== en[k] || into['zh-CN'][k] !== zh[k])));
  if (bad.length) throw new Error(`mergeStrings: unpaired or clashing keys ${bad}`);
  const added = keys.filter((k) => !(k in into.en));
  for (const k of added) {
    into.en[k] = en[k];
    into['zh-CN'][k] = zh[k];
  }
  return added;
}
