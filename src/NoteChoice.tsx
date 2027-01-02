import { useId } from 'react';

function Slips({ count }: { count: number }) {
  return (
    <span className="note-choice-draw" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="slip paper-3"><span className="slip-paper" />Mia</span>
      ))}
    </span>
  );
}

export function NoteChoice({ split, busy, onPick }: { split: boolean; busy?: boolean; onPick: (split: boolean) => void }) {
  const name = useId();
  return (
    <fieldset className="note-choice" aria-busy={busy}>
      <legend>How do the notes go in?</legend>
      <label>
        <input type="radio" name={name} checked={split} onChange={() => { if (!busy) onPick(true); }} />
        <span className="note-choice-text">
          <b>One note per answer</b>
          <span>A separate slip for each answer.</span>
        </span>
        <Slips count={3} />
      </label>
      <label>
        <input type="radio" name={name} checked={!split} onChange={() => { if (!busy) onPick(false); }} />
        <span className="note-choice-text">
          <b>One note per person</b>
          <span>All of a person’s answers on one slip.</span>
        </span>
        <Slips count={1} />
      </label>
    </fieldset>
  );
}
