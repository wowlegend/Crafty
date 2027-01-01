// useStory.ts: the player's own storybook, made ready to be read (press.ts) from the journey in the store and the moments that were kept (book/moments.ts).
import { useEffect, useState } from 'react';
import { journeyOf } from '../../book/journey.ts';
import { momentsOf } from '../../book/moments.ts';
import { tale } from '../../book/tale.ts';
import { BOOK_WORDS } from '../../book/words.ts';
import { CREATURE_STRINGS } from '../../i18n/creatureStrings.ts';
import { t } from '../../i18n/i18n.ts';
import { WORDS as BELL } from '../../missions/bell/words.ts';
import { WORDS as GIANT } from '../../missions/giant/words.ts';
import { WORDS as MAPS } from '../../missions/maps/words.ts';
import { WORDS as MIRROR } from '../../missions/mirror/words.ts';
import { WORDS as PUP } from '../../missions/pup/words.ts';
import { WORDS as TOWER } from '../../missions/tower/words.ts';
import { LORD_STRINGS } from '../../night/lords/words.ts';
import { mergeStrings } from '../../night/nightStrings.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { Press } from './press.ts';

// The title opens a book before the game has fetched what its chapters are called by.
for (const words of [BOOK_WORDS, CREATURE_STRINGS, LORD_STRINGS, BELL, GIANT, MAPS, MIRROR, PUP, TOWER]) mergeStrings(words);

/** null while it is being made ready. */
export function useStory(): Press | null {
  const locale = useGameStore((s) => s.locale), [press, setPress] = useState<Press | null>(null);
  useEffect(() => {
    let made: Press | null = null, gone = false;
    const s = useGameStore.getState();
    void momentsOf(s._sessionWorldId).then((kept) => { if (!gone) setPress(made = new Press(tale(journeyOf(s), kept, t), kept, locale === 'zh-CN')); });
    return () => { gone = true; made?.shut(); };
  }, [locale]);
  return press;
}
