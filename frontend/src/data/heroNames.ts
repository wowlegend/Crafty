// heroNames.ts: the words a hero's name is made of, two numbers into two lists (net/names.ts), for the page and for the till, which tells a grown-up whom a gift is for (cloud/till.ts).
export type Words = readonly (readonly [en: string, zh: string])[];
export const ADJECTIVES: Words = [
  ['Brave', '勇敢'], ['Merry', '快活'], ['Swift', '飞快'], ['Gentle', '温和'], ['Lucky', '幸运'], ['Clever', '聪明'],
  ['Sunny', '阳光'], ['Bright', '明朗'], ['Jolly', '开朗'], ['Kind', '善良'], ['Noble', '高贵'], ['Quiet', '安静'],
  ['Bold', '豪迈'], ['Golden', '金色'], ['Amber', '琥珀色'], ['Mighty', '强壮'], ['Nimble', '灵巧'], ['Starry', '璀璨'],
  ['Loyal', '忠诚'], ['Curious', '好奇'], ['Snowy', '雪白'], ['Daring', '无畏'], ['Cheery', '欢乐'], ['Patient', '耐心'],
];

export const NOUNS: Words = [
  ['Fox', '狐狸'], ['Otter', '水獭'], ['Badger', '小獾'], ['Hare', '野兔'], ['Owl', '猫头鹰'], ['Robin', '知更鸟'],
  ['Falcon', '猎鹰'], ['Lynx', '猞猁'], ['Heron', '苍鹭'], ['Deer', '小鹿'], ['Puffin', '海鹦'], ['Dolphin', '海豚'],
  ['Penguin', '企鹅'], ['Hedgehog', '刺猬'], ['Squirrel', '松鼠'], ['Koala', '考拉'], ['Ranger', '游侠'], ['Knight', '骑士'],
  ['Voyager', '旅人'], ['Explorer', '探险家'], ['Wizard', '魔法师'], ['Captain', '船长'], ['Sailor', '水手'], ['Baker', '面包师'],
];

const isIndex = (v: unknown, list: Words) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < list.length;

/** `value` as a name pair: a fresh [adjective, noun] with both in range, or [0, 0] for anything else. */
export function cleanName(value: unknown): [adjective: number, noun: number] {
  return Array.isArray(value) && value.length === 2 && isIndex(value[0], ADJECTIVES) && isIndex(value[1], NOUNS)
    ? [value[0] as number, value[1] as number] : [0, 0];
}

/** The name as shown: "Brave Otter", or "勇敢的水獭" where `locale` is zh-CN. */
export function nameText(value: unknown, locale = 'en'): string {
  const [a, b] = cleanName(value);
  return locale === 'zh-CN' ? `${ADJECTIVES[a][1]}的${NOUNS[b][1]}` : `${ADJECTIVES[a][0]} ${NOUNS[b][0]}`;
}
