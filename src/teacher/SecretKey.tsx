// A saved key is shown hidden (only its last 4 characters), with "replace" to put in a new one.
import { useState } from 'react';

export const maskKey = (k: string) => `••••••••${k.slice(-4)}`;

export function SecretKey({
  saved,
  onSave,
  placeholder,
  id,
}: {
  saved: string;
  onSave: (key: string) => Promise<void> | void;
  placeholder?: string;
  id?: string;
}) {
  const [replacing, setReplacing] = useState(false);
  const [value, setValue] = useState('');

  if (saved && !replacing)
    return (
      <div className="key-row secret-key">
        <span className="masked-key" dir="ltr" aria-label="מפתח שמור">
          {maskKey(saved)}
        </span>
        <button className="btn btn-small" onClick={() => setReplacing(true)}>
          🔁 הַחְלָפָה
        </button>
      </div>
    );

  const save = async () => {
    const k = value.trim();
    if (!k) return;
    await onSave(k);
    setValue('');
    setReplacing(false);
  };

  return (
    <div className="key-row secret-key">
      <input
        id={id}
        className="text-input key-input"
        dir="ltr"
        type="password"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void save()}
      />
      <button className="btn btn-primary" disabled={!value.trim()} onClick={() => void save()}>
        💾 שְׁמִירָה
      </button>
      {saved && (
        <button
          className="btn btn-small"
          onClick={() => {
            setValue('');
            setReplacing(false);
          }}
        >
          בִּטּוּל
        </button>
      )}
    </div>
  );
}
