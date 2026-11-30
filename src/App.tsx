// Top level: the opening screen always comes first; the exam from there; teacher mode from the gear.
import { useCallback, useEffect, useState } from 'react';
import { db, ensureSession } from './db';
import type { Exam } from './model';
import { sampleExam, SAMPLE_ID } from './sampleExam';
import { StudentApp } from './student/StudentApp';
import { Home } from './student/Home';
import { examStatus, type ExamStatus } from './student/status';
import { TeacherApp, getActiveExamId } from './teacher/TeacherApp';
import { speech } from './speech';
import { NoSoundButton } from './components/NoSound';
import { loadTTSSettings } from './tts';

type Mode = 'home' | 'exam' | 'teacher';

/** The exam the student sees: the active one, only if the teacher approved it. */
async function loadActiveExam(): Promise<Exam | null> {
  const id = await getActiveExamId();
  if (id === SAMPLE_ID) return sampleExam;
  const exam = await db.getExam(id);
  return exam && exam.approved ? exam : null;
}

export default function App() {
  const [mode, setMode] = useState<Mode>('home');
  const [exam, setExam] = useState<Exam | null | undefined>(undefined);
  const [status, setStatus] = useState<ExamStatus>('none');
  const [fresh, setFresh] = useState(false); // just started: open on the instructions

  /** Reads the active exam and where she stands in it (after start, teacher mode, or the exam). */
  const refresh = useCallback(() => {
    // Which voices the ready-made files were made with (set by the teacher).
    loadTTSSettings()
      .then((t) => speech.setFileVoices({ he: t.voiceHe, en: t.voiceEn }))
      .catch(() => {});
    loadActiveExam()
      .catch(() => sampleExam) // storage not available: at least the sample works
      .then(async (ex) => {
        const st = await examStatus(ex).catch((): ExamStatus => (ex ? 'new' : 'none'));
        setStatus(st);
        setExam(ex);
      });
  }, []);

  useEffect(refresh, [refresh]);

  // Restarted by "still no sound?": straight back into the exam, on the same question.
  const [soundReload] = useState(() => {
    try {
      const v = sessionStorage.getItem('soundReload') === '1';
      sessionStorage.removeItem('soundReload');
      return v;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (soundReload && status === 'progress') setMode('exam');
  }, [soundReload, status]);

  const toHome = () => {
    speech.stop();
    setFresh(false);
    refresh();
    setMode('home');
  };

  if (mode === 'teacher') return <TeacherApp onExit={toHome} />;

  if (exam === undefined) return <div className="boot-msg">טוֹעֶנֶת…</div>;

  if (mode === 'exam' && exam && (status === 'new' || status === 'progress'))
    return (
      <>
        <StudentApp key={exam.id} exam={exam} entry={fresh ? 'new' : status} onHome={toHome} />
        <NoSoundButton />
      </>
    );

  return (
    <>
    <NoSoundButton />
    <Home
      exam={exam}
      status={exam ? status : 'none'}
      onStart={async () => {
        speech.stop();
        if (status === 'new' && exam) {
          // From now on the exam counts as started: back on the opening screen it is "continue".
          await ensureSession(exam.id).catch(() => {});
          setStatus('progress');
          setFresh(true);
        }
        setMode('exam');
      }}
      onTeacher={() => {
        speech.stop();
        setMode('teacher');
      }}
    />
    </>
  );
}
