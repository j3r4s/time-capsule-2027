import { saved, type Saved } from './api.ts';
import { random } from './crypto.ts';
import { OLD_SITE, SITE } from './year.ts';

// Browsers keep keys per address, so a browser that used the old address has to bring its keys along.
// They travel after the # sign, which browsers never send to a server:
// old address -> new address, which stores them -> old address, which deletes its copy -> new address.
const TAKE = '#move=', DONE = '#moved=', NOTE = 'moving';
const JAR = /^jar:([\w-]{16})$/, VAULT = 'jar-vault', NOCOUNT = 'jar-nocount';
type Items = Record<string, string>;
const pack = (mark: string, v: unknown) => mark + encodeURIComponent(JSON.stringify(v));
function unpack(mark: string): any {
  if (!location.hash.startsWith(mark)) return null;
  try { return JSON.parse(decodeURIComponent(location.hash.slice(mark.length))) ?? {}; } catch { return {}; }
}
// What was after the # sign in the link. A link must not be able to pass off its own keys as ours.
const plain = (hash: unknown) => (typeof hash === 'string' && hash.startsWith('#') && !hash.startsWith(TAKE) && !hash.startsWith(DONE) ? hash : '');
const leave = (site: string, hash: string) => location.replace(site + location.pathname + location.search + hash);

function fromOld() {
  const done = unpack(DONE);
  if (done) {
    try {
      // Only the new address knows this id, so a made-up link can't delete anything.
      const note = JSON.parse(localStorage.getItem(NOTE) ?? 'null') as { id: string; items: Items } | null;
      if (note && note.id === done.id && Array.isArray(done.keys)) {
        // A page that was still open may have saved something newer. That goes along next time.
        for (const k of done.keys) if (Object.hasOwn(note.items, k) && localStorage.getItem(k) === note.items[k]) localStorage.removeItem(k);
        localStorage.removeItem(NOTE);
      }
    } catch { /* the copy stays, and is offered again next time */ }
    return leave(SITE, plain(done.hash));
  }
  const hash = plain(location.hash);
  try {
    const items: Items = {};
    for (const k of Object.keys(localStorage)) if (JAR.test(k) || k === VAULT || k === NOCOUNT) items[k] = localStorage.getItem(k)!;
    if (Object.keys(items).length) {
      const id = random(16);
      localStorage.setItem(NOTE, JSON.stringify({ id, items }));
      return leave(SITE, pack(TAKE, { id, items, hash }));
    }
  } catch { /* storage is blocked, so there is nothing to bring */ }
  leave(SITE, hash);
}

// Fills gaps and never replaces anything. False means the two differ, and the old address keeps its copy.
function keep(k: string, value: string) {
  const id = JAR.exec(k)?.[1];
  if (k === NOCOUNT) localStorage.setItem(k, '1');
  else if (k === VAULT) {
    const there = JSON.parse(value), here = JSON.parse(localStorage.getItem(k) ?? 'null');
    const both = (name: string) => [...new Set([...here[name], ...there[name]])];
    if (!here) localStorage.setItem(k, value);
    else if (here.email === there.email) localStorage.setItem(k, JSON.stringify({ ...here, keys: both('keys'), brought: both('brought') }));
  } else if (id) {
    const there = JSON.parse(value) as Saved, here = saved.get(id);
    if ((['key', 'ownerToken', 'entryId', 'entryToken', 'recovery'] as const).some((f) => here[f] && there[f] && here[f] !== there[f])) return false;
    const all = JSON.stringify({ ...there, ...here, spares: { ...there.spares, ...here.spares } });
    localStorage.setItem(k, all);
    return localStorage.getItem(k) === all;
  } else return false;
  return true;
}
function toNew() {
  const sent = unpack(TAKE);
  if (!sent) return false;
  const hash = plain(sent.hash), keys: string[] = [];
  // Only the old address itself may hand over keys.
  if (document.referrer === `${OLD_SITE}/` && sent.items && typeof sent.items === 'object') {
    for (const [k, value] of Object.entries(sent.items)) try { if (keep(k, value as string)) keys.push(k); } catch { /* stays at the old address */ }
  }
  if (keys.length) { leave(OLD_SITE, pack(DONE, { id: sent.id, keys, hash })); return true; }
  history.replaceState(null, '', location.pathname + location.search + hash);
  return false;
}

// True while the browser is on its way to another address, so there is no page to show here.
export function moving() {
  if (location.origin === OLD_SITE) { fromOld(); return true; }
  return location.origin === SITE && toNew();
}
