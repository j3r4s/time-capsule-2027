import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { calm, OPENING_DAY, paperColor } from './api.ts';

gsap.registerPlugin(useGSAP, ScrollTrigger);
// Turns a flap around its crease, seen from EYE pixels away. The flap only gets the shape it would have and stays flat
// on the page, so what covers what is plain stacking order. iPhones put the middle in front of flaps with real depth.
const EYE = 900;
gsap.registerPlugin({
  name: 'flapTurn',
  init(flap: HTMLElement, degrees: number) { Object.assign(this, { flap, degrees }); },
  render(ratio: number, { flap, degrees }: { flap: HTMLElement; degrees: number }) {
    const angle = (ratio * degrees * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle) / EYE;
    const height = flap.parentElement!.offsetHeight, crease = flap.matches('.paper-top') ? flap.offsetHeight : height - flap.offsetHeight;
    // Below zero the flap has passed the line of sight and shows its back.
    const scale = cos - (height / 2 - crease) * sin;
    flap.style.transform = angle ? `matrix3d(1,0,0,0,0,${scale.toFixed(6)},0,${(-sin).toFixed(8)},0,0,1,0,0,0,0,1)` : '';
    flap.classList.toggle('is-turned', scale < 0);
  },
});
// Keep to real time on slow devices, so sealing never drags.
gsap.ticker.lagSmoothing(0);

// A letter-fold: the bottom third turns up, then the top third turns down over it.
// `children` replaces the signature on the bottom third, and makes the paper readable by screen readers.
export function Paper({ question, answer, name, color, ref, children }: { question: string; color: string; answer: string; name: string; ref?: RefObject<HTMLDivElement | null>; children?: ReactNode }) {
  return (
    <div className={`paper ${color}`} ref={ref} aria-hidden={children ? undefined : true}>
      <div className="paper-third paper-top"><span className="paper-front">{question}</span><span className="paper-cover" aria-hidden="true"><span className="paper-back">{name}</span></span></div>
      <div className="paper-third paper-mid"><span className="paper-front hand">{answer}</span></div>
      <div className="paper-third paper-low">{children ? <span className="paper-front"><span>{children}</span></span> : <span className="paper-front hand">{name}</span>}<span className="paper-back" aria-hidden="true" /></div>
    </div>
  );
}

export function fold(paper: Element) {
  const q = gsap.utils.selector(paper);
  return gsap.timeline({ defaults: { ease: 'power2.inOut' } })
    .to(q('.paper-low'), { flapTurn: 178, duration: 0.45 })
    .to(q('.paper-top'), { flapTurn: -176, duration: 0.45 }, '>-0.12');
}

export type Note = { id: string; name: string; color: number; mark?: number; answers: { question: string; answer: string }[]; date?: string };

// A slip taken out of the jar and unfolded.
export function OpenNote({ note, onClose }: { note: Note; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), paper = useRef<HTMLDivElement>(null);
  const outside = useRef(false);
  const [page, setPage] = useState(0);
  const { question, answer } = note.answers[page];
  useLayoutEffect(() => {
    if (!box.current!.open) box.current!.showModal();
    if (calm()) return;
    const unfold = fold(paper.current!).progress(1).timeScale(1.6).reverse();
    return () => { unfold.revert(); };
  }, []);
  // Closing first gives focus back to the slip. The browser's own close event can come late, so nothing waits for it.
  const putBack = () => { box.current?.close(); onClose(); };
  return (
    <dialog className="note-open" ref={box} aria-label={`Note by ${note.name}`} onCancel={(e) => { e.preventDefault(); putBack(); }} onClose={onClose} data-lenis-prevent
      // Only a press that starts outside the paper closes it, not the end of a text selection.
      onPointerDown={(e) => { outside.current = e.target === box.current; }} onClick={(e) => { if (outside.current && e.target === box.current) putBack(); }}>
      <Paper ref={paper} question={question} answer={answer} name={note.name} color={paperColor(note.color, note.mark)}>Written by <b>{note.name}</b>{note.mark !== undefined && <><br />Made this website</>}{note.date && <><br />{note.date}</>}</Paper>
      <div className="note-actions">
        <button type="button" className="quiet" onClick={putBack}>Put it back</button>
        {note.answers.length > 1 && <button type="button" className="quiet" onClick={() => setPage((page + 1) % note.answers.length)}>Next answer</button>}
      </div>
    </dialog>
  );
}

const STEPS = [
  { title: 'Write your predictions', text: 'Everyone in the group answers the same questions, like who moves away first or who gets a new job.' },
  { title: 'Seal them', text: 'Your browser encrypts your answers and locks them until opening day. Until then nobody can read them, and that includes us and whoever made the jar.' },
  { title: 'Open the jar', text: `On opening day the link you already have shows everyone’s answers. For most jars that’s ${OPENING_DAY}.` },
];

// Phones and small tablets, where the paper and the text don't fit next to each other.
const NARROW = '(max-width: 859px) and (min-height: 300px), (min-height: 300px) and (max-height: 599px)';

export function HowItWorks() {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (calm()) return;
    const paper = root.current!.querySelector('.paper')!, steps = gsap.utils.toArray<HTMLElement>('.how-steps li', root.current);
    const media = gsap.matchMedia();
    // The section stays put until the paper is folded, then the page scrolls on. The text changes with each fold.
    media.add(NARROW, () => {
      root.current!.classList.add('is-held');
      gsap.set(steps.slice(1), { opacity: 0 });
      const swap = (from: number) => gsap.timeline().to(steps[from], { opacity: 0, y: -14, duration: 0.14 }).fromTo(steps[from + 1], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14 });
      gsap.timeline({ scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: 0.3 } })
        .to({}, { duration: 0.2 })
        .add(fold(paper))
        .add(swap(0), 0.3)
        .to(paper, { rotate: -7, scale: 0.86, duration: 0.3, ease: 'power2.out' }, '+=0.15')
        .add(swap(1), '<')
        .to({}, { duration: 0.35 });
      return () => root.current?.classList.remove('is-held');
    });
    media.add('(min-width: 860px) and (min-height: 600px)', () => {
      gsap.timeline({ scrollTrigger: { trigger: '.how-steps', start: 'top 55%', end: 'bottom 75%', scrub: 0.4 } })
        .to({}, { duration: 0.35 })
        .add(fold(paper))
        .to(paper, { rotate: -7, scale: 0.86, duration: 0.45, ease: 'power2.out' });
    });
  }, { scope: root });
  return (
    <section className="how" ref={root}>
      <div className="how-stage">
        <div className="how-paper"><Paper question="Who moves away first?" answer="Sam. To Lisbon. By May." name="Mia" color="paper-1" /></div>
        <ol className="how-steps">
          {STEPS.map((s) => <li key={s.title}><h2>{s.title}</h2><p>{s.text}</p></li>)}
        </ol>
      </div>
    </section>
  );
}
