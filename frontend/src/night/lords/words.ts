// words.ts: all that is said of a lord, English and Chinese, merged with the night's own lines (night/nightStrings.ts), and how its name is put
// together from them. The pieces of a name stand on one line each, parted by a bar, in the same order in both languages.
import { tIn, type Line, type Say } from '../../i18n/i18n.ts';
import { LOCALES, STRINGS, type LinesOf } from '../../i18n/strings.ts';
import type { Lord, Nature } from './rules.ts';

export const LORD_STRINGS = {
  en: {
    'sent.line': '{game} · Night {n} · {lord} · {how}', 'sent.friend': 'with a friend', 'sent.friends': 'with {n} friends', 'sent.deep': 'step {n} of the dark', 'sent.dare': 'Hold it your way:',
    'sent.out': 'the fire went out', 'sent.flame1': 'one flame left of four', 'sent.flame2': 'two flames left of four', 'sent.flame3': 'three flames left of four', 'sent.flame4': 'the fire never sank',
    'sent.send': 'Send night {n} to a friend', 'sent.copied': 'Copied. Paste it to a friend', 'sent.no': 'This browser copies nothing', 'sent.can': 'To send this night to a friend, pause, or open "Play with friends"',
    'sent.better': 'You held it better than whoever sent it. Pause, or open "Play with friends", to send it back', 'sent.same': 'You held it as well as whoever sent it. Pause, or open "Play with friends", to send it back', 'sent.worse': 'Whoever sent it kept more of the fire. The next night is yours',
    'film.night': 'Night {n}', 'film.won': 'fell to me', 'film.lost': 'put my fire out', 'film.dare': 'Hold it your way', 'film.save': 'Save the film', 'film.saved': 'Saved',
    'sent.world': 'Night {n}: {lord}', 'sent.title': 'A friend sent you this night. Hold it your way: the dark comes in a minute',
    'lord.first': 'Cinder|Gloam|Hollow|Marrow|Moss|Rime|Thorn|Grave|Rust|Bog|Dusk|Soot|Bramble|Iron|Salt|Ash|Moth|Flint',
    'lord.last': 'jaw|maw|horn|hide|back|claw|tooth|brow|mantle|wake|root|knuckle|heart|song|shank|mane|gullet|crown',
    'lord.name': '{a}{b}',
    'lord.titled': '{name} {natures}',
    'lord.and': ' and ',
    'lord.fell': '{name}, who felled you',
    'lord.fire': '{name}, who put out the fire',
    'mission.lord': '', // its name while it stands (nameNow)
    'mission.lamp': 'Dark lamp',
    'gift.second': 'Your second skin tears, and you stand.',
    'lord.tonight': 'Tonight',
    'lord.tonight.title': 'Tonight comes {who}',
    'lord.unburnt': 'the Unburnt', 'lord.mirrored': 'the Mirrored', 'lord.stone': 'the Stone-faced', 'lord.many': 'the Many', 'lord.thirsting': 'the Thirsting',
    'lord.tethered': 'the Tethered', 'lord.digging': 'the Burrower', 'lord.veiled': 'the Veiled', 'lord.thieving': 'the Thief', 'lord.twice': 'the Twice-born',
    'lord.unburnt.is': 'Fire feeds it. Cold makes it brittle.',
    'lord.mirrored.is': 'It throws your spells back. Heavy blows and parries crack the mirror.',
    'lord.stone.is': 'Its stone face stops everything. Get behind it, or break the stone with heavy blows.',
    'lord.many.is': 'Hurt it and it falls into two, and each of those into two. Catch them together.',
    'lord.thirsting.is': 'It comes to drink the Hearth. Heavy blows drive it off, and walls hold it up.',
    'lord.tethered.is': 'Three dark lamps feed it. Put them out first.',
    'lord.digging.is': 'It dives and comes up under you. Stand on stone, or on anything you built, and it cannot.',
    'lord.veiled.is': 'The dark hides it. Fire, frost, lightning or a lantern beside it shows it.',
    'lord.thieving.is': 'It steals the element you throw most. Hit it hard to get it back.',
    'lord.twice.is': 'It gets up again, unless it falls by the Hearth or in ice.',
    'lord.unburnt.saw': 'It saw how you burn things. It will not burn.',
    'lord.mirrored.saw': 'It saw your spells fly. It has brought a mirror.',
    'lord.stone.saw': 'It saw your blade work. It has brought a face of stone.',
    'lord.many.saw': 'It saw how hard you hit. It will not stay in one piece.',
    'lord.thirsting.saw': 'It saw you leave the fire alone. It is thirsty.',
    'lord.tethered.saw': 'It saw you never fight alone. It has brought its own.',
    'lord.digging.saw': 'It saw you stand your ground. It will come up through it.',
    'lord.veiled.saw': 'It saw you slip every blow. Now try to see one.',
    'lord.thieving.saw': 'It saw your favourite trick. It wants it.',
    'lord.twice.saw': 'It saw how many you put down. It will not stay down.',
    'lord.something': 'Something is coming',
    'lord.something.is': 'The fire will not show it yet. Be home by dark.',
    'lord.seen.first': 'Something moved in the fire. It comes tonight.',
    'lord.near': '{who} is near. {what}',
    'lord.finish': 'The fire is out! But it is still here. Finish it!',
    'lord.falls': '{name} falls!',
    'lord.falls.again': '{name} falls at last! Double for the one who came back.',
    'lord.leaves': 'Beat it and you win: {item}.',
    'lord.won.stone': 'A stone for {name} stands by the Hearth.',
    'lord.lost.fell': '"{name} stood over you till the dark went," says Sister Wren. "It will be back tonight, and it has learned something."',
    'lord.lost.fire': '"{name} put out our fire," says Old Pike. "It will be back tonight, and it has learned something."',
    'lord.lost.left': '"{name} waited for you till the light came," says Old Pike. "It will be back tonight."',
    'lord.lost.done': '"{name} has had enough of us," says Old Pike. "Something else will come."',
    'lord.stands.fell': 'It fell on night {n}.',
    'lord.stands.again': 'It came back {k} times. It fell on night {n}.',
    'lord.did.feeds': 'Fire feeds it! Cold makes it brittle', 'lord.did.brittle': 'Brittle! Hit it hard', 'lord.did.throws': 'Thrown back! Break its mirror with your blade', 'lord.did.cracks': 'The mirror cracks!', 'lord.did.falls': 'Its stone face is down!',
    'lord.did.splits': 'It falls apart!', 'lord.did.thirsts': 'It goes for the Hearth!', 'lord.did.drinks': 'It drinks the fire!', 'lord.did.drives': 'Driven off!', 'lord.did.lamp': 'A lamp is out!', 'lord.did.lamps': 'It stands alone!',
    'lord.did.dives': 'It is under you. Move!', 'lord.did.bumps': 'It hit its head!', 'lord.did.steals': 'It stole your {el}!', 'lord.did.gives': 'You have it back!', 'lord.did.rises': 'It gets up again!', 'lord.did.rages': 'Now it is angry!', 'lord.did.stays': 'It stays down!',
    'lord.el.fireball': 'fire', 'lord.el.iceball': 'frost', 'lord.el.lightning': 'lightning', 'lord.el.arcane': 'void',
  },
  'zh-CN': {
    'sent.line': '{game} · 第 {n} 夜 · {lord} · {how}', 'sent.friend': '和一个朋友', 'sent.friends': '和 {n} 个朋友', 'sent.deep': '黑暗第 {n} 层', 'sent.dare': '换你来守：',
    'sent.out': '火灭了', 'sent.flame1': '火只剩四分之一', 'sent.flame2': '火还剩一半', 'sent.flame3': '火还剩四分之三', 'sent.flame4': '火一点没弱',
    'sent.send': '把第 {n} 夜发给朋友', 'sent.copied': '已复制，粘贴给朋友吧', 'sent.no': '这个浏览器不能复制', 'sent.can': '暂停或打开“和朋友一起玩”，就能把这一夜发给朋友',
    'sent.better': '你守得比发来的人更好。暂停或打开“和朋友一起玩”可以发回去', 'sent.same': '你守得和发来的人一样好。暂停或打开“和朋友一起玩”可以发回去', 'sent.worse': '发来的人留住了更多的火。下一夜看你的',
    'film.night': '第 {n} 夜', 'film.won': '倒在我手下', 'film.lost': '灭了我的火', 'film.dare': '换你来守', 'film.save': '保存短片', 'film.saved': '已保存',
    'sent.world': '第 {n} 夜：{lord}', 'sent.title': '朋友把这一夜发给了你。用你的办法守住它：再过一分钟天就黑了',
    'lord.first': '烬|暮|空|髓|苔|霜|棘|墓|锈|沼|昏|煤|荆|铁|盐|灰|蛾|燧',
    'lord.last': '颚|喉|角|皮|脊|爪|牙|额|氅|影|根|拳|心|歌|骨|鬃|腹|冠',
    'lord.name': '{a}{b}',
    'lord.titled': '{natures}“{name}”',
    'lord.and': '、',
    'lord.fell': '打倒过你的“{name}”',
    'lord.fire': '扑灭炉火的“{name}”',
    'mission.lord': '',
    'mission.lamp': '黑灯',
    'gift.second': '第二层皮裂开了，你还站着。',
    'lord.tonight': '今夜',
    'lord.tonight.title': '今夜来的是{who}',
    'lord.unburnt': '不焚者', 'lord.mirrored': '镜身者', 'lord.stone': '石面者', 'lord.many': '众身者', 'lord.thirsting': '渴饮者',
    'lord.tethered': '系灯者', 'lord.digging': '掘地者', 'lord.veiled': '隐形者', 'lord.thieving': '窃法者', 'lord.twice': '重生者',
    'lord.unburnt.is': '火会喂饱它。寒冷让它变脆。',
    'lord.mirrored.is': '它会把你的法术扔回来。重击和招架能打裂镜子。',
    'lord.stone.is': '石面挡下一切。绕到它背后，或用重击敲碎石面。',
    'lord.many.is': '打伤它，它就裂成两个，每个再裂成两个。把它们聚在一起打。',
    'lord.thirsting.is': '它来喝炉火。重击能赶开它，墙能拖住它。',
    'lord.tethered.is': '三盏黑灯在喂养它。先把灯打灭。',
    'lord.digging.is': '它钻进地里，从你脚下冒出来。站在石板上或你造的东西上，它就出不来。',
    'lord.veiled.is': '黑暗藏着它。火、霜、闪电，或身旁的灯笼，都能照出它。',
    'lord.thieving.is': '它偷走你最常用的元素。重击它，抢回来。',
    'lord.twice.is': '它会再站起来，除非倒在炉火旁或冰里。',
    'lord.unburnt.saw': '它看见你怎么放火。它不怕烧。',
    'lord.mirrored.saw': '它看见你的法术乱飞。它带来了镜子。',
    'lord.stone.saw': '它看见你怎么用刀。它戴上了石头脸。',
    'lord.many.saw': '它看见你下手多重。它不会老老实实待成一块。',
    'lord.thirsting.saw': '它看见你把炉火丢在一边。它渴了。',
    'lord.tethered.saw': '它看见你从不独自战斗。它也带了帮手。',
    'lord.digging.saw': '它看见你站着不动。它会从你脚下钻出来。',
    'lord.veiled.saw': '它看见你躲开每一击。现在，看看你能不能看见它的。',
    'lord.thieving.saw': '它看见你最爱的那一招。它想要。',
    'lord.twice.saw': '它看见你放倒了多少怪物。它可不会躺着。',
    'lord.something': '有什么东西要来了',
    'lord.something.is': '炉火还不肯让你看清。天黑前回家。',
    'lord.seen.first': '炉火里有东西动了一下。它今夜就来。',
    'lord.near': '{who}就在附近。{what}',
    'lord.finish': '炉火灭了！但它还在这里，打倒它！',
    'lord.falls': '“{name}”倒下了！',
    'lord.falls.again': '“{name}”终于倒下了！打败归来者，奖励翻倍。',
    'lord.leaves': '打倒它，就能得到：{item}。',
    'lord.won.stone': '火塘边立起了“{name}”的石碑。',
    'lord.lost.fell': '“‘{name}’守在你身边，直到天亮，”雷恩修女说，“它今夜还会来，而且学会了新招。”',
    'lord.lost.fire': '“‘{name}’扑灭了我们的火，”老派克说，“它今夜还会来，而且学会了新招。”',
    'lord.lost.left': '“‘{name}’一直等你到天亮，”老派克说，“它今夜还会来。”',
    'lord.lost.done': '“‘{name}’玩腻了，”老派克说，“会有别的东西来的。”',
    'lord.stands.fell': '倒在第 {n} 夜。',
    'lord.stands.again': '它回来过 {k} 次，倒在第 {n} 夜。',
    'lord.did.feeds': '火在喂它！用冰让它变脆', 'lord.did.brittle': '变脆了！狠狠打', 'lord.did.throws': '被扔回来了！用武器砸碎镜子', 'lord.did.cracks': '镜子裂了！', 'lord.did.falls': '石头脸掉了！',
    'lord.did.splits': '它裂开了！', 'lord.did.thirsts': '它冲着火塘去了！', 'lord.did.drinks': '它在喝火！', 'lord.did.drives': '赶开了！', 'lord.did.lamp': '灭了一盏灯！', 'lord.did.lamps': '它孤立无援了！',
    'lord.did.dives': '它在你脚下，快走！', 'lord.did.bumps': '它撞到头了！', 'lord.did.steals': '它偷走了你的{el}！', 'lord.did.gives': '抢回来了！', 'lord.did.rises': '它又站起来了！', 'lord.did.rages': '它发怒了！', 'lord.did.stays': '它起不来了！',
    'lord.el.fireball': '火', 'lord.el.iceball': '霜', 'lord.el.lightning': '雷', 'lord.el.arcane': '虚空',
  },
} as const;

export type LordLine = LinesOf<typeof LORD_STRINGS>;

const word = (t: Say, key: Line, i: number) => { const all = t(key).split('|'); return all[i % all.length] ?? ''; };
/** Its own name, with nothing after it. */
export const nameOf = (t: Say, name: readonly [number, number]) => t('lord.name', { a: word(t, 'lord.first', name[0]), b: word(t, 'lord.last', name[1]) });
const naturesOf = (t: Say, natures: readonly Nature[]) => natures.map((n) => t(`lord.${n}`)).join(t('lord.and'));
/** Its name and all it is: "Cinderjaw the Unburnt, the Veiled". */
export const titleOf = (t: Say, l: Pick<Lord, 'name' | 'natures'>) => t('lord.titled', { name: nameOf(t, l.name), natures: naturesOf(t, l.natures) });
/** Its name with its deed in it, for one that has won before, else its title. */
export const calledOf = (t: Say, l: Pick<Lord, 'name' | 'natures' | 'how'>) => (l.how ? t(`lord.${l.how}`, { name: nameOf(t, l.name) }) : titleOf(t, l));
/** What to know about it, a line for each nature; the one it wears because of the player says so first. */
export const linesOf = (t: Say, l: Pick<Lord, 'natures' | 'saw'>) => [...(l.saw ? [t(`lord.${l.saw}.saw`)] : []), ...l.natures.map((n) => t(`lord.${n}.is`))];

/** The one thing to know, for a line that has room for no more. */
export const hintOf = (t: Say, l: Pick<Lord, 'natures' | 'saw'>) => t(`lord.${l.saw ?? l.natures[0]}.is`);

/** The lord that stands now is called this on its tag, on its film and wherever else a name is a line of its own (`mission.lord`). */
export function nameNow(l: Pick<Lord, 'name' | 'natures' | 'how'>) {
  const tables = STRINGS as unknown as Record<string, Record<string, string>>;
  for (const locale of LOCALES) tables[locale]['mission.lord'] = calledOf((key, vars) => tIn(locale, key, vars), l);
}
