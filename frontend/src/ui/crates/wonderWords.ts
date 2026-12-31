// wonderWords.ts: the wonders a weapon may hold (game/wonders.ts), told: a name, what it does, where one is found, and its sign, drawn by strokes on a square of 24.
// Merged into the tables by whoever shows one, as armsStrings.ts is.
import { STRINGS } from '../../i18n/strings.ts';
import type { Source, Wonder } from '../../game/wonders.ts';

const EN = {
  'wonder.title': 'Wonders', 'wonder.new': 'A new wonder!', 'wonder.grown': 'A wonder grows stronger', 'wonder.grew': 'You had it already, and now it is stronger!',
  'wonder.full': 'This weapon is full. Mara can put it in any weapon you have.',
  'wonder.known': '{n} of {of} found', 'wonder.in': 'In your {weapon}', 'wonder.empty': 'Empty', 'wonder.put': 'Put it in for {n} coins', 'wonder.swap': 'Put it in the place of {name} for {n} coins', 'wonder.out': 'Take it out',
  'wonder.did': 'Done. {name} is in your {weapon}.', 'wonder.short': 'That takes {n} coins. You have {have}.', 'wonder.here': 'It is in this weapon.', 'wonder.unknown': 'Not found yet', 'wonder.none': 'No wonders yet. Weapons out of crates and chests carry them.',
  'wonder.from.crate': 'Look in weapon crates.', 'wonder.from.sea': 'Look in iron chests by the sea, and in what lies under it.', 'wonder.from.deep': 'Beat whoever keeps a cave.', 'wonder.from.sky': 'Look in iron and gold chests high in the mountains, and up in the sky.',
  'wonder.from.pirates': 'Look in gold chests by the sea, where pirates bury things.', 'wonder.from.lord': 'Beat a lord of the dark.', 'wonder.from.blood': 'Beat a lord under a red moon.', 'wonder.from.dragon': 'Beat the Shadow Dragon.', 'wonder.from.giant': 'Beat the giant.',
  'wonder.moonfall': 'Moonfall', 'wonder.moonfall.what': 'The last blow of a combo calls a star down on them.',
  'wonder.skyhook': 'Skyhook', 'wonder.skyhook.what': 'The last blow of a combo throws them high, and they crash down on the others.',
  'wonder.longarm': 'Long Arm', 'wonder.longarm.what': 'The last blow of a combo swings a giant\'s blade, eight steps long.',
  'wonder.thunderhead': 'Thunderhead', 'wonder.thunderhead.what': 'The last blow of a combo leaves a storm cloud over them. It follows them and strikes.',
  'wonder.shackle': 'Shackle', 'wonder.shackle.what': 'The last blow of a combo chains them together. Hit one, and you hit them all.',
  'wonder.riptide': 'Riptide', 'wonder.riptide.what': 'A heavy blow sends out a wave that carries them away.',
  'wonder.bellringer': 'Bellringer', 'wonder.bellringer.what': 'A heavy blow rings three times, each ring wider than the last.',
  'wonder.dragonbreath': 'Dragon\'s Breath', 'wonder.dragonbreath.what': 'A heavy blow breathes fire.',
  'wonder.smallwonder': 'Small Wonder', 'wonder.smallwonder.what': 'A heavy blow makes them tiny for a while. Then kick them.',
  'wonder.tickingbomb': 'Ticking Bomb', 'wonder.tickingbomb.what': 'A heavy blow leaves a bomb on them. Get away, or knock them at their friends.',
  'wonder.broadside': 'Broadside', 'wonder.broadside.what': 'A heavy blow calls down a ship\'s cannons.',
  'wonder.irongarden': 'Iron Garden', 'wonder.irongarden.what': 'Blades grow where a monster falls. The others walk into them.',
  'wonder.firework': 'Firework', 'wonder.firework.what': 'A monster you beat goes up as a rocket and rains down on the rest.',
  'wonder.piggybank': 'Piggy Bank', 'wonder.piggybank.what': 'Every fourth monster you beat bursts into coins.',
  'wonder.keeper': 'Fire Keeper', 'wonder.keeper.what': 'At night, a monster you beat near the Hearth feeds the fire.',
  'wonder.comet': 'Comet', 'wonder.comet.what': 'Dodge, then strike: you fly at whoever you look at.',
  'wonder.heavyboots': 'Heavy Boots', 'wonder.heavyboots.what': 'Land from a jump, and the ground throws them off their feet. The higher, the harder.',
  'wonder.runup': 'Run-Up', 'wonder.runup.what': 'Run for a moment, then strike: it bowls them all over.',
  'wonder.porcupine': 'Porcupine', 'wonder.porcupine.what': 'Turn a blow away, and blades shoot up all round you.',
  'wonder.bubble': 'Bubble', 'wonder.bubble.what': 'Turn a blow away, or dodge it at the last moment, and they float off in a bubble. Pop it.',
  'wonder.cornered': 'Cornered', 'wonder.cornered.what': 'When you are nearly beaten, every blow you strike is a heavy one.',
} as const;
export type WonderLine = keyof typeof EN;

const ZH: Record<WonderLine, string> = {
  'wonder.title': '奇能', 'wonder.new': '新的奇能！', 'wonder.grown': '奇能变强了', 'wonder.grew': '你已经有它了，现在它更强了！',
  'wonder.full': '这把武器装满了。玛拉能把它装进你的任何一把武器。',
  'wonder.known': '已找到 {n} / {of}', 'wonder.in': '在你的{weapon}里', 'wonder.empty': '空着', 'wonder.put': '花 {n} 金币装进去', 'wonder.swap': '花 {n} 金币换下{name}', 'wonder.out': '取出来',
  'wonder.did': '好了，{name}已经在你的{weapon}里。', 'wonder.short': '需要 {n} 金币，你有 {have}。', 'wonder.here': '它就在这把武器里。', 'wonder.unknown': '还没找到', 'wonder.none': '还没有奇能。箱子和宝箱里的武器会带着它们。',
  'wonder.from.crate': '在武器箱里找。', 'wonder.from.sea': '在海边的铁宝箱和海底的东西里找。', 'wonder.from.deep': '打败守着洞穴的家伙。', 'wonder.from.sky': '在高山上的铁宝箱和金宝箱里，还有天上找。',
  'wonder.from.pirates': '在海边的金宝箱里找，海盗喜欢在那儿埋东西。', 'wonder.from.lord': '打败一位黑暗之主。', 'wonder.from.blood': '在红月下打败一位黑暗之主。', 'wonder.from.dragon': '打败暗影巨龙。', 'wonder.from.giant': '打败巨人。',
  'wonder.moonfall': '坠星', 'wonder.moonfall.what': '连击的最后一下，会把一颗星星召下来砸中它们。',
  'wonder.skyhook': '冲天钩', 'wonder.skyhook.what': '连击的最后一下把它们抛上高空，再砸到同伴身上。',
  'wonder.longarm': '巨人之臂', 'wonder.longarm.what': '连击的最后一下，挥出一把八步长的巨刃。',
  'wonder.thunderhead': '雷云', 'wonder.thunderhead.what': '连击的最后一下，在它们头上留下一朵会跟着走、会劈雷的乌云。',
  'wonder.shackle': '锁链', 'wonder.shackle.what': '连击的最后一下把它们锁在一起，打一个，个个都疼。',
  'wonder.riptide': '激流', 'wonder.riptide.what': '重击放出一道浪，把它们卷走。',
  'wonder.bellringer': '敲钟人', 'wonder.bellringer.what': '重击会响三声，一圈比一圈大。',
  'wonder.dragonbreath': '龙息', 'wonder.dragonbreath.what': '重击喷出火焰。',
  'wonder.smallwonder': '小不点', 'wonder.smallwonder.what': '重击让它们变小一会儿，再一脚踢飞。',
  'wonder.tickingbomb': '滴答炸弹', 'wonder.tickingbomb.what': '重击在它们身上留下一颗炸弹。快躲开，或者把它们打到同伴那边去。',
  'wonder.broadside': '舰炮齐射', 'wonder.broadside.what': '重击召来一艘船的炮火。',
  'wonder.irongarden': '铁花园', 'wonder.irongarden.what': '怪物倒下的地方会长出刀刃，扎住别的怪物。',
  'wonder.firework': '烟花', 'wonder.firework.what': '被你打败的怪物会像火箭一样升空，再洒落到其他怪物身上。',
  'wonder.piggybank': '存钱罐', 'wonder.piggybank.what': '每打败四个怪物，就有一个炸成金币。',
  'wonder.keeper': '守火人', 'wonder.keeper.what': '夜里在炉火附近打败的怪物，会给火添柴。',
  'wonder.comet': '彗星', 'wonder.comet.what': '闪避后马上出手，你会飞向眼前的敌人。',
  'wonder.heavyboots': '重靴', 'wonder.heavyboots.what': '跳下落地时，地面会把它们掀翻。跳得越高越厉害。',
  'wonder.runup': '助跑', 'wonder.runup.what': '跑一会儿再出手，把它们全部撞翻。',
  'wonder.porcupine': '豪猪', 'wonder.porcupine.what': '格开一击，四周就会竖起刀刃。',
  'wonder.bubble': '泡泡', 'wonder.bubble.what': '格开或在最后一刻躲开一击，对方就会被泡泡带走。戳破它。',
  'wonder.cornered': '绝境', 'wonder.cornered.what': '快被打败的时候，你的每一下都是重击。',
};
Object.assign(STRINGS.en, EN);
Object.assign(STRINGS['zh-CN'], ZH);

export const nameKey = (w: Wonder) => `wonder.${w}` as const;
export const whatKey = (w: Wonder) => `wonder.${w}.what` as const;
export const fromKey = (s: Source) => `wonder.from.${s}` as const;

export const SIGNS: Readonly<Record<Wonder, string>> = {
  moonfall: 'M20 3 11 12M15 3l-4 4M21 9l-4 4M8 12l1.4 2.8 3.1.4-2.2 2.2.5 3.1L8 19l-2.8 1.5.5-3.1-2.2-2.2 3.1-.4z',
  skyhook: 'M12 21V7M7 12l5-5 5 5M5 3h14M9 21h6',
  longarm: 'M3 21l4-4M5 15l4 4M7 17 20 4l1-1-1 5L9 19',
  thunderhead: 'M7 13a4 4 0 0 1 .4-8 5 5 0 0 1 9.4 1.2A3.4 3.4 0 0 1 17 13M12 11l-3 5h4l-2 5',
  shackle: 'M9 12a3.5 3.5 0 1 1-3.5-3.5H9M15 12a3.5 3.5 0 1 0 3.5-3.5H15M8 12h8',
  riptide: 'M2 10c3 0 3-4 7-4 5 0 6 7 1 7M2 16c3 0 3-2 5-2s2 2 5 2 3-2 5-2 2 2 5 2M2 20c3 0 3-2 5-2s2 2 5 2 3-2 5-2 2 2 5 2',
  bellringer: 'M6 17h12l-1.6-2.4V10a4.4 4.4 0 0 0-8.8 0v4.6zM10.5 20h3M12 3v2M3.5 7a9 9 0 0 0-1 6M20.5 7a9 9 0 0 1 1 6',
  dragonbreath: 'M2.5 5.500 9 9l-6.500 3.500M10 8c3-3.500 5 .5 11-3M10 11c4 0 5.500 4 11.500.5M8.500 13.500c3.500 1.500 4 5 9.500 6',
  smallwonder: 'M12 15a2 2 0 1 0 0-.1M12 17v3M3 3l5 5M8 4v4H4M21 3l-5 5M16 4v4h4M3 21l4-4M21 21l-4-4',
  tickingbomb: 'M10.5 21a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM14.5 9l2-2M17 6c0-2 2-3 4-2M10.5 11.5v3l2 1.3',
  broadside: 'M3 16h9l7-4-1.5-3.5L3 11zM7 20a2.5 2.5 0 1 0 0-5M20 7l1.5-2M21.5 10H23M17 5l.5-2',
  irongarden: 'M12 21V6l1.5-3L15 6v15M5 21v-8l1.5-3L8 13v8M18 21v-6l1.2-2.6L20.5 15v6M2 21h20',
  firework: 'M12 21v-8M12 9V3M7.8 10.8 3.5 6.5M16.200 10.800l4.300-4.300M6 14H2M22 14h-4M9.500 12.500h5',
  piggybank: 'M5 11a6 5 0 0 1 12-1h3v5h-2l-1.500 2V20h-3v-2H10v2H7v-3a6 5 0 0 1-2-3zM9 9.500h3M15.500 11.500v.1M3 10l2 1',
  keeper: 'M12 14c-3-2-1-4 0-7 2 3 4 5 2 7M8 15c-3-4-1-6 1-9M16 15c3-3 1.500-6 0-8M4 18l16 3M20 18 4 21',
  comet: 'M14.500 14.500a4 4 0 1 0 .1-.1M12 12 3 3M9.500 15 2 7.500M15 9.500 7.500 2',
  heavyboots: 'M8 3h6v8l5 2.500V17H8zM3 20.500h4M10 20.500h4M17 20.500h4M8 7h6',
  runup: 'M14 5.500a1.700 1.700 0 1 0 0-.1M7 11l4-2.500 3 1.500 1 3 3 1M11 9l-1 5 3.500 2.500L13 21M10 14l-3 5H3M2 9h3M1.500 13H4',
  porcupine: 'M12 13V3M12 13 5 5M12 13l7-8M12 13H3M12 13h9M12 13l-7 7M12 13l7 7M12 15.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  bubble: 'M11 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM7 11a4 4 0 0 1 3-4M20 5.500a1.500 1.500 0 1 0 0-.1M20.500 19a1 1 0 1 0 0-.1',
  cornered: 'M3 3v18h18M8 16c0-5 2-9 8-11-1 3 0 4 2 5-1 5-5 7-10 6zM11.500 11.500v.1',
};
