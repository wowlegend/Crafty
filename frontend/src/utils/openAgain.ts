// openAgain.ts: a page that lost one of the world's own scripts on the way opens itself again, while the title is all there is.
import { askAgain } from './askAgain.ts';

const KEY = 'crafty_opened_again', TIMES = 2;

/**
 * `load`; if it fails, the page is opened anew once the line answers, and what did arrive comes from the browser's own store.
 * A script that another script names cannot be asked for by a new name (vite.config.js __again), and Chrome and Firefox keep its
 * loss for as long as the page is open. After TIMES, or where nothing can be noted for the next page, the failure is the caller's.
 */
export async function orOpenAgain<T>(load: Promise<T>, page: { session: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null; reload: () => void; answers: () => Promise<unknown> }): Promise<T> {
  const { session, reload, answers } = page;
  try {
    const whole = await load;
    try { session?.removeItem(KEY); } catch { /* storage refused: nothing was noted */ }
    return whole;
  } catch (error) {
    try {
      const times = Number(session?.getItem(KEY) ?? 0);
      if (!session || times >= TIMES) throw error;
      session.setItem(KEY, String(times + 1));
      await askAgain(answers);
    } catch { throw error; }
    reload();
    return new Promise<never>(() => {}); // the page is on its way out
  }
}

/** The page's own address answers. */
export const lineAnswers = async () => { if (!(await fetch('/', { cache: 'no-store' })).ok) throw new Error('no answer'); };
