// Review screen: the teacher checks and fixes everything before the student sees the exam.
import { HomeButton } from './HomeButton';
import { useEffect, useRef, useState } from 'react';
import { db } from '../db';
import { hebrewError } from '../claude';
import { fallbackNote, vocalizeTexts } from '../nikud';
import { AutoNikud, useAutoNikud } from './autoNikud';
import {
  examTexts,
  hasNikud,
  itemHasNikud,
  mergeNikud,
  plainText,
  wordsWithoutNikud,
  newId,
  isBareHebrewWord,
  speaksDifferently,
  sayOf,
  setExamLang,
  type ExamLang,
  type Exam,
  type Item,
  type Lang,
  type ReadMode,
  type Txt,
} from '../model';
import { speech, useSpeaking } from '../speech';
import { itemSegments } from '../student/StudentApp';
import { segmentsFor } from '../components/Speak';
import { Modal } from '../components/Modal';
import { MediaEditor } from './MediaEditor';
import { NikudPicked, WordPicker } from './WordPicker';
import { PrepareAudio } from './PrepareAudio';
import { loadTTSSettings, providerFor } from '../tts';
import { missingJobs, prepareAudio } from '../tts/prepare';
import { CropTool, type CropResult, type CropTarget } from './CropTool';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function Review({
  examId,
  activeId,
  onMakeActive,
  onBack,
  onHome,
}: {
  examId: string;
  activeId: string;
  onMakeActive: (id: string) => Promise<void>;
  onBack: () => void;
  onHome: () => void;
}) {
  const [exam, setExam] = useState<Exam | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [justApproved, setJustApproved] = useState(false);
  const [hasSource, setHasSource] = useState(false);
  const [cropFor, setCropFor] = useState<string | null>(null); // open crop tool, for this question/passage ('' = any)
  const [preparing, setPreparing] = useState(false);
  const [nikudTick, setNikudTick] = useState(0);
  const [voiceNote, setVoiceNote] = useState('');
  const [attentionOnly, setAttentionOnly] = useState(false);

  // After any edit (a word's nikud, a text, a reading), the voice files of what changed are made
  // again right away when there is internet; the rest wait for "prepare for exam".
  const voiceBusy = useRef(false);
  useEffect(() => {
    if (nikudTick === 0) return;
    const t = window.setTimeout(async () => {
      if (voiceBusy.current || !navigator.onLine) return;
      const tts = await loadTTSSettings();
      if (!providerFor(tts) || !latest.current) return;
      const missing = await missingJobs(latest.current, tts);
      if (missing.length === 0 || missing.length > 30) return;
      voiceBusy.current = true;
      setVoiceNote('🎧 מְעַדְכֶּנֶת אֶת קִבְצֵי הַקּוֹל שֶׁל מָה שֶׁשֻּׁנָּה…');
      const res = await prepareAudio(missing, tts, () => {});
      voiceBusy.current = false;
      setVoiceNote(res.failed.length ? '⚠️ קֹבֶץ הַקּוֹל לֹא עֻדְכַּן (אֵין אִינְטֶרְנֶט?). אֶפְשָׁר לִלְחֹץ "הֲכָנָה לַמִּבְחָן".' : '🎧 קִבְצֵי הַקּוֹל עֻדְכְּנוּ.');
    }, 1500);
    return () => clearTimeout(t);
  }, [nikudTick]);
  const saveTimer = useRef<number | null>(null);
  const latest = useRef<Exam | null>(null);

  useEffect(() => {
    db.getSource(examId)
      .then((src) => setHasSource(!!(src?.pdf || src?.pages?.length)))
      .catch(() => {});
    db.getExam(examId).then((e) => {
      if (e) {
        latest.current = e;
        setExam(e);
      }
    });
    return () => {
      // Save right away when leaving the screen.
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        if (latest.current) void db.putExam(latest.current);
      }
      speech.stop();
    };
  }, [examId]);

  if (!exam) return <div className="boot-msg">טוֹעֶנֶת…</div>;

  function persist(next: Exam) {
    latest.current = next;
    setExam(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void db.putExam(next);
    }, 400);
  }

  /** Any change sends the exam back to draft: the teacher approves again. */
  function change(fn: (e: Exam) => void) {
    // From the latest saved state: a change that arrives later (automatic nikud) must not undo others.
    const next = clone(latest.current ?? exam!);
    fn(next);
    next.approved = false;
    setJustApproved(false);
    setProblems([]);
    persist(next);
    setNikudTick((n) => n + 1); // voice files of what changed
  }

  const setItem = (i: number, fn: (it: Item) => void) => change((e) => fn(e.items[i]));

  function move(i: number, d: -1 | 1) {
    change((e) => {
      const j = i + d;
      if (j < 0 || j >= e.items.length) return;
      [e.items[i], e.items[j]] = [e.items[j], e.items[i]];
    });
  }

  function split(i: number, pos: number) {
    change((e) => {
      const it = e.items[i];
      const text = it.text.text;
      // the text is kept once (with its nikud): cut after the marks of the letter before the cursor
      while (pos < text.length && /[\u0591-\u05C7]/.test(text[pos])) pos++;
      const a = text.slice(0, pos).trim();
      const b = text.slice(pos).trim();
      if (!a || !b) return;
      const first: Item = { ...clone(it), text: { text: a }, options: [], kind: 'open' };
      const second: Item = {
        ...clone(it),
        id: newId(),
        label: `${it.label}-2`,
        text: { text: b },
        media: undefined, // tables and pictures stay with the first part
        missingFigures: undefined,
      };
      e.items.splice(i, 1, first, second);
    });
  }

  function mergeNext(i: number) {
    change((e) => {
      const a = e.items[i];
      const b = e.items[i + 1];
      if (!b) return;
      const merged: Item = {
        ...a,
        text: { text: `${a.text.text}\n${b.text.text}` },
        options: [...a.options, ...b.options],
        kind: a.kind === 'choice' || b.kind === 'choice' ? 'choice' : 'open',
        reveals: a.reveals || b.reveals,
        revealReason: a.revealReason || b.revealReason,
        stem: a.stem ?? b.stem,
        sourceWarning: a.sourceWarning || b.sourceWarning,
        media: [...(a.media ?? []), ...(b.media ?? [])],
        missingFigures: [...(a.missingFigures ?? []), ...(b.missingFigures ?? [])].length
          ? [...(a.missingFigures ?? []), ...(b.missingFigures ?? [])]
          : undefined,
      };
      merged.useNikud = merged.useNikud && itemHasNikud(merged);
      e.items.splice(i, 2, merged);
    });
  }

  function approve() {
    const list: string[] = [];
    if (exam!.items.length === 0) list.push('אֵין שְׁאֵלוֹת בַּמִּבְחָן.');
    exam!.items.forEach((it) => {
      if (!it.text.text.trim() && !it.stem?.text.trim()) list.push(`שְׁאֵלָה ${it.label}: אֵין טֶקְסְט.`);
      if (it.kind === 'choice' && it.options.filter((o) => o.text.trim()).length < 2)
        list.push(`שְׁאֵלָה ${it.label}: שְׁאֵלָה אֲמֶרִיקָאִית צְרִיכָה לְפָחוֹת 2 אֶפְשָׁרֻיּוֹת.`);
    });
    setProblems(list);
    if (list.length > 0) return;
    const next = clone(exam!);
    next.approved = true;
    // Empty options are not shown to the student.
    next.items.forEach((it) => (it.options = it.options.filter((o) => o.text.trim())));
    persist(next);
    setJustApproved(true);
  }

  // The header button checks too; problems and the result are shown in the box at the bottom.
  function approveFromTop() {
    approve();
    window.setTimeout(() => document.querySelector('.approve-box')?.scrollIntoView({ behavior: 'smooth' }), 50);
  }

  const flaggedCount = exam.items.filter((it) => it.reveals).length;
  // "Only what needs attention": flagged, warnings, fallback nikud, or read differently from what is shown.
  const shownInstructions = exam.instructions.map((b, bi) => ({ b, bi })).filter(({ b }) => !attentionOnly || txtAttention(b.text));
  const shownPassages = exam.passages.map((p, pi) => ({ p, pi })).filter(({ p }) => !attentionOnly || passageAttention(p));
  const shownItems = exam.items.map((it, i) => ({ it, i })).filter(({ it }) => !attentionOnly || itemAttention(it));
  const attentionCount =
    exam.instructions.filter((b) => txtAttention(b.text)).length +
    exam.passages.filter(passageAttention).length +
    exam.items.filter(itemAttention).length;
  const isActive = exam.id === activeId;

  return (
    <NikudPicked.Provider value={() => setNikudTick((n) => n + 1)}>
    <AutoNikud.Provider value={exam.examLang !== 'en' && examTexts(exam).some((t) => hasNikud(t.text))}>
    <div className="app teacher">
      <header className="header">
        <div className="header-title">🔍 בְּדִיקַת מִבְחָן</div>
        <div className="header-tools">
          {!exam.approved && (
            <button className="btn btn-small btn-primary" onClick={approveFromTop}>
              ✅ אִשּׁוּר
            </button>
          )}
          <button className="btn btn-small" onClick={onBack}>
            → לָרְשִׁימָה
          </button>
          <HomeButton onHome={onHome} />
        </div>
      </header>
      <main className="main">
        <div className="page review">
          <div className="card">
            <label className="field-label" htmlFor="rev-title">
              שֵׁם הַמִּבְחָן
            </label>
            <input
              id="rev-title"
              className="text-input"
              value={exam.title}
              onChange={(ev) => change((e) => (e.title = ev.target.value))}
            />
            <div className="settings-row">
              <span className="setting-name">שְׂפַת הַמִּבְחָן:</span>
              <Segmented
                value={exam.examLang ?? 'mixed'}
                options={[
                  { value: 'he', label: 'עִבְרִית' },
                  { value: 'en', label: 'אַנְגְּלִית' },
                  { value: 'mixed', label: 'מְעֹרָב' },
                ]}
                onChange={(l: ExamLang) => change((e) => setExamLang(e, l))}
              />
            </div>
            {exam.examLang === 'en' && <div className="help">מִבְחָן בְּאַנְגְּלִית: הַכֹּל מֻקְרָא בַּקּוֹל הָאַנְגְּלִי, בְּלִי נִקּוּד.</div>}
            {exam.approved ? (
              <div className="notice ok">✅ הַמִּבְחָן מְאֻשָּׁר. {isActive ? 'הוּא הַמִּבְחָן הַפָּעִיל.' : 'הוּא עוֹד לֹא הַמִּבְחָן הַפָּעִיל.'}</div>
            ) : (
              <div className="notice">
                📝 טְיוּטָה: הַתַּלְמִידָה לֹא תִּרְאֶה אֶת הַמִּבְחָן עַד שֶׁתְּאַשְּׁרִי אוֹתוֹ (כַּפְתּוֹר "אִשּׁוּר" לְמַטָּה). כָּל שִׁנּוּי
                מַחְזִיר אֶת הַמִּבְחָן לִטְיוּטָה.
              </div>
            )}
            {flaggedCount > 0 && (
              <div className="notice flag-note">
                🟡 {flaggedCount} שְׁאֵלוֹת מְסֻמָּנוֹת בְּצָהֹב: הַקְרָאָה אוֹ נִקּוּד עֲלוּלִים לַחְשֹׂף בָּהֶן אֶת הַתְּשׁוּבָה. בִּדְקִי אֶת הַהַגְדָּרוֹת
                שֶׁלָּהֶן.
              </div>
            )}
            {(exam.notes ?? []).map((n, i) => (
              <div key={i} className="notice">
                ⚠️ {n}
              </div>
            ))}
            <button className="btn" onClick={() => setPreparing(true)}>
              🎧 הֲכָנָה לַמִּבְחָן (קִבְצֵי קוֹל)
            </button>
            {voiceNote && <div className="help">{voiceNote}</div>}
            {hasSource && (
              <button className="btn" onClick={() => setCropFor('')}>
                ✂️ תְּמוּנָה מֵהַמָּקוֹר (גְּרָף, מַפָּה, צִיּוּר)
              </button>
            )}
          </div>

          <div className="review-filter">
            <button
              className={`btn ${attentionOnly ? 'btn-primary' : ''}`}
              aria-pressed={attentionOnly}
              onClick={() => setAttentionOnly((x) => !x)}
            >
              {attentionOnly ? '✓ ' : ''}רַק מָה שֶׁדּוֹרֵשׁ תְּשׂוּמַת לֵב ({attentionCount})
            </button>
            <span className="help">נְגִיעָה בְּמִלָּה מְנֻקֶּדֶת: נִקּוּד אַחֵר לַמִּלָּה. ✏️: עֲרִיכַת הַטֶּקְסְט.</span>
          </div>
          {attentionOnly && attentionCount === 0 && <div className="notice ok">✅ אֵין פְּרִיטִים שֶׁדּוֹרְשִׁים תְּשׂוּמַת לֵב.</div>}

          {shownInstructions.length > 0 && (
            <section>
              <h2 className="section-title">הַנְחָיוֹת כְּלָלִיּוֹת</h2>
              {shownInstructions.map(({ b, bi }) => (
                <BlockCard
                  key={b.id}
                  title=""
                  playSegs={() => segmentsFor(b.text.text, `rev-${b.id}`, b.lang, 'normal', sayOf(b.text))}
                  playId={`rev-${b.id}`}
                  lang={b.lang}
                  onLang={(l) => change((e) => (e.instructions[bi].lang = l))}
                  onDelete={() => change((e) => e.instructions.splice(bi, 1))}
                  render={(editing) => (
                    <TxtView value={b.text} lang={b.lang} editing={editing} onChange={(t) => change((e) => (e.instructions[bi].text = t))} />
                  )}
                />
              ))}
            </section>
          )}

          {shownPassages.length > 0 && (
            <section>
              <h2 className="section-title">קִטְעֵי קְרִיאָה</h2>
              {shownPassages.map(({ p, pi }) => (
                <BlockCard
                  key={p.id}
                  title={p.title.text || `קֶטַע ${pi + 1}`}
                  playId={`rev-${p.id}`}
                  playSegs={() => [
                    ...segmentsFor(p.title.text, `rev-${p.id}-t`, p.lang, 'normal', sayOf(p.title)),
                    ...segmentsFor(p.body.text, `rev-${p.id}`, p.lang, 'normal', sayOf(p.body)),
                  ]}
                  lang={p.lang}
                  onLang={(l) => change((e) => (e.passages[pi].lang = l))}
                  render={(editing) => (
                    <>
                      <TxtView label="כּוֹתֶרֶת" value={p.title} lang={p.lang} editing={editing} onChange={(t) => change((e) => (e.passages[pi].title = t))} />
                      <TxtView label="הַקֶּטַע" value={p.body} lang={p.lang} big editing={editing} onChange={(t) => change((e) => (e.passages[pi].body = t))} />
                      <MediaEditor
                        examId={exam.id}
                        media={p.media ?? []}
                        lang={p.lang}
                        hasStem={false}
                        missing={p.missingFigures}
                        canCrop={hasSource}
                        editing={editing}
                        onChange={(m) => change((e) => (e.passages[pi].media = m))}
                        onMissingChange={(m) => change((e) => (e.passages[pi].missingFigures = m))}
                        onCrop={() => setCropFor(p.id)}
                      />
                    </>
                  )}
                />
              ))}
            </section>
          )}

          <section>
            <h2 className="section-title">
              שְׁאֵלוֹת ({attentionOnly ? `${shownItems.length} מִתּוֹךְ ${exam.items.length}` : exam.items.length})
            </h2>
            {shownItems.map(({ it, i }) => (
              <ItemCard
                key={it.id}
                item={it}
                index={i}
                total={exam.items.length}
                passages={exam.passages.map((p) => ({ id: p.id, title: p.title.text || `קֶטַע ${exam.passages.indexOf(p) + 1}` }))}
                onChange={(fn) => setItem(i, fn)}
                onMove={(d) => move(i, d)}
                onSplit={(pos) => split(i, pos)}
                onMergeNext={() => mergeNext(i)}
                onDelete={() => setConfirmDelete(i)}
                examId={exam.id}
                canCrop={hasSource}
                onCrop={() => setCropFor(it.id)}
              />
            ))}
          </section>

          <div className="card approve-box">
            {problems.length > 0 && (
              <div className="notice error">
                {problems.map((p, i) => (
                  <div key={i}>❌ {p}</div>
                ))}
              </div>
            )}
            {exam.approved ? (
              <>
                <div className="notice ok">✅ הַמִּבְחָן מְאֻשָּׁר וְזָמִין לַתַּלְמִידָה.</div>
                {!isActive && (
                  <button className="btn btn-primary btn-huge" onClick={() => onMakeActive(exam.id)}>
                    ⭐ לְהַפְכּוֹ לַמִּבְחָן הַפָּעִיל
                  </button>
                )}
                {isActive && justApproved && <div className="help">זֶה הַמִּבְחָן שֶׁהַתַּלְמִידָה תִּרְאֶה.</div>}
              </>
            ) : (
              <button className="btn btn-primary btn-huge" onClick={approve}>
                ✅ אִשּׁוּר: הַמִּבְחָן זָמִין לַתַּלְמִידָה
              </button>
            )}
          </div>
        </div>
      </main>
      {cropFor !== null && (
        <CropTool
          examId={exam.id}
          initialTarget={cropFor || undefined}
          targets={[
            ...exam.items.map(
              (it): CropTarget => ({
                kind: 'item',
                id: it.id,
                label: `שְׁאֵלָה ${it.label}`,
                hasStem: !!it.stem,
                caption: it.missingFigures?.[0],
              }),
            ),
            ...exam.passages.map(
              (p, pi): CropTarget => ({
                kind: 'passage',
                id: p.id,
                label: `קֶטַע: ${p.title.text || pi + 1}`,
                hasStem: false,
                caption: p.missingFigures?.[0],
              }),
            ),
          ]}
          onSave={async (r: CropResult) => {
            const imageId = newId();
            await db.putImage({ id: imageId, examId: exam.id, blob: r.blob, width: r.width, height: r.height });
            change((e) => {
              const owner = r.target.kind === 'item' ? e.items.find((x) => x.id === r.target.id) : e.passages.find((x) => x.id === r.target.id);
              if (!owner) return;
              owner.media = [
                ...(owner.media ?? []),
                { kind: 'image', id: newId(), place: r.place, imageId, caption: r.caption ? { text: r.caption } : undefined },
              ];
              // One picture Claude saw there is now in place.
              if (owner.missingFigures?.length) {
                const rest = owner.missingFigures.slice(1);
                owner.missingFigures = rest.length ? rest : undefined;
              }
            });
          }}
          onClose={() => setCropFor(null)}
        />
      )}
      {preparing && (
        <PrepareAudio
          exam={latest.current ?? exam}
          onClose={() => setPreparing(false)}
          onSettings={() => setPreparing(false)}
        />
      )}
      {confirmDelete !== null && (
        <Modal
          text={`לִמְחֹק אֶת שְׁאֵלָה ${exam.items[confirmDelete]?.label} מֵהַמִּבְחָן "${exam.title}"?`}
          yes="כֵּן, לִמְחֹק"
          no="בִּטּוּל"
          danger
          onNo={() => setConfirmDelete(null)}
          onYes={() => {
            const i = confirmDelete;
            setConfirmDelete(null);
            change((e) => e.items.splice(i, 1));
          }}
        />
      )}
    </div>
    </AutoNikud.Provider>
    </NikudPicked.Provider>
  );
}

// ---------- pieces ----------

function PlayButton({ id, segs }: { id: string; segs: () => ReturnType<typeof segmentsFor> }) {
  const current = useSpeaking();
  const [myIds, setMyIds] = useState<string[]>([]);
  const active = current !== null && myIds.includes(current);
  return (
    <button
      className={`btn btn-small ${active ? 'active' : ''}`}
      onClick={() => {
        if (active) {
          speech.stop();
          return;
        }
        const s = segs();
        setMyIds(s.map((x) => x.id));
        speech.speak(s);
      }}
      aria-label={`השמעה ${id}`}
    >
      {active ? '⏹ עֲצִירָה' : '▶️ הַשְׁמָעָה'}
    </button>
  );
}

function LangSelect({ value, onChange }: { value: Lang; onChange: (l: Lang) => void }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value as Lang)} aria-label="שפה">
      <option value="he">עִבְרִית</option>
      <option value="en">English</option>
    </select>
  );
}

function rowsFor(text: string, min: number) {
  return Math.max(min, Math.min(14, Math.ceil(text.length / 60) + (text.match(/\n/g)?.length ?? 0)));
}

// ---------- what needs the teacher's attention ----------

const txtAttention = (t: Txt | undefined) => !!t && (!!t.nikudFallback || speaksDifferently(t));
const mediaTexts = (m: Exam['items'][number]['media']) =>
  (m ?? []).flatMap((x) => (x.kind === 'table' ? [x.table.caption, ...x.table.headers, ...x.table.rows.flat()] : [x.caption]));
function itemAttention(it: Item) {
  return (
    it.reveals ||
    !!it.sourceWarning ||
    !!it.missingFigures?.length ||
    [it.stem, it.text, ...it.options, ...mediaTexts(it.media)].some(txtAttention)
  );
}
function passageAttention(p: Exam['passages'][number]) {
  return !!p.missingFigures?.length || [p.title, p.body, ...mediaTexts(p.media)].some(txtAttention);
}

/**
 * One text, kept once and edited once: as it is shown, with its nikud. Not editing: each word can
 * be tapped for another nikud. Editing: one field; when she leaves it, words she typed without
 * nikud get nikud by themselves, and a reading she changed before is offered to follow the new text.
 */
function TxtView({
  value,
  onChange,
  lang,
  label,
  big = false,
  editing,
  textRef,
}: {
  value: Txt;
  onChange: (t: Txt) => void;
  lang: Lang;
  label?: string;
  big?: boolean;
  editing: boolean;
  textRef?: React.Ref<HTMLTextAreaElement>;
}) {
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const [editSpeak, setEditSpeak] = useState(false);
  const [askSpeak, setAskSpeak] = useState(false);
  const [nikudNote, setNikudNote] = useState<{ busy?: boolean; text: string; warn?: boolean } | null>(null);
  const autoNikud = useAutoNikud(lang);
  const latest = useRef(value);
  latest.current = value;
  const atFocus = useRef<string | null>(null);

  /** When she leaves the field: nikud for new words, and the question about her old reading. */
  async function afterEdit() {
    const before = atFocus.current;
    atFocus.current = null;
    const text = latest.current.text;
    if (before === null || before === text) return;
    if (latest.current.speak) setAskSpeak(true);
    setNikudNote({ busy: true, text: '⏳ מְנַקֶּדֶת מִלִּים חֲדָשׁוֹת…' });
    try {
      const r = await autoNikud(text);
      if (!r) return setNikudNote(null);
      // only if she did not change the text again meanwhile
      if (latest.current.text === text && r.count > 0)
        onChange({ ...latest.current, text: r.text, nikudFallback: r.fallback || latest.current.nikudFallback });
      setNikudNote(
        r.count > 0
          ? { text: `✨ נֻקְּדוּ ${r.count} מִלִּים חֲדָשׁוֹת${r.fallback ? ' (בַּשִּׁיטָה הַחֲלוּפִית)' : ''}. אֶפְשָׁר לִבְדֹּק בִּנְגִיעָה בַּמִּלָּה.` }
          : null,
      );
    } catch {
      setNikudNote({ warn: true, text: '⚠️ לֹא הִצְלַחְתִּי לְנַקֵּד אֶת הַמִּלִּים הַחֲדָשׁוֹת (אֵין אִינְטֶרְנֶט?). אֶפְשָׁר "לְנַקֵּד שׁוּב" בְּ"עוֹד".' });
    }
  }

  const speakQuestion = askSpeak && latest.current.speak && (
    <div className="notice speak-ask">
      <span>שִׁנִּית בֶּעָבָר אֶת הַהַקְרָאָה שֶׁל הַמִּשְׁפָּט הַזֶּה. לְעַדְכֵּן לְפִי הַטֶּקְסְט הֶחָדָשׁ?</span>
      <span className="row-actions">
        <button
          className="btn btn-small btn-primary"
          onClick={() => {
            onChange({ ...latest.current, speak: undefined });
            setAskSpeak(false);
          }}
        >
          לְעַדְכֵּן
        </button>
        <button className="btn btn-small" onClick={() => setAskSpeak(false)}>
          לְהַשְׁאִיר
        </button>
      </span>
    </div>
  );
  const nikudLine = nikudNote && <div className={nikudNote.warn ? 'warn' : 'help'}>{nikudNote.text}</div>;

  if (editing)
    return (
      <div className="txt-editor">
        {label && <div className="field-label">{label}</div>}
        <textarea
          ref={textRef}
          className="edit-area"
          dir={dir}
          rows={rowsFor(value.text, big ? 5 : 2)}
          value={value.text}
          onFocus={() => (atFocus.current = value.text)}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          onBlur={() => void afterEdit()}
        />
        {nikudLine}
        {speakQuestion}
        <SpeakField value={value} onChange={onChange} dir={dir} />
      </div>
    );

  return (
    <div className="txt-view">
      {label && <div className="field-label small">{label}</div>}
      {!value.text.trim() ? (
        <div className="help">(רֵיק)</div>
      ) : lang === 'he' ? (
        <WordPicker vocalized={value.text} onChange={(text) => onChange({ ...value, text })} />
      ) : (
        <div className="txt-plain" dir={dir}>
          {value.text}
        </div>
      )}
      {nikudLine}
      {speakQuestion}
      {value.nikudFallback && <div className="tag-note">נִקּוּד בַּשִּׁיטָה הַחֲלוּפִית (Claude)</div>}
      {speaksDifferently(value) &&
        (editSpeak ? (
          <SpeakField value={value} onChange={onChange} dir={dir} onDone={() => setEditSpeak(false)} />
        ) : (
          <div className="speak-line">
            <span>
              🔊 מֻקְרָא כָּךְ: <span dir={dir}>{value.speak}</span>
            </span>
            <button className="btn btn-small" onClick={() => setEditSpeak(true)} aria-label="עריכת ההקראה">
              ✏️
            </button>
          </div>
        ))}
    </div>
  );
}

/** "How it is read" (optional): only when it should differ from the shown text. */
function SpeakField({ value, onChange, dir, onDone }: { value: Txt; onChange: (t: Txt) => void; dir: string; onDone?: () => void }) {
  return (
    <div className="speak-field">
      <div className="field-label small">אֵיךְ זֶה מֻקְרָא (לֹא חוֹבָה, רַק אִם צָרִיךְ אַחֶרֶת)</div>
      <div className="key-row">
        <input
          className="text-input"
          dir={dir}
          value={value.speak ?? ''}
          placeholder="כְּמוֹ הַטֶּקְסְט"
          onChange={(e) => onChange({ ...value, speak: e.target.value || undefined })}
        />
        {value.speak && (
          <button className="btn btn-small" onClick={() => onChange({ ...value, speak: undefined })}>
            ↺ כְּמוֹ הַטֶּקְסְט
          </button>
        )}
        {onDone && (
          <button className="btn btn-small" onClick={onDone}>
            ✓
          </button>
        )}
      </div>
    </div>
  );
}

/** Instructions and passages: shown once, with play, edit and a "more" menu. */
function BlockCard({
  title,
  playId,
  playSegs,
  lang,
  onLang,
  onDelete,
  render,
}: {
  title: string;
  playId: string;
  playSegs: () => ReturnType<typeof segmentsFor>;
  lang: Lang;
  onLang: (l: Lang) => void;
  onDelete?: () => void;
  render: (editing: boolean) => React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false);
  return (
    <div className="card review-card">
      <div className="card-head">
        <span className="card-head-title">{title}</span>
        <PlayButton id={playId} segs={playSegs} />
        <button className={`btn btn-small ${editing ? 'btn-primary' : ''}`} onClick={() => setEditing((x) => !x)}>
          {editing ? '✓ סִיּוּם' : '✏️ עֲרִיכָה'}
        </button>
        <button className={`btn btn-small ${more ? 'active' : ''}`} aria-expanded={more} onClick={() => setMore((x) => !x)}>
          ⋯ עוֹד
        </button>
      </div>
      {more && (
        <div className="more-menu">
          <div className="settings-row">
            <span className="setting-name">שָׂפָה:</span>
            <LangSelect value={lang} onChange={onLang} />
          </div>
          {onDelete && (
            <div className="card-actions">
              <button className="btn btn-small btn-danger-outline" onClick={onDelete}>
                🗑️ מְחִיקָה
              </button>
            </div>
          )}
        </div>
      )}
      {render(editing)}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className={`segmented ${disabled ? 'disabled' : ''}`} role="group">
      {options.map((o) => (
        <button
          key={o.value}
          className={value === o.value ? 'on' : ''}
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const READ_MODES: { value: ReadMode; label: string }[] = [
  { value: 'normal', label: '🔊 הַקְרָאָה רְגִילָה' },
  { value: 'spell', label: '🔤 אִיּוּת אוֹת-אוֹת' },
  { value: 'none', label: '🔇 בְּלִי הַקְרָאָה' },
];

function ItemCard({
  item,
  index,
  total,
  passages,
  onChange,
  onMove,
  onSplit,
  onMergeNext,
  onDelete,
  examId,
  canCrop,
  onCrop,
}: {
  item: Item;
  index: number;
  total: number;
  passages: { id: string; title: string }[];
  onChange: (fn: (it: Item) => void) => void;
  onMove: (d: -1 | 1) => void;
  onSplit: (pos: number) => void;
  onMergeNext: () => void;
  onDelete: () => void;
  examId: string;
  canCrop: boolean;
  onCrop: () => void;
}) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [splitHint, setSplitHint] = useState(false);
  const hasNikud = itemHasNikud(item);
  const [nikudState, setNikudState] = useState<{ busy: boolean; msg?: string; error?: boolean }>({ busy: false });

  /** Vocalizes just this question (Dicta, or Claude as the fallback) (its shared text, the question and the options). */
  async function vocalize() {
    const apiKey = await db.getMeta<string>('apiKey');
    if (!apiKey) {
      setNikudState({ busy: false, error: true, msg: 'אֵין מַפְתֵּחַ Claude. הַכְנִיסִי אוֹתוֹ בַּהַגְדָּרוֹת.' });
      return;
    }
    setNikudState({ busy: true });
    const texts: { id: string; text: string }[] = [];
    if (item.stem) texts.push({ id: 'stem', text: plainText(item.stem) });
    texts.push({ id: 'text', text: plainText(item.text) });
    item.options.forEach((o, i) => texts.push({ id: `o${i}`, text: plainText(o) }));
    try {
      const run = await vocalizeTexts(apiKey, texts.filter((t) => t.text.trim()), () => {});
      const res = run.result;
      const note = fallbackNote(run);
      let missing = 0;
      const fit = (id: string, t: Txt) => {
        const voc = res[id];
        const m = voc ? mergeNikud(plainText(t), voc) : null;
        if (!m || m.matched === 0) return t;
        missing += m.total - m.matched;
        return { ...t, text: m.text, nikudFallback: run.claudeIds.includes(id) || undefined };
      };
      onChange((it) => {
        if (it.stem) it.stem = fit('stem', it.stem);
        it.text = fit('text', it.text);
        it.options = it.options.map((o, i) => fit(`o${i}`, o));
        it.useNikud = itemHasNikud(it);
      });
      setNikudState({
        busy: false,
        msg: (missing ? `נֻקַּד. ${missing} מִלִּים נִשְׁאֲרוּ בְּלִי נִקּוּד.` : 'נֻקַּד ✓') + (note ? `\n${note}` : ''),
      });
    } catch (e) {
      setNikudState({ busy: false, error: true, msg: hebrewError(e) });
    }
  }
  const dir = item.lang === 'en' ? 'ltr' : 'rtl';
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false);

  function doSplit() {
    if (!editing) {
      setEditing(true);
      setSplitHint(true);
      return;
    }
    const ta = textRef.current;
    const pos = ta ? ta.selectionStart : 0;
    const text = item.text.text;
    if (!ta || pos <= 0 || pos >= text.length || !text.slice(0, pos).trim() || !text.slice(pos).trim()) {
      setSplitHint(true);
      ta?.focus();
      return;
    }
    setSplitHint(false);
    onSplit(pos);
  }

  return (
    <div className={`card review-card item-card ${item.reveals ? 'flagged' : ''}`}>
      <div className="card-head">
        <input
          className="text-input label-input"
          value={item.label}
          aria-label="מספר השאלה"
          onChange={(e) => onChange((it) => (it.label = e.target.value))}
        />
        <span className="kind-tag">{item.kind === 'choice' ? 'אֲמֶרִיקָאִית' : 'פְּתוּחָה'}</span>
        <PlayButton id={item.id} segs={() => itemSegments(item)} />
        <button className={`btn btn-small ${editing ? 'btn-primary' : ''}`} onClick={() => setEditing((x) => !x)}>
          {editing ? '✓ סִיּוּם' : '✏️ עֲרִיכָה'}
        </button>
        <button className={`btn btn-small ${more ? 'active' : ''}`} aria-expanded={more} onClick={() => setMore((x) => !x)}>
          ⋯ עוֹד
        </button>
      </div>

      {more && (
        <div className="more-menu">
          <div className="settings-row">
            <span className="setting-name">סוּג:</span>
            <Segmented
              value={item.kind}
              options={[
                { value: 'open', label: 'פְּתוּחָה' },
                { value: 'choice', label: 'אֲמֶרִיקָאִית' },
              ]}
              onChange={(k) =>
                onChange((it) => {
                  it.kind = k;
                  if (k === 'choice' && it.options.length === 0) it.options = [{ text: '' }, { text: '' }];
                })
              }
            />
          </div>
          <div className="settings-row">
            <span className="setting-name">קֶטַע:</span>
            <select
              className="select"
              value={item.passageId ?? ''}
              aria-label="קטע קריאה"
              onChange={(e) => onChange((it) => (it.passageId = e.target.value || null))}
            >
              <option value="">בְּלִי קֶטַע</option>
              {passages.map((p) => (
                <option key={p.id} value={p.id}>
                  📖 {p.title}
                </option>
              ))}
            </select>
            <span className="setting-name">שָׂפָה:</span>
            <LangSelect value={item.lang} onChange={(l) => onChange((it) => (it.lang = l))} />
          </div>
          <div className="settings-row">
            <span className="setting-name">נִקּוּד:</span>
            <Segmented
              value={item.useNikud && hasNikud ? 'on' : 'off'}
              disabled={!hasNikud}
              options={[
                { value: 'on', label: 'כֵּן' },
                { value: 'off', label: 'לֹא' },
              ]}
              onChange={(v) => onChange((it) => (it.useNikud = v === 'on'))}
            />
            {item.lang === 'he' && (
              <button className="btn btn-small" onClick={vocalize} disabled={nikudState.busy}>
                {nikudState.busy ? '⏳ מְנַקֶּדֶת…' : hasNikud ? '✨ לְנַקֵּד שׁוּב' : '✨ לְנַקֵּד'}
              </button>
            )}
          </div>
          <div className="settings-row">
            <span className="setting-name">הַקְרָאָה:</span>
            <Segmented value={item.readMode} options={READ_MODES} onChange={(m) => onChange((it) => (it.readMode = m))} />
          </div>
          <label className="check-row small">
            <input type="checkbox" checked={item.reveals} onChange={(e) => onChange((it) => (it.reveals = e.target.checked))} />
            <span>סִמּוּן: שְׁאֵלָה שֶׁעֲלוּלָה לַחְשֹׂף תְּשׁוּבָה</span>
          </label>
          <div className="card-actions">
            <button className="btn btn-small" onClick={() => onMove(-1)} disabled={index === 0}>
              ⬆️ לְמַעְלָה
            </button>
            <button className="btn btn-small" onClick={() => onMove(1)} disabled={index === total - 1}>
              ⬇️ לְמַטָּה
            </button>
            <button className="btn btn-small" onMouseDown={(e) => e.preventDefault()} onClick={doSplit}>
              ✂️ פִּצּוּל
            </button>
            <button className="btn btn-small" onClick={onMergeNext} disabled={index === total - 1}>
              🔗 אִחוּד עִם הַבָּאָה
            </button>
            <button className="btn btn-small btn-danger-outline" onClick={onDelete}>
              🗑️ מְחִיקָה
            </button>
          </div>
        </div>
      )}
      {nikudState.msg && (
        <div className={nikudState.error ? 'warn' : 'help'} style={{ whiteSpace: 'pre-line' }}>
          {nikudState.msg}
        </div>
      )}

      {item.reveals && (
        <div className="flag-banner">
          🟡 <b>עֲלוּלָה לַחְשֹׂף תְּשׁוּבָה.</b> {item.revealReason ?? ''} כְּדַאי לִשְׁקֹל "אִיּוּת אוֹת-אוֹת" אוֹ "בְּלִי הַקְרָאָה" (בְּ"עוֹד").
        </div>
      )}
      {item.sourceWarning && <div className="warn">⚠️ הַטֶּקְסְט לֹא נִמְצָא מִלָּה בְּמִלָּה בַּקֹּבֶץ הַמְּקוֹרִי. בִּדְקִי אוֹתוֹ.</div>}
      {item.readMode !== 'normal' && (
        <div className="tag-note">{item.readMode === 'spell' ? '🔤 מֻקְרָא אוֹת-אוֹת' : '🔇 בְּלִי הַקְרָאָה'}</div>
      )}

      {item.stem && (
        <TxtView
          label="טֶקְסְט מְשֻׁתָּף (לִפְנֵי הַסָּעִיף)"
          value={item.stem}
          lang={item.lang}
          editing={editing}
          onChange={(t) => onChange((it) => (it.stem = t))}
        />
      )}
      <TxtView value={item.text} lang={item.lang} editing={editing} textRef={textRef} onChange={(t) => onChange((it) => (it.text = t))} />
      {splitHint && editing && (
        <div className="help">שִׂימִי אֶת הַסַּמָּן בְּתוֹךְ הַשְּׁאֵלָה, בַּמָּקוֹם שֶׁבּוֹ לַחְתֹּךְ, וּלְחָצִי שׁוּב עַל "פִּצּוּל" (בְּ"עוֹד").</div>
      )}

      {item.kind === 'choice' && (
        <div className="options-editor" dir={dir}>
          {item.options.map((o, oi) => (
            <div key={oi} className="option-edit-row">
              <span className="option-num">{oi + 1}</span>
              <TxtView value={o} lang={item.lang} editing={editing} onChange={(t) => onChange((it) => (it.options[oi] = t))} />
              {editing && (
                <button className="btn btn-icon" aria-label="להסיר אפשרות" onClick={() => onChange((it) => it.options.splice(oi, 1))}>
                  ✕
                </button>
              )}
            </div>
          ))}
          {editing && (
            <button className="btn btn-small" onClick={() => onChange((it) => it.options.push({ text: '' }))}>
              ➕ אֶפְשָׁרוּת
            </button>
          )}
        </div>
      )}

      <MediaEditor
        examId={examId}
        media={item.media ?? []}
        lang={item.lang}
        hasStem={!!item.stem}
        missing={item.missingFigures}
        canCrop={canCrop}
        editing={editing}
        onChange={(m) => onChange((it) => (it.media = m))}
        onMissingChange={(m) => onChange((it) => (it.missingFigures = m))}
        onCrop={onCrop}
      />
    </div>
  );
}
