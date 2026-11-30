// Teacher: the pronunciation dictionary ("written" → "how to say it"), for all exams.
import { useEffect, useState } from 'react';
import { applyLexicon, getLexicon, loadLexicon, saveLexicon, type LexEntry } from '../lexicon';
import { speech } from '../speech';
import { loadTTSSettings, providerFor, voiceFor } from '../tts';
import { SILENCE } from '../tts/silence';
import { HomeButton } from './HomeButton';
import { Modal } from '../components/Modal';

export function LexiconScreen({ onBack, onHome }: { onBack: () => void; onHome: () => void }) {
  const [list, setList] = useState<LexEntry[]>(getLexicon());
  const [written, setWritten] = useState('');
  const [spoken, setSpoken] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [remove, setRemove] = useState<number | null>(null);

  useEffect(() => {
    void loadLexicon().then(setList);
    return () => speech.stop();
  }, []);

  async function save(next: LexEntry[]) {
    setList(next);
    await saveLexicon(next);
    setNote('נִשְׁמַר. מִבְחָנִים שֶׁיֵּשׁ בָּהֶם מִלִּים שֶׁהִשְׁתַּנּוּ יְסֻמְּנוּ "חֲסֵרִים קִבְצֵי קוֹל": צָרִיךְ לְהָרִיץ שָׁם שׁוּב "הֲכָנָה לַמִּבְחָן".');
  }

  /** Plays how the word will sound: with the Azure voice if set, otherwise the iPad's voice. */
  async function play(e: LexEntry) {
    setError('');
    const lang = /[֐-׿]/.test(e.written) ? 'he' : 'en';
    const text = applyLexicon(e.written, [e]);
    const s = await loadTTSSettings();
    const p = providerFor(s);
    if (!p || !navigator.onLine) {
      speech.speak([{ id: 'lex', text, lang }], { builtInOnly: true });
      return;
    }
    const audio = new Audio(SILENCE); // the iPad plays sound only from a tap: start the player now
    void audio.play().catch(() => {});
    try {
      const blob = await p.synthesize(text, voiceFor(s, lang), lang);
      audio.src = URL.createObjectURL(blob);
      await audio.play();
    } catch {
      setError('לֹא הִצְלַחְתִּי לְהַשְׁמִיעַ בַּקּוֹל שֶׁל Azure. מַשְׁמִיעָה בַּקּוֹל שֶׁל הָאַיְפֶּד.');
      speech.speak([{ id: 'lex', text, lang }], { builtInOnly: true });
    }
  }

  const add = () => {
    if (!written.trim() || !spoken.trim()) return;
    void save([...list.filter((e) => e.written.trim() !== written.trim()), { written: written.trim(), spoken: spoken.trim() }]);
    setWritten('');
    setSpoken('');
  };

  return (
    <div className="app teacher">
      <header className="header">
        <div className="header-title">📖 מִלּוֹן הֲגִיָּה</div>
        <div className="header-tools">
          <button className="btn btn-small" onClick={onBack}>
            → חֲזָרָה
          </button>
          <HomeButton onHome={onHome} />
        </div>
      </header>
      <main className="main">
        <div className="page narrow">
          <div className="card">
            <p className="help">
              מִלִּים שֶׁהַקּוֹל אוֹמֵר לֹא נָכוֹן: כּוֹתְבִים אֵיךְ הַמִּלָּה כְּתוּבָה, וְאֵיךְ לְהַגִּיד אוֹתָהּ. חָל עַל כָּל הַמִּבְחָנִים, רַק עַל מִלָּה
              שְׁלֵמָה, גַּם עִם ו, ש, ב, ל, מ, ה, כ לְפָנֶיהָ (וְכָל, שֶׁכָּל, בְּכָל…). הַמִּבְחָן עַצְמוֹ לֹא מִשְׁתַּנֶּה, רַק הַהַקְרָאָה.
            </p>
            <div className="lex-table">
              <div className="lex-row lex-head">
                <span>כָּתוּב</span>
                <span>אֵיךְ לְהַגִּיד</span>
                <span />
              </div>
              {list.map((e, i) => (
                <div key={i} className="lex-row">
                  <input
                    className="text-input"
                    aria-label="כתוב"
                    value={e.written}
                    onChange={(ev) => setList(list.map((x, j) => (j === i ? { ...x, written: ev.target.value } : x)))}
                    onBlur={() => void save(list)}
                  />
                  <input
                    className="text-input"
                    aria-label="איך להגיד"
                    value={e.spoken}
                    onChange={(ev) => setList(list.map((x, j) => (j === i ? { ...x, spoken: ev.target.value } : x)))}
                    onBlur={() => void save(list)}
                  />
                  <span className="lex-actions">
                    <button className="btn btn-small" onClick={() => void play(e)} aria-label="השמעה">
                      ▶️
                    </button>
                    <button className="btn btn-small btn-danger-outline" onClick={() => setRemove(i)} aria-label="מחיקה">
                      🗑️
                    </button>
                  </span>
                </div>
              ))}
              <div className="lex-row lex-new">
                <input className="text-input" placeholder="כָּתוּב, לְמָשָׁל: כל" value={written} onChange={(e) => setWritten(e.target.value)} />
                <input
                  className="text-input"
                  placeholder="לְהַגִּיד, לְמָשָׁל: כול"
                  value={spoken}
                  onChange={(e) => setSpoken(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && add()}
                />
                <span className="lex-actions">
                  <button className="btn btn-small" disabled={!written.trim() || !spoken.trim()} onClick={() => void play({ written, spoken })}>
                    ▶️
                  </button>
                  <button className="btn btn-small btn-primary" disabled={!written.trim() || !spoken.trim()} onClick={add}>
                    ➕ הוֹסָפָה
                  </button>
                </span>
              </div>
            </div>
            {note && <div className="notice ok">✅ {note}</div>}
            {error && <div className="notice error">{error}</div>}
          </div>
        </div>
      </main>
      {remove !== null && (
        <Modal
          text={`לִמְחֹק מֵהַמִּלּוֹן אֶת "${list[remove]?.written}" ← "${list[remove]?.spoken}"?`}
          yes="כֵּן, לִמְחֹק"
          no="בִּטּוּל"
          danger
          onNo={() => setRemove(null)}
          onYes={() => {
            const i = remove;
            setRemove(null);
            void save(list.filter((_, j) => j !== i));
          }}
        />
      )}
    </div>
  );
}
