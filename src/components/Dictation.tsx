import { speech, useSpeaking, type Segment } from '../speech';
import { soundLog } from '../soundLog';
import { ReadButton } from './Speak';
import { paragraphs, scriptRuns } from '../model';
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
  // Each part in its own voice, by its letters: English in the English voice, Hebrew in the Hebrew one.
  const segs: Segment[] = paragraphs(answer.text)
    .flat()
    .flatMap((sentence) => scriptRuns(sentence))
    .map((run, i) => ({ id: `${segId}-${i}`, text: run.text, lang: run.lang }));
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
      {lang === 'en' && <GlobeHint />}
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
        // iOS dictation takes the audio; when she leaves the box, the app's audio starts over.
        onFocus={() => soundLog('dictation-box-focus')}
        onBlur={() => {
          soundLog('dictation-box-blur');
          speech.resetAudio();
        }}
      />
      <div className="dictation-footer">
        <button
          className="btn done-writing"
          onClick={() => {
            (document.activeElement as HTMLElement | null)?.blur?.(); // closes the keyboard
            speech.resetAudio();
          }}
        >
          ✓ סִיַּמְתִּי לִכְתֹּב
        </button>
        {hasText && <ReadButton segments={segs} label="הַקְרִיאִי לִי מָה כָּתַבְתִּי" builtInOnly />}
        {hasText && <span className="saved-mark">✓ נִשְׁמַר</span>}
      </div>
    </div>
  );
}

/** English exam: switch the keyboard to English (globe key) before dictating. */
function GlobeHint() {
  return (
    <div className="globe-hint" dir="rtl">
      <svg viewBox="0 0 220 70" width="220" height="70" aria-hidden role="img">
        <rect x="1" y="1" width="218" height="68" rx="10" fill="#eef3f8" stroke="#9fb3c8" />
        <rect x="10" y="14" width="40" height="40" rx="7" fill="#ffd23f" stroke="#c49a00" strokeWidth="2" />
        <circle cx="30" cy="34" r="11" fill="none" stroke="#1f2933" strokeWidth="2" />
        <ellipse cx="30" cy="34" rx="5" ry="11" fill="none" stroke="#1f2933" strokeWidth="1.6" />
        <line x1="19" y1="34" x2="41" y2="34" stroke="#1f2933" strokeWidth="1.6" />
        <rect x="58" y="14" width="40" height="40" rx="7" fill="#fff" stroke="#9fb3c8" />
        <rect x="70" y="22" width="16" height="20" rx="8" fill="none" stroke="#1f2933" strokeWidth="2" />
        <path d="M66 36 a12 12 0 0 0 24 0 M78 48 v4" fill="none" stroke="#1f2933" strokeWidth="2" />
        <rect x="106" y="14" width="104" height="40" rx="7" fill="#fff" stroke="#9fb3c8" />
        <text x="158" y="40" fontSize="15" textAnchor="middle" fill="#5b6672">space</text>
      </svg>
      <span>
        <b>לִפְנֵי הַהַכְתָּבָה בְּאַנְגְּלִית:</b> לְחָצִי עַל כַּפְתּוֹר הַגְּלוֹבּוּס 🌐 בַּמִּקְלֶדֶת עַד שֶׁכָּתוּב English, וְאָז עַל
        הַמִּיקְרוֹפוֹן.
      </span>
    </div>
  );
}
