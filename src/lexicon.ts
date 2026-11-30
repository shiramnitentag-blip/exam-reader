// Pronunciation dictionary: "written" → "how to say it", for every exam, before the voice reads.
// A word is replaced only as a whole word, also after Hebrew prefixes (וכל, שכל, בכל, לכל, מכל).
import { db } from './db';
import { stripNikud } from './model';

export type LexEntry = { written: string; spoken: string };
export const DEFAULT_LEXICON: LexEntry[] = [{ written: 'כל', spoken: 'כול' }];

let entries: LexEntry[] = DEFAULT_LEXICON;
const listeners = new Set<() => void>();
export const onLexiconChange = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

export async function loadLexicon(): Promise<LexEntry[]> {
  try {
    entries = (await db.getMeta<LexEntry[]>('lexicon')) ?? DEFAULT_LEXICON;
  } catch {
    entries = DEFAULT_LEXICON;
  }
  return entries;
}

export async function saveLexicon(list: LexEntry[]) {
  const clean = list.map((e) => ({ written: e.written.trim(), spoken: e.spoken.trim() })).filter((e) => e.written && e.spoken);
  await db.setMeta('lexicon', clean);
  entries = clean;
  listeners.forEach((l) => l());
}

export const getLexicon = () => entries;

const HEB = /[֐-׿]/;
const LETTER = /[א-ת]/;
const PREFIX = /^[והשבלמכ]{1,3}$/;
const SIN_DOT = 'ׂ';

/** Replaces whole words (with Hebrew prefixes) by how they should be said. */
export function applyLexicon(text: string, list: LexEntry[] = entries): string {
  if (!list.length) return text;
  let out = text;
  const he = list.filter((e) => HEB.test(e.written));
  const en = list.filter((e) => !HEB.test(e.written));
  if (he.length) {
    const map = new Map(he.map((e) => [stripNikud(e.written), e.spoken]));
    out = out.replace(/[ְ-ׇא-ת]+/g, (run) => {
      const base = stripNikud(run);
      const whole = map.get(base);
      if (whole !== undefined) return whole;
      for (const [w, spoken] of map) {
        if (base.length <= w.length || !base.endsWith(w)) continue;
        const prefix = base.slice(0, base.length - w.length);
        if (!PREFIX.test(prefix)) continue;
        // keep the prefix with its own marks; cut where the word itself starts
        let letters = 0;
        let cut = 0;
        for (let i = 0; i < run.length; i++) {
          if (LETTER.test(run[i])) {
            if (letters === prefix.length) {
              cut = i;
              break;
            }
            letters++;
          }
        }
        const head = run.slice(0, cut);
        if (prefix.includes('ש') && head.includes(SIN_DOT)) continue; // שֵׂכֶל is a word, not ש + כל
        return head + spoken;
      }
      return run;
    });
  }
  for (const e of en) {
    const esc = e.written.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![A-Za-z])${esc}(?![A-Za-z])`, 'gi'), e.spoken);
  }
  return out;
}
