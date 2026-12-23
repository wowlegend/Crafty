// counterStrings.ts: the lines only the counters read (the Forge, a trade, a chest, the crate), with the worlds, the controls
// and the victory screen. Merged with the menu's when their chunk arrives (ui/panels/panelBundle.ts).
import type { LinesOf } from './strings.ts';

export const COUNTER_STRINGS = {
  en: {
    'forge.who': 'Mara works iron, hide and stone into something better.', 'forge.doForge': 'Forge it', 'forge.doTemper': 'Temper it',
    'trade.title': 'Merchant', 'trade.who': 'Coins for potions, and a fair price for what the night left behind.', 'trade.wares': 'For sale', 'trade.yours': 'Wants from you',
    'trade.bought': 'Bought 1 {item} for {price} coins', 'trade.sellAll': 'Sell all', 'trade.soldMany': 'Sold {n} {item} for {price} coins',
    'chest.title': 'Chest', 'chest.who': 'What you leave here stays here.', 'chest.inside': 'In the chest', 'chest.put': 'Put {n} {item} in the chest', 'chest.take': 'Take {n} {item}',
    'chest.takeAll': 'Take everything', 'chest.move': 'How many go at once', 'chest.moveOne': 'One at a time', 'chest.moveStack': 'Whole stack',
    'worlds.name': 'World name', 'worlds.namePlaceholder': 'Name your world', 'worlds.create': 'Create', 'worlds.cancel': 'Cancel', 'worlds.save': 'Save name',
    'worlds.here': 'Playing now', 'worlds.night': '{n} night', 'worlds.nights': '{n} nights', 'worlds.play': 'Play', 'worlds.saveNow': 'Save now', 'worlds.rename': 'Rename', 'worlds.delete': 'Delete',
    'worlds.deleteAsk': 'Delete {name}? It cannot be brought back.', 'worlds.keep': 'Keep it', 'worlds.none': 'No worlds yet. The first one is made when you start an adventure.',
    'worlds.saved': 'World saved', 'worlds.saveFailed': 'This browser would not save it. Free some storage and try again.', 'worlds.renamed': 'Name saved', 'worlds.deleted': 'World deleted', 'worlds.gone': 'That save is no longer here.',
    'worlds.beforeVisit': 'Friends came in {when}. Put it back as it was before',
    'worlds.putBackAsk': 'Put {name} back as it was {when}, before friends came in? What was built, dug, put in chests or finished there since then is undone. You keep your character, your bag and your quests.',
    'worlds.putBack': 'Put it back', 'worlds.putBackDone': 'The world is as it was before the visit',
    'touch.stick': 'Left thumb: walk, push further to run', 'touch.look': 'Drag anywhere at the right: look', 'touch.aspects': 'Tap, then tap a power (hold Wildheart to roar)', 'touch.tray': 'Gear, journal and building',
    'victory.title': 'The night is over', 'victory.level': 'Level', 'victory.nights': 'Nights held', 'victory.foes': 'Foes felled',
    'victory.keep.what': 'Stay in this world, free to roam and fight', 'victory.again': 'Play again', 'victory.again.what': 'The same world, from the first night', 'victory.new.what': 'Somewhere you have never been',
  },
  'zh-CN': {
    'forge.who': '玛拉能把铁、皮革和石头变成更好的东西。', 'forge.doForge': '锻造', 'forge.doTemper': '淬炼',
    'trade.title': '商人', 'trade.who': '用金币买药水，夜里的战利品也能卖个好价钱。', 'trade.wares': '出售中', 'trade.yours': '收购',
    'trade.bought': '花 {price} 金币买下 1 瓶{item}', 'trade.sellAll': '全部出售', 'trade.soldMany': '卖出 {n} 个{item}，得 {price} 金币',
    'chest.title': '箱子', 'chest.who': '放在这里的东西会一直留在这里。', 'chest.inside': '箱子里', 'chest.put': '把 {n} 个{item}放进箱子', 'chest.take': '取出 {n} 个{item}',
    'chest.takeAll': '全部取出', 'chest.move': '每次移动的数量', 'chest.moveOne': '一次一个', 'chest.moveStack': '整组移动',
    'worlds.name': '世界名称', 'worlds.namePlaceholder': '给你的世界起个名字', 'worlds.create': '创建', 'worlds.cancel': '取消', 'worlds.save': '保存名称',
    'worlds.here': '正在游玩', 'worlds.night': '{n} 夜', 'worlds.nights': '{n} 夜', 'worlds.play': '进入', 'worlds.saveNow': '立即保存', 'worlds.rename': '重命名', 'worlds.delete': '删除',
    'worlds.deleteAsk': '要删除“{name}”吗？删除后无法恢复。', 'worlds.keep': '保留', 'worlds.none': '还没有世界。开始冒险时会创建第一个。',
    'worlds.saved': '世界已保存', 'worlds.saveFailed': '浏览器无法保存。请清理存储空间后再试。', 'worlds.renamed': '名称已保存', 'worlds.deleted': '世界已删除', 'worlds.gone': '这份存档已经不在了。',
    'worlds.beforeVisit': '好友{when}来过。恢复到来访之前的样子',
    'worlds.putBackAsk': '要把“{name}”恢复到{when}、好友来访之前的样子吗？在那之后在那里建造、挖掘、放进箱子和完成的一切都会撤销。你的角色、背包和任务会保留。',
    'worlds.putBack': '恢复', 'worlds.putBackDone': '世界已恢复到好友来访之前的样子',
    'touch.stick': '左手拇指：行走，推远一些则奔跑', 'touch.look': '在右侧任意处拖动：环顾', 'touch.aspects': '点一下，再点一种力量（狂野之心要按住）', 'touch.tray': '装备、日志与建造',
    'victory.title': '长夜已尽', 'victory.level': '等级', 'victory.nights': '守住的夜晚', 'victory.foes': '击倒的敌人',
    'victory.keep.what': '留在这个世界，自由探索与战斗', 'victory.again': '再玩一次', 'victory.again.what': '同一个世界，从第一夜开始', 'victory.new.what': '去一个从未到过的地方',
  },
};
export type CounterLine = LinesOf<typeof COUNTER_STRINGS>;
