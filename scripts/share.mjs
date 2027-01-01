// Draws the link preview picture for every year from the one for 2027: node scripts/share.mjs
// Run it again after raising LAST in src/year.ts. It needs ImageMagick.
import { execFileSync } from 'node:child_process';
import { FIRST, LAST } from '../src/year.ts';

const magick = (...args) => execFileSync('magick', args, { encoding: 'utf8' });
const FONT = 'node_modules/@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2';
// Where the year stands in the picture, left of the jar.
const box = { left: 48, top: 143, width: 708, height: 222 };
for (let year = FIRST + 1; year <= LAST; year++) {
  magick(`public/share/${FIRST}.png`, '-fill', '#2450d3', '-draw', 'polygon 40,136 772,136 772,212 762,240 762,372 40,372',
    '(', '-background', 'none', '-fill', 'white', '-font', FONT, '-pointsize', '400', '-kerning', '-4', `label:${year}`, '-trim', '+repage', '-resize', `${box.width}x${box.height}`, ')',
    '-gravity', 'northwest', '-geometry', `+${box.left}+${box.top}`, '-composite', '-strip', `PNG24:public/share/${year}.png`);
}
