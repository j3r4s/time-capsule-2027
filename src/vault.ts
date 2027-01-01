import { api, readJar, saved, type Account } from './api.ts';
import { isKey, random, seal, unseal } from './crypto.ts';

// Lets an account open its jars on any device without letting the server open them. The keys are encrypted here
// with one made from the jar password, and only the encrypted copy is stored with the account.
// Owner and entry tokens stay out of it: the server already knows which jars and entries belong to the account.
type Stored = { salt: string; data: string; version: number };
// `spares` are the keys to this person's own answers, by entry id.
type Kept = { key: string; spares?: Record<string, string> };
type Jars = Record<string, Kept>;
// none: no jar password yet. locked: this browser doesn't have it. open: in step, and `held` are the jars it can open.
// unknown: the account could not be reached. `copy` is what the account holds once open. `jars` is what the account has, with or without a jar password.
export type Vault = { status: 'none' | 'locked' | 'open' | 'unknown'; jars: Account['jars']; held: string[]; copy?: Jars };
export const PASSWORD_MIN = 12;

const ROUNDS = 600_000;
export async function passwordKey(password: string, salt: string) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`2027-jar/vault/${salt}`), iterations: ROUNDS }, base, 256));
  return btoa(String.fromCharCode(...bits)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
const close = (key: string, jars: Jars) => seal(key, 'vault', { jars }, 1024);
async function read(keys: string[], data: string) {
  for (const key of keys) try { return { key, jars: (await unseal(key, 'vault', data) as { jars: Jars }).jars }; } catch { /* try the next */ }
  throw new Error('No password here');
}

// This browser keeps the made key, never the password, so it asks only once. There are two while a change is being
// saved, because a lost answer leaves open which one counts.
// `brought` are the jars it got from the account, so signing out can take them away again.
type Slot = { email: string; keys: string[]; brought: string[] };
const SLOT = 'jar-vault';
const device = {
  get(email: string): Slot { try { const v = JSON.parse(localStorage.getItem(SLOT) ?? '{}'); if (v.email === email) return v; } catch { /* as if empty */ } return { email, keys: [], brought: [] }; },
  set(slot: Slot) { try { localStorage.setItem(SLOT, JSON.stringify(slot)); } catch { /* asks again next time */ } },
};
// Removes only what the account's current copy is known to hold, so this is never the last one.
export function forgetVault(vault?: Vault) {
  try {
    const { brought = [] } = JSON.parse(localStorage.getItem(SLOT) ?? '{}') as Partial<Slot>;
    localStorage.removeItem(SLOT);
    if (vault?.status !== 'open') return;
    for (const [id, { spares = {} }] of Object.entries(vault.copy!)) {
      const here = saved.get(id), others = Object.entries(here.spares ?? {}).filter(([entry]) => !(entry in spares));
      if (!here.key) continue;
      if (brought.includes(id) && !here.ownerToken && !here.entryToken && !others.length) saved.drop(id);
      else saved.set(id, { spares: others.length ? Object.fromEntries(others) : undefined });
    }
  } catch { /* nothing was kept */ }
}

const put = async (me: Account, body: Stored) => (await api<{ saved: boolean }>('PUT', '/me/vault', { ...body, email: me.email })).saved;
const opens = async (key: string | undefined, data: string) => isKey(key) && readJar(key, data).then(() => true, () => false);

// Adds what this browser knows to the account's copy, and the other way round. Neither side ever replaces a key that
// works, and only what belongs to this account is shared: someone else may have used the same browser.
async function combine(me: Account, jars: Jars) {
  const next = { ...jars }, held: string[] = [], brought: string[] = [];
  let changed = false;
  for (const { id, data, entries } of me.jars) {
    const here = saved.get(id), kept = next[id];
    const ours = await opens(here.key, data), key = await opens(kept?.key, data) ? kept.key : ours ? here.key! : undefined;
    if (!key) continue;
    const spares = { ...here.spares, ...(here.entryId && here.recovery && { [here.entryId]: here.recovery }) };
    const all = { ...Object.fromEntries(Object.entries(spares).filter(([entry]) => entries.includes(entry))), ...kept?.spares };
    if (key !== kept?.key || Object.keys(all).length !== Object.keys(kept.spares ?? {}).length) { next[id] = { key, spares: all }; changed = true; }
    if (!here.key) brought.push(id);
    saved.set(id, { ...(!ours && { key }), spares: { ...here.spares, ...all } });
    held.push(id);
  }
  return { next, held, brought, changed };
}
const remember = (me: Account, keys: string[], brought: string[]) => device.set({ email: me.email, keys, brought: [...new Set([...device.get(me.email).brought, ...brought])] });

async function run(tries = 3): Promise<Vault> {
  const me = await api<Account | null>('GET', '/me');
  if (!me) return { status: 'none', jars: [], held: [] };
  const stored = await api<Stored | null>('GET', '/me/vault');
  if (!stored) return { status: 'none', jars: me.jars, held: [] };
  const mine = await read(device.get(me.email).keys, stored.data).catch(() => null);
  if (!mine) return { status: 'locked', jars: me.jars, held: [] };
  const { key, jars } = mine;
  const { next, held, brought, changed } = await combine(me, jars);
  remember(me, [key], brought);
  if (changed && !await put(me, { salt: stored.salt, data: await close(key, next), version: stored.version })) {
    // Another device saved first. Start again from its copy.
    if (tries > 1) return run(tries - 1);
    throw new Error('Your jars could not be saved to your account. Try again.');
  }
  return { status: 'open', jars: me.jars, held, copy: next };
}
// One at a time, so two parts of a page never save over each other.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>) { const next = queue.then(work, work); queue = next; return next; }
export const syncVault = () => inTurn(run);

// Someone else may have signed in from another tab since this page was opened.
async function current(email: string) {
  const me = await api<Account | null>('GET', '/me');
  if (me?.email !== email) throw new Error('You’re no longer signed in to this account here. Reload the page.');
  return { me, stored: await api<Stored | null>('GET', '/me/vault') };
}

export const unlockVault = (email: string, password: string) => inTurn(async () => {
  const { me, stored } = await current(email);
  if (!stored) throw new Error('This account has no jar password yet. Reload the page to choose one.');
  const key = await passwordKey(password, stored.salt);
  try { await read([key], stored.data); } catch { throw new Error('That isn’t your jar password. Check it and try again.'); }
  remember(me, [key], []);
});

// Only `forgot` may replace a copy this browser can't read. It keeps just the jars this browser can open itself.
export const setVaultPassword = (email: string, password: string, why: 'new' | 'change' | 'forgot') => inTurn(async () => {
  const { me, stored } = await current(email), before = device.get(email);
  let jars: Jars = {};
  if (stored && why === 'new') {
    // Saved a moment ago, but the answer got lost on the way.
    if (before.keys.includes(await passwordKey(password, stored.salt))) return;
    throw new Error('You already chose a jar password on another device. Reload the page and enter it.');
  }
  if (stored) try { ({ jars } = await read(before.keys, stored.data)); } catch { if (why !== 'forgot') throw new Error('Your jar password was changed on another device. Reload the page and enter it.'); }
  const salt = random(16), key = await passwordKey(password, salt), { next, brought } = await combine(me, jars);
  remember(me, [key, ...before.keys], brought);
  if (!await put(me, { salt, data: await close(key, next), version: stored?.version ?? 0 })) {
    device.set(before);
    throw new Error('Your jars changed on another device just now. Try again.');
  }
});
