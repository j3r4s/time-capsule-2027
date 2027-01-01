// The year moves on by itself when that year's jars open. The address stays the same.
export const SITE = 'https://jar.srnk1.eu';
// Where the site lived until January 1, 2027. Links to it still work, see src/move.ts.
export const OLD_SITE = 'https://2027.srnk1.eu';
// Stays the same every year, so mail apps and contacts keep recognizing it. Has to match MAIL_FROM in wrangler.jsonc.
export const SENDER = 'jar@mail.srnk1.eu';
export const MOVED = Date.UTC(2027, 0, 2);
// Every year from FIRST to LAST has a link preview picture in public/share (scripts/share.mjs).
export const FIRST = 2027, LAST = 2036;
// Noon UTC on December 31. Most jars of that year open then.
export const opening = (year: number) => Date.UTC(year, 11, 31, 12);
// Noon UTC on January 31. Nobody can add to that year's jars afterwards.
export const closing = (year: number) => Date.UTC(year, 0, 31, 12);
export function yearAt(ms: number) {
  const year = new Date(ms).getUTCFullYear();
  return Math.max(FIRST, ms >= opening(year) ? year + 1 : year);
}
// Settings and index.html say YEAR where the year goes.
export const fill = (text: string, year: number) => text.replaceAll('YEAR', String(year));
