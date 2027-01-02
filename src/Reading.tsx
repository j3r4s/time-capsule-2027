import { useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import gsap from 'gsap';
import { calm, paperColor } from './api.ts';
import type { Note } from './Paper.tsx';

// Reading an open jar. A paper comes out of the jar and unfolds. The next one comes out when you're done with it,
// and the old one stays unfolded on a pile: next to the jar on a computer, under the new one on a phone.
type From = { x: number; y: number; width: number; turn: number };
// `out` has every paper that is out of the jar, the one being read last.
export type Read = { out: string[]; from?: From; question?: number };

const slipOf = (id: string) => document.querySelector<HTMLElement>(`.jar [data-slip="${id}"]`);
export function lift(id: string): From | undefined {
  const el = slipOf(id);
  if (!el) return;
  const box = el.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(el).transform);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: el.offsetWidth * (document.querySelector('.jar')!.clientWidth / 320), turn: (Math.atan2(m.b, m.a) * 180) / Math.PI };
}
// A hand takes the one on top. One that is still falling in comes last.
function topmost(ids: string[]) {
  const edge = document.querySelector('.jar')!.getBoundingClientRect().y;
  return ids.map((id) => { const y = slipOf(id)?.getBoundingClientRect().y ?? -Infinity; return { id, y: y > edge ? y : Infinity }; }).reduce((a, b) => (b.y < a.y ? b : a)).id;
}

const EYE = 900;
// Each part hangs on the one above it. Folded up, it lies on top of that one and shows its back.
function hang(part: HTMLElement, degrees: number) {
  const angle = (degrees * Math.PI) / 180, over = Math.cos(angle) < 0;
  part.style.transform = degrees ? `matrix3d(1,0,0,0,0,${Math.cos(angle).toFixed(5)},0,${(-Math.sin(angle) / EYE).toFixed(7)},0,0,1,0,0,0,0,1)` : '';
  part.classList.toggle('is-over', over);
  part.firstElementChild!.classList.toggle('is-turned', over);
}
function unfold(letter: Element) {
  const parts = [...letter.querySelectorAll<HTMLElement>('.part .part')], step = Math.min(0.11, 0.8 / parts.length);
  const line = gsap.timeline();
  parts.forEach((part, i) => { const at = { turn: 179 }; hang(part, 179); line.to(at, { turn: 0, duration: 0.28, ease: 'power2.out', onUpdate: () => hang(part, at.turn) }, i * step); });
  return line;
}

function Letter({ note, asked }: { note: Note; asked?: number }) {
  const parts: { className: string; content: ReactNode }[] = [
    ...note.answers.map(({ question, answer }, i) => ({
      className: i ? 'paper-mid' : 'paper-top',
      content: <><span>{question}</span> <span className="hand"><span className={i === asked ? 'is-asked' : undefined}>{answer}</span></span></>,
    })),
    { className: 'paper-low', content: <span><b>{note.name}</b>{note.mark !== undefined && <><br />Made this website</>}</span> },
  ];
  return parts.reduceRight<ReactNode>((below, { className, content }, i) => (
    <div className="part">
      <div className={`paper-third ${className}`}>
        <div className="paper-front">{content}</div>
        {i > 0 && <div className="paper-back" aria-hidden="true" />}
        {/* What shows while it is folded: the slip as it lies in the jar. */}
        {i === 1 && <div className="paper-top paper-cover" aria-hidden="true"><span className="paper-back">{note.name}</span></div>}
      </div>
      {below}
    </div>
  ), null);
}

export function Reading({ notes, read, onRead, onDone }: { notes: Note[]; read: Read; onRead: (read: Read) => void; onDone: () => void }) {
  const layer = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), pressed = useRef(false);
  const before = useRef<string[]>([]), folds = useRef(new Map<string, gsap.core.Timeline>()), moves = useRef(new Map<string, gsap.core.Timeline>()), busy = useRef(false);
  const thrown = useRef(0), drag = useRef<{ id: number; x: number; at: number; time: number; speed: number } | null>(null);
  const { out } = read, current = out.at(-1)!, left = notes.filter((n) => !out.includes(n.id)).map((n) => n.id);
  const el = (id: string) => layer.current!.querySelector<HTMLElement>(`[data-letter="${id}"]`)!;
  const wide = () => matchMedia('(min-width: 860px)').matches;

  // Letters are placed by the middle of their top edge.
  const open = (id: string) => {
    const { offsetWidth: w, offsetHeight: h } = el(id), { clientWidth, clientHeight } = layer.current!;
    const side = document.querySelector('.jar-page .side')!.getBoundingClientRect();
    return { x: (wide() ? side.x + side.width / 2 : clientWidth / 2) - w / 2, y: Math.max(el(id).matches('.own-3') ? 60 : wide() ? 32 : 24, (clientHeight - bar.current!.offsetHeight - h) / 2), rotation: 0, scale: 1 };
  };
  const pile = (id: string) => {
    const i = out.indexOf(id), { offsetWidth: w, offsetHeight: h } = el(id), { clientHeight, scrollTop } = layer.current!;
    // The same crooked place every time, so nothing jumps when the window changes.
    const odd = (n: number) => { const v = Math.sin((i + 1) * n) * 1000; return (v - Math.floor(v)) * 2 - 1; };
    const now = open(current), rotation = odd(12.9) * (wide() ? 9 : 5), lean = (rotation * Math.PI) / 180;
    // Never taller than the paper on top, or its text would stick out on both sides.
    const top = el(current).offsetHeight;
    let scale = Math.min(0.95, (clientHeight - 120) / h, (top * 0.95) / h), x = now.x + w / 2 + odd(78.2) * 9, y = now.y + top / 2 + odd(37.7) * 6;
    if (wide()) {
      const glass = document.querySelector('.jar-glass')!.getBoundingClientRect(), right = glass.x + glass.width * 0.93;
      scale = Math.max(0.24, Math.min(0.42, (now.x - right - 36) / w, 260 / h));
      x = (right + now.x) / 2 + odd(78.2) * 8; y = glass.y + glass.height * 0.94 - (h * scale) / 2 - (i % 12) * 3;
    }
    return { x: x + (Math.sin(lean) * h * scale) / 2 - w / 2, y: y - (Math.cos(lean) * h * scale) / 2 + scrollTop, rotation, scale };
  };
  const mouth = (id: string) => {
    const jar = document.querySelector('.jar')!.getBoundingClientRect(), w = el(id).offsetWidth;
    return { x: jar.x + jar.width / 2 - w / 2, y: Math.max(-130, jar.y - 30) + layer.current!.scrollTop, scale: 0.34, rotation: -6 };
  };
  const place = () => out.forEach((id) => { path(id); moves.current.delete(id); gsap.set(el(id), id === current ? open(id) : pile(id)); });
  const fit = () => layer.current!.style.setProperty('--bar', `${bar.current!.offsetHeight}px`);
  const show = () => { if (read.question !== undefined) layer.current?.querySelector('.is-now .is-asked')?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); };
  // While papers go back, nothing else can be taken out. On a phone the letter lies over the jar all the time.
  const hold = (on: boolean) => { busy.current = on; document.querySelector<HTMLElement>('.jar')!.inert = on || !wide(); };
  // A letter follows one path at a time, however fast someone taps.
  const path = (id: string) => {
    moves.current.get(id)?.kill();
    gsap.killTweensOf(el(id));
    const line = gsap.timeline();
    moves.current.set(id, line);
    return line;
  };

  useLayoutEffect(() => {
    const was = before.current, fresh = !was.includes(current), last = was.at(-1);
    before.current = out;
    layer.current!.scrollTop = 0;
    const letter = el(current);
    letter.focus({ preventScroll: true });
    fit();
    if (calm()) { place(); show(); return; }
    // The one that was read goes to the pile. On a phone it is thrown to the side first and slides back in under the new one.
    for (const id of out.slice(0, -1)) {
      if (id !== last) { gsap.to(el(id), { ...pile(id), duration: 0.4, overwrite: true }); continue; }
      const away = (thrown.current || (out.length % 2 ? 1 : -1)) * layer.current!.clientWidth, line = path(id);
      folds.current.get(id)?.play();
      if (!wide()) line.to(el(id), { x: away, rotation: Math.sign(away) * 16, duration: 0.24, ease: 'power2.in' });
      line.to(el(id), { ...pile(id), duration: wide() ? 0.55 : 0.34, ease: wide() ? 'power2.inOut' : 'power2.out' });
    }
    thrown.current = 0;
    if (!fresh) { path(current).to(letter, { ...open(current), duration: 0.45, ease: 'power2.inOut' }).add(show); return; }
    const w = letter.offsetWidth, top = letter.querySelector<HTMLElement>('.paper-third')!.offsetHeight, { from } = read, goal = open(current);
    // Folded, the cover hides the first answer, so both are the same height.
    letter.style.setProperty('--cover', `${top}px`);
    const fold = unfold(letter).pause().eventCallback('onComplete', show);
    folds.current.get(current)?.kill(); folds.current.set(current, fold);
    const size = from ? from.width / w : 0.3, seen = from && from.y > -40;
    const line = path(current).delay(last && !wide() ? 0.16 : 0);
    gsap.set(letter, { ...mouth(current), ...(seen && { x: from.x - w / 2, y: from.y - (top * size) / 2, scale: size, rotation: from.turn }), autoAlpha: 1 });
    if (seen) line.to(letter, { ...mouth(current), duration: 0.34, ease: 'power2.out' });
    line.to(letter, { ...goal, duration: 0.42, ease: 'power2.inOut' }).add(() => { fold.play(); }, '-=0.12');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out.join()]);

  useEffect(() => {
    const rest = [...document.querySelectorAll<HTMLElement>('.top, footer, .jar-page .side')], jar = document.querySelector<HTMLElement>('.jar')!;
    let later = 0;
    // A paper on its way out first gets where it was going.
    const again = () => {
      clearTimeout(later);
      if (busy.current) return;
      if ((moves.current.get(current)?.progress() ?? 1) < 1) { later = window.setTimeout(again, 150); return; }
      hold(false); fit(); place();
    };
    rest.forEach((x) => { x.inert = true; });
    hold(false);
    window.addEventListener('resize', again);
    // Zoomed in, a finger moves over the paper instead of throwing it.
    const view = window.visualViewport, zoom = () => layer.current?.style.setProperty('--touch', (view?.scale ?? 1) > 1.01 ? 'auto' : 'pan-y pinch-zoom');
    view?.addEventListener('resize', zoom);
    return () => { view?.removeEventListener('resize', zoom); clearTimeout(later); [...rest, jar].forEach((x) => { x.inert = false; }); window.removeEventListener('resize', again); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out.join()]);

  // Answers that unlock while their paper is out make it longer.
  const text = notes.map((n) => n.answers.map((a) => a.answer).join('\n')).join('\n\n'), texts = useRef(text);
  useLayoutEffect(() => {
    if (texts.current === text || busy.current) return;
    texts.current = text;
    out.forEach((id) => { folds.current.get(id)?.kill(); folds.current.set(id, unfold(el(id)).progress(1).pause()); });
    place(); show();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, out.join()]);

  useEffect(() => { const running = [folds.current, moves.current]; return () => running.forEach((all) => all.forEach((line) => line.kill())); }, []);

  const next = () => {
    if (busy.current || !left.length) return;
    const id = topmost(left);
    onRead({ ...read, out: [...out, id], from: lift(id) });
  };
  // Folds a paper up and drops it into the jar.
  const into = (id: string) => {
    const line = path(id), fold = folds.current.get(id) ?? unfold(el(id)).progress(1);
    fold.pause();
    // Settles too if something stops it halfway, so the buttons always work again.
    const done = new Promise((ready) => { line.eventCallback('onComplete', ready).eventCallback('onInterrupt', ready); });
    line.to(fold, { progress: 0, duration: 0.3, ease: 'power1.in' }).to(el(id), { ...mouth(id), duration: 0.32, ease: 'power2.inOut' }, 0.12).to(el(id), { y: '+=70', scale: 0.25, autoAlpha: 0, duration: 0.14, ease: 'power2.in' });
    return done;
  };
  const back = async () => {
    if (busy.current || out.length < 2) return;
    if (!calm()) { hold(true); await into(current); hold(false); }
    onRead({ ...read, out: out.slice(0, -1) });
  };
  const close = async () => {
    if (busy.current) return;
    hold(true);
    if (!calm()) {
      layer.current!.classList.add('is-closing');
      await Promise.all([...out].reverse().map((id, i) => gsap.delayedCall(Math.min(i * 0.07, 0.6), () => {}).then(() => into(id))));
    }
    onDone();
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') void close(); else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') void back(); else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

  // A finger throws the paper aside. A mouse can still select the text.
  const grab = (e: PointerEvent<HTMLElement>, id: string) => {
    if (e.pointerType === 'mouse' || id !== current || busy.current || drag.current || (window.visualViewport?.scale ?? 1) > 1.01) return;
    drag.current = { id: e.pointerId, x: e.clientX, at: e.clientX, time: e.timeStamp, speed: 0 };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const by = e.clientX - d.x;
    if (Math.abs(by) < 6) return;
    if (!e.currentTarget.hasPointerCapture(d.id)) e.currentTarget.setPointerCapture(d.id);
    d.speed = (e.clientX - d.at) / Math.max(1, e.timeStamp - d.time); d.at = e.clientX; d.time = e.timeStamp;
    gsap.killTweensOf(e.currentTarget);
    gsap.set(e.currentTarget, { ...open(current), x: open(current).x + by, rotation: by / 22 });
  };
  const release = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    const by = d.at - d.x;
    if (e.type === 'pointerup' && left.length && (Math.abs(by) > 90 || (Math.abs(by) > 24 && Math.abs(d.speed) > 0.5))) { thrown.current = Math.sign(by); next(); } else if (by) gsap.to(e.currentTarget, { ...open(current), duration: calm() ? 0 : 0.5, ease: 'back.out(1.8)' });
  };

  const putBack = <button type="button" className={left.length ? 'quiet' : 'button'} onClick={close}>{out.length > 1 ? 'Put all back' : 'Put it back'}</button>;
  return (
    <div className="reading" ref={layer} role="region" aria-label="Reading the papers" data-lenis-prevent onScroll={() => out.slice(0, -1).forEach((id) => { if (!gsap.isTweening(el(id))) gsap.set(el(id), pile(id)); })}>
      <div className="reading-shade" onPointerDown={() => { pressed.current = true; }} onClick={() => { if (pressed.current) void close(); pressed.current = false; }} />
      {out.map((id) => {
        const note = notes.find((n) => n.id === id)!, now = id === current;
        return (
          <article key={id} data-letter={id} className={`letter paper ${paperColor(note.color, note.mark)}${now ? ' is-now' : ''}`} tabIndex={-1} aria-label={`${note.name}’s paper`} aria-hidden={!now}
            onClick={now ? undefined : back} onPointerDown={(e) => grab(e, id)} onPointerMove={move} onPointerUp={release} onPointerCancel={release}>
            <Letter note={note} asked={read.question} />
          </article>
        );
      })}
      <div className="reading-actions" ref={bar}>
        {left.length > 0 && putBack}
        {out.length > 1 && <button type="button" className="quiet" onClick={back}>Previous</button>}
        {left.length > 0 ? <button type="button" className="button" onClick={next}>Next paper</button> : putBack}
        <p className="small" role="status">{left.length ? `${left.length} left in the jar` : 'That was the last one'}{left.length > 0 && <span className="swipe">. Swipe for the next one.</span>}</p>
      </div>
    </div>
  );
}
