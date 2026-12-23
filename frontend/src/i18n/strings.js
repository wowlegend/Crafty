// Flat dotted-key string tables. en is the source/fallback; zh-CN (i18n/zhStrings.js, loaded by loadZhStrings) must
// cover every en key (enforced by tests/i18n/i18n.test.js). Keep keys stable — user-facing copy goes through t(key),
// never hardcoded.
import { MOB_TYPES } from '../game/mobTypes.ts';

// A creature's English name is the word on its nametag, MOB_TYPES[type].displayName, so renaming it in the registry
// renames it in every English quest (game/questText.js). Its plural adds "s" except where English does not. The zh-CN
// nouns below are written by hand and the nametag stays English in every locale, so they can differ from it.
const IRREGULAR_PLURAL = Object.freeze({ Ox: 'Oxen' });
const ENGLISH_MOB_NOUNS = Object.fromEntries(Object.entries(MOB_TYPES).flatMap(([type, { displayName }]) => [
  [`mob.${type}.one`, displayName],
  [`mob.${type}.other`, IRREGULAR_PLURAL[displayName] || `${displayName}s`],
]));

/** The locales the string tables hold: the tests enumerate them, and night/nightStrings.js merges into each. */
export const LOCALES = ['en', 'zh-CN'];

export const STRINGS = {
  en: {
    ...ENGLISH_MOB_NOUNS,
    'ui.inventory': 'Inventory',
    'ui.equip': 'Equip',
    'ui.unequip': 'Unequip',
    'ui.talk': 'Talk',
    'ui.build': 'Build',
    'ui.settings': 'Settings',
    'ui.close': 'Close',
    // The pointer-lock recovery surface. The browser refuses to re-lock the mouse right after the
    // player presses ESC, so the game cannot silently take control back — it has to ASK.
    'ui.paused': 'Paused',
    'ui.resume': 'Resume',
    'ui.resume_hint': 'Your browser released the mouse. Click to take control again.',
    // A lost WebGL context (ui/ContextLossPanel.jsx): one tap saves and reloads into the same world.
    'ui.contextLost': 'Graphics were reset by the system — tap to resume',
    'notice.panelLoadFailed': 'That panel could not load. Check your connection, or reload if the game just updated.',
    // The dragon's own chunk (render/dragonLoader.js): retried, then the fight is suspended with its HP kept.
    'notice.dragonLoadFailed': 'The dragon could not be loaded. Trying again...',
    'notice.dragonLoadGaveUp': 'The dragon could not be loaded. Reload the page, especially if Crafty was just updated, or leave the lair and come back to try again. Its health is kept.',
    'notice.dusk': 'Dusk approaches. Night falls soon: ready your defenses!',
    // {how} is notice.keyHint on a keyboard and nothing on touch (game/ember.js duskNotice).
    'notice.dusk.roar': 'Dusk approaches. Night falls soon: ready your defenses! A full ember bar wakes the beast{how}.',
    'notice.keyHint': ' ({key})',
    // The siege notice by night tier (game/dayNight.js siegeWarning), the dawn notice (world/dawnSurvival.js), the
    // dragon's calls (world/bossSystem.js) and an Aspect's first unlock (game/aspectHints.js): every one is a toast in the
    // notification stack (ui/notifications.js). {boss} and {item} are themselves keys, translated when shown.
    'notice.siege.first': 'Night {n} — the first siege begins. Hold until dawn!',
    'notice.siege.harder': 'Night {n} — the horde presses harder. Hold until dawn!',
    'notice.siege.intensifies': 'Night {n} — the siege intensifies. Hold until dawn!',
    'notice.siege.ferocious': 'Night {n} — a ferocious siege descends. Hold until dawn!',
    'notice.siege.relentless': 'Night {n} — a relentless siege howls. Hold until dawn!',
    // The first session's three tips (game/onboardingTips.ts), said again from How to Play.
    'notice.tip.loop': 'Build by day, survive the night siege — defeat foes to unlock powerful Aspect abilities.',
    'notice.tip.goal': "Your goal: journey to the frontier shrines, then shatter the Blight Heart at the world's edge — follow the compass.",
    'notice.tip.dodge': 'Dodge (Shift) just as a foe lunges: a PERFECT dodge staggers it, and your next hits land harder.',
    'notice.dawn': 'Dawn breaks! You survived the night!',
    'notice.dawnReward': 'Dawn! +{xp} XP, +{coins} coins, {item}!',
    // The quest, loot and weather news. A list var (rewards, items) is joined with notice.listSep; an item keeps the name
    // it was authored with in every language, as the inventory shows it.
    'notice.listSep': ', ',
    'notice.achievementUnlocked': 'Achievement Unlocked: {title}!',
    'notice.questComplete': 'Quest Complete: {title}!',
    'notice.questReward': 'Quest reward: {parts}!',
    'notice.questRewardFor': 'Quest reward ({titles}): {parts}!',
    'notice.xp': '+{n} XP',
    'notice.coins': '+{n} coins',
    'notice.itemCount': '+{n} {item}',
    'notice.mobDropped': 'Mob dropped: {items}',
    'notice.chestDropped': 'Chest dropped: {items}',
    'notice.looted': 'Looted: {items}',
    'notice.lootedMany': 'Looted: {n} items',
    'notice.weather.snow': 'Cold front moving in... Snow begins to drift!',
    'notice.weather.dust': 'A dry dust storm rolls across the dunes...',
    'notice.weather.rain': 'The sky darkens... A rain storm has started!',
    'notice.weather.clear': 'The storm passes. Clear skies and warm rays return!',
    'notice.healed': '{who} mends your wounds — health and mana restored.',
    'notice.guideHint': '{who}: the frontier shrine lies ahead — follow the light on the horizon.',
    'loot.dawn.rare': 'Health Potion',
    'loot.dawn.epic': 'Emerald',
    'loot.dawn.legendary': 'Diamond',
    'boss.dragon': 'Shadow Dragon',
    'boss.dragonRisen': 'Shadow Dragon Risen',
    'boss.dragonRisenN': 'Shadow Dragon Risen {roman}',
    'notice.bossReturns': 'The Blight Heart stirs again -- the {boss} waits at the lair.',
    'notice.bossAwakens': 'The Blight Heart stirs -- the {boss} awakens! [Climax]',
    'notice.bossPhase2': 'The dragon is wounded and will not fly. Get behind its fire, watch its tail, and make it charge into rock!',
    'notice.bossPhase3': 'The dragon burns! Fire will rain from the sky. Keep off the red marks and bring it down!',
    'notice.bossDefeated': 'BOSS DEFEATED! You have slain the {boss}! +{xp} XP!',
    // The dragon's bar: its phase line and numbers (ui/BossHealthBar.jsx). Its attacks are read from the ground
    // (render/BossEntity.jsx decals), not from toasts.
    'boss.phase1': 'On the wing',
    'boss.phase2': 'Wounded',
    'boss.phase3': 'Inferno',
    'boss.remaining': '{pct}% REMAINING',
    'boss.weakened1': 'Weakened by 1 lit shrine',
    'boss.weakenedN': 'Weakened by {n} lit shrines',
    'notice.aspect.roar': 'WILDHEART unlocked — press {key} to roar',
    'notice.aspect.grab': 'New power! Look at a monster and press {key} to lift it. Attack throws it, cast slams it down.',
    'notice.aspect.snare': 'New power! Weaken a monster, then hold {key} on it and it fights for you.',
    'notice.aspect.imbue': 'New power! Press {key}, then cast: fire calls a meteor, ice a freeze, lightning a storm, arcane a black hole.',
    'ui.level': 'Level {n}',
    'ui.locale': '中文',
    'ui.backpack': 'Backpack',
    'ui.items': 'Items',
    'ui.level_short': 'LV',
    'stat.atk': 'ATK',
    'stat.def': 'DEF',
    'stat.spd': 'SPD',
    'stat.crit': 'CRIT',
    // Character-sheet attribute labels (GamePanels). The short ATK/DEF/SPD/CRIT above are the HUD
    // readouts; these are the full names the character panel spells out.
    'stat.strength': 'Strength',
    'stat.agility': 'Agility',
    'stat.intellect': 'Intellect',
    'stat.armor': 'Armor',
    'panel.gearSlots': 'Gear Slots',
    'panel.combatStats': 'Combat Stats',
    'panel.gearHint': 'Hover any item or equipment slot to inspect gear stats',
    // Combat-stat rows. These are the SPELLED-OUT readouts in the character sheet; the four-letter
    // stat.atk/def/spd/crit above are the HUD's abbreviations of the same underlying numbers.
    'stat.physicalHit': 'Physical Hit',
    'stat.critStrike': 'Crit Strike',
    'stat.mitigation': 'Mitigation',
    'stat.spellPower': 'Spell Power',
    'stat.moveVelocity': 'Move Velocity',
    // Magic / building / settings panels (GamePanels).
    'panel.magicSpells': 'Magic Spells',
    'panel.buildingTools': 'Building Tools',
    'panel.buildSize': 'Build Size',
    'a11y.buildSize': 'Build size',
    'a11y.titleMenu': 'Main menu',
    'panel.selectedBlock': 'Selected Block',
    'panel.lookSensitivity': 'Look Sensitivity',
    'a11y.lookSensitivity': 'Look sensitivity',
    'panel.feedbackIntensity': 'Feedback Intensity',
    'a11y.feedbackIntensity': 'Feedback intensity (screenshake and hitstop)',
    'panel.reducedMotion': 'Reduced Motion',
    'panel.frameRate': 'Frame Rate',
    'panel.frameRateCapped': '60 FPS',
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
    'diag.contextLosses': 'GL context losses',
    'panel.soundEffects': 'Sound Effects',
    'a11y.soundEffects': 'Sound effects volume',
    'ui.music': 'Music',
    'a11y.musicVolume': 'Music volume',
    'panel.muteAll': 'Mute All',
    // Toggle states. Below the adoption detector's 6-character floor, so nothing flagged them — but a
    // settings panel whose labels translate and whose switches still read ON/OFF is exactly the
    // half-English result the ratchet exists to prevent.
    'ui.on': 'ON',
    'ui.off': 'OFF',
    // Death / victory overlays (GameSystems) and the quest log.
    'ui.respawn': 'Respawn',
    'ui.keepExploring': 'Keep exploring',
    'overlay.deathLine': 'The frontier claims another wanderer.',
    'overlay.victoryLine': 'The Blight Heart is shattered. The frontier is yours.',
    'panel.questLog': 'Quest Log',
    'panel.controls': 'Controls',
    'quest.none': 'No active quests. Speak to the warden at the gate.',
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
    'merchant.sellRow': '{item} (have {have}): {price} coins each',
    'merchant.sellOne': 'Sell 1',
    'merchant.sold': 'Sold 1 {item} for {price} coins',
    'merchant.nothingToSell': 'Bring hide, string, bones or gems from the night and the merchant will buy them.',
    'forge.reforge': 'Reforge {blade} into {give}',
    'forge.forgeNew': 'Forge a {give}',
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
    'relic.roar': 'Your roar lasts {n} s longer.',
    'relic.grab': 'A grab holds {n} more blocks to hurl.',
    'relic.grab.one': 'A grab holds one more block to hurl.',
    'relic.snare': 'Your snare\'s aim is {n} times as wide.',
    'relic.snare.two': 'Your snare\'s aim is twice as wide.',
    'relic.imbue': 'An imbued zone leaps to {n} more hostiles.',
    'relic.imbue.one': 'An imbued zone leaps to one more hostile.',
    'inspect.block': 'A block to build with.',
    'inspect.blockForge': 'A block to build with, and a price Mara\'s Forge takes.',
    'inspect.lantern': 'A light: place it, and nothing wild spawns within {m} m of it at night.',
    'inspect.chest': 'A storage chest: place it and keep items in it.',
    'inspect.consumable': 'Consumable: use it from your inventory.',
    'inspect.potion': 'Consumable: restores health or mana.',
    'inspect.noUse': 'Nothing in the game uses it yet.',
    'ui.receive': 'Receive',
    // The title screen's tagline and control hints (MenuSystem). Key names stay Latin; only the verb translates.
    'menu.tagline': 'Keep the fire. Hold the night.',
    // The title's world choice (MenuSystem): Start on a first visit; Continue, its world, and New World once one is saved.
    'menu.start': 'Start adventure',
    'menu.continue': 'Continue',
    'menu.friends': 'Play with friends',
    'menu.newWorld': 'New world',
    'menu.worlds': 'Worlds',
    'menu.level': 'Level {n}',
    'menu.lastPlayed': 'played {when}',
    'menu.heldUnreadable': '{name} could not be opened: its save did not load. It is kept under Worlds.',
    'menu.heldStopped': '{name} did not finish starting last time, so it was not opened again.',
    'menu.openAnyway': 'Open it anyway',
    'save.otherTab': 'This world was saved in another tab, so this tab no longer saves it. Reload to play on from that save.',
    'save.switchRefused': 'This browser blocked the switch to another world, so nothing changed.',
    'save.failed': 'The game could not save: this browser\'s storage is full or blocked. Deleting an old world in the World Manager makes room.',
    // Chest prompt (QuestSystem), world-gen splash (App), objective banner (HUD).
    'chest.treasure': 'Treasure Chest!',
    'chest.pressG': 'Press G to open',
    'world.generating': 'Waking the world',
    'hud.objectiveShrine': 'Reach the frontier shrine',
    'hud.objectiveBlightHeart': 'Shatter the Blight Heart',
    // ErrorBoundary fallback (index.jsx — a CLASS component, so it uses the non-hook t()).
    'error.title': 'Something went wrong',
    'error.body': 'The game hit an unexpected error. Reload to get back to the frontier.',
    'ui.reload': 'Reload',
    // Icon-only controls: the aria-label IS the only name a screen reader gets.
    'a11y.tapToPlay': 'Tap to play',
    'a11y.action': 'Action',
    'a11y.cast': 'Cast',
    'a11y.jump': 'Jump',
    'a11y.dodge': 'Dodge-roll',
    'combat.perfectDodge': 'PERFECT!',
    'combat.counter': 'COUNTER!',
    'combat.wallHit': 'WALL HIT!',
    'a11y.panels': 'Panels',
    'a11y.aspects': 'Aspect powers',
    // A locked ring sector (Phase 0c): it opens the Talents panel, so its name says why it will not fire.
    'a11y.aspectLocked': '{aspect} (locked, opens Talents)',
    'a11y.selectSpell': 'Select spell',
    'a11y.pause': 'Pause',
    // Chest / storage transfer panel.
    'chest.backpackTitle': 'Player Backpack Inventory',
    'chest.backpackEmpty': 'Your backpack is completely empty.',
    'chest.toChest': 'Click on items to transfer them to the chest.',
    'chest.vaultTitle': 'Storage Vault Inventory',
    'chest.vaultEmpty': 'This chest container is currently empty.',
    'chest.toBackpack': 'Click on items to retrieve them to your backpack.',
    // Talent / progression panel.
    'a11y.progression': 'Progression',
    'talent.intro': 'Four powers, four keys, one ember bar. Day kills and building fill it, and each Aspect spends it on a signature verb — the HOW IT PLAYS card in each column shows the loop. Each level brings one talent point, and each talent changes how a verb plays.',
    // The one Aspect meter (game/ember.js): its HUD bar, and the notice for a verb it cannot pay for.
    'hud.ember': 'Ember',
    'hud.level': 'Lv {level}',
    // The level-up banner at the screen's centre (SimpleExperienceSystem.jsx): a celebration, not a notice in the stack.
    'hud.levelUp': 'LEVEL UP',
    'hud.levelReached': 'Level {level}',
    'hud.questsDone': 'All quests completed!',
    'hud.quests': 'Quests',
    'controls.move': 'Move', 'controls.jump': 'Jump', 'controls.glide': 'In the air: open or fold the Ember Kite',
    'controls.hook': 'Throw the Ember Hook (hold, then let go to swing)', 'a11y.hook': 'Throw the hook',
    'notice.power.hook': 'The Ember Hook is yours! Look at a cliff or a tower and press Q to zip to it. Hold Q and let go halfway to swing. Hanging there, Space leaps and S drops.',
    'kite.word.climb': 'Something glows at the top. Walk into the ladder to climb.',
    'kite.word.leap': 'The Ember Kite is yours! Run off the end of the board.',
    'kite.word.fly': 'Turn by looking. Look down to dive. Press Space to fold the kite.',
    'kite.word.again': 'To fly again, jump from somewhere high and press Space in the air.',
    'notice.power.glider': 'The Ember Kite is yours! Jump from somewhere high, then press Space again to sail. Look down to dive, up to climb.',
    'controls.dodge': 'Dodge-roll (at a lunge: perfect)',
    'controls.attack': 'Attack (hold: heavy) / mine', 'controls.use': 'Cast / place / interact', 'controls.cast': 'Cast spell',
    'controls.forcePlace': 'Hold with RMB: place at a chest or a mob',
    'controls.melee': 'Melee (hold: heavy)', 'controls.spell': 'Select spell', 'controls.wheel': 'Cycle block',
    'controls.roar': 'WILDHEART: roar', 'controls.grab': 'VOIDHAND: grab and hurl', 'controls.snare': 'SOULBIND: snare and fuse',
    'controls.imbue': 'ELEMANCER: imbue a cast',
    'controls.character': 'Character: gear, spells, talents', 'controls.journal': 'Journal: quests, achievements', 'controls.build': 'Build',
    'controls.talk': 'Talk (Mara: the Forge) / open chest', 'controls.controls': 'Controls', 'controls.stats': 'Show stats',
    'controls.pause': 'Settings / pause',
    'controls.group.move': 'Move', 'controls.group.combat': 'Combat', 'controls.group.aspects': 'Aspects', 'controls.group.panels': 'Panels',
    'controls.hint': 'Controls',
    'controls.short.attack': 'Attack', 'controls.short.use': 'Cast', 'controls.short.character': 'Character',
    'controls.short.journal': 'Journal', 'controls.short.all': 'All controls',
    'panel.tab.gear': 'Gear', 'panel.tab.spells': 'Spells', 'panel.tab.talents': 'Talents', 'panel.tab.quests': 'Quests', 'panel.tab.feats': 'Achievements', 'panel.tab.creatures': 'Creatures',
    'ui.character': 'Character', 'ui.journal': 'Journal',
    // The keys a panel's footer and a hint name are keys KEY_MAP binds (tests/gates/taught-keys-gates.test.jsx).
    'panel.footer.gear': 'Press Tab or Esc to close • Click gear to equip • Hover to inspect • Click equipped gear to unequip',
    'panel.footer.spells': 'Press Tab or Esc to close • Right-click casts the selected spell',
    'panel.footer.build': 'Press B or Esc to close • Right-click to build • Left-click to remove',
    'panel.footer.settings': 'Press Esc to return to the game',
    'panel.footer.journal': 'Press J or Esc to close',
    'deny.aspectLocked': '{aspect} not yet unlocked — open Talents in Character (Tab)',
    'deny.aspectLockedBare': 'Not yet unlocked — open Talents in Character (Tab)',
    'notice.talentsRespec.one': 'Talents now change your Aspects: {n} talent point to spend in Character (Tab)',
    'notice.talentsRespec.other': 'Talents now change your Aspects: {n} talent points to spend in Character (Tab)',
    'villager.greet.attack': 'Greetings traveler! Left-click attacks, right-click casts your active magic!',
    'villager.greet.talents': 'A storm is brewing. Every level earns a talent point: spend it in Character (Tab)!',
    'villager.greet.chests': 'Unopened chests hold rich loot. Stand close and press G to unlock!',
    'villager.greet.ocean': 'The deep ocean hides many secrets... Sand beaches are safe!',
    'villager.greet.dragon': 'I heard rumors of a Shadow Dragon... Train and prepare!',
    'villager.greet.dodge': 'Keep practicing your dodge-rolls. Snapping up voxel blocks is easy now!',
    'hud.dusk': 'DUSK',
    'hud.night': 'NIGHT',
    'hud.distance': '{m}m',
    'hud.imbue': 'IMBUE',
    'compass.n': 'N', 'compass.ne': 'NE', 'compass.e': 'E', 'compass.se': 'SE',
    'compass.s': 'S', 'compass.sw': 'SW', 'compass.w': 'W', 'compass.nw': 'NW',
    'compass.home': 'HOME {m}m',
    'compass.boss': 'BOSS {m}m',
    'compass.shrine': 'SHRINE {m}m',
    'compass.blight': 'BLIGHT HEART {m}m',
    'compass.npc': '{name} {m}m',
    'compass.villager': 'Villager',
    'compass.chest': 'Chest {m}m',
    'compass.siege': 'SIEGE',
    'compass.hearth': 'HEARTH {m}m',
    'deny.noEmber': 'Not enough ember',
    'deny.inTheWay': 'No room: you\'re standing there',
    'deny.offWorld': 'No room: the world ends there',
    'deny.occupied': 'No room: a block is already there',
    'deny.deleteRule': 'The Delete Tool takes back only blocks you placed, never a chest',
    'deny.alreadyFull': 'Already full: keep it for later',
    'deny.noRoom': 'No room to change shape here',
    'deny.oldStone': 'Old stone. No pick will mark it.',
    'deny.crustedToll': 'Hold your attack beside the crust, then let go: the Toll cracks it.',
    'deny.crustedStone': 'A living crust grips this wall. A pick won\'t do it. Something louder might.',
    'deny.towerSheds': 'Nothing set down in here would stay put.',
    'talent.points': 'Talent Points',
    'talent.respec': 'Respec',
    'talent.respecHint': 'Refund every talent point you have spent and start the build again.',
    'talent.respecConfirm': 'Confirm respec',
    'talent.excludedBy': 'Closed off by',
    'talent.playerLevel': 'Player Level',
    'talent.howItPlays': 'How it plays',
    'talent.maxRank': 'Max Rank',
    'talent.requiresParent': 'Requires Parent Node',
    'ui.upgrade': 'Upgrade',
    // World manager.
    'world.manager': 'World Manager',
    'world.loading': 'Loading worlds...',
    'world.createNew': 'Create New World',
    'world.name': 'World Name',
    'world.namePlaceholder': 'Enter world name...',
    'world.makePublic': 'Make world public',
    'spell.fire': 'Flame Bolt',
    'spell.ice': 'Frost',
    'spell.lightning': 'Lightning',
    'spell.arcane': 'Arcane Surge',
    'credits.title': 'Credits',
    'credits.button': 'Credits',
    'credits.done': 'Done',
    'credits.fonts_heading': 'Fonts',
    'credits.font_xiaowei': 'ZCOOL XiaoWei / 站酷小薇体',
    'credits.font_puhuiti': 'Alibaba PuHuiTi 3.0 / 阿里巴巴普惠体',
    'credits.license_free_commercial': 'Free Commercial',
    'credits.sounds_heading': 'Sound effects',
    'credits.sounds_note': 'Mixed from earshot by Leon Lin, made from public-domain recordings. Some monster voices by soundgen. Powered by Klang.',
    'credits.built_with': 'Built with React and Three.js.',
  },
  // zh-CN's lines are fetched on the flip to the locale (loadZhStrings, below), and a chunk merges its own into both.
  'zh-CN': {},
};

let zhLoad = null;
/**
 * Fetch the zh-CN table into STRINGS['zh-CN'] once, resolving when it holds it: its ~16 KB are read only by a player
 * who picks Chinese, so they stay out of the boot. A key a chunk merged first (night/nightStrings.js mergeStrings) keeps
 * its text.
 */
export function loadZhStrings() {
  zhLoad ||= import('./zhStrings.js').then(({ ZH_STRINGS }) => {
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
