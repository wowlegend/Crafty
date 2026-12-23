// strings.js: fishing's words, merged into the table when its chunk installs.
import type { LinesOf } from '../i18n/strings.ts';

export const FISHING_STRINGS = {
  en: {
    'act.fish': 'Fish', 'fish.away': 'It got away', 'fish.snapped': 'The line snapped! Let go while it runs',
    'fish.first': 'First catch!', 'fish.record': 'Your biggest yet!', 'fish.cm': '{cm} cm', 'fish.coins': '+{coins} coins',
    'fish.tab': 'Fish', 'fish.none': 'Not caught yet', 'fish.best': 'Longest {cm} cm. Caught {n}', 'fish.count': '{n} of {total} caught',
    'fish.in.river': 'In rivers', 'fish.in.any': 'In any water', 'fish.in.off': 'Off the beach', 'fish.in.deep': 'In deep water',
    'fish.at.night': 'at night', 'fish.at.day': 'by day', 'fish.at.storm': 'in a storm',
    'fish.now': 'Now!', 'fish.reel': 'Hold to reel', 'fish.ease': 'Let go!',
    'fish.pebbledab': 'Pebble Dab', 'fish.coppertail': 'Coppertail', 'fish.mossback': 'Mossback', 'fish.skipjay': 'Skipjay',
    'fish.lanternperch': 'Lantern Perch', 'fish.stripedtusker': 'Striped Tusker', 'fish.rosefin': 'Rosefin', 'fish.thunderfin': 'Thunderfin',
    'fish.glassray': 'Glass Ray', 'fish.sunscale': 'Sunscale', 'fish.oldbarnacle': 'Old Barnacle', 'fish.emberkoi': 'Ember Koi',
    'fish.tidewyrm': 'The Tidewyrm', 'fish.jump': 'Jump the wave!', 'fish.hold': 'It is a monster! Hold on!',
    'fish.soggyboot': 'A soggy boot', 'fish.corkedbottle': 'A corked bottle, with coins inside',
  },
  'zh-CN': {
    'act.fish': '钓鱼', 'fish.away': '它跑掉了', 'fish.snapped': '鱼线断了！它冲的时候要松手',
    'fish.first': '第一次钓到！', 'fish.record': '你钓过最大的！', 'fish.cm': '{cm} 厘米', 'fish.coins': '+{coins} 金币',
    'fish.tab': '鱼', 'fish.none': '还没钓到', 'fish.best': '最长 {cm} 厘米，共 {n} 条', 'fish.count': '已钓到 {n}/{total} 种',
    'fish.in.river': '在河里', 'fish.in.any': '任何水域', 'fish.in.off': '离岸稍远', 'fish.in.deep': '在深水里',
    'fish.at.night': '夜晚', 'fish.at.day': '白天', 'fish.at.storm': '暴风雨中',
    'fish.now': '快！', 'fish.reel': '按住收线', 'fish.ease': '松手！',
    'fish.pebbledab': '卵石鲽', 'fish.coppertail': '铜尾鱼', 'fish.mossback': '苔背鱼', 'fish.skipjay': '跃波鱼',
    'fish.lanternperch': '灯笼鲈', 'fish.stripedtusker': '条纹獠牙鱼', 'fish.rosefin': '玫鳍鱼', 'fish.thunderfin': '雷鳍鱼',
    'fish.glassray': '琉璃鳐', 'fish.sunscale': '日鳞鱼', 'fish.oldbarnacle': '老藤壶', 'fish.emberkoi': '余烬锦鲤',
    'fish.tidewyrm': '潮汐巨蛇', 'fish.jump': '跳过海浪！', 'fish.hold': '是海怪！抓紧！',
    'fish.soggyboot': '一只湿透的靴子', 'fish.corkedbottle': '塞着木塞的瓶子，里面有金币',
  },
};
export type FishingLine = LinesOf<typeof FISHING_STRINGS>;
