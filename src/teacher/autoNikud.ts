// In the review screen: words the teacher types without nikud, in a vocalized exam, get nikud by themselves.
import { createContext, useContext, useRef } from 'react';
import { db } from '../db';
import { isBareHebrewWord, type Lang } from '../model';
import { vocalizeNewWords } from '../nikud';

/** True in a vocalized exam: Hebrew words typed without nikud get nikud by themselves. */
export const AutoNikud = createContext(false);

/** After an edit: vocalize the words typed without nikud (with their sentence), if the exam has nikud. */
export function useAutoNikud(lang: Lang) {
  const on = useContext(AutoNikud) && lang === 'he';
  return async (text: string) => {
    if (!on || !text.split(/\s+/).some(isBareHebrewWord)) return null;
    const apiKey = (await db.getMeta<string>('apiKey')) ?? '';
    return vocalizeNewWords(text, apiKey);
  };
}


/**
 * For small fields (table cells, captions): when she leaves the field after changing it, the words
 * typed without nikud get nikud. `current` reads the field's latest text; `apply` stores the result.
 */
export function useNikudOnBlur(lang: Lang) {
  const auto = useAutoNikud(lang);
  const at = useRef<string | null>(null);
  return (current: () => string, apply: (text: string, fallback: boolean) => void) => ({
    onFocus: () => {
      at.current = current();
    },
    onBlur: async () => {
      const before = at.current;
      at.current = null;
      const text = current();
      if (before === null || before === text) return;
      try {
        const r = await auto(text);
        if (r && r.count > 0 && current() === text) apply(r.text, r.fallback);
      } catch {
        /* no internet: the words stay as typed; "vocalize again" can do it later */
      }
    },
  });
}
