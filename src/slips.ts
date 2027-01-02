// The notes of a jar: one for each person, or one for each of their answers.
export type Piece = { id: string; entry: string; question?: number };

// All first answers, then all second ones, so the notes of one person don't come one after another.
// The ids never depend on the answers, so a note stays the same one while answers unlock.
export function pieces(entries: { id: string }[], questions: number, split: boolean): Piece[] {
  if (!split) return entries.map(({ id }) => ({ id, entry: id }));
  return Array.from({ length: questions }, (_, question) => entries.map(({ id }) => ({ id: `${id}.${question}`, entry: id, question }))).flat();
}

// About how wide a small note is, counted in letters. Longer names are cut off.
const width = (name: string) => Math.min(name.length, 17) + 2.5;

// How many of the notes fit under the lid. Everyone always has at least one. Another one drops in for each one taken out.
export function fitting(names: string[], people: number): number {
  let count = 0, used = 0;
  while (count < Math.min(names.length, 40) && (used += width(names[count])) <= 420) count++;
  return Math.max(count, Math.min(names.length, people));
}

// Long names fill the jar like more notes would, so they get small earlier.
export const crowd = (names: string[]) => Math.max(names.length, Math.ceil(names.reduce((sum, name) => sum + width(name), 0) / 8.3));

export function inJar(all: Piece[], out: string[], room: number): Piece[] {
  const taken = new Set(out);
  return all.filter((piece) => !taken.has(piece.id)).slice(0, room);
}
