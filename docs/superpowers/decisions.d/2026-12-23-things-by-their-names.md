# Things are saved by a key and shown by a name

2026-12-23. The bag and the chest printed the keys the save uses (`birch_wood`, `iron`), so what Mara's Forge asks for could
not be matched, and a Chinese player read every item, quest and feat in English.

- **The keys stay.** Loot, the bag, the save and a friend's game all know an item by its English display name and a block by its
  id. Renaming those would need a migration of every save for nothing a player sees.
- **What is shown is a name:** `itemName(t, key)` in `src/i18n/names.js`, used wherever a thing is named on screen. In English
  it is the one the data defines. In Chinese it is in `src/i18n/zhNames.js`, with the quests' and the feats' words, keyed by
  the same key or id. It is part of the zh-CN chunk, so an English player does not download it.
- **A toast** passes keys in `item` or `items` and they are named when it is shown (`ui/notifications.js`).
- `tests/i18n/panels-in-chinese.test.jsx` opens every panel in Chinese with one of everything, so a new item, quest or feat
  without a Chinese name fails there.
- The four Aspects (WILDHEART, VOIDHAND, SOULBIND, ELEMANCER) keep their own names in every language.
