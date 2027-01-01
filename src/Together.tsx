import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import createGlobe from 'cobe';
import gsap from 'gsap';
import { calm, paperColor, type Entry } from './api.ts';
import { drawTwine, middle, place, tie, type Spot, type View } from './twine.ts';

export type Person = Pick<Entry, 'id' | 'name' | 'color'> & { place: NonNullable<Entry['place']> };
const SHOWN = 3, ZOOM = 1.25; // fills the round frame, and stays the same wherever people are

// The group on a globe, tied together with string. Only people in the jar can see it.
export default function Together({ people }: { people: Person[] }) {
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);
  const groups = [...new Set(people.map((p) => p.place.city))].map((city) => { const who = people.filter((p) => p.place.city === city); return { city, who, at: who[0].place.at }; });
  const where = JSON.stringify(groups.map((g) => [g.city, g.at, g.who.map((w) => w.name + w.color)]));
  const view = useRef<View>({ phi: 0, theta: 0, zoom: ZOOM }), redraw = useRef((_turned?: boolean) => {});
  const drag = useRef<{ x: number; phi: number } | null>(null);

  // A new globe for a new set of places or a new size. Both are rare.
  useLayoutEffect(() => {
    const el = box.current!, spots = groups.map((g) => g.at as Spot), links = tie(spots), size = el.clientWidth, ratio = Math.min(devicePixelRatio, 2);
    view.current = { ...middle(spots), zoom: ZOOM };
    const tags = [...el.querySelectorAll<HTMLElement>('.tag')], string = { drawn: calm() ? 1 : 0 };
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    el.insertBefore(canvas, el.firstChild);
    let globe: ReturnType<typeof createGlobe> | undefined;
    try {
      globe = createGlobe(canvas, {
        devicePixelRatio: ratio, width: size * ratio, height: size * ratio, phi: view.current.phi, theta: view.current.theta, scale: ZOOM,
        shading: 0, dark: 0, diffuse: 1, mapSamples: 14_000, mapBrightness: 3, mapFade: 0.25,
        baseColor: [0.11, 0.24, 0.66], mapColor: [0.66, 0.76, 1], glowColor: [0.14, 0.31, 0.83], markerColor: [1, 0.85, 0.29], markers: [],
      });
    } catch { /* No WebGL: the names and the string still show. */ }
    // Each name sits above its pin if there is room. If not, it moves away from the crowd and hangs on a string of its own.
    const pins = spots.map((at) => place(at, view.current, size)), taken: DOMRect[] = [];
    const mid = { x: pins.reduce((sum, q) => sum + q.x, 0) / pins.length, y: pins.reduce((sum, q) => sum + q.y, 0) / pins.length };
    const hangs = tags.map((tag, i) => {
      const w = tag.offsetWidth, h = tag.offsetHeight, out = Math.atan2(pins[i].y - mid.y, pins[i].x - mid.x);
      const tries = [[0, -h / 2 - 13], [0, h / 2 + 13]];
      for (let far = 44; far < size * 0.6; far += 14) for (let turn = 0; turn < 16; turn++) {
        const angle = out + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * (Math.PI / 8);
        tries.push([Math.cos(angle) * (far + w / 2), Math.sin(angle) * (far + h / 2)]);
      }
      const spot = ([x, y]: number[]) => new DOMRect(pins[i].x + x - w / 2, pins[i].y + y - h / 2, w, h);
      const free = (r: DOMRect) => r.left > -10 && r.right < size + 10 && r.top > -30 && r.bottom < size + 30
        && !taken.some((t) => r.left < t.right + 6 && r.right + 6 > t.left && r.top < t.bottom + 6 && r.bottom + 6 > t.top)
        && !pins.some((q) => q.x > r.left - 9 && q.x < r.right + 9 && q.y > r.top - 9 && q.y < r.bottom + 9);
      const at = tries.find((t) => free(spot(t))) ?? tries[0];
      taken.push(spot(at));
      return { x: at[0], y: at[1], string: tries.indexOf(at) > 1 };
    });
    const leads = svg.current!.querySelector('.lead')!;
    redraw.current = (turned = false) => {
      const now = view.current;
      if (turned) globe?.update({ phi: now.phi, theta: now.theta });
      let lines = '';
      drawTwine(svg.current!, links, groups.map((g) => ({ at: g.at as Spot, className: paperColor(g.who[0].color) })), now, size, string.drawn);
      tags.forEach((tag, i) => {
        const p = place(spots[i], now, size), inside = Math.hypot(p.x - size / 2, p.y - size / 2) < size / 2;
        const { x, y, string: hung } = hangs[i], up = p.front && inside;
        tag.style.transform = `translate(${p.x + x}px, ${p.y + y}px) translate(-50%, -50%)`;
        tag.style.visibility = up ? 'visible' : 'hidden';
        if (up && hung) lines += `M${p.x} ${p.y}Q${p.x + x / 2} ${p.y + y / 2 + 8} ${p.x + x} ${p.y + y}`;
      });
      leads.setAttribute('d', lines);
    };
    redraw.current();
    let laying: gsap.core.Tween | undefined;
    const watch = new IntersectionObserver((list) => {
      if (laying || string.drawn || !list.some((e) => e.isIntersecting)) return;
      laying = gsap.to(string, { drawn: 1, duration: 0.5 + links.length * 0.25, ease: 'power1.inOut', onUpdate: () => redraw.current() });
    }, { threshold: 0.5 });
    watch.observe(el);
    return () => { watch.disconnect(); laying?.kill(); redraw.current = () => {}; globe?.destroy(); el.querySelectorAll('canvas').forEach((c) => (c.parentElement === el ? c : c.parentElement!).remove()); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [where, width]);
  useEffect(() => {
    const el = box.current!, first = el.clientWidth;
    const resized = new ResizeObserver(() => setWidth((old) => (old || el.clientWidth !== first ? el.clientWidth : old)));
    resized.observe(el);
    return () => resized.disconnect();
  }, []);

  return (
    <div className="together" ref={box} tabIndex={0} role="group" aria-label="Globe. Turn it with the left and right arrow keys."
      onKeyDown={(e) => { const way = e.altKey || e.metaKey || e.ctrlKey || e.shiftKey ? 0 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (way) { e.preventDefault(); view.current.phi += way * 0.2; redraw.current(true); } }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, phi: view.current.phi }; }}
      onPointerMove={(e) => { if (drag.current) { view.current.phi = drag.current.phi + (e.clientX - drag.current.x) / 180; redraw.current(true); } }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <svg ref={svg} className="twine" aria-hidden="true"><path className="lead" /><path className="strand" /><path className="strand" /><g /></svg>
      {groups.map((g) => (
        <div className="tag" key={g.city} aria-hidden="true">
          {g.who.slice(0, g.who.length > SHOWN ? SHOWN - 1 : SHOWN).map((w) => <span key={w.id} className={`slip ${paperColor(w.color)}`}>{w.name}</span>)}
          {g.who.length > SHOWN && <span className="slip paper-0">and {g.who.length - SHOWN + 1} more</span>}
        </div>
      ))}
      <ul className="sr">{people.map((p) => <li key={p.id}>{p.name}, {p.place.city}</li>)}</ul>
    </div>
  );
}
