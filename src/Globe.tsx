import { useEffect, useRef, useState } from 'react';
import createGlobe from 'cobe';
import gsap from 'gsap';
import { api, calm, COLORS, OPENING_DAY, YEAR } from './api.ts';
import { COUNTRIES } from './countries.ts';
import { drawTwine, tie } from './twine.ts';
import { opening } from './year.ts';

const CITIES: { name: string; at: [number, number]; zone: string }[] = [
  { name: 'Los Angeles', at: [34.05, -118.24], zone: 'America/Los_Angeles' },
  { name: 'New York', at: [40.71, -74.01], zone: 'America/New_York' },
  { name: 'São Paulo', at: [-23.55, -46.63], zone: 'America/Sao_Paulo' },
  { name: 'London', at: [51.51, -0.13], zone: 'Europe/London' },
  { name: 'Bratislava', at: [48.15, 17.11], zone: 'Europe/Bratislava' },
  { name: 'Mumbai', at: [19.08, 72.88], zone: 'Asia/Kolkata' },
  { name: 'Tokyo', at: [35.68, 139.69], zone: 'Asia/Tokyo' },
  { name: 'Auckland', at: [-36.85, 174.76], zone: 'Pacific/Auckland' },
];
const opensIn = (zone: string) => new Date(opening(YEAR)).toLocaleString('en', { timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const face = ([lat, lng]: [number, number]) => ({ phi: -Math.PI / 2 - (lng * Math.PI) / 180, theta: (lat * Math.PI) / 180 * 0.7 });
// Starts on the visitor's own side of the world, guessed from their clock.
const nearest = () => {
  const lng = -new Date().getTimezoneOffset() / 4;
  return CITIES.reduce((best, c, i) => (Math.abs(c.at[1] - lng) < Math.abs(CITIES[best].at[1] - lng) ? i : best), 0);
};

export default function Globe() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef({ phi: 0, theta: 0 });
  const redraw = useRef(() => {});
  const svg = useRef<SVGSVGElement>(null);
  const [city, setCity] = useState(nearest);
  const [from, setFrom] = useState<string[]>();
  // The string joins the cities in the list, and real countries once there are three.
  useEffect(() => { api<string[]>('GET', '/world').then((list) => setFrom(list.length > 2 ? list : []), () => setFrom([])); }, []);

  const globe = useRef<ReturnType<typeof createGlobe>>(undefined);
  const string = useRef(() => {});

  useEffect(() => {
    Object.assign(view.current, face(CITIES[city].at));
    const size = canvas.current!.clientWidth, ratio = Math.min(devicePixelRatio, 2);
    try {
      globe.current = createGlobe(canvas.current!, {
        devicePixelRatio: ratio, width: size * ratio, height: size * ratio, ...view.current,
        shading: 0, dark: 0, diffuse: 1, mapSamples: 14000, mapBrightness: 3, mapFade: 0.25,
        baseColor: [0.11, 0.24, 0.66], mapColor: [0.66, 0.76, 1], glowColor: [0.14, 0.31, 0.83], markerColor: [1, 0.85, 0.29],
        markers: CITIES.map((c) => ({ location: c.at, size: 0.045 })), markerElevation: 0,
      });
    } catch { return; } // No WebGL: the list of times still says everything.
    if (!canvas.current!.getContext('webgl2') && !canvas.current!.getContext('webgl')) globe.current = undefined; // cobe says nothing when it can't draw
    redraw.current = () => { globe.current?.update({ ...view.current }); string.current(); };
    return () => { redraw.current = () => {}; globe.current?.destroy(); globe.current = undefined; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The string lies over the same globe. The pins take the place of the city dots.
  useEffect(() => {
    if (!from || !globe.current) return;
    const spots = from.length ? from.map((c) => COUNTRIES.get(c)).filter((at) => at !== undefined) : CITIES.map((c) => c.at), links = tie(spots), laid = { drawn: calm() ? 1 : 0 };
    const pins = spots.map((at, i) => ({ at, className: `paper-${i % COLORS}` }));
    string.current = () => drawTwine(svg.current!, links, pins, { ...view.current, zoom: 1 }, canvas.current!.clientWidth, laid.drawn);
    globe.current.update({ markers: [] });
    string.current();
    let laying: gsap.core.Tween | undefined;
    const watch = new IntersectionObserver((list) => {
      if (!laying && !laid.drawn && list.some((e) => e.isIntersecting)) laying = gsap.to(laid, { drawn: 1, duration: 2.4, ease: 'power1.inOut', onUpdate: () => string.current() });
    }, { threshold: 0.5 });
    watch.observe(svg.current!);
    return () => { watch.disconnect(); laying?.kill(); string.current = () => {}; };
  }, [from]);

  const go = (i: number) => {
    setCity(i);
    const to = face(CITIES[i].at), turn = Math.PI * 2;
    to.phi = view.current.phi + ((((to.phi - view.current.phi) % turn) + turn * 1.5) % turn) - Math.PI;
    gsap.to(view.current, { ...to, duration: calm() ? 0 : 0.9, ease: 'power2.inOut', overwrite: true, onUpdate: () => redraw.current(), onComplete: () => redraw.current() });
  };
  const drag = useRef<{ x: number; phi: number } | null>(null);

  return (
    <section className="world">
      <div>
        <h2>Everyone opens it at the same time</h2>
        <p>Jars open at 12:00 UTC. Pick a city to see what time that is there on {OPENING_DAY}.{from && from.length > 0 && ` Predictions have come in from ${from.length} countries so far.`}</p>
        <ul className="cities">
          {CITIES.map((c, i) => (
            <li key={c.name}><button type="button" aria-pressed={i === city} onClick={() => go(i)}><span>{c.name}</span><span className="num">{opensIn(c.zone)}</span></button></li>
          ))}
        </ul>
      </div>
      <div className="globe-box">
      <canvas ref={canvas} className="globe" aria-hidden="true"
        onPointerDown={(e) => { gsap.killTweensOf(view.current); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, phi: view.current.phi }; }}
        onPointerMove={(e) => { if (drag.current) { view.current.phi = drag.current.phi + (e.clientX - drag.current.x) / 180; redraw.current(); } }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
      <svg ref={svg} className="twine" aria-hidden="true"><path className="strand" /><path className="strand" /><g /></svg>
      </div>
    </section>
  );
}
