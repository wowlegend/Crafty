## 2026-12-18 (W3-A, items) — [LOOP] dragon tiers, verbs on the world clock, Forge armour, loot buy-back

D+1. **A returning dragon's fireball and lava scale with its tier** (`game/bossTier.js` tierDamage,
     `render/BossEntity.jsx`).
     Why: the phases' bites and roar already scaled by 20 % a return while the fireball's 18 and the lava's 6 a tick
     stayed flat, so the far moves were the safe answer to a harder dragon; the spec named phase damage only. Gate:
     bossTier.test.js tierDamage, mutation-proven. Closes AUDIT:ultra-1101:5-render-5. Reflection: the tier rule lived
     inline in bossTierStats, so a new damage number had no rule to call; the process fix is the one function every
     dragon hit's number passes through.

D+2. **The dragon's kill pays the player whoever lands the last blow.** An ally's or an element zone's killing blow pays
     the XP, the loot, the defeat, the next tier and the win, as the player's own does. Why: the squad and the zones are
     the player's doing, and the dragon is the run's climax; a win withheld because a summoned ally struck last would
     read as a bug. Mobs an ally kills keep paying no XP: the squad's farming is not the climax. Gate:
     dragonDamagePath.test.js "an ally's killing blow wins the fight for the player", mutation-proven (the XP step cut
     goes red). Closes REVIEW:w3b:boss-kill-by-ally-reward. Reflection: the row asked only for a recorded answer, and
     sat seven weeks as a design question; the process fix is to answer a decision row with a gate on the behaviour
     already in place, the same day it is read.

D+3. **A new player starts with level 1's derived health and mana, full.** The store's placeholder held 100 and 100
     while level 1 derives 150 and 120. A New World from the title and every load derive the caps and fill the bars,
     but the first visit's start does not: the played night's trace on 0c4e8763 shows health 100 under a cap of 150
     until the first level-up, so a new player began a third short. The store now derives its first caps and fills
     both bars (eadfa5eb's message says play never ran at 100; the trace corrects it). Gates:
     tests/store/freshStoreCaps.test.js red first; refresh-keeps-vitals-gates asserts level 1's derived caps on a New
     World in place of a setup check that the placeholder differed; both mutation-proven. Closes
     REVIEW:w2f:fresh-store-health-cap. Expect J1's lowest health to rise by up to a third on the next played night.
     Reflection: I judged the row from a gate on one entry and missed another; the process fix is to read the played
     trace's first line, the real first minute, before calling a vital's start harmless.

D+4. **The Aspect verbs run on the world clock** (`Components.jsx` verbNow). The beast form's length, the roar, grab,
     snare and fuse cooldowns and the grab's hold read worldNow, which a pause and a hitstop hold, in place of the
     frame clock, which nothing stops. Why: a player who paused mid-form came back to no form, and a pause ran every
     cooldown down; the mobs the verbs act on were already held. A hitstop or the killing blow's slow motion now holds
     them too, by the same rule. The dodge stays on the frame clock: it answers the hands, and a perfect dodge is
     pressed inside the freeze it makes and the dragon's tell; on the world clock the second roll never came (the
     dragon-fight e2e caught it, 3 of 3), so `buildCooldownMirror` takes the dodge's clock as `dodgeNow`. Gate:
     verbs-hold-through-pause-gates (the real Player, the form, the roar cooldown and the grab's hold through a
     pause), red first, mutation-proven; three Player harnesses now tick the world clock each frame, as
     WorldClockTicker does. Closes ACTIVE_PLAN:owed:w3-d-row/a. Reflection: the loop had two clocks and each new verb
     copied its neighbour's; the process fix is one named clock read once per frame, which the next verb copies
     instead, and a move of an input-answering timer onto it is checked against the e2e that presses inside a freeze.

D+5. **A blade kept in a chest is the player's: the Forge never sells it again** (`game/forge.js` ownsBlade). The
     weapon line reads the hand, the bags and every chest; a reforge still takes its blade from the hand or a bag, so a
     blade in a chest is fetched first, and the card says which blade is short. Why: every chest in a single-player
     world is the player's own, so a second Diamond Sword bought while one sat in a chest was a sale of nothing new.
     Revises DECISIONS 2026-10-29 items 60 and 62, which scoped ownership to the hand and the bags. Gates: forge.test.js
     (two cases), tests/store/forge.test.js, forge-panel-gates, each red first or mutation-proven. Closes
     REVIEW:w2f:forge-chest-blade-resold. Reflection: the store handed the Forge a hand-picked slice of state, so a new
     owner of items (the chest) was invisible to it; the process fix is that the slice names chests, and its three
     readers (the store, the card, the tests) are each gated.

D+6. **Night 1's waves 2 and 3 march at 2.4 times a husk's health** (`night/siegeDirector.js`
     NIGHT_ONE_MARCHER_SCALE, was 1.8). Why: at 1.8 the two played takes on 0c4e8763 held 59 and 68 s engaged, each
     later wave fought in 18 to 24 s, and waves 2 and 3 took the levelled bot no lower than 80 and 86 % of its bar
     while wave 1 took it to 48 %: the night got easier as it went. The captain stays stronger than its wave (an ember
     husk at the captain's 2.4 and night 1's 1.6). Gate: siegeDirector.test.js, mutation-proven; J1 by wave judges it
     on the next head, with D+3's fuller start. Advances REVIEW:first-night:j1-engaged. Reflection: J1 by wave (item
     747) is what showed the later waves were the easy ones; the process fix is to tune a night from its
     per-wave numbers, never the night's total.

D+7. A risen dragon's dive-bomb is gated where it flies: `tests/gates/dragon-dive-bomb-gates.test.jsx` mounts the real
BossEntity at tier 1 in the air and reads the frame the move resolves (body within 1 m of the mark, a hit on the disc,
none 6 m off). Reason: the flight onto the mark lives only in BossEntity's frame loop, and no gate ran it. It closes
REVIEW:w3b-unit8:divebomb-e2e, whose acceptance asked for an e2e; the mounted loop is the same code without a software
GPU's minutes. Reflection: a row that names its instrument ("an e2e") can be met by a cheaper one that runs the same
code. Process fix: `tests/_support/mountBoss.jsx` is the one mounted-dragon harness (e655a89e), so the next dragon
row's gate starts from one call.

D+8. A touch control that opens a panel opens it on the tap's click, not its lift: the tray rows and a locked Aspect
sector. Reason: the browser hit-tests a tap's click after the lift is handled, so a panel opened on the lift lay under
the finger when the click landed; on a 390x664 phone the Build row's click pressed Floor Builder and the next placement
laid a 3x3 floor, and a locked sector's click could press a Talents control. Closes AUDIT:replica-1101:4-ui-18.
Reflection: the backdrop fix (AUDIT:input:ipad-tray-ghost-click) treated one landing spot of the ghost click; the cause
was when the panel opened. Process fix: `tests/gates/touch-opens-on-click-gates.test.jsx` holds the order for every
control that opens a panel, and panels.spec taps Build for real at 390x664.

D+9. Every item has a source and a use (closes TRIAGE:item-economy-after-the-cut). Per item in `data/items.js`:
- Blades (sword, Stone, Iron, Diamond Sword): the Forge's weapon line; Iron and Diamond Sword also Hunter and Champion.
- Armour: a Forge line per slot (`game/forge.js` ARMOUR_LINES): Wooden Shield for wood; leather pieces for Leather and
  String; iron pieces for iron, Iron Nuggets and coins; diamond pieces for diamond, an Emerald and coins. Each slot
  sells the next piece above the best owned; buying wears it. Iron Helmet and Iron Chestplate stay quest rewards too.
- Golden Crown: chest loot; worn or cashed for XP. Crown of the Dragon King: the first dragon kill; now worn as the best
  helmet (armor 18), the one piece no Forge makes. Relics: creature drops, worn in the relic slot, tempered.
- Leather, String, Iron Nugget, Emerald: creature drops; Forge armour material, and the merchant buys them.
- Bone, Arrow, Spider Eye, Ender Pearl, Dragon Scale: drops the merchant buys (`game/merchant.js`, 1 to 40 coins).
- Health and Mana Potion: chest loot and the merchant's two sales; drunk. Diamond, Star Fragment: drops; cashed for XP.
- Damage Scroll, Shield Scroll: removed; nothing gave either and nothing read one. Tombstoned in RETIRED_INVENTORY_KEYS.
Reason: since the crafting grid left, ten pieces of armour had no source and eight drops did nothing when picked up.
Reflection: the Forge was built as the grid's replacement and its gate checked only what it sells, not what the grid had
fed. Process fix: `tests/gates/item-economy-gates.test.js` fails a registered item no path gives and a drop with no use.

D+10. **Eight skill feats unlock from the verbs the player uses; Survivor is retired** (`game/feats.js`, QuestSystem.jsx).
The frame loop reports each verb the moment it goes out (the verbUsed event: a dodge, a charged heavy, a perfect dodge,
a Voidhand grab, a Soulbind bind, a roar into a form, an imbued cast) and a broken siege; the quest stats count them,
and the feats (Light on Your Feet at 10 dodges, Heavy Hand at 10 heavies, Perfect Timing, Voidhand, Soulbound,
Wildheart, Elemancer, Held the Hearth) lead the Journal under Feats, with the counters under Milestones. Scope
re-judged from reset-plan row 24 (item 97): the counter achievements stay, since they pay for playing; only Survivor,
which paid for dying three times, goes. Gate: skill-feats-gates (the real hook and bus) and skill-feats.spec, ten
real Shift presses through the real listener. Closes REVIEW:w2d:feats. Reflection: the achievements read only what
the quest hook already counted, so the verbs added since never showed; the process fix is one event every new verb
emits, which `feats.test.js` holds against a feat per reported verb.
