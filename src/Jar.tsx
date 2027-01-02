import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import gsap from 'gsap';
import Matter from 'matter-js';
import { calm, paperColor } from './api.ts';
import { FLOOR, H, keepIn, LEFT, makeSlip, MOUTH, RIGHT, STEP, W, walls } from './physics.ts';
import { Hand, moveHand, Thumb, type Reach } from './Hand.tsx';
import { Lid } from './Lid.tsx';
import { MIDDLE, push, shakeOnce, still, type Motion } from './shake.ts';

// Real slips of paper in a real jar: DOM elements moved by Matter.js.
// The idea of driving page elements with physics comes from Fancy Components' Gravity (MIT, danielpetho/fancy).
const { Body, Composite, Constraint, Engine, Sleeping } = Matter;

// `mark` is there only on the paper, and on the jars, of whoever runs the site.
// `about` is only read out, to tell apart the notes of one person.
export type Slip = { id: string; text: string; about?: string; color: number; mark?: number };

// With `onOpen`, tapping a slip opens it. Dragging one never does.
// `total` counts the slips that are out as well, so the others keep their size. Long names can count for more.
export function Jar({ slips, total = slips.length, closed, mark, label, onOpen }: { slips: Slip[]; total?: number; closed: boolean; mark?: number; label: string; onOpen?: (id: string) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const lid = useRef<SVGSVGElement>(null);
  const held = useRef<HTMLDivElement>(null);
  const thumb = useRef<SVGSVGElement>(null);
  const hand = useRef<SVGSVGElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const shaking = useRef<{ motion: Motion; reach: Reach; heading: number; timeline: gsap.core.Timeline | null; trail: Motion[] }>({ motion: still(), reach: { side: 1, y: 0, tilt: 0, arm: 0 }, heading: Math.random() * 3, timeline: null, trail: [] });
  const sim = useRef<{ engine: Matter.Engine; bodies: Map<string, Matter.Body>; walls: Matter.Body[]; shut: boolean; wake: () => void; closeLid: (() => void) | null } | null>(null);
  const grab = useRef<Matter.Constraint | null>(null);
  const press = useRef({ id: 0, x: 0, y: 0, moved: false });
  const expected = useRef<string[]>([]);
  const looks = useRef(new Map<string, string>());
  expected.current = slips.map((s) => s.id);
  const size = total > 24 ? 'is-tiny' : total > 9 ? 'is-small' : '';

  useLayoutEffect(() => {
    const fit = () => stage.current!.style.setProperty('--fit', String(root.current!.clientWidth / W));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const engine = Engine.create({ enableSleeping: true });
    engine.gravity.y = 1.1;
    const bodies = new Map<string, Matter.Body>();
    let frame = 0, last = 0, debt = 0, visible = true;
    const place = () => bodies.forEach((body, id) => {
      const el = stage.current?.querySelector<HTMLElement>(`[data-slip="${id}"]`);
      if (el) { el.style.transform = `translate(${body.position.x}px, ${body.position.y}px) translate(-50%, -50%) rotate(${body.angle}rad)`; el.style.opacity = body.position.y > -30 ? '1' : '0'; }
    });
    const placeJar = () => {
      const { motion: m, reach, timeline } = shaking.current;
      held.current!.style.transform = `translate(${m.x}px, ${m.y}px) rotate(${m.turn}rad)`;
      shadow.current!.style.transform = `translateX(${m.x}px) scale(${1 + m.y / 140})`;
      moveHand([thumb.current, hand.current], m, reach, Boolean(timeline));
    };
    const step = () => {
      const s = shaking.current, { timeline, trail, motion } = s;
      if (timeline) {
        timeline.time(timeline.time() + STEP / 1000);
        trail.push({ ...motion });
        if (trail.length > 3) trail.shift();
        // The notes sleep until the hand has the jar.
        if (trail.length === 3 && timeline.time() > timeline.labels.held && timeline.time() < timeline.labels.down + 0.05) {
          bodies.forEach((b) => Sleeping.set(b, false));
          push(engine, bodies.values(), trail);
        }
        if (timeline.progress() === 1) { s.timeline = null; s.trail = []; }
      }
      Engine.update(engine, STEP);
      bodies.forEach(keepIn);
    };
    // The lid waits until every slip is inside, however slowly the device draws.
    let waiting = 0;
    const tryLid = () => {
      const s = sim.current;
      if (!s?.closeLid || bodies.size !== expected.current.length || !expected.current.every((id) => bodies.has(id))) return;
      if (++waiting < 400 && [...bodies.values()].some((b) => b.position.y < MOUTH + 14)) return;
      const close = s.closeLid;
      s.closeLid = null; waiting = 0;
      close();
    };
    const loop = (t: number) => {
      debt = Math.min(debt + (last ? t - last : STEP), 100);
      last = t;
      const moved = Boolean(shaking.current.timeline);
      for (; debt >= STEP; debt -= STEP) step();
      place();
      if (moved) placeJar();
      tryLid();
      // Stops completely once everything has settled, so an idle page uses no battery.
      const busy = grab.current || shaking.current.timeline || (sim.current?.closeLid && bodies.size) || [...bodies.values()].some((b) => !b.isSleeping);
      frame = busy && visible ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      if (calm() && !grab.current) { for (let i = 0; i < 500; i++) step(); place(); placeJar(); waiting = 400; tryLid(); return; }
      if (!frame && visible) { last = 0; frame = requestAnimationFrame(loop); }
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
    observer.observe(root.current!);
    sim.current = { engine, bodies, walls: [], shut: false, wake, closeLid: null };
    return () => { cancelAnimationFrame(frame); observer.disconnect(); Engine.clear(engine); sim.current = null; };
  }, []);

  const key = slips.map((s) => s.id).join();
  // Before the slips effect, so the mouth is open when a new slip falls in. A closed jar opens for each new slip, then closes again.
  useEffect(() => {
    const s = sim.current!, el = lid.current!, first = !s.walls.length, added = slips.some((x) => !s.bodies.has(x.id));
    if (closed && s.shut && !added) return;
    const build = (shut: boolean) => {
      s.walls.forEach((w) => Composite.remove(s.engine.world, w));
      s.walls = walls(shut);
      s.shut = shut;
      Composite.add(s.engine.world, s.walls);
      s.bodies.forEach((b) => { if (shut && b.position.y < MOUTH + 14) Body.setPosition(b, { x: W / 2, y: MOUTH + 14 }); Sleeping.set(b, false); });
      s.wake();
    };
    const away = { x: 74, y: -46, rotation: 15 }, on = { x: 0, y: 0, rotation: 0 };
    let tween: gsap.core.Tween | undefined;
    if (first) gsap.set(el, away);
    if (first || !closed || s.shut) build(false);
    if (!closed || added) {
      el.classList.add('is-off');
      if (!first) tween = gsap.to(el, { ...away, duration: calm() ? 0 : 0.35, ease: 'power2.out' });
    }
    if (closed) {
      s.closeLid = () => {
        tween?.kill();
        el.classList.remove('is-off');
        if (calm()) { gsap.set(el, on); build(true); return; }
        tween = gsap.to(el, { ...on, duration: 0.45, ease: 'power2.in', onComplete: () => build(true) });
      };
      s.wake();
    }
    return () => { s.closeLid = null; tween?.kill(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed, key]);

  // Slips are measured, so wait for the handwriting font before giving them a body.
  const [ready, setReady] = useState(false);
  useEffect(() => { document.fonts.load('550 17px "Shantell Sans Variable"').finally(() => setReady(true)); }, []);

  useEffect(() => {
    if (!ready) return;
    const s = sim.current!;
    s.bodies.forEach((body, id) => { if (!slips.some((x) => x.id === id)) { Composite.remove(s.engine.world, body); s.bodies.delete(id); } });
    // Many notes fall closer together, so nobody waits for the last one.
    let fresh = 0;
    const gap = Math.max(24, Math.min(46, 900 / slips.length));
    for (const slip of slips) {
      const old = s.bodies.get(slip.id);
      const look = `${slip.mark} ${size}`;
      if (old && looks.current.get(slip.id) === look) continue;
      looks.current.set(slip.id, look);
      const el = stage.current!.querySelector<HTMLElement>(`[data-slip="${slip.id}"]`)!;
      // Another special paper has another size, and a fuller jar has smaller notes. They change where they lie.
      if (old) { drop(); Composite.remove(s.engine.world, old); }
      const n = old ? 0 : fresh++;
      const body = old ? makeSlip(old.position.x, old.position.y, el.offsetWidth, el.offsetHeight, old.angle) : makeSlip(W / 2 + (Math.random() - 0.5) * 110, -20 - n * gap, el.offsetWidth, el.offsetHeight, (Math.random() - 0.5) * 0.8);
      s.bodies.set(slip.id, body);
      Composite.add(s.engine.world, body);
    }
    s.bodies.forEach((b) => Sleeping.set(b, false));
    s.wake();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready, size, slips.map((s) => s.mark).join()]);

  const point = (e: PointerEvent) => {
    const box = root.current!.getBoundingClientRect(), scale = box.width / W;
    return { x: Math.min(RIGHT - 8, Math.max(LEFT + 8, (e.clientX - box.left) / scale)), y: Math.min(FLOOR - 8, Math.max(MOUTH + 12, (e.clientY - box.top) / scale)) };
  };
  const pick = (e: PointerEvent<HTMLElement>, id: string) => {
    const s = sim.current, body = s?.bodies.get(id);
    const { timeline } = shaking.current;
    // While the hand has the jar, the notes can't be dragged, only tapped. They move on under the finger, so this doesn't wait for a click.
    if (timeline && timeline.time() < timeline.labels.down) {
      if (e.button) return;
      const { pointerId, clientX, clientY } = e, done = new AbortController();
      press.current.moved = true;
      for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (up) => {
        if (up.pointerId !== pointerId) return;
        done.abort();
        if (type === 'pointerup' && Math.hypot(up.clientX - clientX, up.clientY - clientY) < 6) onOpen?.(id);
      }, { signal: done.signal });
      return;
    }
    if (!s || !body || e.button) return;
    // A second finger takes over, so the first note falls instead of hanging in the air.
    drop();
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    s.bodies.forEach((b) => Sleeping.set(b, false));
    const p = point(e);
    grab.current = Constraint.create({ pointA: p, bodyB: body, pointB: { x: p.x - body.position.x, y: p.y - body.position.y }, stiffness: 0.12, damping: 0.1, length: 0 });
    Composite.add(s.engine.world, grab.current);
    s.wake();
  };
  const move = (e: PointerEvent) => {
    if (!grab.current || e.pointerId !== press.current.id) return;
    if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 6) press.current.moved = true;
    grab.current.pointA = point(e);
  };
  const drop = (e?: PointerEvent) => { if (e && e.pointerId !== press.current.id) return; if (grab.current && sim.current) Composite.remove(sim.current.engine.world, grab.current); grab.current = null; };
  const shake = () => {
    const s = sim.current!, now = shaking.current;
    drop();
    if (calm()) {
      s.bodies.forEach((b) => {
        Sleeping.set(b, false);
        Body.setVelocity(b, { x: (Math.random() - 0.5) * 16, y: -7 - Math.random() * 7 });
        Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.3);
      });
      s.wake();
      return;
    }
    if (!now.timeline) {
      // It comes from the nearer edge of the screen, or from either one if the jar is in the middle.
      const box = root.current!.getBoundingClientRect(), fit = box.width / W;
      const left = box.left / fit + LEFT, right = (document.documentElement.clientWidth - box.right) / fit + W - RIGHT;
      const side = (Math.abs(left - right) < 60 ? Math.random() < 0.5 : right < left) ? 1 : -1, gap = Math.max(0, side === 1 ? right : left);
      const steep = Math.min(24, Math.atan(150 / (gap + 60)) * 180 / Math.PI);
      now.reach = { side, y: MIDDLE.y - 20 + Math.random() * 45, tilt: -steep / 2 + Math.random() * steep * 1.5, arm: gap + 120 };
      now.motion = { ...still(), out: gap + 150 };
    }
    const { timeline, heading } = shakeOnce(now.motion, now.reach.arm + 30, now.heading);
    Object.assign(now, { timeline, heading });
    s.wake();
  };

  return (
    <div className="jar" ref={root}>
      <div className={`jar-stage ${size}`} ref={stage}>
        <div className="jar-shadow" ref={shadow} />
        <div className="jar-held" ref={held}>
        <Thumb ref={thumb} />
        <svg className="jar-glass" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <path d="M62 44h196v24c0 12 40 20 40 58v214c0 26-20 44-46 44H68c-26 0-46-18-46-44V126c0-38 40-46 40-58z" fill="#7f9ef2" fillOpacity=".42" stroke="#c9d7ff" strokeWidth="3" />
          <path d="M34 336c0 24 14 38 36 38h180c22 0 36-14 36-38" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="3" />
        </svg>
        <ul className="jar-slips" aria-label={label}>
          {slips.map((s) => (
            <li key={s.id} data-slip={s.id} className={`slip ${paperColor(s.color, s.mark)}`} onPointerDown={(e) => pick(e, s.id)} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop}
              // detail is 0 for the keyboard and screen readers, which never drag.
              onClick={(e) => { if (e.detail === 0 || !press.current.moved) onOpen?.(s.id); }}><span className="slip-paper" aria-hidden="true" />{onOpen ? <button type="button" aria-label={[s.text, s.about, s.mark !== undefined && 'made this website'].filter(Boolean).join(', ')}>{s.text}</button> : s.text}</li>
          ))}
        </ul>
        <svg className="jar-shine" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <path d="M44 138c0-18 8-26 18-32" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="8" strokeLinecap="round" />
          <path d="M44 162v120" stroke="#fff" strokeOpacity=".5" strokeWidth="8" strokeLinecap="round" />
          <path d="M280 300v30" stroke="#fff" strokeOpacity=".4" strokeWidth="6" strokeLinecap="round" />
          <path d="M60 52h200M60 62h200" stroke="#fff" strokeOpacity=".4" strokeWidth="2" />
        </svg>
        <Lid ref={lid} mark={mark} className="jar-lid is-off" />
        <Hand ref={hand} mark={mark} />
        </div>
      </div>
      {slips.length > 0 && <button type="button" className="quiet jar-shake" onClick={shake}>Shake the jar</button>}
    </div>
  );
}
