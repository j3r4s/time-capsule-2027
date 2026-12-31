import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import gsap from 'gsap';
import Lenis from 'lenis';
import { api, calm, claimSaved, day, fetchJar, paperColor, jarLink, OPENS, personalLink, readJar, saved, sealEntry, sealJar, tokens, type Account, type Capsule, type Entry } from './api.ts';
import { failed, go, seen, watchExits } from './track.ts';
import { newKey } from './crypto.ts';
import { Jar } from './Jar.tsx';
import { fold, HowItWorks, OpenNote, Paper, type Note } from './Paper.tsx';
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
  const left = EXAMPLES.map((e, i) => ({ id: `s${i}`, text: e[0], name: e[3], date: `December ${e[4]}, 2026`, answers: [{ question: e[1], answer: e[2] }] }));
  return Array.from({ length: 5 }, () => left.splice(Math.floor(Math.random() * left.length), 1)[0]);
}
const message = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

function Shell({ children, me }: { children: ReactNode; me: Account | null | undefined }) {
  return (
    <>
      <header className="top">
        <a href="/" className="brand"><img src="/icon.svg" alt="" width="28" height="28" />The 2027 jar</a>
        {me !== undefined && <a href="/account">{me ? 'My jars' : 'Sign in'}</a>}
      </header>
      <main>{children}</main>
      <footer className="foot"><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/report">Report a jar</a></nav><span>Most jars open {day(OPENS)}</span></footer>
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
  return <span className="confirm" role="group" aria-label={label}>{ask} <button type="button" className="quiet" disabled={busy} autoFocus onClick={onYes}>Yes, do it</button> <button type="button" className="quiet" onClick={() => setArmed(false)}>Keep it</button></span>;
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
  useReached({ '.how-steps li:nth-child(2)': 'home_how', '.world': 'home_world', '.last': 'home_end' });
  useEffect(() => {
    if (calm()) return;
    const lenis = new Lenis({ autoRaf: true, anchors: true });
    return () => lenis.destroy();
  }, []);
  return (
    <>
      <section className="hero">
        <h1 className="sr">What will 2027 do to your friends?</h1>
        <div className="words what" aria-hidden="true">What will</div>
        <div className="digits a" aria-hidden="true"><span>20</span></div>
        <div className="digits b" aria-hidden="true"><span>27</span></div>
        <div className="words do" aria-hidden="true">do to your<span> friends?</span></div>
        <div className="words friends" aria-hidden="true">friends?</div>
        <p className="lead">Everyone drops in a guess. On December 31, 2027 you open the jar and see who was right.</p>
        <div className="go"><a className="button" href="/new">Make a jar</a><p className="small">It’s free and you don’t need an account</p></div>
        <Jar slips={notes} closed label="Example predictions" onOpen={(id) => setOpen(notes.find((n) => n.id === id)!)} />
      </section>
      {open && <OpenNote note={open} onClose={() => setOpen(null)} />}
      <HowItWorks />
      <Suspense fallback={<div className="world-wait" />}><Globe /></Suspense>
      <section className="last">
        <h2>Make one before the year gets going</h2>
        <p>You can add predictions until January 31, 2027.</p>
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
  const [date, setDate] = useState('2027-12-31');
  useEffect(() => seen('new'), []);
  const { busy, run, error } = useTask();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const key = newKey(), openAt = Date.parse(`${date}T12:00:00Z`);
      const { id, ownerToken } = await api<{ id: string; ownerToken: string }>('POST', '/capsules', { data: await sealJar(key, title, rows.map((r) => r.value), openAt), openAt });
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
      <label htmlFor="opens">When should it open?</label>
      <input id="opens" type="date" value={date} min={new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)} max="2028-12-31" required onChange={(e) => setDate(e.target.value)} aria-describedby="opens-hint" />
      <p className="hint" id="opens-hint">Jars are meant to open on December 31, 2027, so keep that date unless you have a reason to change it. You can’t move it later, because everyone’s answers are locked to it.</p>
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
      await api('POST', `/capsules/${c.id}/entries`, body, tokens(c.id), 2);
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
  useEffect(() => { if (done) { const t = setTimeout(onOpen, 1000); return () => clearTimeout(t); } }, [done, onOpen]);
  const s = Math.max(0, Math.floor(left / 1000)), two = (n: number) => String(n).padStart(2, '0');
  return (
    <p className="count" role="timer"><span className="count-days">{Math.floor(s / 86400)}</span><span>days and <span className="num">{two(Math.floor(s / 3600) % 24)}:{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</span> to go</span></p>
  );
}

function CopyLink({ label, link, title }: { label: string; link: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null), id = title ? 'link' : 'own-link';
  const send = Boolean(title) && typeof navigator.share === 'function';
  const share = async () => {
    try {
      if (send) { await navigator.share({ title: 'The 2027 jar', text: `What will 2027 do to us? Add your predictions to ${title}.`, url: link }); return seen('link_shared'); }
      await navigator.clipboard.writeText(link);
      seen(title ? 'link_shared' : 'personal_link');
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch (err) { if ((err as Error).name !== 'AbortError') field.current?.select(); }
  };
  return (
    <div className="share">
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={field} readOnly value={link} onFocus={(e) => e.target.select()} />
      <button type="button" className={title ? 'button' : 'button second'} onClick={share}>{send ? 'Send the link' : copied ? 'Link copied' : 'Copy the link'}</button>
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

function JarPage({ id, me }: { id: string; me: Account | null | undefined }) {
  const [c, setC] = useState<Capsule | null>(null);
  const [gone, setGone] = useState('');
  const [flying, setFlying] = useState<{ name: string; answer: string; color: string } | null>(null);
  const [justSealed, setJustSealed] = useState(false);
  const [open, setOpen] = useState('');
  const paper = useRef<HTMLDivElement>(null);
  const { busy, run, error } = useTask();
  const load = useCallback(async () => {
    try { setC(await fetchJar(id)); } catch (err) { setGone(message(err)); seen('bad_link'); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  // Keeps requests and approvals fresh without a reload. A failed refresh keeps what is on screen.
  const live = Boolean(c && (c.stuck || !c.opened && (c.owner || c.entries.some((e) => e.mine && !e.approved))));
  useEffect(() => {
    if (!live) return;
    const refresh = () => { if (!document.hidden) fetchJar(id).then(setC, () => {}); };
    const timer = setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [live, id]);

  const place = !c ? '' : c.opened && c.member ? 'opened' : c.member && c.entries.some((e) => e.mine) ? 'member' : c.entries.length && !c.owner ? 'waiting' : c.locked && !c.owner ? 'not_member' : '';
  useEffect(() => { if (place) seen(place); }, [place]);

  if (gone) return <section className="sheet"><h1>Can’t open this jar</h1><p>{gone}</p><a className="button" href="/new">Make a new jar</a></section>;
  if (!c) return <p className="loading" role="status">Fetching the jar</p>;

  const key = saved.get(id).key ?? location.hash.slice(1);
  const entry = c.entries.find((e) => e.mine), owner = c.owner;
  const inside = c.entries.filter((e) => e.approved);
  const slips = (entry && !entry.approved ? [entry] : inside).map((e) => ({ id: e.id, text: e.name }));
  const joining = !entry && !c.locked;
  // Built from the jar on every render, so a note that is open while the jar opens changes too.
  const note = (e: Entry): Note => ({ id: e.id, name: e.name, answers: e.answers ? c.questions.map((question, i) => ({ question, answer: e.answers![i] })) : [{ question: c.title, answer: e.answers === null ? 'This note is damaged and can’t be read.' : c.opened ? 'Still unlocking' : `Locked until ${day(c.openAt)}` }] });
  const picked = c.entries.find((e) => e.id === open);
  const unfolded = picked && <OpenNote note={note(picked)} onClose={() => setOpen('')} />;
  const people = `${inside.length} ${inside.length === 1 ? 'person' : 'people'}`;

  const onSealed = async (p: { name: string; answer: string }, entryId: string) => {
    const fresh = await fetchJar(id);
    if (!calm()) {
      flushSync(() => setFlying({ ...p, color: paperColor(entryId) }));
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
    setFlying(null); setJustSealed(true); setC(fresh);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.jar-page h1')?.focus({ preventScroll: true }));
  };

  if (!c.member && !entry && c.locked) {
    return (
      <section className="sheet"><h1>{c.opened ? 'Are you in this jar?' : 'This jar is closed'}</h1>
        <p>Only people who were let in can read it. If you were, open it in the browser you joined with, use your personal link, or sign in to the account you saved it to.</p>
        {me === null && <a className="button" href="/account">Sign in</a>}
      </section>
    );
  }
  if (c.opened && c.member) {
    return (
      <div className="jar-page">
        {unfolded}
        <Jar slips={slips} closed={false} label="People in this jar" onOpen={setOpen} />
        <div className="side">
          <h1>The jar is open</h1><p className="written lead">{c.title}</p>
          {c.stuck && <p className="lead" role="status">The answers are still unlocking. This normally takes a few seconds, and the page updates by itself.</p>}
          {c.questions.map((q, i) => (
            <section key={i} className="reveal"><h2 className="written">{q}</h2><ul>{inside.map((e) => <li key={e.id} className={`slip-open ${paperColor(e.id)}`}><span className="hand">{e.answers ? e.answers[i] : e.answers === null ? 'This answer is damaged and can’t be read.' : 'Still locked'}</span><span>{e.name}</span></li>)}</ul></section>
          ))}
          {owner && <Waiting c={c} reload={load} />}
        </div>
      </div>
    );
  }
  return (
    <div className={joining ? 'jar-page is-joining' : 'jar-page'}>
      {flying && <div className="flying"><Paper ref={paper} question={c.questions[0]} answer={flying.answer} name={flying.name} color={flying.color} /></div>}
      {unfolded}
      <Jar slips={slips} closed={!joining} label="People in this jar" onOpen={setOpen} />
      <div className="side">
        <h1 tabIndex={-1} className={justSealed ? undefined : 'written'}>{justSealed ? 'Your predictions are in' : c.title}</h1>
        {joining ? (
          <>
            <p className="lead">{owner && !inside.length ? 'Your jar is ready. Add your own predictions, then send the link to your group.' : `${inside.length ? `${people} already in. ` : ''}Add your predictions for 2027. The jar opens on ${day(c.openAt)}.`}</p>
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
            <Countdown c={c} onOpen={load} />
            {c.locked ? <p>Nobody new can join this jar. Keep the link, because you need it on opening day.</p> : <><h2>Get everyone else in</h2><p>They can add predictions until {day(c.lockAt)}. The key to your jar is in the link, so only send it to your group. {owner ? 'You let' : 'Whoever made the jar lets'} each person in.</p><CopyLink label="Your jar’s link" link={jarLink(id, key)} title={c.title} /></>}
          </>
        )}
        {(entry || owner) && !joining && (
          <div className="note"><h2>Don’t get locked out</h2>
            <p>Your personal link opens this jar as you on any device, which helps if you lose or change your phone. Save it somewhere private. We can’t make you a new one.</p>
            <CopyLink label="Your personal link" link={personalLink(id)} />
            {me === null && <p>To get an email when it opens, <a href="/account">save this jar to an account</a>.</p>}
          </div>
        )}
        {(entry || owner) && (
          <div className="controls">
            {entry && <Confirm label="Delete my predictions" ask="Delete your predictions for good?" busy={busy} onYes={() => run(async () => { await api('DELETE', `/capsules/${id}/entries/${entry.id}`, undefined, tokens(id)); saved.set(id, { entryId: undefined, entryToken: undefined, recovery: undefined }); setJustSealed(false); await load(); })} />}
            {owner && !c.locked && inside.length > 0 && <Confirm label="Close the jar now" ask="Close it? No one can add after this." busy={busy} onYes={() => run(async () => { await api('POST', `/capsules/${id}/lock`, undefined, tokens(id)); await load(); })} />}
            {owner && <Confirm label="Delete this jar" ask="Delete everyone’s predictions for good?" busy={busy} onYes={() => run(async () => { await api('DELETE', `/capsules/${id}`, undefined, tokens(id)); saved.drop(id); go('/'); })} />}
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

function JarRow({ jar }: { jar: Account['jars'][number] }) {
  const [title, setTitle] = useState('');
  useEffect(() => { const { key } = saved.get(jar.id); if (key) readJar(key, jar.data).then((j) => setTitle(j.title), () => {}); }, [jar]);
  return (
    <li>{title ? <a href={`/c/${jar.id}`}>{title}</a> : <span>This device doesn’t have the key. Open the link your group shared and the name will show up here.</span>}
      {jar.owner && <span>{jar.waiting ? `${jar.waiting} waiting to join` : `${jar.people} in, made by you`}</span>}</li>
  );
}

function AccountPage({ me, reload }: { me: Account | null | undefined; reload: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  useEffect(() => { if (me === null) seen('account'); }, [me]);
  const { busy, run, error } = useTask();
  if (me === undefined) return <p className="loading" role="status">Checking your account</p>;
  if (!me) {
    return sent ? (
      <section className="sheet"><h1>Check your email</h1><p>We sent a sign-in link to {sent}. It expires in 15 minutes. If you can’t find it, check your spam folder.</p><button type="button" className="quiet" onClick={() => setSent('')}>Use another address</button></section>
    ) : (
      <form className="sheet" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api('POST', '/auth/request', { email }); setSent(email.trim()); seen('login_asked'); }); }}>
        <h1>Sign in or create an account</h1>
        <p>An account keeps your jars in one place and emails you when they open. We send you a sign-in link, so there’s no password to remember.</p>
        <label htmlFor="email">Your email</label>
        <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="email" />
        {error}
        <button className="button" disabled={busy}>Email me a link</button>
        <p className="small">We use your address for sign-in links and opening-day emails. You have to be 16 or older, and by continuing you accept the <a href="/terms">terms</a>. <a href="/privacy">How we handle your data</a></p>
      </form>
    );
  }
  return (
    <section className="sheet">
      <h1>My jars</h1>
      {me.jars.length ? <ul className="jars">{me.jars.map((j) => <JarRow key={j.id} jar={j} />)}</ul> : <p>You don’t have any jars yet. Make one, or open a link a friend sent you.</p>}
      <a className="button" href="/new">Make a jar</a>
      <div className="settings">
        <p>Signed in as {me.email}</p>
        {me.runsSite && <p><a href="/stats">Site statistics</a></p>}
        <label className="check"><input type="checkbox" checked={me.remind} disabled={busy} onChange={(e) => { const remind = e.target.checked; void run(async () => { await api('PATCH', '/me', { remind }); await reload(); }); }} />Email me when my jars open</label>
        <div className="controls">
          <button type="button" className="quiet" disabled={busy} onClick={() => run(async () => { await api('POST', '/me/signout'); await reload(); })}>Sign out on all devices</button>
          <Confirm label="Delete my account" ask="Delete your account? Your jars stay open to their groups." busy={busy} onYes={() => run(async () => { await api('DELETE', '/me'); await reload(); })} />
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

function SignIn() {
  const token = useSecret();
  const [email, setEmail] = useState('');
  const [bad, setBad] = useState('');
  const { busy, run, error } = useTask();
  useEffect(() => { api<{ email: string }>('POST', '/auth/verify', { token }).then((r) => setEmail(r.email), (err) => setBad(message(err))); }, [token]);
  if (bad) return <section className="sheet"><h1>This link doesn’t work</h1><p>{bad}</p><a className="button" href="/account">Get a new link</a></section>;
  if (!email) return <p className="loading" role="status">Checking your link</p>;
  return (
    <section className="sheet"><h1>Sign in</h1><p>You are signing in as {email}.</p>{error}
      <button type="button" className="button" disabled={busy} onClick={() => run(async () => { await api('POST', '/auth/verify', { token, confirm: true }); await claimSaved().catch(() => {}); seen('login_done'); go('/account', true); })}>Sign in</button>
      <p className="small">If that isn’t your address, close this page.</p>
    </section>
  );
}

function Unsubscribe() {
  const token = useSecret();
  const [done, setDone] = useState(false);
  const { busy, run, error } = useTask();
  return done ? <section className="sheet"><h1>Emails stopped</h1><p>We won’t email you when jars open. They still open on the same day.</p></section>
    : <section className="sheet"><h1>Stop opening-day emails</h1><p>You’ll still get sign-in links when you ask for one.</p>{error}<button type="button" className="button" disabled={busy} onClick={() => run(async () => { await api('POST', `/unsubscribe?t=${encodeURIComponent(token)}`); setDone(true); })}>Stop these emails</button></section>;
}

function App() {
  const [me, setMe] = useState<Account | null | undefined>(undefined);
  const reload = useCallback(async () => { try { setMe(await api<Account | null>('GET', '/me')); } catch { setMe(null); } }, []);
  useEffect(() => { void reload(); }, [reload]);
  const path = location.pathname.replace(/(.)\/$/, '$1');
  const page = path === '/' ? <Home />
    : path === '/new' ? <NewJar />
    : path.startsWith('/c/') ? <JarPage id={path.slice(3)} me={me} />
    : path === '/account' ? <AccountPage me={me} reload={reload} />
    : path === '/signin' ? <SignIn />
    : path === '/unsubscribe' ? <Unsubscribe />
    : path === '/privacy' ? <Privacy />
    : path === '/terms' ? <Terms />
    : path === '/report' ? <Report />
    : path === '/stats' ? <Suspense fallback={<p className="loading" role="status">Adding it all up</p>}><Stats /></Suspense>
    : <section className="sheet"><h1>Nothing here</h1><p>That page doesn’t exist.</p><a className="button" href="/">Go to the start</a></section>;
  return <Shell me={me}>{page}</Shell>;
}

watchExits();
createRoot(document.getElementById('root')!).render(<App />);
