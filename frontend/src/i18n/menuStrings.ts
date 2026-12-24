// menuStrings.ts: every line only the menu reads, in both languages, merged into the tables when the menu's chunk arrives
// (ui/panels/panelBundle.js), so the page that boots carries none of it. Items keep their English name as the save's key;
// what a player reads is `item.<key>` (ui/menu/names.js).
import { ITEMS } from '../data/items.ts';
import { BLOCK_TYPES } from '../world/Blocks.ts';
import { GIANT_PREFIX } from '../game/weapons.ts';
import type { LinesOf } from './strings.ts';

const WEAPON_ZH = {
  'Militia Sword': '民兵剑', 'Twin Knives': '双生匕首', 'Hunting Spear': '猎矛', 'Wood Axe': '伐木斧',
  'Bramble Blade': '荆棘之刃', "Watchman's Pike": '守望者长枪', "Mason's Maul": '石匠大锤', Reaver: '掠夺者',
  Emberbrand: '余烬之剑', 'Galewing Knives': '风翼匕首', Tidepiercer: '破潮矛', Gravecleaver: '裂墓巨剑',
  Stormcaller: '唤雷剑', Sunsplitter: '裂日巨剑', Worldbreaker: '碎界巨锤', Everfrost: '永霜',
};
const ITEM_ZH = {
  ...WEAPON_ZH, ...Object.fromEntries(Object.entries(WEAPON_ZH).map(([name, zh]) => [GIANT_PREFIX + name, `巨型${zh}`])), 'Weapon Crate': '武器箱',
  Bone: '骨头', Leather: '皮革', 'Iron Nugget': '铁粒', Emerald: '绿宝石', Arrow: '箭', 'Spider Eye': '蜘蛛眼', String: '丝线', 'Ender Pearl': '虚空珍珠',
  'Health Potion': '生命药水', 'Mana Potion': '魔力药水', Diamond: '钻石', 'Golden Crown': '黄金王冠', 'Star Fragment': '星辰碎片', sword: '木剑',
  'Wooden Shield': '木盾', 'Stone Sword': '石剑', 'Leather Helmet': '皮盔', 'Leather Chestplate': '皮甲', 'Leather Boots': '皮靴',
  'Iron Sword': '铁剑', 'Iron Shield': '铁盾', 'Iron Helmet': '铁盔', 'Iron Chestplate': '铁甲', 'Iron Boots': '铁靴',
  'Diamond Sword': '钻石剑', 'Diamond Shield': '钻石盾', 'Diamond Helmet': '钻石盔', 'Diamond Chestplate': '钻石甲', 'Diamond Boots': '钻石靴',
  'Crown of the Dragon King': '龙王之冠', 'Ember Fang': '余烬之牙', Lodestone: '磁石', 'Snare Knot': '缚兽结', 'Prism Shard': '棱光碎片', 'Dragon Scale': '龙鳞',
  'Storm Anklet': '风暴脚环', 'Last Word': '最后一言', 'Blood Cup': '血之杯', 'Echo Bell': '回响之钟', 'Winter Heart': '寒冬之心', 'Glass Fang': '琉璃之牙', 'Thorn Heart': '荆棘之心', 'Ghost Blades': '幽灵之刃',
};
const BLOCK_ZH = {
  grass: '草方块', dirt: '泥土', stone: '石头', wood: '橡木', birch_wood: '桦木', leaves: '树叶', glass: '玻璃', water: '水', lava: '熔岩', diamond: '钻石矿', gold: '金矿',
  iron: '铁矿', coal: '煤矿', sand: '沙子', snow: '雪', cactus: '仙人掌', cobblestone: '圆石', flower_red: '红花', flower_yellow: '黄花', chest: '木箱', lantern: '灯笼', tidestone: '潮石', crackstone: '硬壳石',
} satisfies Record<keyof typeof BLOCK_TYPES, string>;
const ZH: Readonly<Record<string, string>> = { ...BLOCK_ZH, ...ITEM_ZH };
// A name the zh table lacks reads in English there, as it would have; src/i18n/menuStrings.test.js names any.
type Names = Readonly<Record<`item.${string}`, string>>;
const enItems: Names = Object.fromEntries([...Object.values(ITEMS).map((d) => [`item.${d.name}`, d.name === 'sword' ? 'Wooden Sword' : d.name]), ...Object.entries(BLOCK_TYPES).map(([k, d]) => [`item.${k}`, d.name])]);
const zhItems: Names = Object.fromEntries(Object.entries(enItems).map(([k, en]) => [k, ZH[k.slice(5)] ?? en]));

export const MENU_STRINGS = {
  en: {
    ...enItems,
    'slot.weapon': 'Weapon', 'slot.offhand': 'Shield', 'slot.head': 'Head', 'slot.chest': 'Chest', 'slot.boots': 'Boots', 'slot.relic': 'Relic',
    'hero.yours': 'Your hero', 'hero.warden': 'The Warden', 'hero.wayfinder': 'The Wayfinder', 'hero.spellblade': 'The Spellblade',
    'gear.worn': 'Worn', 'gear.empty': 'Nothing', 'gear.wear': 'Wear', 'gear.takeOff': 'Take off', 'gear.use': 'Use', 'gear.build': 'Build with this', 'gear.fight': 'In a fight',
    'gear.coins': '{n} coins', 'gear.bagEmpty': 'Your bag is empty. What you gather and win lands here.',
    'gear.hint': 'Point at anything to look at it. Click to wear, use or build with it.',
    'gear.shelf.gear': 'Gear', 'gear.shelf.use': 'To use', 'gear.shelf.part': 'For the Forge', 'gear.shelf.block': 'Blocks',
    'look.heals': 'Heals {n} health.', 'look.mana': 'Restores {n} mana.', 'look.xp': 'Gives {n} XP.', 'look.forge': 'A price Mara\'s Forge takes.', 'look.sells': 'Bram pays {n} coins for one.',
    'build.shape': 'Shape', 'build.with': 'Block',
    'build.single': 'One block', 'build.single.what': 'Place them one at a time', 'build.wall': 'Wall', 'build.wall.what': '{n} high', 'build.floor': 'Floor', 'build.floor.what': '{n} by {n}',
    'build.cube': 'Cube', 'build.cube.what': '{n} by {n} by {n}', 'build.delete': 'Remove', 'build.delete.what': 'Take back what you placed, {n} by {n} by {n}',
    'set.sound': 'Sound', 'set.play': 'Play', 'set.picture': 'Picture', 'set.back': 'Back to the title', 'set.howTo': 'How to play',
    'set.feedback.what': 'How hard the screen shakes and stops on a hit', 'set.motion.what': 'No shaking and no hit stops',
    'set.view': 'Fight view', 'set.view.what': 'Where you see the fight from. You can change it any time.', 'set.view.behind': 'Behind the hero', 'set.view.eyes': 'The hero\u2019s eyes',
    'set.smooth': 'Smoothest motion', 'set.smooth.what': 'As many frames as the screen can show. Off holds 60 and keeps a laptop cool.', 'set.stats': 'Performance numbers (F3)',
    'ran.name': 'How it ran', 'ran.what': 'A short record of your last visits, kept only on this device', 'ran.show': 'Show', 'ran.hide': 'Hide', 'ran.copy': 'Copy all of it', 'ran.copied': 'Copied',
    'ran.copyFailed': 'This browser would not copy. Select the words below instead.', 'ran.none': 'Nothing yet. Play for a while, then look here.',
    'ran.title': 'Crafty: how it ran', 'ran.today': 'Today {time}', 'ran.yesterday': 'Yesterday {time}', 'ran.head': '{when}, {length}', 'ran.min': '{n} min', 'ran.sec': '{n} s',
    'ran.frames': '{ms} ms a frame ({fps} a second), slowest 1% {p99} ms, worst {worst} ms at {at}.', 'ran.long': 'Frames longer than 50 ms: {n}.',
    'ran.picture': 'Picture: {tiers}.', 'ran.then': ', {tier} from {at}', 'ran.short': 'Too short to tell if it slows down.', 'ran.steady': 'No slowdown over time.',
    'ran.slower': 'It slowed down: {early} ms a frame in the first minutes, {late} ms in the last.', 'ran.losses': 'Times the graphics card let go of the picture: {n}.', 'ran.errors': 'Errors: {n}.',
    'ran.sudden': 'It stopped without being closed, as a crash does.',
    'ran.screen': 'Drawn at {w} x {h} (pixel ratio {dpr}) on a {sw} x {sh} screen (pixel ratio {ratio}), {touch}.', 'ran.touch': 'touch', 'ran.noTouch': 'no touch',
    'ran.limits': 'Frame limit: {cap}. Best picture for this card: {ceiling}. Card speed: {speed}.', 'ran.noCap': 'none', 'ran.unmeasured': 'not measured',
    'set.speed': 'Speed test', 'set.speed.what': 'The game plays by itself for two minutes, then says how fast this device runs it. Your world is saved first.', 'set.speed.go': 'Run it',
    'full.name': 'Full screen',
    'home.title': 'Play full screen', 'home.lead': 'Opened from an icon on your home screen, Crafty has no browser bars.', 'home.how': 'Show me how', 'home.no': 'No thanks',
    'home.take': 'Copy your worlds', 'home.take.what': 'The icon starts with none. Yours stay here too.', 'home.copy': 'Copy', 'home.copied': 'Copied',
    'home.share': 'Tap Share', 'home.share.what': 'In the browser\'s bar, or behind its dots.',
    'home.add': 'Add to Home Screen', 'home.add.what': 'Further down that list, or behind its down arrow. Not there? Use Safari.',
    'home.open': 'Open the icon', 'home.open.what': 'And play.', 'home.open.with': 'Your worlds are in it. They stay here too.', 'home.open.bring': 'Tap "Bring my worlds here".',
    'quests.story': 'The story', 'quests.told': 'The story is told. The frontier is free.', 'quests.offer': 'Next: {who} has something to ask.', 'quests.back': 'Done. Go back to {who}.',
    'quests.missions': 'Missions', 'quests.done': 'Done', 'quests.bounties': 'Bounties', 'quests.none': 'No bounties now. The next comes when you finish one.', 'quests.pays': '{xp} XP', 'quest.bounty.title': 'Bounty {n}',
    'quest.hunter.giver': 'Mara the Smith', 'quest.hunter.lore': 'Five more, and I will forge you something worth carrying past the shrines.',
    'quest.pilgrim.giver': 'Old Pike the Warden', 'quest.pilgrim.lore': 'Light the frontier shrine. Each one we reclaim weakens the Blight Heart at the edge of the world.',
    'quest.nightwatch.giver': 'Sister Wren', 'quest.nightwatch.lore': 'When the sun falls the siege comes. Survive three nights and the outpost will trust you with the road.',
    'quest.champion.giver': 'Bram the Trader', 'quest.champion.lore': 'Clear the frontier of fifty horrors and the path to the Blight Heart lies open.',
    'feats.feats': 'Skills shown', 'feats.milestones': 'Milestones', 'feats.count': '{n} of {total}', 'feats.stats': 'Your run so far',
    'feats.kills': 'Foes felled', 'feats.spells': 'Spells cast', 'feats.chests': 'Chests opened', 'feats.blocks_placed': 'Blocks built', 'feats.blocks_broken': 'Blocks mined', 'feats.deaths': 'Times fallen',
    'feat.feat_dodge': 'Light on Your Feet', 'feat.feat_dodge.what': 'Dodge 10 times', 'feat.feat_heavy': 'Heavy Hand', 'feat.feat_heavy.what': 'Land 10 charged heavy swings', 'feat.feat_perfect': 'Perfect Timing', 'feat.feat_perfect.what': 'Dodge a strike in its last instant',
    'feat.feat_grab': 'Voidhand', 'feat.feat_grab.what': 'Take something with the hand of the Void', 'feat.feat_snare': 'Soulbound', 'feat.feat_snare.what': 'Bind a creature with the Soulbind snare', 'feat.feat_roar': 'Wildheart', 'feat.feat_roar.what': 'Roar into a beast form',
    'feat.feat_imbue': 'Elemancer', 'feat.feat_imbue.what': 'Break a burning, frozen or charged monster with a heavy blow', 'feat.feat_siege': 'Held the Hearth', 'feat.feat_siege.what': 'Break a night\'s siege', 'feat.first_step': 'First Steps', 'feat.first_step.what': 'Enter the world',
    'feat.first_kill': 'Warrior', 'feat.first_kill.what': 'Defeat your first foe', 'feat.serial_killer': 'Serial Slayer', 'feat.serial_killer.what': 'Defeat 25 foes', 'feat.centurion': 'Centurion', 'feat.centurion.what': 'Defeat 100 foes',
    'feat.first_spell': 'Apprentice', 'feat.first_spell.what': 'Cast your first spell', 'feat.wizard': 'Wizard', 'feat.wizard.what': 'Cast 50 spells', 'feat.first_chest': 'Treasure Hunter', 'feat.first_chest.what': 'Open your first chest',
    'feat.level5': 'Rising Star', 'feat.level5.what': 'Reach level 5', 'feat.level10': 'Shining Star', 'feat.level10.what': 'Reach level 10', 'feat.miner_ach': 'Deep Digger', 'feat.miner_ach.what': 'Break 100 blocks',
    'feat.builder_ach': 'Master Builder', 'feat.builder_ach.what': 'Place 200 blocks',
  },
  'zh-CN': {
    ...zhItems,
    'slot.weapon': '武器', 'slot.offhand': '盾牌', 'slot.head': '头部', 'slot.chest': '胸甲', 'slot.boots': '靴子', 'slot.relic': '遗物',
    'hero.yours': '你的英雄', 'hero.warden': '守望者', 'hero.wayfinder': '寻路人', 'hero.spellblade': '咒剑士',
    'gear.worn': '已穿戴', 'gear.empty': '空', 'gear.wear': '穿上', 'gear.takeOff': '脱下', 'gear.use': '使用', 'gear.build': '用它建造', 'gear.fight': '战斗数值',
    'gear.coins': '{n} 枚金币', 'gear.bagEmpty': '背包是空的。你采集和赢得的东西都会放在这里。',
    'gear.hint': '指向物品即可查看；点击即可穿上、使用或用来建造。',
    'gear.shelf.gear': '装备', 'gear.shelf.use': '可使用', 'gear.shelf.part': '锻造材料', 'gear.shelf.block': '方块',
    'look.heals': '恢复 {n} 点生命。', 'look.mana': '恢复 {n} 点魔力。', 'look.xp': '获得 {n} 点经验。', 'look.forge': '玛拉的锻炉收取的材料。', 'look.sells': '布拉姆出价 {n} 金币收购。',
    'build.shape': '形状', 'build.with': '方块',
    'build.single': '单个方块', 'build.single.what': '一次放一块', 'build.wall': '墙', 'build.wall.what': '高 {n} 格', 'build.floor': '地板', 'build.floor.what': '{n} × {n}',
    'build.cube': '立方体', 'build.cube.what': '{n} × {n} × {n}', 'build.delete': '拆除', 'build.delete.what': '收回你放下的方块，{n} × {n} × {n}',
    'set.sound': '声音', 'set.play': '操作', 'set.picture': '画面', 'set.back': '返回标题', 'set.howTo': '玩法说明',
    'set.feedback.what': '命中时画面震动与停顿的强度', 'set.motion.what': '没有震动，也没有命中停顿',
    'set.view': '战斗视角', 'set.view.what': '从哪里看战斗，随时可以切换。', 'set.view.behind': '主角身后', 'set.view.eyes': '主角眼中',
    'set.smooth': '最流畅的画面', 'set.smooth.what': '按屏幕能显示的最高帧数运行。关闭时为 60 帧，笔记本更凉爽。', 'set.stats': '性能数据（F3）',
    'ran.name': '运行情况', 'ran.what': '最近几次游玩的简短记录，只保存在这台设备上', 'ran.show': '查看', 'ran.hide': '收起', 'ran.copy': '全部复制', 'ran.copied': '已复制',
    'ran.copyFailed': '此浏览器无法复制，请直接选中下面的文字。', 'ran.none': '还没有记录。玩一会儿再来看看。',
    'ran.title': 'Crafty：运行情况', 'ran.today': '今天 {time}', 'ran.yesterday': '昨天 {time}', 'ran.head': '{when}，{length}', 'ran.min': '{n} 分钟', 'ran.sec': '{n} 秒',
    'ran.frames': '每帧 {ms} 毫秒（每秒 {fps} 帧），最慢的 1% 为 {p99} 毫秒，最长一帧 {worst} 毫秒，出现在 {at}。', 'ran.long': '超过 50 毫秒的帧：{n}。',
    'ran.picture': '画质：{tiers}。', 'ran.then': '，{at} 起为{tier}', 'ran.short': '时间太短，看不出是否会变慢。', 'ran.steady': '没有随时间变慢。',
    'ran.slower': '后来变慢了：开头几分钟每帧 {early} 毫秒，最后几分钟每帧 {late} 毫秒。', 'ran.losses': '显卡丢失画面的次数：{n}。', 'ran.errors': '错误：{n}。',
    'ran.sudden': '没有正常关闭就停止了，像是崩溃。',
    'ran.screen': '绘制尺寸 {w} x {h}（像素比 {dpr}），屏幕 {sw} x {sh}（像素比 {ratio}），{touch}。', 'ran.touch': '触屏', 'ran.noTouch': '非触屏',
    'ran.limits': '帧率上限：{cap}。这块显卡适合的最高画质：{ceiling}。显卡速度：{speed}。', 'ran.noCap': '无', 'ran.unmeasured': '未测量',
    'set.speed': '速度测试', 'set.speed.what': '游戏自己玩两分钟，然后告诉你这台设备跑得有多快。会先保存你的世界。', 'set.speed.go': '开始测试',
    'full.name': '全屏',
    'home.title': '全屏游玩', 'home.lead': '从主屏幕图标打开，Crafty 就没有浏览器的栏了。', 'home.how': '怎么做', 'home.no': '不用了',
    'home.take': '复制你的世界', 'home.take.what': '图标打开时没有世界。这里的会照常保留。', 'home.copy': '复制', 'home.copied': '已复制',
    'home.share': '点“共享”', 'home.share.what': '在浏览器的栏上，或在省略号里。',
    'home.add': '添加到主屏幕', 'home.add.what': '在列表靠下的位置，或在向下的箭头里。没有？请用 Safari。',
    'home.open': '打开图标', 'home.open.what': '开始玩吧。', 'home.open.with': '你的世界就在里面，这里的也会保留。', 'home.open.bring': '点“把我的世界带过来”。',
    'quests.story': '主线', 'quests.told': '故事已经讲完。边境自由了。', 'quests.offer': '下一步：{who}有事相托。', 'quests.back': '已完成。回去找{who}。',
    'quests.missions': '使命', 'quests.done': '已完成', 'quests.bounties': '悬赏', 'quests.none': '暂时没有悬赏。完成一项后会有新的。', 'quests.pays': '{xp} 经验', 'quest.bounty.title': '悬赏 {n}',
    'quest.hunter.giver': '铁匠玛拉', 'quest.hunter.lore': '再来五只，我就为你锻造一件配得上神龛之外的东西。',
    'quest.pilgrim.giver': '守望者老派克', 'quest.pilgrim.lore': '点亮边境的神龛。每夺回一座，世界尽头的凋敝之心就会更弱。',
    'quest.nightwatch.giver': '雷恩修女', 'quest.nightwatch.lore': '太阳落下，围攻就会到来。撑过三个夜晚，哨站才放心让你上路。',
    'quest.champion.giver': '商人布拉姆', 'quest.champion.lore': '清除边境的五十只怪物，通往凋敝之心的路就会敞开。',
    'feats.feats': '技艺', 'feats.milestones': '里程碑', 'feats.count': '{n} / {total}', 'feats.stats': '目前的旅程',
    'feats.kills': '击倒的敌人', 'feats.spells': '施放的法术', 'feats.chests': '打开的宝箱', 'feats.blocks_placed': '放置的方块', 'feats.blocks_broken': '挖掘的方块', 'feats.deaths': '倒下的次数',
    'feat.feat_dodge': '身轻如燕', 'feat.feat_dodge.what': '闪避 10 次', 'feat.feat_heavy': '重手', 'feat.feat_heavy.what': '使出 10 次蓄力重击', 'feat.feat_perfect': '恰到好处', 'feat.feat_perfect.what': '在最后一刻闪开一击',
    'feat.feat_grab': '虚空之手', 'feat.feat_grab.what': '用虚空之手抓住一样东西', 'feat.feat_snare': '灵缚', 'feat.feat_snare.what': '用灵缚收服一只生灵', 'feat.feat_roar': '狂野之心', 'feat.feat_roar.what': '咆哮并化身野兽',
    'feat.feat_imbue': '元素使', 'feat.feat_imbue.what': '用重击击破燃烧、冰冻或带电的怪物', 'feat.feat_siege': '守住火塘', 'feat.feat_siege.what': '击退一夜的围攻', 'feat.first_step': '第一步', 'feat.first_step.what': '进入这个世界',
    'feat.first_kill': '战士', 'feat.first_kill.what': '击败第一个敌人', 'feat.serial_killer': '连环猎手', 'feat.serial_killer.what': '击败 25 个敌人', 'feat.centurion': '百夫长', 'feat.centurion.what': '击败 100 个敌人',
    'feat.first_spell': '学徒', 'feat.first_spell.what': '施放第一个法术', 'feat.wizard': '法师', 'feat.wizard.what': '施放 50 个法术', 'feat.first_chest': '寻宝者', 'feat.first_chest.what': '打开第一个宝箱',
    'feat.level5': '新星', 'feat.level5.what': '达到 5 级', 'feat.level10': '闪耀之星', 'feat.level10.what': '达到 10 级', 'feat.miner_ach': '深掘者', 'feat.miner_ach.what': '挖掉 100 个方块',
    'feat.builder_ach': '建筑大师', 'feat.builder_ach.what': '放置 200 个方块',
  },
};
/** Things are read through ui/menu/names.ts itemName, which has an answer for any. */
export type MenuLine = `item.${string}` | LinesOf<typeof MENU_STRINGS>;
