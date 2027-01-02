export const NO_ANSWER = 'No answer';
// As many small notes as fit under the lid, even with long names. Another one drops in for each one taken out.
export const ROOM = 40;
export type Piece = { id: string; entry: string; question?: number };

export function pieces(entries: { id: string; answers?: string[] | null }[], questions: number, split: boolean): Piece[] {
  if (!split) return entries.map(({ id }) => ({ id, entry: id }));
  const rows = Array.from({ length: Math.max(1, questions) }, () => [] as Piece[]);
  for (const { id, answers } of entries) {
    let added = false;
    for (let question = 0; question < questions; question++) {
      if (answers !== undefined && (!answers?.[question] || answers[question] === NO_ANSWER)) continue;
      rows[question].push({ id: `${id}.${question}`, entry: id, question });
      added = true;
    }
    if (!added) rows[0].push({ id: `${id}.0`, entry: id, question: 0 });
  }
  return rows.flat();
}

export function inJar(all: Piece[], out: string[], room = ROOM): Piece[] {
  const taken = new Set(out);
  return all.filter((piece) => !taken.has(piece.id)).slice(0, room);
}

export function total(all: Piece[], room = ROOM): number {
  return Math.min(all.length, room);
}
