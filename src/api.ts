import { isKey, newKey, random, seal, unseal } from './crypto.ts';
import { lock, unlock } from './timelock.ts';
import { opening, yearAt } from './year.ts';

export type Entry = { id: string; name: string; mine: boolean; approved: boolean; color: number; mark?: number; place?: Place | null; answers?: string[] | null };
export type Place = { city: string; at: [number, number] };
type Status = { id: string; lockAt: number; openAt: number; now: number; locked: boolean; opened: boolean; owner: boolean; member: boolean; mark?: number };
export type Capsule = Status & { title: string; questions: string[]; entries: Entry[]; stuck: boolean };
type Sealed = Status & { data: string; beacon?: string | null; entries: { id: string; name: string; mine: boolean; approved: boolean; color: number; mark?: number; place?: string | null; answers?: string; released?: string | null }[] };
export type Account = { email: string; remind: boolean; confirmed: boolean; fresh: boolean; passkeys: { id: string; at: number; opens: boolean }[]; runsSite?: boolean; paper?: number | null; jars: { id: string; data: string; old: boolean; owner: boolean; entries: string[]; people?: number; waiting?: number }[] };
// `spares` are keys to this account's own answers that were written on other devices, by entry id.
export type Saved = { key?: string; ownerToken?: string; entryId?: string; entryToken?: string; recovery?: string; spares?: Record<string, string> };

export async function api<T = null>(method: string, path: string, body?: unknown, token?: string, retries = 0, credentials: RequestCredentials = 'same-origin'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials,
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    if (retries > 0) {
      await new Promise((done) => setTimeout(done, 1500));
      return api(method, path, body, token, retries - 1, credentials);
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
export async function claimSaved(only?: string) {
  const jars = saved.all().filter((j) => !only || j.id === only).map(({ id, ownerToken, entryId, entryToken }) => ({ id, ownerToken, entryId, entryToken }));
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
// Where someone lives, if they want the group to know. Sealed like their name, so only people in the jar can read it.
export const sealPlace = (key: string, id: string, place: Place) => seal(key, `${id}/place`, place, 256);
export async function readPlace(key: string, id: string, sealed?: string | null): Promise<Place | null> {
  const v = sealed ? await unseal(key, `${id}/place`, sealed).catch(() => null) as { city?: unknown; at?: unknown } | null : null;
  const city = words(v?.city, 40), at = Array.isArray(v?.at) ? v.at.map(Number) : [];
  return city && at.length === 2 && Math.abs(at[0]) <= 90 && Math.abs(at[1]) <= 180 ? { city, at: [at[0], at[1]] } : null;
}
class StillLocked extends Error {}
export class NoKey extends Error {}
export async function readAnswers(key: string, id: string, name: string, e: { answers: string; released?: string | null }, beacon?: string | null, recovery?: string): Promise<string[]> {
  type Inside = { name?: unknown; answers?: unknown; lock?: unknown; box?: unknown };
  let v = await (e.released ? unseal(key, `${id}/released`, e.released) : unseal(key, `${id}/answers`, e.answers)) as Inside;
  if (typeof v.lock === 'string' && typeof v.box === 'string') {
    if (!recovery && !beacon) throw new StillLocked();
    const { lock: shut, box } = v as { lock: string; box: string }, open = (k: string) => unseal(k, `${id}/locked`, box) as Promise<Inside>;
    const late = async () => open(await unlock(shut, beacon!));
    // A damaged spare key must not hide an answer that the lock service can open.
    v = await (recovery ? open(recovery).catch((err) => { if (beacon) return late(); throw err; }) : late());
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
  if (!jar) throw new NoKey('This link is missing its key, the part after the # sign. If you saved this jar to an account, sign in there. If not, ask your group to send the whole link again.');
  // The date is sealed with the questions. A server that moved it could make people lock answers for too short a time.
  if (jar.openAt !== raw.openAt) throw new Error('The opening date doesn’t match the one this jar was made with. Don’t add anything, and tell the person who made it.');
  // A personal link can arrive cut off. Only tokens the server accepts on their own, without the account, may replace stored ones.
  const gained = key === linkKey && Boolean(ownerToken || entryToken), now = saved.get(id);
  const proof = gained ? await api<Sealed>('GET', `/capsules/${id}`, undefined, [ownerToken, entryToken].filter(Boolean).join(','), 2, 'omit') : undefined;
  saved.set(id, { key, ...(proof?.owner && { ownerToken }), ...(proof?.entries.some((e) => e.mine && e.id === entryId) && {
    entryId, entryToken, recovery: isKey(recovery) ? recovery : now.entryId === entryId ? now.recovery : undefined,
  }) });
  // Leaves the group's link in the address bar, never the personal one.
  history.replaceState(null, '', `/c/${id}#${key}`);
  if (gained) return fetchJar(id);
  const own = saved.get(id);
  let stuck = false;
  const entries = await Promise.all(raw.entries.map(async (e): Promise<Entry> => {
    const name = await unseal(key, `${id}/name`, e.name).then((n) => words(n, 30), () => null) ?? 'Unreadable name';
    const place = await readPlace(key, e.id, e.place);
    if (!e.answers) return { ...e, name, place, answers: undefined };
    const spare = e.mine ? (e.id === own.entryId && own.recovery) || own.spares?.[e.id] : undefined;
    try {
      const answers = await readAnswers(key, id, name, { answers: e.answers, released: e.released }, raw.beacon, spare);
      // The lock service has been silent for a day after opening: share our own answers without the lock.
      // This trusts this device's clock and the sealed date, not the server's word that the jar is open.
      if (spare && !raw.beacon && !e.released && Date.now() > jar.openAt + 86_400_000) {
        await api('POST', `/capsules/${id}/entries/${e.id}/release`, { answers: await seal(key, `${id}/released`, { name, answers }, 1024) }, tokens(id)).catch(() => {});
      }
      return { ...e, name, place, answers: jar.questions.map((_, i) => answers[i] ?? 'No answer') };
    } catch (err) {
      if (err instanceof StillLocked) { stuck = true; return { ...e, name, place, answers: undefined }; }
      return { ...e, name, place, answers: null };
    }
  }));
  const { data: _, beacon: __, ...status } = raw;
  return { ...status, ...jar, entries, stuck };
}

export const day = (ms: number, timeZone?: string) => new Date(ms).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric', timeZone });
// The server writes the year into the page, so a wrong clock on someone's phone changes nothing.
export const YEAR = Number(globalThis.document?.documentElement.dataset.year) || yearAt(Date.now());
// Always named by the same date, even where noon UTC is already the next day.
export const OPENING_DAY = day(opening(YEAR), 'UTC');
export const COLORS = 8;
// The server picks a color for each entry, so everyone in the group sees the same one.
// Whoever runs the site also has a special paper. The server says so, from the account, so typing their name is not enough.
export const paperColor = (color: number, mark?: number) => `paper-${Math.abs(Math.trunc(Number(color) || 0)) % COLORS}${mark === undefined ? '' : ` own own-${mark}`}`;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
