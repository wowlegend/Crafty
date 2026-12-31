import type { LinesOf } from '../i18n/strings.ts';

/** The ship's own lines. */
export const WORDS = {
  en: {
    'ship.word.board': 'Climb aboard and take the wheel',
    'ship.word.join': 'Climb aboard',
    'ship.word.near': 'Take the wheel',
    'ship.word.bell': 'Ring for your ship',
    'ship.word.call': 'Call your ship',
    'ship.word.wheel': 'Let go of the wheel',
    'ship.none': 'No water near here is deep enough for your ship.',
    'ship.aground': 'She is aground. Pull back to free her, then steer for deeper water.',
    'ship.overboard': '{name} went overboard!',
    'ship.keys': '{W} sails, {S} stops, {A} and {D} steer. {Shift} catches a gust, {Space} leaps, click fires the gun where you look.',
    'ship.keys.pad': 'Push the left stick up to sail and sideways to steer. {gust} catches a gust, {leap} leaps, {fire} fires the gun where you look.',
    'ship.keys.touch': 'Push the stick up to sail and sideways to steer. Dodge catches a gust, Jump leaps, Attack fires the gun.',
  },
  'zh-CN': {
    'ship.word.board': '上船掌舵',
    'ship.word.join': '上船',
    'ship.word.near': '掌舵',
    'ship.word.bell': '敲钟唤船',
    'ship.word.call': '吹号唤船',
    'ship.word.wheel': '离开船舵',
    'ship.none': '附近的水都太浅，你的船过不来。',
    'ship.aground': '搁浅了。往后退就能脱身，再转向深水。',
    'ship.overboard': '{name}落水了！',
    'ship.keys': '{W} 前进，{S} 停船，{A} 和 {D} 转向。{Shift} 借一阵风，{Space} 让船跃起，点击向你看的地方开炮。',
    'ship.keys.pad': '左摇杆向上前进，左右转向。{gust} 借一阵风，{leap} 让船跃起，{fire} 向你看的地方开炮。',
    'ship.keys.touch': '摇杆向上前进，左右转向。闪避借一阵风，跳跃让船跃起，攻击开炮。',
  },
};
export type ShipLine = LinesOf<typeof WORDS>;
