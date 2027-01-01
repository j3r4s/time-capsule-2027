// The site has one address per year, like 2027.srnk1.eu, and moves on by itself when that year's jars open.
// Every year from FIRST to LAST needs a route in wrangler.jsonc and a picture in public/share (scripts/share.mjs).
export const FIRST = 2027, LAST = 2036;
// Noon UTC on December 31. Most jars of that year open then.
export const opening = (year: number) => Date.UTC(year, 11, 31, 12);
// Noon UTC on January 31. Nobody can add to that year's jars afterwards.
export const closing = (year: number) => Date.UTC(year, 0, 31, 12);
export function yearAt(ms: number) {
  const year = new Date(ms).getUTCFullYear();
  return Math.min(LAST, Math.max(FIRST, ms >= opening(year) ? year + 1 : year));
}
// Settings and index.html say YEAR where the year goes.
export const fill = (text: string, year: number) => text.replaceAll('YEAR', String(year));
