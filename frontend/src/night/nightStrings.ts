// nightStrings.ts — the night chunk's own lines, and how they join the game's string tables (i18n/strings.js), which t()
// and tIn() read at the call. It lives in the night chunk, its only caller, so the boot chunk pays nothing for it
// (DECISIONS 2026-11-01 (W3-A PR C) items 498 and 533). tests/i18n/key-resolution.test.js merges this table before it
// resolves the t() calls, so a key that lives only here resolves there as it will in the game.
// From strings.js, not i18n.js, which imports the store: scripts/ci/i18n-dead-keys.mjs runs this under plain node.
import { STRINGS, LOCALES } from '../i18n/strings.js';

/**
 * The night's lines, en and zh-CN together, merged when the chunk installs (night/night.js). The units that speak add
 * theirs here (D2's kindle, R1's lend, H1's flame, D3's dawn). D2's Pike line and healer refusal are raised after their callers
 * await loadNight(), so they live here too. A line a player can need before the chunk arrives (it is fetched once
 * the world is built) belongs in i18n/strings.js instead, or its caller awaits night/nightLoader.js loadNight() first,
 * since t() of a key not yet merged shows the key itself.
 */
export const NIGHT_STRINGS = {
  en: {
    'notice.hearthLends': 'The Hearth lends you its fire. Hold R.',
    'notice.emberSleeps': 'Your ember is spent. Fight and build by day to fill it.',
    'notice.kindled': 'The Hearth burns, and wakes a roar in you. A pack is coming!',
    'notice.lightHearth': 'Old Pike: a Husk at the gate! Strike it down, and its fire will light the Hearth.',
    'notice.healerBusy': '{who} cannot mend you in a fight.',
    'notice.hearthDoused': 'The Hearth is out. Light it again (G).',
    'notice.firstBrute': 'A Moss Brute! Dodge when it raises its fists, then strike.',
    'notice.firstCrate': 'It dropped a weapon crate!',
    'notice.hearthRelit': 'The Hearth burns again.',
    'notice.hearthHeld': 'The Hearth held through the night.',
    'notice.hearthOut': 'You came through the night, but the Hearth is out.',
    'notice.lanternHint': 'Mara can forge you a lantern for the next dusk.',
    'notice.holdBegun': 'The shrine wakes. Stay inside the ring!',
    'notice.holdWave': 'More of the Blight are coming for the shrine.',
    'notice.shrineLit': 'The shrine burns. Fall nearby and you rise here.',
    'notice.holdLeft': 'You left the ring. The shrine went dark.',
    'notice.holdFell': 'The shrine went dark when you fell.',
    'notice.holdDragon': 'The shrine will not wake while the dragon is abroad.',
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
    'hud.holdLight': 'Hold the light',
    'hud.holdOutside': 'Back to the ring:',
    'spine.who.guide': 'Old Pike the Warden',
    'spine.who.smith': 'Mara the Smith',
    'spine.who.healer': 'Sister Wren',
    'spine.who.merchant': 'Bram the Trader',
    'spine.takeHint': 'Talk (G) again to take it on.',
    'spine.taken': 'Taken on: {title}.',
    'spine.waitHint': 'Still to do: {title}.',
    'spine.paid': 'Done: {title}. +{xp} XP',
    'spine.seeGiver': 'talk to {who}',
    'spine.returnTo': 'return to {who}',
    'spine.met': 'Done. Return to {who}.',
    'spine.gate.title': 'The first horror',
    'spine.gate.ask': 'cut down a horror at the gate',
    'spine.gate.offer': 'The Blight pushes its horrors to our gate. Cut one down and show me you can hold the frontier.',
    'spine.gate.wait': 'They come from the dark past the wall. One will do, for a start.',
    'spine.gate.done': 'Good. You can hold a line. Mara has steel for anyone who can.',
    'spine.forge.title': 'Steel from the Forge',
    'spine.forge.ask': 'buy something at Mara\'s Forge',
    'spine.forge.offer': 'Bring me stone and coin and I will make you something worth carrying past the shrines. Talk to me at the anvil.',
    'spine.forge.wait': 'The anvil is hot. Pick what you need.',
    'spine.forge.done': 'That will hold an edge. Wren worries about the night; go and hear her.',
    'spine.siege.title': 'Hold the Hearth',
    'spine.siege.ask': 'hold the Hearth until dawn',
    'spine.siege.offer': 'When the sun falls the siege comes for the Hearth. Keep its fire burning and see the dawn.',
    'spine.siege.wait': 'Keep the fire lit. The dawn always comes to those who hold.',
    'spine.siege.done': 'You held. Pike will want you on the road now.',
    'spine.shrine.title': 'Light the first shrine',
    'spine.shrine.ask': 'hold the light at a frontier shrine',
    'spine.shrine.offer': 'Every shrine we relight weakens the Blight Heart. Stand at the crystal, Talk, and hold the light until it burns.',
    'spine.shrine.wait': 'Follow the cold light on the horizon. Hold the ring until the crystal burns.',
    'spine.shrine.done': 'I saw it from the tower. The frontier remembers its light. Bram has news of their captains.',
    'spine.captain.title': 'Break the siege',
    'spine.captain.ask': 'cut down a siege captain',
    'spine.captain.offer': 'Every siege has a captain with a banner on its back. Cut one down and the night breaks with it.',
    'spine.captain.wait': 'Look for the banner in the third wave.',
    'spine.captain.done': 'The traders will sleep easier. Pike is waiting at the tower.',
    'spine.dragon.title': 'The Blight Heart',
    'spine.dragon.ask': 'slay the Shadow Dragon at the Blight Heart',
    'spine.dragon.offer': 'The dragon sleeps at the Blight Heart. Every shrine you lit has weakened it. Go and end it.',
    'spine.dragon.wait': 'Follow the violet light to the Heart. Light more shrines first if it is too strong.',
    'spine.dragon.done': 'The frontier is free. The Hearth will tell this one for a long time.',
  },
  'zh-CN': {
    'notice.hearthLends': '炉火借你一身火力。按住 R。',
    'notice.emberSleeps': '余烬已用尽。白天战斗和建造可重新积满。',
    'notice.kindled': '火塘燃起，唤醒了你体内的咆哮。一群怪物来了！',
    'notice.lightHearth': '老派克：门口有僵尸！打倒它，它的火会点燃火塘。',
    'notice.healerBusy': '{who}无法在战斗中为你疗伤。',
    'notice.hearthDoused': '火塘熄灭了。重新点燃它（G）。',
    'notice.firstBrute': '苔藓巨兽！它举起拳头时闪避，然后反击。',
    'notice.firstCrate': '它掉落了一个武器箱！',
    'notice.hearthRelit': '火塘重新燃起。',
    'notice.hearthHeld': '火塘守住了整整一夜。',
    'notice.hearthOut': '你熬过了这一夜，但火塘已经熄灭。',
    'notice.lanternHint': '玛拉能为你打一盏灯笼，迎接下一个黄昏。',
    'notice.holdBegun': '神龛苏醒了。待在光圈里！',
    'notice.holdWave': '更多凋敝之物正向神龛袭来。',
    'notice.shrineLit': '神龛燃起来了。在附近倒下，会在这里醒来。',
    'notice.holdLeft': '你离开了光圈，神龛暗了下去。',
    'notice.holdFell': '你倒下时神龛暗了下去。',
    'notice.holdDragon': '巨龙在外时，神龛不会苏醒。',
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
    'hud.holdLight': '守住光芒',
    'hud.holdOutside': '回到光圈：',
    'spine.who.guide': '守望者老派克',
    'spine.who.smith': '铁匠玛拉',
    'spine.who.healer': '雷恩修女',
    'spine.who.merchant': '商人布拉姆',
    'spine.takeHint': '再次对话（G）接下任务。',
    'spine.taken': '已接下：{title}。',
    'spine.waitHint': '尚未完成：{title}。',
    'spine.paid': '完成：{title}。+{xp} 经验',
    'spine.seeGiver': '去找{who}',
    'spine.returnTo': '回去找{who}',
    'spine.met': '完成了。回去找{who}。',
    'spine.gate.title': '第一个怪物',
    'spine.gate.ask': '在大门外击倒一个怪物',
    'spine.gate.offer': '凋敝把它的怪物推到我们门口。击倒一个，让我看看你守得住边境。',
    'spine.gate.wait': '它们从墙外的黑暗中来。先击倒一个就够了。',
    'spine.gate.done': '很好，你守得住防线。玛拉愿意给守得住的人打造兵器。',
    'spine.forge.title': '锻炉里的钢',
    'spine.forge.ask': '在玛拉的锻炉买一样东西',
    'spine.forge.offer': '带石头和金币来，我给你打一件能带过神龛的家伙。到铁砧边跟我说话。',
    'spine.forge.wait': '铁砧已经烧热了。挑你需要的吧。',
    'spine.forge.done': '这能保持锋利。雷恩在担心夜晚，去听听她怎么说。',
    'spine.siege.title': '守住炉火',
    'spine.siege.ask': '守住炉火直到黎明',
    'spine.siege.offer': '太阳落下时，围攻会冲着炉火而来。让火一直燃着，撑到黎明。',
    'spine.siege.wait': '让火燃着。坚守的人总会等到黎明。',
    'spine.siege.done': '你守住了。派克现在会想让你上路。',
    'spine.shrine.title': '点亮第一座神龛',
    'spine.shrine.ask': '在一座边境神龛守住光芒',
    'spine.shrine.offer': '我们重燃的每一座神龛都会削弱凋敝之心。站到水晶旁对话，守住光芒直到它燃起。',
    'spine.shrine.wait': '循着地平线上的冷光走。守住光圈，直到水晶燃起。',
    'spine.shrine.done': '我在塔上看到了。边境记得它的光。布拉姆有它们首领的消息。',
    'spine.captain.title': '击破围攻',
    'spine.captain.ask': '击倒一名围攻首领',
    'spine.captain.offer': '每次围攻都有一个背着旗帜的首领。击倒它，夜晚就随之瓦解。',
    'spine.captain.wait': '在第三波里找那面旗帜。',
    'spine.captain.done': '商人们能睡得安稳些了。派克在塔边等你。',
    'spine.dragon.title': '凋敝之心',
    'spine.dragon.ask': '在凋敝之心击败暗影巨龙',
    'spine.dragon.offer': '巨龙在凋敝之心沉睡。你点亮的每一座神龛都削弱了它。去结束这一切吧。',
    'spine.dragon.wait': '循着紫光走向凋敝之心。如果它太强，先去多点亮几座神龛。',
    'spine.dragon.done': '边境自由了。炉火边的人会把这个故事讲很久。',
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
