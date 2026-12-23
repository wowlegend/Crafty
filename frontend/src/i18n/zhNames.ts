// zhNames.ts: the Chinese names of what the game's data defines in English (i18n/names.ts): the items by their inventory
// key, the blocks by their id, whoever has a name by it, the quests and the feats by their ids. Part of the zh-CN chunk (zhStrings.js).
import { GIANT_PREFIX } from '../game/weapons.js';

const WEAPONS = {
  'Militia Sword': '民兵剑', 'Twin Knives': '双生匕首', 'Hunting Spear': '猎矛', 'Wood Axe': '伐木斧',
  'Bramble Blade': '荆棘之刃', "Watchman's Pike": '守望者长枪', "Mason's Maul": '石匠大锤', Reaver: '掠夺者',
  Emberbrand: '余烬之剑', 'Galewing Knives': '风翼匕首', Tidepiercer: '破潮矛', Gravecleaver: '裂墓巨剑',
  Stormcaller: '唤雷剑', Sunsplitter: '裂日巨剑', Worldbreaker: '碎界巨锤', Everfrost: '永霜',
};

const ITEMS = {
  Bone: '骨头', Leather: '皮革', 'Iron Nugget': '铁粒', Emerald: '绿宝石', Arrow: '箭', 'Spider Eye': '蜘蛛眼', String: '丝线',
  'Ender Pearl': '末影珍珠', 'Health Potion': '生命药水', 'Mana Potion': '法力药水', Diamond: '钻石', 'Golden Crown': '黄金王冠',
  'Star Fragment': '星辰碎片', 'Dragon Scale': '龙鳞', 'Weapon Crate': '武器箱',
  sword: '剑', 'Stone Sword': '石剑', 'Iron Sword': '铁剑', 'Diamond Sword': '钻石剑',
  'Wooden Shield': '木盾', 'Iron Shield': '铁盾', 'Diamond Shield': '钻石盾',
  'Leather Helmet': '皮革头盔', 'Leather Chestplate': '皮革胸甲', 'Leather Boots': '皮靴',
  'Iron Helmet': '铁头盔', 'Iron Chestplate': '铁胸甲', 'Iron Boots': '铁靴',
  'Diamond Helmet': '钻石头盔', 'Diamond Chestplate': '钻石胸甲', 'Diamond Boots': '钻石靴',
  'Crown of the Dragon King': '龙王之冠',
  'Ember Fang': '余烬之牙', Lodestone: '磁石', 'Snare Knot': '束缚之结', 'Prism Shard': '棱光碎片', 'Storm Anklet': '风暴脚环',
  'Last Word': '临终之言', 'Blood Cup': '血杯', 'Echo Bell': '回声铃', 'Winter Heart': '凛冬之心', 'Glass Fang': '琉璃之牙', 'Thorn Heart': '荆棘之心',
  'Ghost Blades': '幽灵之刃',
  ...WEAPONS,
  ...Object.fromEntries(Object.entries(WEAPONS).map(([name, zh]) => [GIANT_PREFIX + name, `巨型${zh}`])),
  // Blocks
  grass: '草方块', dirt: '泥土', stone: '石头', wood: '橡木', birch_wood: '白桦木', leaves: '树叶', glass: '玻璃', water: '水',
  lava: '岩浆', diamond: '钻石矿石', gold: '金矿石', iron: '铁矿石', coal: '煤矿石', sand: '沙子', cobblestone: '圆石',
  flower_red: '红花', flower_yellow: '黄花', chest: '木箱', lantern: '灯笼', tidestone: '潮石', crackstone: '硬壳石',
};

// Who bears a name of their own: the Hearth's people, the missions' guardians and what two bound creatures fuse into.
const NAMES = {
  'Bram the Trader': '商人布拉姆', 'Mara the Smith': '铁匠玛拉', 'Old Pike the Warden': '守望者老派克', 'Sister Wren': '雷恩修女',
  'Silt Warden': '淤泥守卫', 'The Gloam': '幽影', 'The Slabback': '磐背龟',
  Dreadweaver: '惧织者', 'Bonehide Bulwark': '骨甲壁垒', Grimhound: '狰犬', Marrowspinner: '髓丝蛛',
};

// Each quest: its title, what it asks, then who gives it and what they say.
const QUESTS = {
  hunter: ['猎人', '削减边境的兽群：击败 5 个怪物', '铁匠玛拉', '再解决五个，我就给你打一件配得上远行的家伙，带着它越过神龛。'],
  miner: ['矿工', '为锻炉采石：挖掘 30 块方块'],
  spellcaster: ['施法者', '用古老的守护之术迎击怪群：法术命中敌人 10 次'],
  pilgrim: ['朝圣', '沿朝圣之路走到一座边境神龛', '守望者老派克', '去点亮边境的神龛。每夺回一座，世界尽头的凋敝之心就弱一分。'],
  collector: ['收藏家', '打开 5 个宝箱'],
  nightwatch: ['守夜人', '守住围墙，熬过 3 夜围攻', '雷恩修女', '太阳一落，围攻就来。熬过三夜，前哨的人就放心让你上路。'],
  champion: ['勇士', '击溃边境的怪群：击败 50 个怪物', '商人布拉姆', '清掉边境上的五十个怪物，通往凋敝之心的路就开了。'],
  archmage: ['大法师', '法术命中敌人 100 次'],
  treasure_master: ['寻宝大师', '打开 20 个宝箱'],
  siege_veteran: ['守城老兵', '熬过 7 个夜晚'],
  bounty: ['悬赏 {n}', '击败 {count} 个怪物'],
};

// The skill feats, then the milestones.
const FEATS = {
  feat_dodge: ['身轻如燕', '闪避 10 次'],
  feat_heavy: ['重手', '打出 10 次蓄力重击'],
  feat_perfect: ['恰到好处', '在攻击落下的最后一瞬闪开'],
  feat_grab: ['虚空之手', '用 VOIDHAND 抓起一块方块'],
  feat_snare: ['灵魂相系', '用 SOULBIND 束缚一只生物'],
  feat_roar: ['野性之心', '一声咆哮，化身野兽'],
  feat_imbue: ['元素使', '施放一次灌注过的法术'],
  feat_siege: ['守住火塘', '击破一夜的围攻'],
  first_step: ['第一步', '进入世界'],
  first_kill: ['战士', '击败第一个怪物'],
  serial_killer: ['连斩者', '击败 25 个怪物'],
  centurion: ['百夫长', '击败 100 个怪物'],
  first_spell: ['学徒', '施放第一个法术'],
  wizard: ['巫师', '施放 50 个法术'],
  first_chest: ['寻宝者', '打开第一个宝箱'],
  level5: ['新星', '达到 5 级'],
  level10: ['耀星', '达到 10 级'],
  miner_ach: ['深掘者', '挖掘 100 块方块'],
  builder_ach: ['建筑大师', '放置 200 块方块'],
};

const rows = (kind: string, table: Record<string, string[]>, parts: string[]) => Object.entries(table).flatMap(([id, words]) => words.map((w, i) => [`${kind}.${id}.${parts[i]}`, w]));
export const ZH_NAMES: Record<string, string> = Object.fromEntries([
  ...Object.entries(ITEMS).map(([key, name]) => [`item.${key}`, name]),
  ...Object.entries(NAMES).map(([name, zh]) => [`name.${name}`, zh]),
  ...rows('quest', QUESTS, ['title', 'desc', 'giver', 'lore']),
  ...rows('feat', FEATS, ['title', 'desc']),
]);
