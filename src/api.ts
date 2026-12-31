import { isKey, newKey, random, seal, unseal } from './crypto.ts';
import { lock, unlock } from './timelock.ts';

export type Entry = { id: string; name: string; mine: boolean; approved: boolean; answers?: string[] | null };
type Status = { id: string; lockAt: number; openAt: number; now: number; locked: boolean; opened: boolean; owner: boolean; member: boolean };
export type Capsule = Status & { title: string; questions: string[]; entries: Entry[]; stuck: boolean };
type Sealed = Status & { data: string; beacon?: string | null; entries: { id: string; name: string; mine: boolean; approved: boolean; answers?: string; released?: string | null }[] };
export type Account = { email: string; remind: boolean; runsSite?: boolean; jars: { id: string; data: string; owner: boolean; people?: number; waiting?: number }[] };
type Saved = { key?: string; ownerToken?: string; entryId?: string; entryToken?: string; recovery?: string };

export async function api<T = null>(method: string, path: string, body?: unknown, token?: string, retries = 0): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    if (retries > 0) {
      await new Promise((done) => setTimeout(done, 1500));
      return api(method, path, body, token, retries - 1);
    }
    throw new Error('No connection. Check your internet and try again.');
  }
  if (res.status === 204) return null as T;
  const data: any = await res.json().catch(() => ({ error: 'The site did not answer properly. Try again in a minute.' }));
  if (!res.ok || data?.error) throw new Error(data?.error);
  return data;
}

// Lets people without an account manage what they made. Private browsing can block this,
// in which case the jar still works and only those controls are missing.
const PREFIX = 'jar:';
export const saved = {
  get(id: string): Saved { try { return JSON.parse(localStorage.getItem(PREFIX + id) ?? '{}'); } catch { return {}; } },
  set(id: string, value: Saved) { try { localStorage.setItem(PREFIX + id, JSON.stringify({ ...saved.get(id), ...value })); } catch { /* see above */ } },
  drop(id: string) { try { localStorage.removeItem(PREFIX + id); } catch { /* see above */ } },
  all() { try { return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).map((k) => ({ id: k.slice(PREFIX.length), ...saved.get(k.slice(PREFIX.length)) })); } catch { return []; } },
};

// Only the tokens go to the server. The key must never leave this browser.
export async function claimSaved() {
  const jars = saved.all().map(({ id, ownerToken, entryId, entryToken }) => ({ id, ownerToken, entryId, entryToken }));
  for (let i = 0; i < jars.length; i += 20) await api('POST', '/me/claim', { jars: jars.slice(i, i + 20) });
}

export const jarLink = (id: string, key: string) => `${location.origin}/c/${id}#${key}`;
// Opens the jar as this person on another device: key, owner token, entry id, entry token, own answer key.
export function personalLink(id: string) {
  const s = saved.get(id);
  return `${location.origin}/c/${id}#${[s.key, s.ownerToken, s.entryId, s.entryToken, s.recovery].map((x) => x ?? '').join('.').replace(/\.+$/, '')}`;
}
export const tokens = (id: string) => { const s = saved.get(id); return [s.ownerToken, s.entryToken].filter(Boolean).join(','); };

export const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
// The server cannot check what is inside, so a bad entry must not be able to break the page.
const words = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null);

export async function readJar(key: string, data: string) {
  const v = await unseal(key, 'jar', data) as { title?: unknown; questions?: unknown; openAt?: unknown };
  const questions = (Array.isArray(v?.questions) ? v.questions : []).slice(0, 8).map((q) => words(q, 120) ?? 'Unreadable question');
  if (!questions.length) throw new Error('No questions');
  return { title: words(v.title, 60) ?? 'Untitled jar', questions, openAt: Number(v.openAt) };
}
export const sealJar = (key: string, title: string, questions: string[], openAt: number) => seal(key, 'jar', { title: clean(title), questions: questions.map(clean), openAt }, 1024);

// Turn this off to stop time-locking new answers. Answers locked earlier still open.
const TIME_LOCK = true;

// Two layers. The outer one needs the jar's link. The inner one needs `recovery`, which is locked until
// opening day. Its author also keeps a copy, in case the lock service is gone by then.
export async function sealEntry(key: string, id: string, name: string, answers: string[], openAt: number) {
  const who = clean(name), recovery = newKey(), inside = { name: who, answers: answers.map(clean) };
  const value = TIME_LOCK ? { name: who, lock: await lock(recovery, openAt), box: await seal(recovery, `${id}/locked`, inside, 1024) } : inside;
  return { recovery, body: { id: random(9), token: random(32), name: await seal(key, `${id}/name`, who, 256), answers: await seal(key, `${id}/answers`, value, 1024) } };
}
class StillLocked extends Error {}
export async function readAnswers(key: string, id: string, name: string, e: { answers: string; released?: string | null }, beacon?: string | null, recovery?: string): Promise<string[]> {
  type Inside = { name?: unknown; answers?: unknown; lock?: unknown; box?: unknown };
  let v = await (e.released ? unseal(key, `${id}/released`, e.released) : unseal(key, `${id}/answers`, e.answers)) as Inside;
  if (typeof v.lock === 'string' && typeof v.box === 'string') {
    if (!recovery && !beacon) throw new StillLocked();
    v = await unseal(recovery ?? await unlock(v.lock, beacon!), `${id}/locked`, v.box) as Inside;
  }
  // The name is sealed with the answers, so the server cannot swap who said what.
  if (!Array.isArray(v.answers) || v.name !== name) throw new Error('Mismatch');
  return v.answers.map((a) => words(a, 200) ?? 'No answer');
}

export async function fetchJar(id: string): Promise<Capsule> {
  const raw = await api<Sealed>('GET', `/capsules/${id}`, undefined, tokens(id), 2);
  // Personal links carry tokens too. Nothing is kept unless the key really opens this jar.
  const [linkKey, ownerToken, entryId, entryToken, recovery] = location.hash.slice(1).split('.');
  let key = '', jar: Awaited<ReturnType<typeof readJar>> | undefined;
  for (const k of [linkKey, saved.get(id).key]) {
    if (jar || !isKey(k)) continue;
    try { jar = await readJar(k, raw.data); key = k; } catch { /* wrong or damaged key: try the next */ }
  }
  if (!jar) throw new Error('This link is missing its key, the part after the # sign. Ask your group to send the whole link again. We don’t have a copy of the key.');
  // The date is sealed with the questions. A server that moved it could make people lock answers for too short a time.
  if (jar.openAt !== raw.openAt) throw new Error('The opening date doesn’t match the one this jar was made with. Don’t add anything, and tell the person who made it.');
  const gained = key === linkKey && Boolean(ownerToken || entryToken);
  saved.set(id, { key, ...(gained && ownerToken && { ownerToken }), ...(gained && entryId && entryToken && { entryId, entryToken, ...(isKey(recovery) && { recovery }) }) });
  // Leaves the group's link in the address bar, never the personal one.
  history.replaceState(null, '', `/c/${id}#${key}`);
  if (gained) return fetchJar(id);
  const own = saved.get(id);
  let stuck = false;
  const entries = await Promise.all(raw.entries.map(async (e): Promise<Entry> => {
    const name = await unseal(key, `${id}/name`, e.name).then((n) => words(n, 30), () => null) ?? 'Unreadable name';
    if (!e.answers) return { ...e, name, answers: undefined };
    const spare = e.mine && e.id === own.entryId ? own.recovery : undefined;
    try {
      const answers = await readAnswers(key, id, name, { answers: e.answers, released: e.released }, raw.beacon, spare);
      // The lock service has been silent for a day after opening: share our own answers without the lock.
      // This trusts this device's clock and the sealed date, not the server's word that the jar is open.
      if (spare && !raw.beacon && !e.released && Date.now() > jar.openAt + 86_400_000) {
        await api('POST', `/capsules/${id}/entries/${e.id}/release`, { answers: await seal(key, `${id}/released`, { name, answers }, 1024) }, tokens(id)).catch(() => {});
      }
      return { ...e, name, answers: jar.questions.map((_, i) => answers[i] ?? 'No answer') };
    } catch (err) {
      if (err instanceof StillLocked) { stuck = true; return { ...e, name, answers: undefined }; }
      return { ...e, name, answers: null };
    }
  }));
  const { data: _, beacon: __, ...status } = raw;
  return { ...status, ...jar, entries, stuck };
}

export const day = (ms: number) => new Date(ms).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' });
export const OPENS = Date.UTC(2027, 11, 31, 12);
// Decided by the slip's id, so the folded paper and the slip in the jar always match.
export const paperColor = (id: string) => `paper-${[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 4}`;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
