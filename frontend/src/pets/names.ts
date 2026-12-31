// names.ts — whether a name for the pup is one to say out loud, in English and in Chinese. Pure, and all of it runs in the
// browser: a name never leaves the game to be judged.
//
// Two lists, because a blunt search for bad words in a name refuses Cassie, Dickens, Shital and Assam. CORE words are refused
// wherever they stand, once spacing, look-alike letters and stretched letters are undone. WHOLE words are refused only as
// a word of their own. The words are kept turned by 13 letters, so nobody reading the code has to read them.
const rot = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));

const CORE = rot('shpx sipx shpp cuhx cuhpx ovgpu phag avttre avttn snttbg cbea chffl juber fyhg encvfg qvyqb betnfz cravf intvan pbpxfhpxre nffubyr nefrubyr onfgneq ergneq uvgyre kkk fcrez obare gvggvrf obbof anxrq qvpxurnq ohggubyr qhzonff wnpxnff oybjwbo unaqwbo phzfubg zbyrfg genaal xvyylbh xvyyzr frkfynir').split(' ');
const WHOLE = rot('nff nffrf nefr qvpx qvpxf pbpx pbpxf gvg gvgf phz pnpn ubr fcvp puvax xvxr qlxr snt snttl encr encrq ubrf frk frkl frkk nany nahf cvff penc qnza uryy obbol xvyy fhvpvqr zheqre stf wvmm frzra crqb gjng obyybpxf avtt avtn arteb cnxv tbbx xhag xlf zvys oqfz cbb cbbc gheq sneg cuhd cevpx jbt shx shxre shxrq shxva shxvat shxbss shxlbh fuvg fuvgf fuvggl fuvgl fuvgr fuvggre fuvgurnq fuvgsnpr fuvgont fuvgubyr ohyyfuvg qbtfuvg anmv anmvf arbanmv jnax jnaxre jnaxref jnaxvat funov pnbavzn jbpnb gnznqr wvon avznov funthn obbo fgsh jgs fz chff ahqr fo cuk shd xhx').split(' ');
// Names people really give, that a CORE word stands inside.
const FINE = rot('fphagubecr favttre gurencvfg cuhxrg chfflpng chffljvyybj tencr').split(' ');

const CORE_ZH = ['傻比', '傻b', '傻叉', '煞笔', '沙比', '鲨臂', '草你', '草泥马', '曹尼玛', '你妈', '你马', '他妈', '她妈', '妈的', '麻痹', '鸡巴', '鸡吧', '鸡鸡', '几把', '阴茎', '阴道', '龟头', '屌', '肏', '屄', '逼', '操', '婊', '妓', '嫖', '强奸', '轮奸', '强暴',
  '做爱', '性交', '口交', '性爱', '自慰', '色情', '裸体', '淫', '精液', '贱人', '贱货', '狗日', '日你', '卧槽', '王八', '混蛋', '滚蛋', '去死', '自杀', '杀人', '纳粹', '希特勒', '黑鬼', '支那', '乳房', '奶子', '屁眼', '狗屎', '吃屎', '大便', '毒品',
  '白痴', '脑残', '智障', '弱智', '废物', '杂种', '骚货', '变态', '死全家'];
const WHOLE_ZH = ['sb', 'cnm', 'nmsl', 'tmd', 'nmb', 'wcnm', 'rnm', '尼玛', '屎', '尿', '屁', '滚', '死'];
const FINE_ZH = /你?妈妈的?|大便当|曹操|体操|操场|节操/gu;

const LOOKS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '£': 'l', '¡': 'i', ƒ: 'f',
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', к: 'k', і: 'i', ѕ: 's', ո: 'n', υ: 'u', ο: 'o', α: 'a', ρ: 'p', κ: 'k', ι: 'i', ν: 'v' };
const OTHER: Record<string, string> = { 媽: '妈', 罵: '骂', 雞: '鸡', 強: '强', 姦: '奸', 愛: '爱', 賤: '贱', 殺: '杀', 陰: '阴', 騷: '骚', 變: '变', 態: '态', 廢: '废', 雜: '杂', 種: '种', 腦: '脑', 殘: '残', 納: '纳', 馬: '马', 瑪: '玛', 儍: '傻', 妳: '你', 龜: '龟', 頭: '头', 癡: '痴', 輪: '轮' };

const plain = (s: string) => [...s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()].map((c) => LOOKS[c] ?? OTHER[c] ?? c).join('');
/** A word as a pattern that also takes it with any of its letters stretched. */
const stretched = (w: string) => [...w].map((c) => `${c}+`).join('');
const FINE_RE = new RegExp(FINE.map(stretched).join('|'), 'gu');
const CORE_RE = new RegExp(CORE.map(stretched).join('|'), 'u');
const WHOLE_RE = new RegExp(`^(?:${[...WHOLE.map(stretched), ...WHOLE_ZH].join('|')})$`, 'u');
// A word of Latin letters with another alphabet's among them is a disguise, whatever it says; with Chinese it is not. The
// Latin that phonetics and small capitals use, and letters that draw nothing, are in nobody's name.
const DISGUISE_RE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}\p{Script=Coptic}]/u;
const NO_NAME_RE = /[\u0250-\u02af\u1d00-\u1dbf\ua720-\ua7ff\u115f\u1160\u3164\uffa0]/u;

export const NAME_MAX = 12;

export type NameJudged = { ok: true; name: string } | { ok: false; why: 'empty' | 'long' | 'letters' | 'kind' };

/**
 * Judge a name: { ok: true, name } with its spaces tidied, or { ok: false, why } where why is 'empty', 'long', 'letters'
 * (something in it is not a letter, a digit, a space or a hyphen) or 'kind' (it is not one to say out loud).
 */
export function checkName(raw: unknown): NameJudged {
  const name = String(raw ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (!name) return { ok: false, why: 'empty' };
  if ([...name].length > NAME_MAX) return { ok: false, why: 'long' };
  const tokens = plain(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const run = tokens.join('');
  const rude = (w: string) => CORE_RE.test(w.replace(FINE_RE, '')) || WHOLE_RE.test(w);
  const bad = tokens.some(rude) || CORE_ZH.some((w) => run.replace(FINE_ZH, '').includes(w))
    // A word spelled out in ones and twos is read as one.
    || (tokens.length > 1 && (tokens.every((w) => [...w].length < 3) || tokens.some((w) => [...w].length === 1)) && rude(run));
  if (bad) return { ok: false, why: 'kind' };
  const disguised = name.split(/[^\p{L}]+/u).some((w) => /[a-z]/iu.test(w) && DISGUISE_RE.test(w));
  if (disguised || NO_NAME_RE.test(name) || !/^[\p{L}\p{M}\p{N}' -]+$/u.test(name) || !/\p{L}/u.test(name) || (name.match(/\p{N}/gu) ?? []).length > 3) return { ok: false, why: 'letters' };
  return { ok: true, name };
}

/** Names to offer for a creature of the squad. */
export const FRIEND_IDEAS = Object.freeze({
  en: Object.freeze(['Button', 'Mochi', 'Pickle', 'Ember', 'Noodle', 'Captain', 'Bean', 'Sparkle']),
  'zh-CN': Object.freeze(['糯米', '小豆', '泡泡', '火花', '麻薯', '队长', '皮皮', '汤圆']),
});
/** Names to offer, by locale: things a small storm might be called. */
export const NAME_IDEAS = Object.freeze({
  en: Object.freeze(['Biscuit', 'Nimbus', 'Pebble', 'Thunder', 'Maple', 'Drizzle', 'Socks', 'Comet']),
  'zh-CN': Object.freeze(['豆豆', '团子', '雷雷', '小云', '年糕', '闪电', '阿福', '布丁']),
});
