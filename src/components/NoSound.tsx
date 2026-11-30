// The big "no sound?" button: shows when a reading stopped because the iPad gave no sound
// (usually right after dictation). A tap starts the audio over and goes on from that sentence.
import { speech, useNoSound } from '../speech';

export function NoSoundButton() {
  const noSound = useNoSound();
  if (!noSound) return null;
  return (
    <div className={`no-sound-bar ${noSound}`} role={noSound === 'stopped' ? 'alert' : undefined}>
      <button
        className={`btn ${noSound === 'stopped' ? 'btn-primary btn-huge' : 'btn-big'} no-sound-btn`}
        // reading right after dictation: iOS may have taken the sound without the app knowing
        onClick={() => speech.noSoundTap()}
      >
        🔇 אֵין קוֹל? לְחָצִי כָּאן
      </button>
    </div>
  );
}
