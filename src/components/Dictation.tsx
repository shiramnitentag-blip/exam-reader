import { useSpeaking, type Segment } from '../speech';
import { ReadButton } from './Speak';
import { paragraphs } from '../model';
import type { Answer } from '../db';

/** "Write with your voice": a big text box she fills using the iPad keyboard's microphone. */
export function Dictation({
  answer,
  update,
  lang = 'he',
}: {
  answer: Answer;
  update: (fn: (a: Answer) => Answer) => void;
  lang?: 'he' | 'en';
}) {
  const segId = `typed-${answer.itemId}`;
  const reading = useSpeaking()?.startsWith(segId) ?? false;
  // Her own new text: read sentence by sentence (so "go on" continues from the sentence that stopped).
  const segs: Segment[] = paragraphs(answer.text).flat().map((text, i) => ({ id: `${segId}-${i}`, text, lang }));
  const hasText = answer.text.trim().length > 0;

  return (
    <div className="dictation">
      <div className="dictation-help">
        <span className="help-icon" aria-hidden>
          🎤
        </span>
        <span>
          לְחָצִי עַל הַתֵּבָה. בַּמִּקְלֶדֶת, לְחָצִי עַל <b>הַמִּיקְרוֹפוֹן</b> (לְיַד מַקַּשׁ הָרֶוַח) וְדַבְּרִי.
        </span>
      </div>
      <textarea
        className={`dictation-box ${reading ? 'reading' : ''}`}
        dir={lang === 'en' ? 'ltr' : 'rtl'}
        lang={lang}
        value={answer.text}
        placeholder="כָּאן תּוֹפִיעַ הַתְּשׁוּבָה שֶׁלָּךְ…"
        onChange={(e) => {
          const text = e.target.value;
          update((a) => ({ ...a, text }));
        }}
      />
      <div className="dictation-footer">
        {hasText && <ReadButton segments={segs} label="הַקְרִיאִי לִי מָה כָּתַבְתִּי" builtInOnly />}
        {hasText && <span className="saved-mark">✓ נִשְׁמַר</span>}
      </div>
    </div>
  );
}
