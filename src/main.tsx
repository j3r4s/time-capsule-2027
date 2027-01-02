import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import gsap from 'gsap';
import Lenis from 'lenis';
import { api, calm, COLORS, claimSaved, day, fetchJar, paperColor, jarLink, NoKey, OPENING_DAY, personalLink, readJar, saved, sealEntry, sealJar, tokens, YEAR, type Account, type Capsule, type Entry } from './api.ts';
import { forgetVault, PASSWORD_MIN, setVaultPassword, signInWithPassword, signUp, syncVault, unlockVault, type Vault } from './vault.ts';
import { addPasskey, canPasskey, signInWithPasskey } from './passkey.ts';
import { counting, failed, go, seen, watchExits } from './track.ts';
import { newKey } from './crypto.ts';
import { moving } from './move.ts';
import { closing, OLD_SITE, SENDER } from './year.ts';
import { Jar } from './Jar.tsx';
import { fold, HowItWorks, OpenNote, Paper, type Note } from './Paper.tsx';
import { NoteChoice } from './NoteChoice.tsx';
import { crowd, fitting, inJar, pieces, type Piece } from './slips.ts';
import { lift, Reading, type Read } from './Reading.tsx';
import { Lid } from './Lid.tsx';
import { Privacy, Report, Terms } from './Legal.tsx';
import '@fontsource/bagel-fat-one/latin.css';
import '@fontsource/bagel-fat-one/latin-ext.css';
import '@fontsource-variable/hanken-grotesk';
import '@fontsource-variable/shantell-sans';
import './style.css';

const Globe = lazy(() => import('./Globe.tsx'));
const Stats = lazy(() => import('./Stats.tsx'));
const STARTERS = ['Who moves away first?', 'Who gets a new job?', 'What are we all sick of?'];
// Example notes for the home page: slip, question, prediction, who wrote it, when. Five of them fill the jar.
const EXAMPLES = [
  ['Leo gets\na dog', 'What will Leo finally do?', 'Get a dog. A big one.', 'Jo', 30],
  ['we all\nrun a 5k', 'What do we do together?', 'We all run a 5k. Slowly.', 'Mia', 29],
  ['Sam moves\nto Lisbon', 'Who moves away first?', 'Sam. To Lisbon. By May.', 'Mia', 28],
  ['two\nweddings', 'How many weddings will we go to?', 'Two, and one is a surprise.', 'Sam', 29],
  ['Mia\nquits', 'Who gets a new job?', 'Mia quits and opens a bakery.', 'Sam', 27],
  ['Jo goes\nblond', 'Who changes the most?', 'Jo goes blond and regrets it.', 'Leo', 30],
  ['no one\ncooks', 'What do we never learn?', 'Cooking. We order pizza again.', 'Ana', 28],
  ['Ana gets\na tattoo', 'Who does something wild?', 'Ana gets a tattoo of a goose.', 'Ben', 26],
  ['Ben\ndrives', 'What finally happens?', 'Ben passes his driving test.', 'Ana', 27],
  ['no more\ngroup trip', 'What are we all sick of?', 'Planning the trip we never take.', 'Leo', 26],
] as const;
function pickExamples() {
  const left = EXAMPLES.map((e, i) => ({ id: `s${i}`, text: e[0], name: e[3], date: `December ${e[4]}, ${YEAR - 1}`, answers: [{ question: e[1], answer: e[2] }] }));
  const colors = Array.from({ length: COLORS }, (_, i) => i), take = <T,>(from: T[]) => from.splice(Math.floor(Math.random() * from.length), 1)[0];
  return Array.from({ length: 5 }, () => ({ ...take(left), color: take(colors) }));
}
const message = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

function Shell({ children, me }: { children: ReactNode; me: Account | null | undefined }) {
  return (
    <>
      <header className="top">
        <a href="/" className="brand"><img src="/icon.svg" alt="" width="28" height="28" />The {YEAR} jar</a>
        {me !== undefined && <a href="/account">{me ? 'My jars' : 'Sign in'}</a>}
      </header>
      <main>{children}</main>
      <footer className="foot"><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/report">Report a jar</a></nav><span>Most jars open {OPENING_DAY}</span></footer>
    </>
  );
}

// Handles the busy state and error text that every form here needs.
function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await work(); } catch (err) { setError(message(err)); failed(); } finally { setBusy(false); }
  };
  return { busy, run, error: <p className="error" role="alert">{error}</p> };
}

function Confirm({ label, ask, busy, onYes }: { label: string; ask: string; busy: boolean; onYes: () => void }) {
  const [armed, setArmed] = useState(false);
  if (!armed) return <button type="button" className="quiet" onClick={() => setArmed(true)}>{label}</button>;
  return <span className="confirm" role="group" aria-label={label}>{ask} <button type="button" className="quiet" disabled={busy} onClick={onYes}>Yes, do it</button> <button type="button" className="quiet" autoFocus onClick={() => setArmed(false)}>Keep it</button></span>;
}

// Counts a part of the page once someone scrolls to it.
function useReached(parts: Record<string, string>) {
  useEffect(() => {
    const watch = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) seen((e.target as HTMLElement).dataset.step!); }), { threshold: 0.25 });
    for (const [selector, step] of Object.entries(parts)) document.querySelectorAll<HTMLElement>(selector).forEach((el) => { el.dataset.step = step; watch.observe(el); });
    return () => watch.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function Home() {
  const [notes] = useState(pickExamples);
  const [open, setOpen] = useState<Note | null>(null);
  useEffect(() => seen('home'), []);
  useReached({ '.how-steps li:nth-child(2)': 'home_how', '.world-part': 'home_world', '.last': 'home_end' });
  useEffect(() => {
    if (calm()) return;
    const lenis = new Lenis({ autoRaf: true, anchors: true });
    return () => lenis.destroy();
  }, []);
  return (
    <>
      <section className="hero">
        <h1 className="sr">What will {YEAR} do to your friends?</h1>
        <div className="words what" aria-hidden="true">What will</div>
        <div className="digits a" aria-hidden="true"><span>{String(YEAR).slice(0, 2)}</span></div>
        <div className="digits b" aria-hidden="true"><span>{String(YEAR).slice(2)}</span></div>
        <div className="words do" aria-hidden="true">do to your<span> friends?</span></div>
        <div className="words friends" aria-hidden="true">friends?</div>
        <p className="lead">Everyone drops in a guess. On {OPENING_DAY} you open the jar and see who was right.</p>
        <div className="go"><a className="button" href="/new">Make a jar</a><p className="small">It’s free and you don’t need an account</p></div>
        <Jar slips={notes} closed label="Example predictions" onOpen={(id) => setOpen(notes.find((n) => n.id === id)!)} />
      </section>
      {open && <OpenNote note={open} onClose={() => setOpen(null)} />}
      <HowItWorks />
      {/* The globe loads later. This part is there from the start, so reaching it can be counted. */}
      <div className="world-part"><Suspense fallback={<div className="world-wait" />}><Globe /></Suspense></div>
      <section className="last">
        <h2>Make one before the year gets going</h2>
        <p>You can add predictions until {day(closing(YEAR), 'UTC')}.</p>
        <a className="button" href="/new">Make a jar</a>
      </section>
    </>
  );
}

function NewJar() {
  const [title, setTitle] = useState('');
  const next = useRef(STARTERS.length);
  const [rows, setRows] = useState(STARTERS.map((value, id) => ({ id, value })));
  const [added, setAdded] = useState(-1);
  const [date, setDate] = useState(`${YEAR}-12-31`);
  const [split, setSplit] = useState(true);
  useEffect(() => seen('new'), []);
  const { busy, run, error } = useTask();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const key = newKey(), openAt = Date.parse(`${date}T12:00:00Z`);
      const { id, ownerToken } = await api<{ id: string; ownerToken: string }>('POST', '/capsules', { data: await sealJar(key, title, rows.map((r) => r.value), openAt), openAt, split });
      saved.set(id, { key, ownerToken });
      seen('jar_made');
      go(jarLink(id, key));
    });
  };
  return (
    <form className="sheet" onSubmit={submit}>
      <h1>Make a jar</h1>
      <label htmlFor="title">What do you call your group?</label>
      <input id="title" value={title} onChange={(e) => { setTitle(e.target.value); seen('new_edited'); }} maxLength={60} required autoComplete="off" placeholder="The Sunday football crew" />
      <fieldset>
        <legend>Questions everyone answers</legend>
        {rows.map((r, i) => (
          <div className="row" key={r.id}>
            <input value={r.value} aria-label={`Question ${i + 1}`} maxLength={120} required autoComplete="off" autoFocus={r.id === added} onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x)))} />
            {rows.length > 1 && <button type="button" className="remove" aria-label={`Remove question ${i + 1}`} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>}
          </div>
        ))}
        {rows.length < 8 && <button type="button" className="quiet" onClick={() => { const id = next.current++; setAdded(id); setRows([...rows, { id, value: '' }]); }}>Add a question</button>}
      </fieldset>
      <NoteChoice split={split} onPick={setSplit} />
      <label htmlFor="opens">When should it open?</label>
      <input id="opens" type="date" value={date} min={new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)} max={`${YEAR + 1}-12-31`} required onChange={(e) => setDate(e.target.value)} aria-describedby="opens-hint" />
      <p className="hint" id="opens-hint">Jars are meant to open on {OPENING_DAY}, so keep that date unless you have a reason to change it. You can’t move it later, because everyone’s answers are locked to it.</p>
      {error}
      <button className="button" disabled={busy}>Make the jar</button>
      <p className="small">You choose who gets in. We can’t read the name or the questions, because your browser encrypts them first. You have to be 16 or older, and by making a jar you accept the <a href="/terms">terms</a>.</p>
    </form>
  );
}

function Join({ c, asOwner, onSealed }: { c: Capsule; asOwner: boolean; onSealed: (paper: { name: string; answer: string }, id: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [answers, setAnswers] = useState(c.questions.map(() => ''));
  const last = useRef<{ words: string } & Awaited<ReturnType<typeof sealEntry>> | null>(null);
  useEffect(() => seen(asOwner ? 'own_shown' : 'join_shown'), [asOwner]);
  const { busy, run, error } = useTask();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      // Pressing the button again with the same words sends the same entry, so nobody ends up in the jar twice.
      const words = JSON.stringify([name, answers]);
      if (last.current?.words !== words) last.current = { words, ...await sealEntry(saved.get(c.id).key ?? location.hash.slice(1), c.id, name, answers, c.openAt) };
      const { body, recovery } = last.current;
      await api('POST', `/capsules/${c.id}/entries`, counting() ? { ...body, count: true } : body, tokens(c.id), 2);
      saved.set(c.id, { entryId: body.id, entryToken: body.token, recovery });
      seen(asOwner ? 'own_sealed' : 'join_sent');
      await onSealed({ name, answer: answers[0] }, body.id);
    });
  };
  return (
    <form className="sheet" onSubmit={submit}>
      <label htmlFor="name">Your first name</label>
      <input id="name" className="hand" value={name} onChange={(e) => { setName(e.target.value); seen(asOwner ? 'own_started' : 'join_started'); }} maxLength={30} required autoComplete="given-name" />
      {c.questions.map((q, i) => (
        <div key={i}>
          <label htmlFor={`a${i}`}>{q}</label>
          <textarea id={`a${i}`} className="hand" rows={2} maxLength={200} required value={answers[i]} onChange={(e) => setAnswers(answers.map((a, j) => (j === i ? e.target.value : a)))} />
        </div>
      ))}
      {error}
      <button className="button" disabled={busy}>Seal my predictions</button>
      <p className="small">{asOwner ? '' : 'Whoever made this jar will see your name and decide whether to let you in. '}Your browser encrypts your answers before sending them. They stay locked until {day(c.openAt)}, and nobody can open them sooner. You have to be 16 or older, and by sealing them you accept the <a href="/terms">terms</a>. <a href="/privacy">How we handle your data</a></p>
    </form>
  );
}

function Countdown({ c, onOpen }: { c: Capsule; onOpen: () => void }) {
  const [skew] = useState(() => c.now - Date.now());
  const [left, setLeft] = useState(() => c.openAt - c.now);
  useEffect(() => {
    const timer = setInterval(() => setLeft(c.openAt - Date.now() - skew), 1000);
    return () => clearInterval(timer);
  }, [c.openAt, skew]);
  const done = left <= 0;
  useEffect(() => { if (done) { const t = setTimeout(onOpen, 1000), again = setInterval(onOpen, 5000); return () => { clearTimeout(t); clearInterval(again); }; } }, [done, onOpen]);
  const s = Math.max(0, Math.floor(left / 1000)), two = (n: number) => String(n).padStart(2, '0'), days = Math.floor(s / 86400);
  if (done) return <p className="count" role="status">Opening the jar</p>;
  return (
    <p className="count" role="timer"><span className="count-days">{days}</span><span>{days === 1 ? 'day' : 'days'} and <span className="num">{two(Math.floor(s / 3600) % 24)}:{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</span> to go</span></p>
  );
}

function CopyLink({ label, link, title }: { label: string; link: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null), id = title ? 'link' : 'own-link';
  const send = Boolean(title) && typeof navigator.share === 'function';
  const share = async () => {
    try {
      if (send) { await navigator.share({ title: `The ${YEAR} jar`, text: `What will ${YEAR} do to us? Add your predictions to ${title}.`, url: link }); return seen('link_shared'); }
      await navigator.clipboard.writeText(link);
      seen(title ? 'link_shared' : 'personal_link');
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch (err) { if ((err as Error).name !== 'AbortError') field.current?.select(); }
  };
  return (
    <div className="share">
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={field} readOnly value={link} onFocus={(e) => e.target.select()} />
      <button type="button" className={title ? 'button' : 'button second'} onClick={share}>{send ? 'Send the link' : copied ? 'Link copied' : title ? 'Copy the link' : 'Copy my personal link'}</button>
    </div>
  );
}

function Waiting({ c, reload }: { c: Capsule; reload: () => Promise<void> }) {
  const { busy, run, error } = useTask();
  const people = c.entries.filter((e) => !e.approved);
  if (!people.length) return null;
  const act = (method: string, path: string) => run(async () => { await api(method, `/capsules/${c.id}/entries/${path}`, undefined, tokens(c.id)); await reload(); });
  return (
    <section className="waiting">
      <h2>{people.length === 1 ? 'Someone wants to join' : `${people.length} people want to join`}</h2>
      <p>Anyone with the link can type any name, so ask them if you’re not sure it’s really them. Everyone you let in can read all the answers once the jar opens.</p>
      <ul>{people.map((e) => (
        <li key={e.id}><span className="written">{e.name}</span>
          <span className="choices"><button type="button" className="button" disabled={busy} aria-label={`Let ${e.name} in`} onClick={() => { seen('let_in'); void act('POST', `${e.id}/approve`); }}>Let in</button>
            <button type="button" className="quiet" disabled={busy} aria-label={`Turn ${e.name} away and delete their predictions`} onClick={() => act('DELETE', e.id)}>Turn away</button></span></li>
      ))}</ul>
      {error}
    </section>
  );
}

type VaultProps = { me: Account | null | undefined; vault: Vault | undefined; sync: () => Promise<Vault> };

function JarPage({ id, me, vault, sync }: { id: string } & VaultProps) {
  const [c, setC] = useState<Capsule | null>(null);
  const [gone, setGone] = useState<{ text: string; noKey: boolean }>();
  const [flying, setFlying] = useState<{ name: string; answer: string; color: string } | null>(null);
  const [justSealed, setJustSealed] = useState(false);
  const [open, setOpen] = useState('');
  const [read, setRead] = useState<Read | null>(null);
  const back = useRef<() => HTMLElement | null>(() => null);
  const paper = useRef<HTMLDivElement>(null);
  const { busy, run, error } = useTask();
  const load = useCallback(async () => {
    try {
      setC(await fetchJar(id).catch(async (err) => {
        // Without a working key here or in the link, it may be saved with the account.
        if (!(err instanceof NoKey) || !(await sync()).held.includes(id)) throw err;
        return fetchJar(id);
      }));
    } catch (err) { setGone({ text: message(err), noKey: err instanceof NoKey }); seen('bad_link'); }
  }, [id, sync]);
  useEffect(() => { void load(); }, [load]);
  // Once the jar has opened here, its key goes to the account too, and so does the key to each new entry.
  const shown = Boolean(c && me), mine = c?.entries.filter((e) => e.mine).map((e) => e.id).join();
  useEffect(() => { if (shown) sync().catch(() => {}); }, [shown, mine, sync]);
  // Keeps requests and approvals fresh without a reload. A failed refresh keeps what is on screen.
  const again = useCallback(() => { fetchJar(id).then(setC, () => {}); }, [id]);
  const live = Boolean(c && (c.stuck || !c.opened && (c.owner || c.entries.some((e) => e.mine && !e.approved))));
  useEffect(() => {
    if (!live) return;
    const refresh = () => { if (!document.hidden) again(); };
    const timer = setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [live, again]);

  const place = !c ? '' : c.opened && c.member ? 'opened' : c.member && c.entries.some((e) => e.mine) ? 'member' : c.entries.length && !c.owner ? 'waiting' : c.locked && !c.owner ? 'not_member' : '';
  useEffect(() => { if (place) seen(place); }, [place]);

  if (gone) return <section className="sheet"><h1>Can’t open this jar</h1><p>{gone.text}</p>{gone.noKey && me === null ? <a className="button" href="/account">Sign in</a> : gone.noKey && vault?.status === 'locked' && vault.jars.some((j) => j.id === id) ? <a className="button" href="/account">Enter your password</a> : <a className="button" href="/new">Make a new jar</a>}</section>;
  if (!c) return <p className="loading" role="status">Fetching the jar</p>;

  const key = saved.get(id).key ?? location.hash.slice(1);
  const entry = c.entries.find((e) => e.mine), owner = c.owner;
  const inside = c.entries.filter((e) => e.approved);
  const all = pieces(entry && !entry.approved && !c.member ? [entry] : inside, c.questions.length, c.split), by = (p: Piece) => c.entries.find((e) => e.id === p.entry)!;
  const names = all.map((p) => by(p).name), room = c.split ? fitting(names, inside.length) : all.length, size = c.split ? crowd(names.slice(0, room)) : all.length;
  const slips = (out: string[] = []) => inJar(all, out, room).map((p) => { const e = by(p); return { id: p.id, text: e.name, about: p.question === undefined ? undefined : c.questions[p.question], color: e.color, mark: e.mark }; });
  const joining = !entry && !c.locked;
  // Built from the jar on every render, so a note that is open while the jar opens changes too.
  const note = (p: Piece): Note => { const e = by(p), only = p.question; return { id: p.id, name: e.name, color: e.color, mark: e.mark, answers: e.answers ? c.questions.map((question, i) => ({ question, answer: e.answers![i] })).filter((_, i) => only === undefined || i === only) : [{ question: only === undefined || e.answers === null ? c.title : c.questions[only], answer: e.answers === null ? 'This note is damaged and can’t be read.' : c.opened ? 'Still unlocking' : `Locked until ${day(c.openAt)}` }] }; };
  const picked = all.find((p) => p.id === open);
  // A note that is gone is put away for good, so it can't come back by itself.
  const out = read?.out.filter((x) => all.some((p) => p.id === x)) ?? [];
  if (open && !picked) setOpen('');
  if (read && !out.length) setRead(null);
  const unfolded = picked && <OpenNote note={note(picked)} onClose={() => setOpen('')} />;
  const people = `${inside.length} ${inside.length === 1 ? 'person' : 'people'}`;

  const choice = owner && <NoteChoice split={c.split} busy={busy} onPick={(split) => run(async () => { await api('POST', `/capsules/${id}/split`, { split }, tokens(id)); await load(); })} />;

  const onSealed = async (p: { name: string; answer: string }, entryId: string) => {
    const synced = me ? sync().catch(() => {}) : undefined, fresh = await fetchJar(id);
    if (!calm()) {
      const sealed = fresh.entries.find((e) => e.id === entryId);
      flushSync(() => setFlying({ ...p, color: paperColor(sealed?.color ?? 0, sealed?.mark) }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const fly = async () => {
        await fold(paper.current!).to({}, { duration: 0.15 });
        const from = paper.current!.getBoundingClientRect(), jar = document.querySelector('.jar')!.getBoundingClientRect();
        const x = jar.left + jar.width / 2 - from.left - from.width / 2, y = jar.top + jar.height * 0.12 - from.top - from.height / 2;
        await gsap.timeline()
          .to(paper.current, { x, y: y - 70, scale: 0.4, rotate: -10, duration: 0.55, ease: 'power2.inOut' })
          .to(paper.current, { y, scale: 0.25, opacity: 0, duration: 0.2, ease: 'power2.in' });
      };
      // Browsers pause animations in background tabs. The answers are already saved, so never wait long.
      await Promise.race([fly().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    } else window.scrollTo(0, 0);
    await Promise.race([synced, new Promise((done) => setTimeout(done, 2000))]);
    setFlying(null); setJustSealed(true); setC(fresh);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.jar-page h1')?.focus({ preventScroll: true }));
  };

  if (!c.member && !entry && c.locked) {
    return (
      <section className="sheet"><h1>{c.opened ? 'Are you in this jar?' : 'This jar is closed'}</h1>
        <p>Only people who were let in can read it. If you were, open it in the browser you joined with, sign in to the account you saved it to, or use your personal link.</p>
        {me === null && <a className="button" href="/account">Sign in</a>}
      </section>
    );
  }
  if (c.opened && c.member) {
    // From the jar or from an answer below. From an answer, that question is marked on every paper that follows.
    const reading = read && out.length ? { ...read, out } : null;
    const onRead = (id: string, question?: number) => {
      const from = lift(id), { activeElement } = document;
      if (reading?.out.includes(id)) return;
      if (!reading) back.current = activeElement instanceof HTMLElement && activeElement.closest('.side') ? () => activeElement : () => document.querySelector<HTMLElement>(`[data-slip="${id}"] button`);
      setRead({ out: [...(reading?.out ?? []), id], from, question: question ?? reading?.question });
    };
    // With a note for each answer there is nothing else on it to mark.
    const onAnswer = (e: Entry, i: number) => { if (c.split) onRead(`${e.id}.${i}`); else onRead(e.id, i); };
    return (
      <div className="jar-page">
        {reading && <Reading notes={all.map(note)} read={reading} onRead={setRead} onDone={() => { flushSync(() => setRead(null)); (back.current() ?? document.querySelector<HTMLElement>('.jar .slip button'))?.focus({ preventScroll: true }); }} />}
        <Jar slips={slips(reading?.out)} total={size} closed={false} mark={c.mark} label={c.split ? 'Notes in this jar' : 'People in this jar'} onOpen={(id) => onRead(id)} />
        <div className="side">
          <h1>The jar is open</h1><p className="written lead">{c.title}</p>
          {c.stuck && <p className="lead" role="status">The answers are still unlocking. This normally takes a few seconds, and the page updates by itself.</p>}
          <p className="lead">{c.split ? 'Take a paper out of the jar, or choose an answer to unfold it.' : 'Take a paper out of the jar, or choose an answer to read the rest of it.'}</p>
          {c.questions.map((q, i) => (
            <section key={i} className="reveal"><h2 className="written">{q}</h2><ul>{inside.map((e) => (
              <li key={e.id}><button type="button" className={`slip-open ${paperColor(e.color, e.mark)}`} onClick={() => onAnswer(e, i)}>
                <span className="slip-paper" aria-hidden="true" />
                <span className="hand">{e.answers ? e.answers[i] : e.answers === null ? 'This answer is damaged and can’t be read.' : 'Still locked'}</span>
                <span className="slip-by"><span className="sr">, written by </span>{e.name}</span>
              </button></li>
            ))}</ul></section>
          ))}
          {owner && <Waiting c={c} reload={load} />}
          {choice}{choice && error}
        </div>
      </div>
    );
  }
  return (
    <div className={joining || entry && !entry.approved && !c.member ? 'jar-page is-joining' : 'jar-page'}>
      {flying && <div className="flying"><Paper ref={paper} question={c.questions[0]} answer={flying.answer} name={flying.name} color={flying.color} /></div>}
      {unfolded}
      <Jar slips={slips()} total={size} closed={!joining} mark={c.mark} label={c.split ? 'Notes in this jar' : 'People in this jar'} onOpen={setOpen} />
      <div className="side">
        <h1 tabIndex={-1} className={justSealed ? undefined : 'written'}>{justSealed ? 'Your predictions are in' : c.title}</h1>
        {joining ? (
          <>
            <p className="lead">{owner && !inside.length ? 'Your jar is ready. Add your own predictions, then send the link to your group.' : `${inside.length ? `${people} already in. ` : ''}Add your predictions for ${YEAR}. The jar opens on ${day(c.openAt)}.`}</p>
            {owner && <Waiting c={c} reload={load} />}
            <Join c={c} asOwner={owner} onSealed={onSealed} />
          </>
        ) : !c.member ? (
          <>
            <h2>Waiting to be let in</h2>
            <p>Your predictions are saved. Tell whoever made this jar that you joined, so they can let you in. After that you can see who else is in it, and read everything on {day(c.openAt)}.</p>
          </>
        ) : (
          <>
            {owner && <Waiting c={c} reload={load} />}
            <p className="lead">{people} in the jar. It opens on {day(c.openAt)}.</p>
            <Countdown c={c} onOpen={again} />
            {c.locked ? <p>Nobody new can join this jar.{!isKept(c, vault) && ' Keep the link, because you need it on opening day.'}</p> : <><h2>Get everyone else in</h2><p>They can add predictions until {day(c.lockAt)}. The key to your jar is in the link, so only send it to your group. {owner ? 'You let' : 'Whoever made the jar lets'} each person in.</p><CopyLink label="Your jar’s link" link={jarLink(id, key)} title={c.title} /></>}
          </>
        )}
        {(entry || owner) && !joining && (
          <KeepJar c={c} me={me} vault={vault} sync={sync} />
        )}
        {(!joining || inside.length > 0) && choice}
        {(entry || owner) && (
          <div className="controls">
            {entry && <Confirm label="Delete my predictions" ask="Delete your predictions for good?" busy={busy} onYes={() => run(async () => { await api('DELETE', `/capsules/${id}/entries/${entry.id}`, undefined, tokens(id)); const s = saved.get(id); saved.set(id, { ...(s.entryId === entry.id && { entryId: undefined, entryToken: undefined, recovery: undefined }), spares: { ...s.spares, [entry.id]: undefined! } }); setJustSealed(false); await load(); })} />}
            {owner && !c.locked && inside.length > 0 && <Confirm label="Close the jar now" ask="Close it? No one can add after this." busy={busy} onYes={() => run(async () => { await api('POST', `/capsules/${id}/lock`, undefined, tokens(id)); await load(); })} />}
            {owner && <Confirm label="Delete this jar" ask="Delete everyone’s predictions for good?" busy={busy} onYes={() => run(async () => { await api('DELETE', `/capsules/${id}`, undefined, tokens(id)); saved.drop(id); go('/'); })} />}
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

// True once the account knows everything this browser can do with the jar.
const inAccount = (c: Capsule, vault: Vault | undefined) => Boolean(vault?.jars.some((j) => j.id === c.id && (j.owner || !c.owner) && c.entries.every((e) => !e.mine || j.entries.includes(e.id))));
const isKept = (c: Capsule, vault: Vault | undefined) => vault?.status === 'open' && vault.held.includes(c.id) && inAccount(c, vault);

// A browser that knows someone only through their account has no tokens to put in a personal link.
function hasTokens(c: { id: string; owner: boolean }, entries: string[]) {
  const s = saved.get(c.id);
  return (!c.owner || Boolean(s.ownerToken)) && (!entries.length || Boolean(s.entryToken && entries.includes(s.entryId!)));
}

// How to get back in on another device: through the account if it can open the jar, with a personal link if not.
function KeepJar({ c, me, vault, sync }: { c: Capsule } & VaultProps) {
  const { busy, run, error } = useTask();
  if (me === undefined || (me && !vault)) return null;
  if (me && isKept(c, vault)) return (
    <div className="note"><h2>Saved to your account</h2>
      <p>On another phone or computer, sign in as {me.email} {vault!.older ? 'with an email link, then enter your password' : 'with your password'}. You don’t need to keep a link for yourself.</p>
      {!me.confirmed && <p>To get an email {c.owner ? 'when someone asks to join and ' : ''}when it opens, confirm your address in <a href="/account">My jars</a>.</p>}
    </div>
  );
  const status = me ? vault!.status : 'unknown', known = inAccount(c, vault);
  return (
    <div className="note"><h2>Don’t get locked out</h2>
      {status === 'unknown' ? null : known && status !== 'open' ? <>
        <p>{status === 'locked' ? 'Enter your password once in this browser. Then your account opens this jar on any phone or computer, and you don’t need to keep a link for yourself.' : 'Choose a password, and your account opens this jar on any phone or computer. Then you don’t need to keep a link for yourself.'}</p>
        <a className="button second" href="/account">{status === 'locked' ? 'Enter your password' : 'Choose a password'}</a>
      </> : <>
        <p>This jar isn’t saved to your account yet.</p>{error}
        <button type="button" className="button second" disabled={busy} onClick={() => run(async () => {
          await claimSaved(c.id);
          if (!inAccount(c, await sync())) throw new Error('This jar belongs to another account. Sign in there, or keep the personal link below.');
        })}>Save it to my account</button>
      </>}
      {hasTokens(c, c.entries.filter((e) => e.mine).map((e) => e.id)) ? <>
        <p>{status === 'unknown' ? 'Your personal link opens this jar as you on any device, which helps if you lose or change your phone.' : 'Until then, your personal link opens this jar as you on any device.'} Save it somewhere private. We can’t make you a new one.</p>
        <CopyLink label="Your personal link" link={personalLink(c.id)} />
      </> : <p>This browser knows you only through your account, so it has no personal link for you. The device where you made or joined the jar has it.</p>}
      {!me && <p>Or <a href="/account#new">save this jar to an account</a>. With a password you don’t need this link. Once you confirm your email, we also tell you {c.owner ? 'when someone asks to join and ' : ''}when the jar opens.</p>}
    </div>
  );
}

function Password({ me, vault, sync, reload, again }: { me: Account; vault: Vault; sync: () => Promise<Vault>; reload: Reload; again: () => void }) {
  const [asking, setAsking] = useState<'' | 'new' | 'unlock' | 'change' | 'forgot'>('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const { busy, run, error } = useTask();
  const { status } = vault, unlocking = status === 'locked' && asking !== 'forgot';
  const here = me.jars.filter((j) => saved.get(j.id).key).length, lost = me.jars.length - here;
  // Starts with an empty field and no old error.
  const turn = (to: typeof asking) => run(async () => { setAsking(to); setPassword(''); });
  const missing = status === 'open' ? vault.jars.length - vault.held.length : lost;
  const gap = missing > 0 && `${missing === me.jars.length ? (missing === 1 ? 'Your jar isn’t' : 'Your jars aren’t') : `${missing} of your jars ${missing === 1 ? 'isn’t' : 'aren’t'}`} included yet, because this browser doesn’t have the ${missing === 1 ? 'key' : 'keys'}. ${status === 'none' ? 'Choose a password, then sign' : 'Sign'} in with ${status === 'none' ? 'it' : 'your password'} on a device that opens ${missing === 1 ? 'it' : 'them'}, or open the ${missing === 1 ? 'link' : 'links'} here.`;
  const keys = me.passkeys.length ? ' Your passkeys keep working. Remove any you don’t recognize in the list below.' : '';
  const byPasskey = status === 'locked' && canPasskey() && me.passkeys.some((k) => k.opens);
  if (status === 'open' && !asking) return <div className="jar-password"><h2>Your password</h2><p>{gap || (vault.older ? 'It opens your jars on any phone or computer. Sign in again once with an email link, and it signs you in there too.' : 'It signs you in on any phone or computer, and opens your jars there.')}</p>{vault.older ? <button type="button" className="quiet" onClick={again}>Sign in again</button> : me.fresh ? <button type="button" className="quiet" onClick={() => turn('change')}>Change the password</button> : <Again what="change your password" again={again} />}</div>;
  const byKey = <button type="button" className="button second" disabled={busy} onClick={() => run(async () => {
    await signInWithPasskey();
    const { status: now } = await sync();
    await reload(true);
    if (now === 'locked') throw new Error('That passkey can’t open your jars yet. Enter your password once, and it can from then on.');
    setAsking('');
  })}>Use a passkey</button>;
  // Nobody has to do either right after signing in, so these only offer it.
  if (status === 'locked' && !asking && !lost) return <div className="jar-password"><p>{me.jars.length ? 'Your jars open here. Enter your password once, so the ones you made or joined in this browser also open on your other devices.' : 'Enter your password once, so jars you make or join in this browser also open on your other devices.'}</p><button type="button" className="quiet" onClick={() => turn('unlock')}>Enter my password</button></div>;
  if (status === 'locked' && !asking) return <div className="jar-password"><h2>Open your jars here</h2><p>You’re signed in, but this browser is new to your account and your jars are encrypted. An email can’t unlock them, because then we could read them too. {byPasskey ? 'Your passkey or your password' : 'Your password'} does, once, and this browser remembers.</p>{error}<div className="ways">{byPasskey && byKey}<button type="button" className="button" onClick={() => turn('unlock')}>Enter my password</button></div></div>;
  if (status === 'none' && !asking) return <div className="jar-password"><h2>{lost ? 'Choose a password' : 'Add a password if you like'}</h2><p>{!lost && 'You don’t need one in this browser. '}With a password, your jars also open on your other devices, and you can sign in without waiting for an email.</p>{gap && <p>{gap}</p>}<button type="button" className="quiet" onClick={() => turn('new')}>Choose a password</button></div>;
  // Entering the password is always fine. Choosing one needs a recent sign-in.
  if (!unlocking && !me.fresh) return <div className="jar-password"><h2>Choose a password</h2><p>It signs you in without waiting for an email, and opens your jars on any phone or computer.</p><Again what="choose a password" again={again} />{asking && <button type="button" className="quiet" onClick={() => turn('')}>Go back</button>}</div>;
  return (
    <form className="jar-password" onSubmit={(e) => { e.preventDefault(); void run(async () => { await (unlocking ? unlockVault(me.email, password) : setVaultPassword(me.email, password, asking === 'change' || asking === 'forgot' ? asking : 'new')).catch(stale(reload)); await sync(); await reload(true); setPassword(''); setAsking(''); }); }}>
      <h2>{unlocking ? 'Enter your password' : status === 'none' ? 'Choose a password' : 'Choose a new password'}</h2>
      {unlocking ? <p>It unlocks your jars in this browser. You only need to do this once here.</p>
        : asking === 'forgot' ? <p>{lost ? `This browser can open ${here} of your ${me.jars.length} jars. The other ${lost === 1 ? 'one' : lost} will need ${lost === 1 ? 'its' : 'their'} link again, so do this on a device that opens them all if you can.${me.jars.some((j) => j.old && !saved.get(j.id).key) ? ' Jars made before January 2 may still open at our old address.' : ''}` : 'This browser can open all your jars, so you won’t lose any.'}{byPasskey && ' Your passkey may still open them all, so try that first.'}{me.passkeys.length > 0 && ' After this, passkeys still sign you in, but each one needs the new password once before it opens your jars again. Remove any you don’t recognize in the list below.'}</p>
        : asking === 'change' ? <p>This signs you out on your other devices.{keys}</p>
        : <p>It signs you in without waiting for an email, and opens your jars on any phone or computer. Then you don’t need to keep personal links.</p>}
      {status === 'none' && gap && <p>{gap}</p>}
      {/* Lets password managers save it under the right account. */}
      <input className="sr" type="email" autoComplete="username" value={me.email} readOnly tabIndex={-1} aria-hidden="true" />
      <label htmlFor="jar-password">Password</label>
      <input id="jar-password" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={unlocking ? undefined : PASSWORD_MIN} maxLength={200} autoComplete={unlocking ? 'current-password' : 'new-password'} autoCapitalize="none" spellCheck={false} aria-describedby={unlocking ? undefined : 'jar-password-hint'} />
      {!unlocking && <p className="hint" id="jar-password-hint">At least {PASSWORD_MIN} characters, and one you don’t use anywhere else. Let your phone or browser save it. We never see it, so we can’t tell you what it was or read your jars.</p>}
      <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show the password</label>
      {error}
      <button className="button" disabled={busy}>{busy ? 'One moment' : unlocking ? 'Unlock my jars' : 'Save the password'}</button>
      {byPasskey && byKey}
      {unlocking && <button type="button" className="quiet" onClick={() => turn('forgot')}>I forgot it</button>}
      {asking && <button type="button" className="quiet" onClick={() => turn('')}>Go back</button>}
    </form>
  );
}

function JarRow({ jar, vault }: { jar: Account['jars'][number]; vault: Vault | undefined }) {
  const [title, setTitle] = useState('');
  useEffect(() => { const { key } = saved.get(jar.id); if (key) readJar(key, jar.data).then((j) => setTitle(j.title), () => {}); }, [jar, vault]);
  return (
    <li>{title ? <a href={`/c/${jar.id}`}>{title}</a>
      : <span className="no-key">{vault?.status === 'locked' ? 'Enter your password to open this jar.' : 'This device doesn’t have the key to this jar yet. Open the jar’s link here once, and its name will show up.'}
        {/* Browsers keep keys per address, and this link brings them over. */}
        {jar.old && <> If you used this browser before we moved, <a href={`${OLD_SITE}/c/${jar.id}`}>get the key from our old address</a>.</>}</span>}
      {jar.owner && <span>{jar.waiting ? `${jar.waiting} waiting to join` : `${jar.people} in, made by you`}</span>}</li>
  );
}

// The server may want a new sign-in by now. Then the page has to know, so it can offer one.
type Reload = (keep?: boolean) => Promise<boolean>;
const stale = (reload: Reload) => async (err: unknown): Promise<never> => { await reload(true); throw err; };
const Again = ({ what, again }: { what: string; again: () => void }) => <><p>For your safety, sign in again before you {what}.</p><button type="button" className="quiet" onClick={again}>Sign in again</button></>;

function Passkeys({ me, sync, reload, again }: { me: Account; sync: () => Promise<Vault>; reload: Reload; again: () => void }) {
  const { busy, run, error } = useTask();
  if (!canPasskey() && !me.passkeys.length) return null;
  return (
    <div className="jar-password">
      <h2>Passkeys</h2>
      <p>Sign in with your fingerprint, your face or your screen lock, with nothing to type.</p>
      {me.passkeys.length > 0 && <ul className="jars">{me.passkeys.map((k) => <li key={k.id}>
        <span>Added {day(k.at)}{k.opens ? '' : '. Signs you in, but still asks for your password to open your jars.'}</span>
        <Confirm label="Remove" ask="Remove this passkey? This also signs you out on your other devices." busy={busy} onYes={() => run(async () => { await api('DELETE', `/me/passkeys/${k.id}`); await reload(true); })} /></li>)}</ul>}
      {error}
      {!canPasskey() ? null : me.fresh ? <button type="button" className="button second" disabled={busy} onClick={() => run(async () => { await addPasskey(me).catch(stale(reload)); await sync().catch(() => {}); await reload(true); })}>Add a passkey</button> : <Again what="add a passkey" again={again} />}
    </div>
  );
}

// `byLink` is for an account whose password can't sign in yet, or that has none.
// Without `me`, it also makes accounts: with a password at once, or with a link.
function SignInForm({ me, byLink, reload, sync, done }: { me: Account | null; byLink: boolean; reload: Reload; sync: () => Promise<Vault>; done: () => void }) {
  const [email, setEmail] = useState(me?.email ?? '');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [isNew, setIsNew] = useState(!me && location.hash === '#new');
  // Only for this visit, so signing out later shows the sign-in form.
  useEffect(() => { if (location.hash === '#new') history.replaceState(null, '', location.pathname); }, []);
  const [sent, setSent] = useState('');
  const address = useRef<HTMLInputElement>(null);
  const { busy, run, error } = useTask();
  const enter = (how: () => Promise<unknown>) => run(async () => {
    await how();
    await claimSaved().catch(() => {});
    seen('login_done');
    await sync().catch(() => {});
    if (!await reload(true)) throw new Error('You’re signed in, but we couldn’t load your account. Reload the page.');
    done();
  });
  if (sent) return <section className="sheet"><h1>Check your email</h1><p>We sent a sign-in link to {sent}. It expires in 15 minutes.</p><p>If you can’t find it, look in your spam folder and move it to your inbox. Adding {SENDER} to your contacts helps the next one arrive.</p><button type="button" className="quiet" onClick={() => setSent('')}>Go back</button></section>;
  const mail = () => run(async () => { await api('POST', '/auth/request', { email }); setSent(email.trim()); seen('login_asked'); });
  const passkey = canPasskey() && <button type="button" className="button second" disabled={busy} onClick={() => enter(signInWithPasskey)}>Use a passkey</button>;
  if (me && byLink) return (
    <section className="sheet sign-in">
      <h1>Sign in again</h1>
      <p>We’ll send a link that signs you in to {me.email}.</p>
      {error}
      <div className="ways"><button type="button" className="button" disabled={busy} onClick={mail}>{busy ? 'One moment' : 'Email me a link'}</button>{me.passkeys.length > 0 && passkey}</div>
      <p><button type="button" className="quiet" onClick={done}>Go back</button></p>
    </section>
  );
  return (
    <form className="sheet sign-in" onSubmit={(e) => { e.preventDefault(); void enter(() => (isNew ? signUp : signInWithPassword)(email, password)); }}>
      <h1>{me ? 'Sign in again' : isNew ? 'Create an account' : 'Sign in'}</h1>
      {!me && <p>{isNew ? 'Your jars in one place, on all your devices. Already have an account?' : 'New here?'} <button type="button" className="quiet" disabled={busy} onClick={() => run(async () => setIsNew(!isNew))}>{isNew ? 'Sign in' : 'Create an account'}</button></p>}
      <label htmlFor="email">Your email</label>
      <input id="email" ref={address} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="username" />
      <label htmlFor="password">Password</label>
      <input id="password" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={isNew ? PASSWORD_MIN : undefined} maxLength={200} autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} aria-describedby={isNew ? 'password-hint' : undefined} />
      {isNew && <p className="hint" id="password-hint">At least {PASSWORD_MIN} characters, and one you don’t use anywhere else. Let your phone or browser save it, because we never see it and can’t tell you what it was.</p>}
      <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show the password</label>
      {error}
      <div className="ways">
        <button className="button" disabled={busy}>{busy ? 'One moment' : isNew ? 'Create my account' : 'Sign in'}</button>
        {!isNew && passkey}
      </div>
      <h2>{isNew ? 'Rather not have a password?' : 'No password, or forgot it?'}</h2>
      <p>Type your email above and we’ll send you a link that {isNew ? 'makes your account and signs you in' : 'signs you in'}.</p>
      <button type="button" className="button second" disabled={busy} onClick={() => { if (address.current?.reportValidity()) void mail(); }}>Email me a link</button>
      {me ? <p><button type="button" className="quiet" onClick={done}>Go back</button></p>
        : <p className="small">We use your address to sign you in and for emails about your jars. You have to be 16 or older, and by continuing you accept the <a href="/terms">terms</a>. <a href="/privacy">How we handle your data</a></p>}
    </form>
  );
}

// Nobody has shown yet that the address is theirs, so nothing goes there by itself.
function ConfirmEmail({ me }: { me: Account }) {
  const [sent, setSent] = useState(false);
  const { busy, run, error } = useTask();
  return (
    <div className="jar-password">
      <h2>Get emails about your jars</h2>
      <p role="status">{sent ? `We sent a link to ${me.email}. Open it in this browser if you can. It expires in 15 minutes, and it may be in your spam folder.` : 'Confirm your address, and we’ll email you when someone asks to join a jar you made and when your jars open. It also lets you back in if you forget your password.'}</p>
      {error}
      <button type="button" className="quiet" disabled={busy} onClick={() => run(async () => { await api('POST', '/auth/request', { email: me.email }); setSent(true); seen('login_asked'); })}>{sent ? 'Send it again' : 'Confirm my email'}</button>
      <p>Is {me.email} not your address? Delete this account below, then create one with the right address in this browser. The jars you made or joined here come along.</p>
    </div>
  );
}

const OWN_PAPERS = ['Tied like the lid', 'Every color at once', 'Midnight', 'Paper crown'], NO_PAPER = -1;

// For whoever runs the site. Everyone else keeps the eight usual papers.
function OwnPaper({ chosen, reload }: { chosen: number | null; reload: Reload }) {
  const { busy, run, error } = useTask();
  const [shown, setShown] = useState(chosen);
  const now = useRef({ wanted: chosen, stored: chosen, saving: false });
  // Stays usable while it saves, or the keyboard would lose its place. The last choice wins.
  const pick = (paper: number | null) => {
    const n = now.current;
    setShown(paper);
    n.wanted = paper;
    if (n.saving) return;
    n.saving = true;
    void run(async () => {
      try {
        while (n.stored !== n.wanted) {
          const next = n.wanted;
          await api('PUT', '/owner/paper', { paper: next });
          n.stored = next;
          await reload(true);
        }
      } catch (err) { setShown(n.wanted = n.stored); throw err; } finally { n.saving = false; }
    });
  };
  return (
    <fieldset className="own-paper is-small" aria-busy={busy}>
      <legend>Your special paper</legend>
      <p>Everyone in a jar with you sees which paper is yours, and that you made this website. Jars you make get the lid that goes with it. A change shows in all your jars.</p>
      {[null, ...OWN_PAPERS.keys(), NO_PAPER].map((mark) => (
        <label key={mark}>
          <input type="radio" name="own-paper" checked={shown === mark} onChange={() => pick(mark)} />
          <span>{mark === null ? 'A different one in each jar' : OWN_PAPERS[mark] ?? 'Off, like everyone else'}</span>
          {mark !== null && <><span className={`slip ${paperColor(mark + 3, mark === NO_PAPER ? undefined : mark)}`} aria-hidden="true"><span className="slip-paper" />You</span><Lid mark={mark === NO_PAPER ? undefined : mark} className="own-lid" /></>}
        </label>
      ))}
      {error}
    </fieldset>
  );
}

function AccountPage({ me, reload, vault, sync }: { reload: Reload } & VaultProps) {
  const [again, setAgain] = useState(false);
  useEffect(() => { if (me === null) seen('account'); }, [me]);
  const { busy, run, error } = useTask();
  if (me === undefined) return <p className="loading" role="status">Checking your account</p>;
  if (!me || again) return <SignInForm me={me} byLink={Boolean(vault?.older) || vault?.status === 'none'} reload={reload} sync={sync} done={() => setAgain(false)} />;
  const ways = { me, sync, reload, again: () => setAgain(true) };
  const stuck = me.jars.filter((j) => !hasTokens(j, j.entries)).length;
  return (
    <section className="sheet">
      <h1>My jars</h1>
      {vault?.status === 'locked' && <Password {...ways} vault={vault} />}
      {me.jars.length ? <ul className="jars">{me.jars.map((j) => <JarRow key={j.id} jar={j} vault={vault} />)}</ul> : <p>You don’t have any jars yet. Make one, or open a link a friend sent you.</p>}
      {vault?.status === 'none' && me.jars.length > 0 && <Password {...ways} vault={vault} />}
      {vault?.status === 'unknown' && me.jars.length > 0 && <p role="status">We couldn’t check which jars open on your other devices. <button type="button" className="quiet" disabled={busy} onClick={() => run(async () => { await sync(); })}>Try again</button></p>}
      <a className={vault?.status === 'locked' && me.jars.length ? 'button second' : 'button'} href="/new">Make a jar</a>
      {vault?.status === 'none' && !me.jars.length && <Password {...ways} vault={vault} />}
      <div className="settings">
        <p>Signed in as {me.email}</p>
        {me.runsSite && <p><a href="/stats">Site statistics</a></p>}
        {me.paper !== undefined && <OwnPaper chosen={me.paper} reload={reload} />}
        {vault?.status === 'open' && <Password {...ways} vault={vault} />}
        <Passkeys {...ways} />
        {me.confirmed ? <label className="check"><input type="checkbox" checked={me.remind} disabled={busy} onChange={(e) => { const remind = e.target.checked; void run(async () => { await api('PATCH', '/me', { remind }); await reload(); }); }} />Email me when someone asks to join my jars, and when they open</label> : <ConfirmEmail me={me} />}
        <div className="controls">
          <button type="button" className="quiet" disabled={busy} onClick={() => run(async () => { const last = await sync().catch(() => undefined); if (!last?.out) await api('POST', '/me/signout'); forgetVault(last); await reload(); })}>Sign out on all devices</button>
          <Confirm label="Delete my account" ask={stuck ? `Delete your account? You’ll lose ${stuck === 1 ? 'one jar' : `${stuck} jars`} for good, because this browser knows you there only through your account.` : 'Delete your account? Your jars stay open to their groups, and this browser still opens them.'} busy={busy} onYes={() => run(async () => { await api('DELETE', '/me'); forgetVault(); await reload(); })} />
        </div>
        {error}
      </div>
    </section>
  );
}

// Reads the secret from the #fragment, which browsers never send to a server, then clears it from history.
function useSecret() {
  const [value] = useState(() => location.hash.slice(1));
  useEffect(() => { if (location.hash) history.replaceState(null, '', location.pathname); }, []);
  return value;
}

type Checked = { email: string; unconfirmed?: boolean };
function SignIn() {
  const token = useSecret();
  const [email, setEmail] = useState('');
  const [bad, setBad] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [password, setPassword] = useState('');
  const { busy, run, error } = useTask();
  useEffect(() => { api<Checked>('POST', '/auth/verify', { token }).then((r) => { setUnconfirmed(Boolean(r.unconfirmed)); setEmail(r.email); }, (err) => setBad(message(err))); }, [token]);
  const finish = async (reset?: true) => {
    if ((await api<Checked>('POST', '/auth/verify', { token, confirm: true, reset })).unconfirmed) { setUnconfirmed(true); return false; }
    await enterAccount();
    return true;
  };
  const enterAccount = async () => { await claimSaved().catch(() => {}); seen('login_done'); go('/account', true); };
  if (bad) return <section className="sheet"><h1>This link doesn’t work</h1><p>{bad}</p><a className="button" href="/account">Get a new link</a></section>;
  if (!email) return <p className="loading" role="status">Checking your link</p>;
  if (unconfirmed) return (
    <form className="sheet sign-in" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      await signInWithPassword(email, password, token).catch((err) => { throw /don’t go together/.test(String(err)) ? new Error('That password didn’t work. Check it and try again, or start a new account below.') : err; });
      // Signed in by now, even if the link ran out meanwhile. The account page offers another one.
      await finish().catch(enterAccount);
    }); }}>
      <h1>Is this account yours?</h1>
      <p>Someone made an account for {email} with a password, and never confirmed the address. If that was you, enter the password this once to confirm it.</p>
      <input className="sr" type="email" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" />
      <label htmlFor="password">Password</label>
      <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={200} autoComplete="current-password" />
      {error}
      <div className="ways">
        <button className="button" disabled={busy}>{busy ? 'One moment' : 'Confirm my email'}</button>
        {canPasskey() && <button type="button" className="button second" disabled={busy} onClick={() => run(async () => { await signInWithPasskey(); if (await finish().catch(enterAccount) === false) throw new Error('That passkey is for another account.'); })}>Use a passkey</button>}
      </div>
      <h2>It wasn’t you, or you forgot the password?</h2>
      <p>Start with a new, empty account. The old one is deleted and its password stops working.</p>
      <p>Only jars you made or joined in this browser come along. Others stay with the device you used for them, and without that device you can’t get them back. If you’re still signed in somewhere else, open this link there instead and you keep everything.</p>
      <Confirm label="Start a new account" ask="Delete the old account and start a new one? Jars this browser knows only through the old account won’t come along." busy={busy} onYes={() => run(() => finish(true))} />
    </form>
  );
  return (
    <section className="sheet"><h1>Sign in</h1><p>You are signing in as {email}.</p>{error}
      <button type="button" className="button" disabled={busy} onClick={() => run(() => finish())}>Sign in</button>
      <p className="small">If that isn’t your address, close this page.</p>
    </section>
  );
}

function Unsubscribe() {
  const token = useSecret();
  const [done, setDone] = useState(false);
  const { busy, run, error } = useTask();
  return done ? <section className="sheet"><h1>Emails stopped</h1><p>We won’t email you about your jars any more. They still open on the same day, and your account shows how many people are waiting to join.</p></section>
    : <section className="sheet"><h1>Stop emails about your jars</h1><p>That means emails when someone asks to join and when a jar opens. You’ll still get sign-in links when you ask for one.</p>{error}<button type="button" className="button" disabled={busy} onClick={() => run(async () => { await api('POST', `/unsubscribe?t=${encodeURIComponent(token)}`); setDone(true); })}>Stop these emails</button></section>;
}

function App() {
  const [me, setMe] = useState<Account | null | undefined>(undefined);
  // `keep` is for right after something worked: a dropped connection then doesn't count as being signed out.
  const reload = useCallback<Reload>(async (keep = false) => { try { setMe(await api<Account | null>('GET', '/me')); return true; } catch { setMe((was) => keep ? was : null); return false; } }, []);
  useEffect(() => { void reload(); }, [reload]);
  const [vault, setVault] = useState<Vault>();
  // Offline or a hiccup: keep what is known, and the next page tries again.
  const sync = useCallback(async () => {
    try { const v = await syncVault(); setVault(v); if (v.out) setMe(null); return v; } catch (err) { setVault((v) => v ?? { status: 'unknown', jars: [], held: [] }); throw err; }
  }, []);
  const path = location.pathname.replace(/(.)\/$/, '$1');
  const onAccount = Boolean(me) && path === '/account';
  useEffect(() => { if (onAccount) sync().catch(() => {}); }, [onAccount, sync]);
  const page = path === '/' ? <Home />
    : path === '/new' ? <NewJar />
    : path.startsWith('/c/') ? <JarPage id={path.slice(3)} me={me} vault={vault} sync={sync} />
    : path === '/account' ? <AccountPage me={me} reload={reload} vault={vault} sync={sync} />
    : path === '/signin' ? <SignIn />
    : path === '/unsubscribe' ? <Unsubscribe />
    : path === '/privacy' ? <Privacy />
    : path === '/terms' ? <Terms />
    : path === '/report' ? <Report />
    : path === '/stats' ? <Suspense fallback={<p className="loading" role="status">Adding it all up</p>}><Stats /></Suspense>
    : <section className="sheet"><h1>Nothing here</h1><p>That page doesn’t exist.</p><a className="button" href="/">Go to the start</a></section>;
  return <Shell me={me}>{page}</Shell>;
}

if (!moving()) {
  watchExits();
  createRoot(document.getElementById('root')!).render(<App />);
}
