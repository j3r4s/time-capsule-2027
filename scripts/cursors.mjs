// Draws the site's cursors into src/cursors. Run it again after changing a shape: node scripts/cursors.mjs
// The PNGs are for browsers that don't take SVG cursors. They need ImageMagick.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const INK = '#14286f', SKIN = '#efbfb3', LINE = '#c58a80', YELLOW = '#ffd84a';
const finger = (x, y, w, h, turn = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w / 2}"${turn ? ` transform="rotate(${turn} ${x + w / 2} ${y + h})"` : ''}/>`;
const cuff = (() => {
  const cells = [0, 1, 2, 3].map((i) => `<path d="M${10.5 + i * 4} 24.4h2v5.6h-2z"/>`).join('') + '<path d="M10.5 26.2h16v2h-16z"/>';
  return { shape: '<rect x="10.5" y="24.4" width="16" height="5.6" rx="1"/>', cloth: `<rect x="10.5" y="24.4" width="16" height="5.6" rx="1" fill="#fff"/><g fill="#d5341f" fill-opacity=".62">${cells}</g>` };
})();
// One outline around the whole hand: everything once with a thick ink line, then again on top without it.
const hand = (shapes, lines) => `<g fill="${INK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round">${shapes}${cuff.shape}</g><g fill="${SKIN}">${shapes}</g>${cuff.cloth}<path d="${lines}" fill="none" stroke="${LINE}" stroke-width="1.1" stroke-linecap="round"/>`;
const thumb = (d) => `<path d="${d}"/>`;

const shapes = {
  arrow: `<path d="M5 4v20.5l5.4-4.6 3.5 7.6 4.3-2-3.5-7.5 7.1-.7z" fill="${YELLOW}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`,
  point: hand(finger(10.6, 2.6, 5, 18) + finger(15.4, 10, 4.5, 11) + finger(19.5, 10.8, 4.2, 10) + finger(23.3, 12.4, 3.7, 9)
    + '<path d="M10.6 14h16.4v5.5c0 2.6-1 3.7-1.8 5.4H12.6c-.5-1.6-2-2.8-2-5z"/>' + thumb('M11.6 21.6 6 16.4c-1.5-1.6.5-4 2.5-2.7l4 3z'), 'M15.5 13v4.2M19.7 13.2v4M23.5 14.2v3'),
  grab: hand(finger(9.9, 5, 4.3, 15, -9) + finger(14, 3, 4.4, 17, -2) + finger(18.3, 3.8, 4.3, 16, 4) + finger(22.3, 7, 3.8, 13, 11)
    + '<path d="M10.2 14.5 26 14c.5 5.3.2 7.4-1 10.9H12.6c-.5-1.6-2.4-3-2.4-5z"/>' + thumb('M11.6 22.4 4.4 16.6c-1.7-1.6.4-4.2 2.5-2.9l5.3 3.3z'), 'M14.1 13.6v3.2M18.5 13.2v3.4M22.7 13.8v3'),
  grabbing: hand(finger(10.2, 10.4, 4.5, 10) + finger(14.4, 9.4, 4.5, 11) + finger(18.6, 9.8, 4.3, 10) + finger(22.6, 11.2, 4, 9)
    + '<path d="M10.2 14.5h16.4v5c0 2.6-.8 3.7-1.6 5.4H12.6c-.5-1.6-2.4-2.8-2.4-5z"/>' + thumb('M11.4 21.4 8 18.4c-1.3-1.5-.2-4.2 2-3.6l3.4 1.2z'), 'M14.6 12.4v3.6M18.8 12.2v3.6M22.8 13v3'),
  text: ['5', '2.2'].map((w, i) => `<path d="M11.5 4.5Q16 4.5 16 8.5Q16 4.5 20.5 4.5M16 8.5v15M11.5 27.5Q16 27.5 16 23.5Q16 27.5 20.5 27.5" fill="none" stroke="${[INK, YELLOW][i]}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`).join(''),
};
for (const [name, body] of Object.entries(shapes)) {
  const file = `src/cursors/${name}`;
  writeFileSync(`${file}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${body}</svg>\n`);
  execFileSync('magick', ['-background', 'none', '-density', '768', `${file}.svg`, '-resize', '32x32', '-strip', `PNG32:${file}.png`]);
}
