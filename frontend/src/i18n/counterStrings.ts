// counterStrings.ts: the lines only the counters read (the Forge, a trade, a chest, the crate), with the worlds and the
// controls. Merged with the menu's when their chunk arrives (ui/panels/panelBundle.ts).
import { HERO_STRINGS } from './heroStrings.ts';
import type { LinesOf } from './strings.ts';

export const COUNTER_STRINGS = {
  en: {
    ...HERO_STRINGS.en,
    'forge.who': 'Mara works iron, hide and stone into something better.', 'forge.doForge': 'Forge it', 'forge.doTemper': 'Temper it',
    'forge.inBag': 'Forged: {give}. It is in your bag.', 'forge.kept': 'Forged: {give}. It is in your bag: what you have on is better.',
    'trade.title': 'Merchant', 'trade.who': 'Coins for potions, and a fair price for what the night left behind.', 'trade.wares': 'For sale', 'trade.yours': 'Wants from you',
    'trade.bought': 'Bought 1 {item} for {price} coins', 'trade.sellAll': 'Sell all', 'trade.soldMany': 'Sold {n} {item} for {price} coins', 'trade.sure': 'Sell it for good?', 'trade.yes': 'Yes, sell it',
    'chest.title': 'Chest', 'chest.who': 'What you leave here stays here.', 'chest.inside': 'In the chest', 'chest.put': 'Put {n} {item} in the chest', 'chest.take': 'Take {n} {item}',
    'chest.takeAll': 'Take everything', 'chest.move': 'How many go at once', 'chest.moveOne': 'One at a time', 'chest.moveStack': 'Whole stack',
    'worlds.name': 'World name', 'worlds.namePlaceholder': 'Name your world', 'worlds.create': 'Create', 'worlds.cancel': 'Cancel', 'worlds.save': 'Save name', 'worlds.anotherName': 'Another name',
    'worlds.here': 'Playing now', 'worlds.night': '{n} night', 'worlds.nights': '{n} nights', 'worlds.play': 'Play', 'worlds.saveNow': 'Save now', 'worlds.rename': 'Rename', 'worlds.delete': 'Delete',
    'worlds.playAsk': 'Leave this world and play {name}?', 'worlds.friendsGo': 'Your friends will go home to their own worlds.', 'worlds.deleteAsk': 'Delete {name}? It cannot be brought back.', 'worlds.heroHome': 'Your hero lives in this world, and all you earn on this visit is kept there. Go home first, then delete it.', 'worlds.keep': 'Keep it', 'worlds.none': 'No worlds yet. The first one is made when you start an adventure.',
    'worlds.saved': 'World saved', 'worlds.saveFailed': 'This browser would not save it. Free some storage and try again.', 'worlds.renamed': 'Name saved', 'worlds.deleted': 'World deleted', 'worlds.gone': 'That save is no longer here.',
    'worlds.beforeVisit': 'Friends came in {when}. Put it back as it was before',
    'worlds.putBackAsk': 'Put {name} back as it was {when}, before friends came in? What was built, dug, put in chests or finished there since then is undone. You keep your character, your bag and your quests.',
    'worlds.putBack': 'Put it back', 'worlds.putBackDone': 'The world is as it was before the visit',
    'worlds.take': 'Take it to another browser', 'worlds.takeWhat': 'A link that holds {name}. Open it in any browser and the world is there. It stays here too.', 'worlds.takeFile': '{name} has grown too big for a link. Save it as a file, and bring that in on the other browser. It stays here too.', 'worlds.copyLink': 'Copy the link', 'worlds.asFile': 'Save as a file',
    'worlds.linkCopied': 'Link copied. Open it where you want the world.', 'worlds.noClipboard': 'This browser would not copy it. Save it as a file instead.',
    'worlds.bring': 'Bring a world', 'worlds.bringWhat': 'From another browser or the other address: copy its link there, then paste it here.', 'worlds.paste': 'Paste', 'worlds.pasteHere': 'Paste the link here', 'worlds.fromFile': 'From a file',
    'worlds.brought': 'It is here now', 'worlds.hadIt': 'That world is here already', 'worlds.notOne': 'There was no whole world in that. Copy the link again.', 'worlds.noRoom': 'This browser has no room for it. Delete a world here and try again.',
    'touch.stick': 'Left thumb: walk, push further to run', 'touch.look': 'Drag anywhere at the right: look', 'touch.tray': 'Gear, journal and building', 'touch.drink': 'Beside your health when you are hurt: drink a potion',
    'touch.guard': 'While a foe is near. Hold: guard. Raise it just in time: parry', 'touch.bind': 'Tap it at a monster whose bar is green: it joins you. With nobody there: your squad',
    'touch.elements': 'Tap the power button, then tap an element, or slide onto it. Hold: the great one',
  },
  'zh-CN': {
    ...HERO_STRINGS['zh-CN'],
    'forge.who': '玛拉能把铁、皮革和石头变成更好的东西。', 'forge.doForge': '锻造', 'forge.doTemper': '淬炼',
    'forge.inBag': '已锻造：{give}，在你的背包里。', 'forge.kept': '已锻造：{give}，在你的背包里。你身上的那件更好。',
    'trade.title': '商人', 'trade.who': '用金币买药水，夜里的战利品也能卖个好价钱。', 'trade.wares': '出售中', 'trade.yours': '收购',
    'trade.bought': '花 {price} 金币买下 1 瓶{item}', 'trade.sellAll': '全部出售', 'trade.soldMany': '卖出 {n} 个{item}，得 {price} 金币', 'trade.sure': '真的要卖掉吗？卖了就拿不回来。', 'trade.yes': '好，卖掉',
    'chest.title': '箱子', 'chest.who': '放在这里的东西会一直留在这里。', 'chest.inside': '箱子里', 'chest.put': '把 {n} 个{item}放进箱子', 'chest.take': '取出 {n} 个{item}',
    'chest.takeAll': '全部取出', 'chest.move': '每次移动的数量', 'chest.moveOne': '一次一个', 'chest.moveStack': '整组移动',
    'worlds.name': '世界名称', 'worlds.namePlaceholder': '给你的世界起个名字', 'worlds.create': '创建', 'worlds.cancel': '取消', 'worlds.save': '保存名称', 'worlds.anotherName': '换个名字',
    'worlds.here': '正在游玩', 'worlds.night': '{n} 夜', 'worlds.nights': '{n} 夜', 'worlds.play': '进入', 'worlds.saveNow': '立即保存', 'worlds.rename': '重命名', 'worlds.delete': '删除',
    'worlds.playAsk': '离开这个世界，去玩“{name}”吗？', 'worlds.friendsGo': '你的朋友们会回到各自的世界。', 'worlds.deleteAsk': '要删除“{name}”吗？删除后无法恢复。', 'worlds.heroHome': '你的英雄住在这个世界，这次做客得到的一切也保存在那里。请先回家，再删除它。', 'worlds.keep': '保留', 'worlds.none': '还没有世界。开始冒险时会创建第一个。',
    'worlds.saved': '世界已保存', 'worlds.saveFailed': '浏览器无法保存。请清理存储空间后再试。', 'worlds.renamed': '名称已保存', 'worlds.deleted': '世界已删除', 'worlds.gone': '这份存档已经不在了。',
    'worlds.beforeVisit': '好友{when}来过。恢复到来访之前的样子',
    'worlds.putBackAsk': '要把“{name}”恢复到{when}、好友来访之前的样子吗？在那之后在那里建造、挖掘、放进箱子和完成的一切都会撤销。你的角色、背包和任务会保留。',
    'worlds.putBack': '恢复', 'worlds.putBackDone': '世界已恢复到好友来访之前的样子',
    'worlds.take': '带到另一个浏览器', 'worlds.takeWhat': '这个链接里装着“{name}”。在任何浏览器里打开它，世界就在那里。这里的也会保留。', 'worlds.takeFile': '“{name}”太大了，链接装不下。把它存成文件，再到另一个浏览器里带进来。这里的也会保留。', 'worlds.copyLink': '复制链接', 'worlds.asFile': '存为文件',
    'worlds.linkCopied': '链接已复制。在你想玩的地方打开它。', 'worlds.noClipboard': '浏览器不让复制。请改为存成文件。',
    'worlds.bring': '带来一个世界', 'worlds.bringWhat': '从另一个浏览器或另一个地址带来：先在那里复制链接，再粘贴到这里。', 'worlds.paste': '粘贴', 'worlds.pasteHere': '把链接粘贴到这里', 'worlds.fromFile': '从文件',
    'worlds.brought': '它已经在这里了', 'worlds.hadIt': '这个世界本来就在这里', 'worlds.notOne': '里面没有完整的世界。请重新复制链接。', 'worlds.noRoom': '浏览器放不下它。请先删除这里的一个世界再试。',
    'touch.stick': '左手拇指：行走，推远一些则奔跑', 'touch.look': '在右侧任意处拖动：环顾', 'touch.tray': '装备、日志与建造', 'touch.drink': '受伤时生命旁会出现：喝药水',
    'touch.guard': '敌人靠近时出现。按住格挡；在挨打前一刻举起：弹反', 'touch.bind': '对着血条变绿的怪物点一下：让它加入你；附近没人时：你的队伍',
    'touch.elements': '点力量键，再点一种元素，或滑到它上面。按住：大法术',
  },
};
export type CounterLine = LinesOf<typeof COUNTER_STRINGS>;
