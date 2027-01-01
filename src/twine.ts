// Yellow string on the globe, drawn over the canvas with the same projection the globe library uses.
export type Spot = [lat: number, lng: number];
export type View = { phi: number; theta: number; zoom: number };
type Point = [number, number, number];
const RADIUS = 0.8, SVG = 'http://www.w3.org/2000/svg';

export const face = ([lat, lng]: Spot) => ({ phi: -Math.PI / 2 - (lng * Math.PI) / 180, theta: (lat * Math.PI) / 180 });
const unit = ([lat, lng]: Spot): Point => {
  const a = (lat * Math.PI) / 180, b = (lng * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)];
};
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const apart = (a: Spot, b: Spot) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b)))));
function project([x, y, z]: Point, { phi, theta, zoom }: View, size: number) {
  const across = Math.cos(phi) * x + Math.sin(phi) * z, toward = Math.cos(phi) * z - Math.sin(phi) * x;
  const up = Math.cos(theta) * y - Math.sin(theta) * toward, k = RADIUS * zoom;
  return { x: ((across * k + 1) / 2) * size, y: ((1 - up * k) / 2) * size, front: Math.sin(theta) * y + Math.cos(theta) * toward > 0 };
}
export const place = (at: Spot, view: View, size: number) => project(unit(at), view, size);

// Where to look from so that everyone shows, and how close.
export function fit(spots: Spot[], closest: number): View {
  const sum = spots.map(unit).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]), long = Math.hypot(...sum);
  const mid: Point = long > 0.1 ? [sum[0] / long, sum[1] / long, sum[2] / long] : unit(spots[0]);
  const center: Spot = [(Math.asin(mid[1]) * 180) / Math.PI, (Math.atan2(-mid[2], mid[0]) * 180) / Math.PI];
  const widest = Math.max(...spots.map((s) => apart(center, s)));
  const zoom = widest > 1 ? 1 : Math.min(closest, Math.max(1, 0.72 / Math.sin(Math.max(widest, 0.01))));
  return { ...face(center), zoom };
}
// The shortest string that reaches everyone: each new place is tied to the nearest one already on it.
export function tie(spots: Spot[]) {
  const links: [Spot, Spot][] = [], left = spots.slice(1), on = spots.slice(0, 1);
  while (left.length) {
    let best = [0, 0], near = Infinity;
    on.forEach((a, i) => left.forEach((b, j) => { const d = apart(a, b); if (d < near) { near = d; best = [i, j]; } }));
    const [next] = left.splice(best[1], 1);
    links.push([on[best[0]], next]); on.push(next);
  }
  return links;
}

const STEPS = 40;
// `drawn` goes from 0 to 1 while the string is being laid.
function strand([from, to]: [Spot, Spot], view: View, size: number, drawn: number) {
  const a = unit(from), b = unit(to), angle = apart(from, to), last = Math.round(STEPS * drawn);
  if (angle < 1e-4 || !last) return '';
  const ends = [project(a, view, size), project(b, view, size)], slack = Math.min(14, Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y) * 0.14);
  let path = '', pen = false;
  for (let i = 0; i <= last; i++) {
    const t = i / STEPS, p = Math.sin((1 - t) * angle) / Math.sin(angle), q = Math.sin(t * angle) / Math.sin(angle);
    const at = project([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q], view, size);
    if (at.front) path += `${pen ? 'L' : 'M'}${at.x.toFixed(1)} ${(at.y + slack * 4 * t * (1 - t)).toFixed(1)}`;
    pen = at.front;
  }
  return path;
}
export function drawTwine(svg: SVGSVGElement, links: [Spot, Spot][], pins: { at: Spot; className: string }[], view: View, size: number, drawn = 1) {
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  const d = links.map((l, i) => strand(l, view, size, Math.max(0, Math.min(1, drawn * links.length - i)))).join('');
  for (const line of svg.querySelectorAll('.strand')) line.setAttribute('d', d);
  const g = svg.querySelector('g')!;
  while (g.childElementCount > pins.length) g.lastElementChild!.remove();
  while (g.childElementCount < pins.length) { const c = document.createElementNS(SVG, 'circle'); c.setAttribute('r', '6'); g.appendChild(c); }
  pins.forEach(({ at, className }, i) => {
    const c = g.children[i], p = place(at, view, size);
    c.setAttribute('cx', p.x.toFixed(1)); c.setAttribute('cy', p.y.toFixed(1)); c.setAttribute('class', className); c.setAttribute('visibility', p.front ? 'visible' : 'hidden');
  });
}
