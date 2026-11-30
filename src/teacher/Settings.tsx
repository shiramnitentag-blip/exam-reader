import { APP_VERSION } from '../version';
import { checkForUpdate, installUpdate, useUpdateState } from '../update';
import { HomeButton } from './HomeButton';
import { useEffect, useState } from 'react';
import { db } from '../db';
import { hebrewError, testConnection } from '../claude';
import { SecretKey } from './SecretKey';
import { clearSoundLog, getSoundLog } from '../soundLog';
import { VoiceSettings } from './VoiceSettings';

/** Student name, API keys (kept only on this device, shown hidden), voice, version. */
export function Settings({ onBack, onHome }: { onBack: () => void; onHome: () => void }) {
  const [saved, setSaved] = useState('');
  const [status, setStatus] = useState<{ kind: 'idle' | 'testing' | 'ok' | 'error'; text?: string }>({ kind: 'idle' });
  const [student, setStudent] = useState('');
  const [studentSaved, setStudentSaved] = useState(false);
  const update = useUpdateState();

  // Look for a new version each time the settings open (only here; never on the student side).
  useEffect(() => {
    void checkForUpdate();
  }, []);

  useEffect(() => {
    db.getMeta<string>('studentName').then((n) => setStudent(n ?? ''));
    db.getMeta<string>('apiKey').then((k) => setSaved(k ?? ''));
  }, []);

  async function saveKey(k: string) {
    await db.setMeta('apiKey', k);
    setSaved(k);
    setStatus({ kind: 'idle' });
    void test(k);
  }

  async function test(k = saved) {
    if (!k) {
      setStatus({ kind: 'error', text: 'קֹדֶם הַדְבִּיקִי מַפְתֵּחַ.' });
      return;
    }
    setStatus({ kind: 'testing' });
    try {
      await testConnection(k);
      setStatus({ kind: 'ok', text: 'הַחִבּוּר עוֹבֵד! אֶפְשָׁר לְהַעֲלוֹת מִבְחָנִים.' });
    } catch (e) {
      setStatus({ kind: 'error', text: hebrewError(e) });
    }
  }

  return (
    <div className="app teacher">
      <header className="header">
        <div className="header-title">⚙️ הַגְדָּרוֹת</div>
        <div className="header-tools">
          <button className="btn btn-small" onClick={onBack}>
            → חֲזָרָה
          </button>
          <HomeButton onHome={onHome} />
        </div>
      </header>
      <main className="main">
        <div className="page narrow">
          {update.kind !== 'none' && (
            <div className="notice update-notice">
              <div>
                {update.kind === 'failed' ? (
                  <b>הָעִדְכּוּן לֹא הִצְלִיחַ. בִּדְקִי שֶׁיֵּשׁ אִינְטֶרְנֶט וְנַסִּי שׁוּב.</b>
                ) : (
                  <>
                    <b>יֵשׁ גִּרְסָה חֲדָשָׁה.</b> הָעִדְכּוּן לוֹקֵחַ כַּמָּה שְׁנִיּוֹת וְצָרִיךְ אִינְטֶרְנֶט. לֹא מְעַדְכְּנִים בַּיּוֹם שֶׁל מִבְחָן.
                  </>
                )}
              </div>
              {update.kind === 'available' && (
                <button className="btn btn-primary" onClick={() => void installUpdate()}>
                  ⬇️ לְעַדְכֵּן עַכְשָׁו
                </button>
              )}
              {update.kind === 'updating' && (
                <button className="btn btn-primary" disabled>
                  ⏳ מְעַדְכֶּנֶת…
                </button>
              )}
              {update.kind === 'failed' && (
                <button className="btn" onClick={() => void checkForUpdate()}>
                  🔄 לִבְדֹּק שׁוּב
                </button>
              )}
            </div>
          )}
          <div className="card">
            <h2 className="section-title">שֵׁם הַתַּלְמִידָה</h2>
            <p className="help">הַשֵּׁם נִשְׁמָר עִם כָּל מִבְחָן שֶׁהִיא מַתְחִילָה, וּמוֹפִיעַ בַּתְּשׁוּבוֹת וּבַקְּבָצִים.</p>
            <div className="key-row">
              <input
                className="text-input"
                value={student}
                placeholder="שֵׁם פְּרָטִי וּמִשְׁפָּחָה"
                onChange={(e) => {
                  setStudent(e.target.value);
                  setStudentSaved(false);
                }}
              />
              <button
                className="btn btn-primary"
                onClick={async () => {
                  const n = student.trim();
                  if (n) await db.setMeta('studentName', n);
                  else await db.deleteMeta('studentName');
                  setStudentSaved(true);
                }}
              >
                💾 שְׁמִירָה
              </button>
            </div>
            {studentSaved && <div className="notice ok">✅ הַשֵּׁם נִשְׁמַר. הוּא יִכָּנֵס לְכָל מִבְחָן שֶׁיַּתְחִיל מֵעַכְשָׁו.</div>}
          </div>

          <div className="card">
            <h2 className="section-title">מַפְתֵּחַ Claude API</h2>
            <p className="help">
              הַמַּפְתֵּחַ נִשְׁמָר רַק בַּמַּכְשִׁיר הַזֶּה. הוּא לֹא נִשְׁלָח לְשׁוּם מָקוֹם חוּץ מִ-Claude, וְלֹא נִשְׁמָר בַּקּוֹד אוֹ
              בְּ-GitHub.
            </p>
            <SecretKey saved={saved} onSave={saveKey} placeholder="sk-ant-..." />
            {saved && (
              <div className="row-actions">
                <button className="btn btn-primary" onClick={() => void test()} disabled={status.kind === 'testing'}>
                  {status.kind === 'testing' ? '⏳ בּוֹדֶקֶת…' : '🔌 בְּדִיקַת חִבּוּר'}
                </button>
              </div>
            )}
            {status.kind === 'ok' && <div className="notice ok">✅ {status.text}</div>}
            {status.kind === 'error' && <div className="notice error">❌ {status.text}</div>}
          </div>

          <VoiceSettings />

          <SoundLogCard />
          <p className="version">
            גִּרְסָה {APP_VERSION}
          </p>
        </div>
      </main>
    </div>
  );
}

/** The sound log: to send to the developer when sound is lost on the iPad. */
function SoundLogCard() {
  const [msg, setMsg] = useState('');
  const lines = getSoundLog().split('\n').length - 2;
  return (
    <div className="card">
      <h2 className="section-title">🔊 יוֹמַן קוֹל</h2>
      <p className="help">
        הָאַפְּלִיקַצְיָה רוֹשֶׁמֶת מָה קוֹרֶה עִם הַקּוֹל ({lines} שׁוּרוֹת). אִם הַקּוֹל נֶעֱלָם, שִׁלְחִי אֶת הַיּוֹמָן לְמִי שֶׁמְּתַקֶּנֶת אֶת
        הָאַפְּלִיקַצְיָה. אֵין בּוֹ תְּשׁוּבוֹת אוֹ שֵׁמוֹת.
      </p>
      <div className="row-actions">
        <button
          className="btn"
          onClick={async () => {
            const text = getSoundLog();
            try {
              if (navigator.share) await navigator.share({ title: 'יומן קול', text });
              else {
                await navigator.clipboard.writeText(text);
                setMsg('הוּעֲתַק. אֶפְשָׁר לְהַדְבִּיק בְּהוֹדָעָה.');
              }
            } catch {
              try {
                await navigator.clipboard.writeText(text);
                setMsg('הוּעֲתַק. אֶפְשָׁר לְהַדְבִּיק בְּהוֹדָעָה.');
              } catch {
                setMsg('לֹא הִצְלַחְתִּי לְהַעְתִּיק.');
              }
            }
          }}
        >
          📤 לִשְׁלֹחַ / לְהַעְתִּיק
        </button>
        <button
          className="btn"
          onClick={() => {
            clearSoundLog();
            setMsg('הַיּוֹמָן נֻקָּה.');
          }}
        >
          🗑️ לְנַקּוֹת
        </button>
      </div>
      {msg && <div className="notice ok">{msg}</div>}
    </div>
  );
}
