// The big "no sound?" button: shows when a reading stopped because the iPad gave no sound
// (usually right after dictation). A tap starts the audio over and goes on from that sentence.
import { speech, useNoSound, useNoSoundTaps } from '../speech';

export function NoSoundButton() {
  const noSound = useNoSound();
  const taps = useNoSoundTaps();
  if (!noSound) return null;
  return (
    <div className={`no-sound-bar ${noSound}`} role={noSound === 'stopped' ? 'alert' : undefined}>
      <button
        className={`btn ${noSound === 'stopped' ? 'btn-primary btn-huge' : 'btn-big'} no-sound-btn`}
        // reading right after dictation: iOS may have taken the sound without the app knowing
        onClick={() => speech.noSoundTap()}
      >
        {taps >= 2 ? '🔄 עֲדַיִן אֵין קוֹל? לְחָצִי לְרַעֲנוּן (הַתְּשׁוּבוֹת שְׁמוּרוֹת)' : '🔇 אֵין קוֹל? לְחָצִי כָּאן'}
      </button>
    </div>
  );
}
