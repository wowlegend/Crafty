// Flat dotted-key string tables. en is the source/fallback; zh-CN (i18n/zhStrings.js, loaded by loadZhStrings) must
// cover every en key (enforced by tests/i18n/i18n.test.js). Keep keys stable — user-facing copy goes through t(key),
// never hardcoded.
import { MOB_TYPES, type MobName } from '../game/mobTypes.ts';
// A creature's English name is the word on its nametag, MOB_TYPES[type].displayName, so renaming it in the registry
// renames it in every English quest (game/questText.js). Its plural adds "s" except where English does not. The zh-CN
// nouns are written by hand, and a nametag reads the same keys (game/creatureName.ts).
const IRREGULAR_PLURAL: Readonly<Record<string, string>> = { Ox: 'Oxen' };
const ENGLISH_MOB_NOUNS = Object.fromEntries(Object.entries(MOB_TYPES).flatMap(([type, { displayName }]) => [
  [`mob.${type}.one`, displayName],
  [`mob.${type}.other`, IRREGULAR_PLURAL[displayName] || `${displayName}s`],
])) as Record<`mob.${MobName}.${'one' | 'other'}`, string>;

/** The locales the string tables hold: the tests enumerate them, and night/nightStrings.js merges into each. */
export const LOCALES = ['en', 'zh-CN'] as const;
export type Locale = (typeof LOCALES)[number];
/** The keys of a table that has every line in both languages: one that is missing in either does not compile. */
export type LinesOf<T extends { en: Record<keyof T['zh-CN'], string>; 'zh-CN': Record<keyof T['en'], string> }> = keyof T['en'];

const EN = {
    ...ENGLISH_MOB_NOUNS,
    'ui.inventory': 'Inventory',
    'ui.build': 'Build',
    'ui.settings': 'Settings',
    'ui.close': 'Close',
    // The pointer-lock recovery surface. The browser refuses to re-lock the mouse right after the
    // player presses ESC, so the game cannot silently take control back — it has to ASK.
    'ui.paused': 'Paused',
    // The same, in a world with friends in it, which nobody stops.
    'ui.goes_on': 'The world goes on',
    'ui.goes_on_hint': 'Your friends are in it, so it does not wait for you, and monsters can still hurt you.',
    'ui.resume': 'Resume',
    'ui.resume_hint': 'Your browser released the mouse. Click to take control again.',
    // The same surface when Start was pressed before the world was ready: nothing was lost, one click begins.
    'ui.awake': 'The world is awake',
    'ui.awake_hint': 'Click to step into it.',
    'ui.play': 'Play',
    // Lost graphics (ui/ContextLossPanel.jsx): one tap saves and reloads into the same world.
    'ui.graphicsReturning': 'Your device reset the graphics. Bringing the picture back…',
    'ui.contextLost': 'Your device reset the graphics. Resume saves your world and brings it back.',
    // No graphics card to draw the world with (ui/NoCard.tsx): `now` where the browser has WebGPU and gives none.
    'noCard.title': 'Crafty needs a newer browser',
    'noCard.text': 'It is drawn with WebGPU, and this browser offers none here. The newest Chrome, Edge, Safari or Firefox has it, on phones, tablets and computers of the last few years.',
    'noCard.nowTitle': 'The graphics did not start',
    'noCard.nowText': 'This browser can draw Crafty, but it has no graphics card for it right now. Give it a moment and try again. If that does not help, close the browser and open it once more. On a computer, check that hardware acceleration is on in the browser\'s settings.',
    'noCard.again': 'Try again',
    'noCard.worlds': 'Your worlds are safe in this browser, and you can take them along to another one.',
    'noCard.take': 'Take my worlds along',
    // For who plays by a controller alone where the browser does not count its buttons (audio/padSilence.ts).
    'notice.padSilent': 'No sound yet: click, tap or press a key once to wake it',
    'notice.panelLoadFailed': 'That panel could not load. Check your connection, or reload if the game just updated.',
    // The dragon's own chunk (dragon/loader.ts): retried, then the fight is suspended with its HP kept.
    'notice.dragonLoadFailed': 'The dragon could not be loaded. Trying again...',
    'notice.dragonLoadGaveUp': 'The dragon could not be loaded. Reload the page, especially if Crafty was just updated, or leave the lair and come back to try again. Its health is kept.',
    // {how} is notice.keyHint on a keyboard and nothing on touch (game/ember.js duskNotice).
    'notice.dusk': 'Dusk approaches. A full fire wakes your Heart{how}.',
    'notice.keyHint': ' ({key})',
    // The siege notice by night tier (game/dayNight.js siegeWarning), the dawn notice (world/dawnSurvival.js), the
    // dragon's calls (dragon/encounter.ts) and what a level brings (powers/lessons.ts): every one is a toast in the
    // notification stack (ui/notifications.js). {boss} and {item} are themselves keys, translated when shown.
    'notice.feast.new': 'Happy New Year! There are fireworks over the village tonight.', 'notice.feast.lunar': 'Happy Lunar New Year! There are fireworks over the village tonight.', 'notice.feast.tenth': 'Ten more nights lived through: the village lights fireworks.',
    'notice.siege.first': 'Night {n}. Hold until dawn!',
    'notice.siege.harder': 'Night {n}. The horde presses harder.',
    'notice.siege.intensifies': 'Night {n}. The siege intensifies.',
    'notice.siege.ferocious': 'Night {n}. A ferocious siege descends.',
    'notice.siege.relentless': 'Night {n}. The siege is relentless.',
    // The first session's three tips (game/onboardingTips.ts), said again from How to Play.
    // The opening (night/opening.ts, night/recorded, ui/Curtain.tsx).
    'story.open.ring': 'A great ring of light held back the dark.',
    'story.open.dragon': 'The Shadow Dragon broke it.',
    'story.open.fire': 'Now the last fire has gone out.',
    'notice.tip.loop': 'You keep the last fire. The dark comes for it every night: be home, and hold it until dawn.',
    'notice.tip.goal': 'Mend the great ring, a piece at a time, and end the Shadow Dragon’s dark. The compass shows the way.',
    'notice.tip.dodge': 'Dodge ({Shift}) just as a foe lunges: it staggers, and your next hits land harder.',
    'notice.dawn': 'Dawn breaks! You survived the night!',
    'notice.dawnReward': 'Dawn! +{xp} XP, +{coins} coins, {item}!',
    'notice.dawnReward.out': 'Dawn. +{xp} XP, +{coins} coins. A fire that burns till morning pays double.',
    // The quest, loot and weather news. A list var (rewards, items) is joined with notice.listSep; an item keeps the name
    // it was authored with in every language, as the inventory shows it.
    'notice.listSep': ', ',
    'notice.achievementUnlocked': 'New feat: {title}',
    'notice.questComplete': 'Quest Complete: {title}!',
    'notice.questReward': 'Reward: {parts}',
    'notice.questRewardFor': '{titles}: {parts}',
    'notice.xp': '+{n} XP',
    'notice.coins': '+{n} coins',
    'notice.itemCount': '+{n} {item}',
    'notice.mobDropped': 'Dropped: {items}',
    'notice.lockjaw.bit': 'That is no chest!', 'notice.lockjaw.seen': 'You saw through it! It is only half awake.',
    'notice.looted': 'Looted: {items}',
    'notice.lootedMany': 'Looted: {n} items',
    'notice.weather.snow': 'Snow begins to fall.',
    'notice.weather.dust': 'A dust storm rolls in.',
    'notice.weather.rain': 'Rain begins to fall.',
    'notice.weather.clear': 'The sky clears.',
    'notice.healed': '{who} mends your wounds.',
    'notice.guideHint': '{who}: {line}',
    'notice.guideThanks': '{who}: forty years I kept that fire, and I never saw the ring whole. Thank you, keeper.',
    'loot.dawn.rare': 'Health Potion',
    'loot.dawn.epic': 'Emerald',
    'loot.dawn.legendary': 'Diamond',
    'boss.dragon': 'Shadow Dragon',
    'boss.dragonRisen': 'Shadow Dragon Risen',
    'boss.dragonRisenN': 'Shadow Dragon Risen {roman}',
    'notice.bossReturns': 'The {boss} stirs again in its lair.',
    'notice.bossAwakens': 'The {boss} awakens!',
    'notice.bossPhase2': 'It is wounded and cannot fly. Get behind its fire, and make it charge into rock!',
    'notice.bossPhase3': 'It burns, and fire rains. Keep off the red marks!',
    'notice.dragonLeaves': 'The dragon goes back to its lair, and waits.',
    'notice.dragonSleeps': 'The dragon is fast asleep. Come back at level {level}, and it will wake!',
    'notice.dragonSleeps.nights': 'The dragon is fast asleep. Come back in a few nights, and it will wake!',
    'notice.dragonFell': 'The {boss} has fallen to your friends.',
    'notice.bossDefeated': 'You have slain the {boss}! +{xp} XP',
    // The dragon's bar: its phase line and numbers (ui/BossHealthBar.jsx). Its attacks are read from the ground
    // (dragon/Dragon.tsx decals), not from toasts.
    'boss.weakened1': 'Weakened by 1 lit shrine',
    'boss.weakenedN': 'Weakened by {n} lit shrines',
    'ui.level': 'Level {n}',
    'ui.locale': '中文',
    'ui.localeComing': '中文 正在下载…', // read by whoever just asked for Chinese
    'ui.backpack': 'Backpack',
    // Character-sheet attribute labels (GamePanels).
    'stat.strength': 'Strength',
    'stat.agility': 'Agility',
    'stat.intellect': 'Intellect',
    'stat.armor': 'Armor',

    'stat.physicalHit': 'Blow damage',
    'stat.critStrike': 'Critical chance',
    'stat.mitigation': 'Damage blocked',
    // Magic / building / settings panels (GamePanels).
    'panel.buildingTools': 'Building Tools',
    'panel.buildSize': 'Build Size',
    'a11y.buildSize': 'Build size',
    'a11y.titleMenu': 'Main menu',
    'panel.lookSensitivity': 'Look Sensitivity',
    'a11y.lookSensitivity': 'Look sensitivity',
    'panel.feedbackIntensity': 'Feedback Intensity',
    'a11y.feedbackIntensity': 'Feedback intensity (screenshake and hitstop)',
    'panel.reducedMotion': 'Reduced Motion',

    'panel.frameRateUncapped': 'Unlimited',
    'a11y.frameRate': 'Frame rate limit: 60 keeps a laptop cool, Unlimited matches a high-refresh display',
    'panel.language': 'Language',
    'a11y.language': 'Language: switch between English and Chinese',
    // The Show Stats (F3) diagnostics readout (render/glDiagnostics.js). The frame count is also published as the
    // element's data-fps attribute, which tests/e2e/frame-cap.spec.js reads; the wording here is free per locale.
    'diag.fpsDrawn': '{fps} FPS drawn',
    'diag.capFps': '{fps} FPS',
    'diag.tier': 'Tier',
    'diag.tierLow': 'Low',
    'diag.tierMed': 'Medium',
    'diag.tierHigh': 'High',
    'diag.dpr': 'DPR',
    'diag.frameCap': 'Frame cap',
    'diag.gpu': 'GPU',
    'diag.contextLosses': 'Graphics lost',
    'panel.soundEffects': 'Sound Effects',
    'a11y.soundEffects': 'Sound effects volume',
    'ui.music': 'Music',
    'a11y.musicVolume': 'Music volume',
    'panel.muteAll': 'Mute All',
    // Toggle states. Below the adoption detector's 6-character floor, so nothing flagged them — but a
    // settings panel whose labels translate and whose switches still read ON/OFF is exactly the
    // half-English result the ratchet exists to prevent.
    // The death overlay (ui/hud/Over.jsx) and the quest log.
    'ui.respawn': 'Respawn',
    'overlay.deathLine': 'The fire still needs its keeper.',
    'notice.formEnding': 'The change is wearing off',
    'notice.watch': 'It is behind you. Press {key} to keep your eyes on it',
    'overlay.fellBy': 'Struck down by {who}',
    'overlay.fellGreat': 'Now you know how it strikes. You lost nothing, and your flasks are full.', 'overlay.fellAgain': 'It is tiring of you: it hits softer now. Your flasks are full.',
    // The ending's own words come with its chunk (ui/ending/words.ts); this is said when that chunk will not come.
    'ending.unloaded': 'You beat Crafty! The frontier is yours, and everything in it stays. Keep exploring.',
    'panel.questLog': 'Quest Log',
    'panel.controls': 'Controls',
    // A hunt's objective and titles (game/questText.js): {mob} is the creature's name in the count's plural form.
    'quest.defeatType': 'Defeat {count} {mob}',
    'quest.zombie_slayer.title': '{mob} Slayer',
    'quest.spider_hunter.title': '{mob} Hunter',
    'quest.ember_hunter.title': '{mob} Hunter',
    'quest.undead_destroyer.title': 'Undead Destroyer',
    'quest.brute_breaker.title': '{mob} Breaker',
    // Mara's Forge (ui/panels/ForgePanel.jsx) + villager trading. Item and block names stay English until the item-id
    // decouple (registry OPEN_ITEMS:OI-45).
    'forge.title': "Mara's Forge",
    'forge.weapon': 'Weapon',
    'forge.relic': 'Relic',
    'forge.goods': 'Goods',
    'forge.armour': 'Armour',
    'merchant.sell': 'Sell',
    'merchant.sellOne': 'Sell 1',
    'merchant.sold': 'Sold 1 {item} for {price} coins',
    'merchant.nothingToSell': 'Bring hide, string, bones or gems from the night and the merchant will buy them.',
    'forge.reforge': 'Reforge {blade} into {give}',
    'forge.forgeNew': 'Forge the {give}',
    'forge.temper': 'Temper your {relic} to tier {tier}',
    'forge.temperEffect': 'Tempered: {effect}',
    'forge.make': 'Make {count} {give}',
    'forge.buy': 'Buy',
    'forge.coins': 'coins',
    'forge.held': '{need} {item} (have {have})',
    'forge.weaponMax': 'Your {blade} is the finest blade Mara makes.',
    'forge.noRelic': 'Wear a relic and Mara will temper it.',
    'forge.relicMax': 'Your {relic} is tempered to the top tier.',
    'forge.armourMax': 'You own the finest armour Mara makes.',
    'forge.short': 'Not enough: {list}',
    'forge.bought': 'Forged: {give}',
    // A relic's change at its tier (ui/relicText.js) and what an item that is not gear is for (the inventory inspector).
    'relic.tier': 'Tier {tier}',
    'relic.roar': 'Your Heart stays awake {n} s longer, whichever you wear.',
    'relic.debris': 'What you kill leaves a stone circling you, up to {n}. A heavy blow sends them.',
    'relic.passing': 'What a dying monster held jumps to the {n} nearest.',
    'relic.snare': 'Your snare\'s aim is {n} times as wide.',
    'relic.snare.two': 'Your snare\'s aim is twice as wide.',
    'inspect.block': 'A block to build with.',
    'inspect.blockForge': 'A block to build with, and a price Mara\'s Forge takes.',
    'inspect.lantern': 'A light: nothing wild spawns within {m} m of it, and at night it holds up those who come for the Hearth.',
    'inspect.chest': 'A storage chest: place it and keep items in it.',

    'inspect.noUse': 'Nothing in the game uses it yet.',
    // The title screen's tagline and control hints (MenuSystem). Key names stay Latin; only the verb translates.
    'menu.tagline': 'Keep the last fire. Mend the great ring.',
    // The title's world choice (MenuSystem): Start on a first visit; Continue, its world, and New World once one is saved.
    'menu.start': 'Start adventure',
    'menu.continue': 'Continue',
    'menu.friends': 'Play with friends',
    'menu.everyone': 'Play with everyone',
    'menu.newWorld': 'New world',
    'menu.worlds': 'Worlds',
    'menu.level': 'Level {n}',
    'menu.lastPlayed': 'played {when}',
    'menu.heldUnreadable': '{name} could not be opened: its save did not load. It is kept under Worlds.',
    'menu.heldStopped': '{name} did not finish starting last time, so it was not opened again.',
    'menu.openAnyway': 'Open it anyway',
    'menu.heldNewer': '{name} was saved by a newer version of Crafty, and this one would lose part of it. It is safe: go online and try again, now or later.',
    'menu.bring': 'Bring my worlds here',
    'menu.brought': 'Your worlds came along.',
    'menu.moved': 'Crafty lives here now. Your worlds came along.',
    'menu.noRoom': 'Some of your worlds did not fit in this browser. They are still where they came from.',
    'menu.tooBig': 'One of your worlds is too big to be taken along by itself. Under Worlds, take it as a file, and bring that in at the new address.',
    'menu.badLink': 'That link did not carry a whole world. Copy it again where the world is.',
    'menu.move': 'Take my worlds to {to}',
    'menu.goHome': 'Your newest worlds are at {to}',
    'menu.leftBehind': 'Some worlds had no room here. They are at {to}',
    'full.enter': 'Full screen', 'full.leave': 'Leave full screen',
    'notice.fullLeft': 'Full screen is off. The button for it is in the menu.',
    'save.deletedInTab': 'This world was deleted in another tab, so this tab no longer saves it. Reload to play another.',
    'save.otherTab': 'This world was saved in another tab, so this tab no longer saves it. Reload to play on from that save.',
    'save.switchRefused': 'This browser blocked the switch to another world, so nothing changed.',
    'picture.failed': 'The picture did not come out. Try once more.',
    'save.failed': 'The game could not save: this browser\'s storage is full or blocked. Deleting an old world, under Worlds in Settings, makes room.',
    // Chest prompt, world-gen splash (App), objective banner (HUD).
    'world.generating': 'Waking the world',
    // ErrorBoundary fallback (index.jsx — a CLASS component, so it uses the non-hook t()).
    'error.title': 'Something went wrong',
    'error.body': 'The game hit an unexpected error. Reload to get back to the frontier.',
    'ui.reload': 'Reload',
    // Icon-only controls: the aria-label IS the only name a screen reader gets.
    'a11y.action': 'Action',
    'a11y.cast': 'Cast', 'a11y.place': 'Place a block or open a chest',
    'a11y.awaken': 'Awaken',
    'hud.runeWaiting': 'A rune to choose',
    'notice.element.frost': 'Frost is yours: press {key}. Hold it for a wall of ice',
    'notice.element.storm': 'Storm is yours: press {key}. Hold it to become the lightning',
    'notice.element.void': 'Void is yours: press {key}. Hold it to pick a monster up and throw it',
    'notice.bind': 'You can bind monsters: strike one until its bar turns green, then hold {key} on it, and it fights for you',
    'notice.bind.more': 'One more creature can follow you: {n} at once',
    'notice.legend': '{name} walks near. Follow the paw on your compass',
    'notice.squad.fuse': '{a} and {b} can become one: {name}! When the fight is over, press {key}',
    'notice.squad.joined': '{name} joins you', 'notice.squad.home': '{name} lives in your village now', 'notice.squad.along': '{name} comes along', 'notice.squad.swap': '{name} comes along, {other} stays at home', 'notice.squad.gone': '{name} goes back to the wild', 'notice.squad.full': 'Your village has no room left. Let one go first',
    'notice.rune': 'A rune to choose: press {key}',
    'notice.heart.dragon': 'You are the dragon! Hold {key} to rise, hold attack to breathe fire',
    'notice.heart.won.dragon': 'The Dragon\'s Heart is yours. Press {key} to wear it, and become the dragon',
    'notice.heart.won.giant': 'The Giant\'s Heart is yours. Press {key} to wear it, and grow as tall as the trees',
    'a11y.jump': 'Jump',
    'a11y.dodge': 'Dodge-roll', 'a11y.guard': 'Guard',
    'combat.perfectDodge': 'Perfect!',
    'combat.counter': 'Counter!', 'combat.cracked': 'Cracked!', 'combat.down': 'Down!',
    'a11y.pause': 'Pause',
    // Chest / storage transfer panel.
    'chest.backpackEmpty': 'Your bag is empty.',
    'chest.vaultEmpty': 'Nothing in here yet.',
    // The fire (game/ember.js): its HUD bar, and the notice for a Heart it cannot wake yet.
    'hud.ember': 'Ember', 'hud.heartLeft': 'Heart, time left', 'hud.frost': 'Frost',
    'act.kindle': 'Light the Hearth',
    'act.talk': 'Talk to {who}',
    'act.chest': 'Open the chest',
    'act.hold': 'Wake the shrine',
    'act.light': 'Take its light home',
    'act.mirror': 'Turn the mirror',
    'act.glass': 'Turn the hourglass',
    'act.hand': 'Hold out a hand',
    'act.climb': 'Climb on',
    'act.dismount': 'Climb down',
    'act.pat': 'Pat the pup',
    'act.stroke': 'Stroke the cat',
    'act.along': 'Take it along',
    'act.tansy': 'Talk to Tansy',
    'tansy.keeper': "Tansy: are you the keeper? I'm going to be one too. I've already got the sword!",
    'tansy.copy': "Tansy: do a swing! Then I'll do it. Then do a better one.",
    'tansy.hens': "Tansy: I've nearly caught one of the hens. They cheat.",
    'tansy.cat': "Tansy: the cat likes me best. You can stroke him, though. I don't mind.",
    'tansy.night': 'Tansy: I watched you all night from the window! Do the spinning one again!',
    'tansy.pup': 'Tansy: is that YOUR dog? Can he have my supper? He can have all my suppers.',
    'tansy.won': 'Tansy: you beat a giant CRAB. I told everyone. Then I told them again.',
    'hens.turn': 'The hens have had enough of you. Run!',
    // What two bound creatures fuse into (game/hybrids.js).
    'mob.dreadweaver.one': 'Dreadweaver', 'mob.bonehide_bulwark.one': 'Bonehide Bulwark', 'mob.grimhound.one': 'Grimhound', 'mob.marrowspinner.one': 'Marrowspinner',
    'npc.guide': 'Old Pike',
    'npc.smith': 'Mara',
    'npc.healer': 'Sister Wren',
    'npc.merchant': 'Bram',
    // The ones with an answer of their own, and the marked ones (game/traits.ts)
    'trait.ward': 'Shieldbearer {name}', 'trait.pounce': 'Pouncing {name}', 'trait.plate': 'Plated {name}', 'trait.mend': 'Mending {name}',
    'affix.quick': 'Quicksilver {name}', 'affix.thorns': 'Thorned {name}', 'affix.split': 'Two-in-One {name}', 'affix.storm': 'Stormstruck {name}',
    'trait.ward.how': 'Spells break on that shield. One heavy blow breaks the shield, or go round it',
    'trait.pounce.how': 'It leaps at whoever stands still holding a blow. Hit it quickly, or step aside as it comes',
    'trait.plate.how': 'Nothing bites through that plate. Let it swing, then guard or step aside: after that it is wide open',
    'trait.mend.how': 'The green light mends the others. Go for that one first',
    'trait.thorns.how': 'Thorns: light blows hurt you too. Heavy ones and spells do not',
    'hud.health': 'Health', 'hud.flasks': 'Flasks', 'a11y.drink': 'Drink a flask',
    'hud.mana': 'Mana',
    'hud.day': 'Day',
    'hud.night': 'Night',
    'overlay.death': 'You fell',
    'overlay.night': '{n} night survived', 'overlay.nights': '{n} nights survived',
    'a11y.bag': 'Bag and menu',
    'quest.do.kill': 'Defeat {count} monsters',
    'quest.do.cave_won': 'Beat the giant that guards a cave',
    'quest.do.spell_hit': 'Land {count} spells on enemies',
    'quest.do.reach_shrine': 'Reach a frontier shrine',
    'quest.do.chest_open': 'Open {count} treasure chests',
    'quest.do.survive_nights': 'Survive {count} nights',
    'quest.hunter.title': 'Hunter',
    'quest.ore_heart.title': 'A Heart of Ore',
    'quest.spellcaster.title': 'Spellcaster',
    'quest.pilgrim.title': 'Pilgrimage',
    'quest.collector.title': 'Collector',
    'quest.nightwatch.title': 'Nightwatch',
    'quest.champion.title': 'Champion',
    'quest.archmage.title': 'Archmage',
    'quest.treasure_master.title': 'Treasure Master',
    'quest.siege_veteran.title': 'Siege Veteran',
    'hud.level': 'Lv {level}',
    // The level-up banner at the screen's centre (SimpleExperienceSystem.jsx): a celebration, not a notice in the stack.
    'hud.levelReached': 'Level {level}',
    'controls.move': 'Move', 'controls.jump': 'Jump', 'controls.glide': 'In the air: open or fold the Ember Kite',
    'controls.hook': 'Throw the Ember Hook (hold, then let go to swing)', 'a11y.hook': 'Throw the hook',
    'notice.swim': 'The water holds you up. Look down and swim forward to dive; stop, and you float back to the air.',
    'notice.power.hook': 'The Ember Hook is yours! Look at a cliff or a tower and press {Q} to zip to it. Hold {Q} and let go halfway to swing. Hanging there, {Space} leaps and a step back drops.',
    'kite.word.climb': 'Something glows at the top. Walk into the ladder to climb.',
    'kite.word.leap': 'The Ember Kite is yours! Run off the end of the board.',
    'kite.word.fly': 'Turn by looking. Look down to dive. Press {Space} to fold the kite.',
    'kite.word.again': 'To fly again, jump from somewhere high and press {Space} in the air.',
    'notice.power.glider': 'The Ember Kite is yours! Jump from somewhere high, then press {Space} again to sail. Look down to dive, up to climb.',
    'controls.drink': 'Drink a flask: any lit fire fills all three',
    'controls.dodge': 'Dodge-roll (at a lunge: perfect)', 'controls.guard': 'Guard, held; raised just in time: parry', 'controls.watch': 'Keep your eyes on the great one you fight, or let go', 'controls.view': 'Look from behind the hero, or through their eyes',
    'controls.attack': 'Attack (hold: heavy) / mine', 'controls.use': 'Cast; with a block in hand, place it; open what is before you', 'controls.cast': 'Throw the last element again',
    'controls.forcePlace': 'Take a block in hand, or put it back',
    'controls.wear': 'Put on what you have just won, or take a new creature along', 'prize.wear': 'Put it on', 'prize.later': 'Later', 'prize.over': 'against your {worn}', 'prize.instead': 'in place of {worn}',
    'notice.prize.lesser': '{item}: your {worn} is better. It is in the bag',
    'belt.place': 'Place', 'belt.stow': 'Put it back',
    'controls.melee': 'Melee (hold: heavy)', 'controls.elements': 'Fire, frost, storm, void (hold: the great one)', 'controls.powers': 'Powers',
    'controls.awaken': 'Awaken, when your fire is full', 'controls.bind': 'On a monster whose bar is green: it joins you. On a strong one: your creatures leave it to you. With nobody there: your squad', 'controls.wheel': 'Cycle block',
    'controls.character': 'Character: gear and powers', 'controls.journal': 'Journal: quests, achievements', 'controls.build': 'Build',
    'controls.talk': 'Talk (Mara: the Forge) / open chest', 'controls.map': 'Map of the land', 'controls.treasure': 'Treasure map', 'controls.picture': 'Take a picture', 'controls.controls': 'Controls', 'controls.stats': 'Show stats',
    'controls.pause': 'Settings / pause',
    'controls.group.move': 'Move', 'controls.group.combat': 'Combat', 'controls.group.aspects': 'Powers', 'controls.group.panels': 'Panels', 'controls.group.friends': 'With friends',
    'controls.greet': 'Say something, or ask for a friendly battle', 'controls.point': 'Point at something', 'controls.yes': 'Yes, to a friend who asks', 'controls.no': 'No, to a friend who asks',
    'controls.short.attack': 'Attack', 'controls.short.use': 'Cast', 'controls.short.character': 'Character',
    'controls.short.journal': 'Journal', 'controls.short.all': 'All controls',
    'panel.tab.gear': 'Gear', 'panel.tab.powers': 'Powers', 'panel.tab.map': 'Map', 'panel.tab.quests': 'Quests', 'panel.tab.feats': 'Achievements', 'panel.tab.creatures': 'Creatures',
    // The keys a panel's footer and a hint name are keys KEY_MAP binds (tests/gates/taught-keys-gates.test.jsx).
    'hud.distance': '{m}m',
    'compass.n': 'N', 'compass.ne': 'NE', 'compass.e': 'E', 'compass.se': 'SE',
    'compass.s': 'S', 'compass.sw': 'SW', 'compass.w': 'W', 'compass.nw': 'NW', 'compass.behind': 'Behind you',
    'compass.villager': 'Villager',
    'deny.bindCalm': 'It minds its own business: strike it first',
    'bind.now': 'It joins you',
    'friend.joined': 'It joins you', 'friend.home': 'It lives in your village now', 'friend.legend': 'A legend is yours', 'friend.grown': '{from} has grown', 'friend.fused': 'Two are one now',
    'friend.along': 'Take it along. {name} stays at home', 'friend.along.free': 'Take it along',
    'deny.elementShut': 'This element comes at level {level}', 'deny.bindShut': 'Binding monsters comes at level {level}',
    'deny.bindStrong': 'Too strong still: strike it until its bar turns green', 'deny.bindNever': 'This one will never follow you',
    'deny.bindLeave': 'Too strong still. Your creatures leave it to you: strike it until its bar turns green',
    'deny.bindFull': 'Your squad and your village are full. Press again to let one go', 'deny.bindNone': 'Nobody to bind here: strike a monster until its bar turns green',
    'notice.safariForgets': 'Safari can delete your worlds after a week away. To keep them: Settings, Worlds',
    'notice.powersNew': 'Magic is new! Runes for you to choose: {n}. Press {key}',
    'deny.noFlask': 'Your flasks are empty. Any lit fire fills them', 'deny.notHurt': 'You are not hurt. Save it', 'deny.beastDrink': 'A beast cannot hold a flask: take your own shape first',
    'deny.beastBack': 'Press {key} again to turn back into yourself',
    'flask.filled': 'The fire fills your flasks', 'flask.low': 'You are hurt: {how} drinks a flask',
    'deny.noEmber': 'Your fire is not full yet', 'deny.noMana': 'Not enough mana', 'deny.noLife': 'Too little life left to pay with', 'deny.noTalk': 'Nobody to talk to here, and nothing to open', 'deny.planted': 'Your feet are planted. Raise your guard instead!',
    'deny.talkLater': 'Not yet! First do what the line at the top says', 'deny.talkFight': 'Not in a fight! They will talk when it is over', 'deny.fireLater': 'Not in a fight! Get clear of it, then light the Hearth',
    'deny.block': 'block', 'deny.noBlock': 'No {item} left', 'deny.noBlockForge': 'No {item} left. Mara\'s Forge makes more.',
    'deny.inTheWay': 'No room: you\'re standing there',
    'deny.offWorld': 'No room: the world ends there',
    'deny.occupied': 'No room: a block is already there',
    'deny.deleteRule': 'Remove takes back only blocks you placed, never a chest',
    'deny.alreadyFull': 'Already full: keep it for later',
    'deny.noRoom': 'No room to change shape here',
    'deny.village': 'The village is everybody\'s. Go {m} m further from the fire, and it is yours to build and dig',
    'deny.village.both': 'The village is everybody\'s. Go {m} m further from the fire, and off this straight way out, to build and dig',
    'deny.village.way': 'This way out of the village is everybody\'s. Step {m} m aside, and build and dig there',
    'deny.wentBack': 'It went back: too near somebody\'s house, or too much at once',
    'deny.atWheel': 'Let go of the wheel first', 'deny.onDeck': 'A beast needs solid ground: go ashore first',
    'deny.viewShut': 'There is only this view for now. Change it again in a moment.',
    'deny.oldStone': 'Old stone. No pick will mark it.',
    'deny.worldFloor': 'This is the bottom of the world. No pick goes deeper.',
    'deny.crustedToll': 'Hold your attack beside the crust, then let go: the Toll cracks it.',
    'deny.crustedStone': 'A living crust grips this wall. A pick won\'t do it. Something louder might.',
    'deny.towerSheds': 'Nothing set down in here would stay put.',
    'deny.riftSheds': 'Nothing set down on the Rift\u2019s rock stays there.',
    'credits.title': 'Credits',
    'credits.button': 'Credits',
    'credits.fonts_heading': 'Fonts',
    'credits.font_xiaowei': 'ZCOOL XiaoWei / 站酷小薇体',
    'credits.font_puhuiti': 'Alibaba PuHuiTi 3.0 / 阿里巴巴普惠体',
    'credits.license_free_commercial': 'Free Commercial',
    'credits.sounds_heading': 'Sound effects',
    'credits.sounds_note': "Sounds mixed from Leon Lin's earshot, public-domain recordings and voices made with Woosh by Sony AI; music made with ACE-Step and ElevenLabs.",
    'credits.built_with': 'Built with React and Three.js.',
};
/** The boot's own lines. Every line there is, the chunks' too, is i18n/i18n.ts `Line`. */
export type BootLine = keyof typeof EN;

// zh-CN's lines are fetched on the flip to the locale (loadZhStrings, below), and a chunk merges its own into both.
export const STRINGS: Readonly<Record<Locale, Record<string, string>>> = { en: EN, 'zh-CN': {} };

let zhLoad: Promise<void> | null = null;
/**
 * Fetch the zh-CN table into STRINGS['zh-CN'] once, resolving when it holds it: its ~16 KB are read only by a player
 * who picks Chinese, so they stay out of the boot. A key a chunk merged first (night/nightStrings.js mergeStrings) keeps
 * its text.
 */
export function loadZhStrings() {
  zhLoad ||= import('./zhStrings.ts').then(({ ZH_STRINGS }) => {
    const table = STRINGS['zh-CN'];
    for (const [k, v] of Object.entries(ZH_STRINGS)) if (!(k in table)) table[k] = v;
    zhLoaded = true;
  }, (err) => {
    // A failed fetch (offline, a deploy that replaced the chunk) is forgotten, so the next pick of Chinese tries again.
    zhLoad = null;
    throw err;
  });
  return zhLoad;
}
let zhLoaded = false;
/** True once loadZhStrings has filled the table: the flip can then be synchronous. */
export const zhStringsLoaded = () => zhLoaded;
