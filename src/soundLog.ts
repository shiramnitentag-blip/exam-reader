// A log of what happens with the sound (kept on the device), for finding out on a real iPad why
// sound is lost after the microphone. The teacher can copy it from the settings.
const KEY = 'soundLog';
const MAX = 400;
type Entry = string;

let entries: Entry[] = [];
try {
  entries = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Entry[];
} catch {
  entries = [];
}
let saveTimer = 0;

export function soundLog(event: string, data: Record<string, unknown> = {}) {
  const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  const t = new Date();
  const time = `${t.toLocaleTimeString('en-GB')}.${String(t.getMilliseconds()).padStart(3, '0')}`;
  const extra = Object.entries(data)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v.slice(0, 40) : JSON.stringify(v)}`)
    .join(' ');
  entries.push(`${time} ${event} ${extra} [session=${s?.type ?? '-'} vis=${document.visibilityState}]`);
  if (entries.length > MAX) entries = entries.slice(-MAX);
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(entries));
    } catch {
      /* full: the log is not important enough */
    }
  }, 300);
}

/** Saves the log now (before the app restarts). */
export function flushSoundLog() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    /* ignore */
  }
}

export const getSoundLog = () =>
  [`${navigator.userAgent}`, `standalone=${(navigator as Navigator & { standalone?: boolean }).standalone ?? '-'}`, ...entries].join('\n');

export function clearSoundLog() {
  entries = [];
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
