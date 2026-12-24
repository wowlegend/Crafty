import { useEffect, useRef, useState } from 'react';

/**
 * How long what a press put in a button's place rests. The two clicks of a double press fall inside the system's double-click
 * time, 500 ms by default on Windows (SetDoubleClickTime), and a rest no longer than that leaves deliberate presses unhurried.
 */
const REST_MS = 500;

/** The rows that rest, and what sends one to rest: a press that leaves another thing under the same button, whose second half would
 *  take that too. */
export function useRest(): [resting: ReadonlySet<string>, rest: (row: string) => void] {
  const [resting, setResting] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => { const all = timers.current; return () => { for (const id of all.values()) clearTimeout(id); }; }, []);
  const rest = (row: string) => {
    clearTimeout(timers.current.get(row));
    setResting((s) => new Set(s).add(row));
    timers.current.set(row, setTimeout(() => {
      timers.current.delete(row);
      setResting((s) => { const next = new Set(s); next.delete(row); return next; });
    }, REST_MS));
  };
  return [resting, rest];
}
