// The big "no sound?" button: shows when a reading stopped because the iPad gave no sound
// (usually right after dictation). A tap starts the audio over and goes on from that sentence.
import { speech, useNoSound } from '../speech';

export function NoSoundButton() {
  const noSound = useNoSound();
  if (!noSound) return null;
  return (
    <div className="no-sound-bar" role="alert">
      <button className="btn btn-primary btn-huge no-sound-btn" onClick={() => speech.noSoundTap()}>
        🔇 אֵין קוֹל? לְחָצִי כָּאן
      </button>
    </div>
  );
}
