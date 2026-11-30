// "Copy to answer": the text she selected (or the whole question) goes to the end of her written answer.
import { useRef, useState, type RefObject } from 'react';
import { stripNikud } from '../model';

// iPadOS may clear the selection when a button is tapped, so the last selection is remembered.
let last: { text: string; node: Node | null; at: number } = { text: '', node: null, at: 0 };
if (typeof document !== 'undefined')
  document.addEventListener('selectionchange', () => {
    const sel = document.getSelection();
    const text = sel?.toString() ?? '';
    if (text.trim()) last = { text, node: sel!.anchorNode, at: Date.now() };
  });

/** Adds text to the end of an answer, without nikud. */
export const appendText = (answer: string, add: string) => {
  const clean = stripNikud(add).replace(/\s+/g, ' ').trim();
  if (!clean) return answer;
  return answer.trim() ? `${answer.replace(/\s+$/, '')} ${clean}` : clean;
};

export function CopyToAnswer({
  area,
  wholeText,
  onCopy,
}: {
  area: RefObject<HTMLElement>; // only selections inside this part of the screen count
  wholeText: string; // copied when nothing is selected
  onCopy: (text: string) => void;
}) {
  const [done, setDone] = useState(false);
  const picked = useRef('');

  const takeSelection = () => {
    const sel = document.getSelection();
    const inArea = (n: Node | null) => !!n && !!area.current?.contains(n);
    if (sel && sel.toString().trim() && inArea(sel.anchorNode)) return sel.toString();
    if (last.text.trim() && inArea(last.node) && Date.now() - last.at < 15000) return last.text;
    return '';
  };

  return (
    <button
      className="btn btn-small copy-btn"
      // read the selection before the tap clears it
      onPointerDown={(e) => {
        e.preventDefault();
        picked.current = takeSelection();
      }}
      onClick={() => {
        const text = picked.current || takeSelection() || wholeText;
        picked.current = '';
        last = { text: '', node: null, at: 0 };
        document.getSelection()?.removeAllRanges();
        onCopy(text);
        setDone(true);
        window.setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? '✓ הוּעֲתַק לַתְּשׁוּבָה' : '📋 הַעְתָּקָה לַתְּשׁוּבָה'}
    </button>
  );
}
