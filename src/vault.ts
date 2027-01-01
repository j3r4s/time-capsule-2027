import { api, readJar, saved, type Account } from './api.ts';
import { isKey, newKey, random, seal, toBytes, toText, unseal } from './crypto.ts';

// Lets an account open its jars on any device without letting the server open them.
// The keys to the jars are encrypted with a random account key. That key is stored too, but only encrypted:
// once with a key made from the password, and once for each passkey with a key only that passkey can make.
// Owner and entry tokens stay out of it: the server already knows which jars and entries belong to the account.
// Accounts from before passkeys have no `wrapped`, and their password key is the account key. That changes by itself (see run).
type Stored = { salt: string; data: string; version: number; wrapped: string | null };
// `spares` are the keys to this person's own answers, by entry id.
type Kept = { key: string; spares?: Record<string, string> };
type Jars = Record<string, Kept>;
// none: no password yet. locked: this browser has no key to the account. open: in step, and `held` are the jars it can open.
// unknown: the account could not be reached. `out` is when nobody is signed in any more. `older` is an account whose password can't sign in yet. `copy` is what the account holds once open. `jars` is what the account has, with or without a password.
export type Vault = { status: 'none' | 'locked' | 'open' | 'unknown'; jars: Account['jars']; held: string[]; out?: boolean; older?: boolean; copy?: Jars };
export const PASSWORD_MIN = 12;

const ROUNDS = 600_000;
export async function passwordKey(password: string, salt: string) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return toText(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`2027-jar/vault/${salt}`), iterations: ROUNDS }, base, 256)));
}
// What the server gets to check a password. It can't be turned back into the password key, so it opens nothing.
export async function passwordProof(key: string) {
  const base = await crypto.subtle.importKey('raw', toBytes(key), 'HKDF', false, ['deriveBits']);
  return toText(new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new TextEncoder().encode('2027-jar/sign-in') }, base, 256)));
}
const close = (key: string, jars: Jars) => seal(key, 'vault', { jars }, 1024);
// The account key, encrypted with a password key or a passkey's key.
const wrap = (by: string, place: 'password' | 'passkey', key: string) => seal(by, `vault/${place}`, { key }, 128);
async function unwrap(by: string, place: 'password' | 'passkey', wrapped: string) {
  const { key } = await unseal(by, `vault/${place}`, wrapped) as { key: unknown };
  if (!isKey(key)) throw new Error('Not a key');
  return key;
}
const byPassword = async (passKey: string, salt: string, key: string) => ({ salt, wrapped: await wrap(passKey, 'password', key), proof: await passwordProof(passKey) });
// `keys` may be account keys or password keys.
async function read(keys: string[], stored: Stored) {
  const all = [...keys];
  if (stored.wrapped) for (const key of keys) try { all.push(await unwrap(key, 'password', stored.wrapped)); } catch { /* try the next */ }
  for (const key of all) try { return { key, jars: (await unseal(key, 'vault', stored.data) as { jars: Jars }).jars }; } catch { /* try the next */ }
  throw new Error('No key here');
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

const put = async (me: Account, body: { salt: string; data: string; version: number; wrapped?: string; proof?: string; reset?: boolean }) => (await api<{ saved: boolean }>('PUT', body.proof ? '/me/vault/password' : '/me/vault', { ...body, email: me.email })).saved;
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
  if (!me) return { status: 'none', jars: [], held: [], out: true };
  const stored = await api<Stored | null>('GET', '/me/vault');
  if (!stored) return { status: 'none', jars: me.jars, held: [] };
  const mine = await read(device.get(me.email).keys, stored).catch(() => null);
  if (!mine) return { status: 'locked', jars: me.jars, held: [] };
  // An older account gets its own key here, so its password can sign in and passkeys can open it. Right after signing in
  // only, because the server takes a new way to sign in from nobody else. Until then it works as it did.
  const { jars } = mine, older = !stored.wrapped && me.fresh;
  const key = older ? newKey() : mine.key, { next, held, brought, changed } = await combine(me, jars);
  // Both until the change is known to be saved, because a lost answer leaves open which one counts.
  remember(me, older ? [key, mine.key] : [key], brought);
  if ((changed || older) && !await put(me, { salt: stored.salt, data: await close(key, next), version: stored.version, ...(older && await byPassword(mine.key, stored.salt, key)) })) {
    // Another device saved first. Start again from its copy.
    device.set({ ...device.get(me.email), keys: [mine.key] });
    if (tries > 1) return run(tries - 1);
    throw new Error('Your jars could not be saved to your account. Try again.');
  }
  if (older) remember(me, [key], []);
  // Not with the key of an older account, which is made from the password and about to be replaced.
  const waits = !stored.wrapped && !older;
  if (!waits) await teachPasskey(me, key).catch(() => { /* this passkey asks for the password again next time */ });
  return { status: 'open', jars: me.jars, held, copy: next, ...(waits && { older: true }) };
}
// One at a time, so two parts of a page never save over each other.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>) { const next = queue.then(work, work); queue = next; return next; }
export const syncVault = () => inTurn(() => run());

// Someone else may have signed in from another tab since this page was opened.
async function current(email: string) {
  const me = await api<Account | null>('GET', '/me');
  if (me?.email !== email) throw new Error('You’re no longer signed in to this account here. Reload the page.');
  return { me, stored: await api<Stored | null>('GET', '/me/vault') };
}

export const unlockVault = (email: string, password: string) => inTurn(async () => {
  const { me, stored } = await current(email);
  if (!stored) throw new Error('This account has no password yet. Reload the page to choose one.');
  const key = await passwordKey(password, stored.salt);
  let mine;
  try { mine = await read([key], stored); } catch { throw new Error('That isn’t your password. Check it and try again.'); }
  remember(me, [mine.key], []);
});

// Only `forgot` may replace a copy this browser can't read. It keeps just the jars this browser can open itself.
export const setVaultPassword = (email: string, password: string, why: 'new' | 'change' | 'forgot') => inTurn(async () => {
  const { me, stored } = await current(email), before = device.get(email);
  let jars: Jars = {}, key = newKey(), reset = false;
  if (stored && why === 'new') {
    // Saved a moment ago, but the answer got lost on the way.
    const same = await read([await passwordKey(password, stored.salt)], stored).catch(() => null);
    if (same && before.keys.includes(same.key)) return;
    throw new Error('You already chose a password on another device. Reload the page and enter it.');
  }
  // The account key stays, so passkeys keep working. Only someone who can't open the account gets a new one.
  if (stored) try { ({ jars, key } = await read(before.keys, stored)); } catch { if (why !== 'forgot') throw new Error('Your password was changed on another device. Reload the page and enter it.'); reset = true; }
  const salt = random(16), { next, brought } = await combine(me, jars);
  remember(me, [...new Set([key, ...before.keys])], brought);
  if (!await put(me, { ...await byPassword(await passwordKey(password, salt), salt, key), data: await close(key, next), version: stored?.version ?? 0, ...(reset && { reset }) })) {
    device.set(before);
    throw new Error('Your jars changed on another device just now. Try again.');
  }
});

// Remembers how an account opens here, right after signing in to it.
const keep = (email: string, key: string) => device.set({ ...device.get(email), keys: [...new Set([key, ...device.get(email).keys])] });

// One password signs in and opens the jars. `token` is from an emailed link, for when someone else used up the tries.
async function enter(address: string, password: string, token?: string) {
  const { salt } = await api<{ salt: string }>('POST', '/auth/salt', { email: address });
  const key = await passwordKey(password, salt);
  const { email } = await api<{ email: string }>('POST', '/auth/password', { email: address, proof: await passwordProof(key), token });
  keep(email, key);
}
export const signInWithPassword = (address: string, password: string, token?: string) => inTurn(() => enter(address, password, token));
// Makes an account that is ready at once. Someone who already has one and types the right password is signed in to it.
export const signUp = (address: string, password: string) => inTurn(async () => {
  const salt = random(16), key = newKey();
  const { email, made } = await api<{ email: string; made: boolean }>('POST', '/auth/signup', { email: address, data: await close(key, {}), ...await byPassword(await passwordKey(password, salt), salt, key) });
  if (made) return keep(email, key);
  await enter(address, password).catch((err) => { throw new Error(/don’t go together/.test(String(err)) ? 'There’s already an account with this email, but this password doesn’t sign in to it right now. Get a link by email instead.' : (err as Error).message); });
});

// `by` is the key the passkey made, if it can make one. It stays in memory until the account's copy for this passkey is right.
let passkey: { email: string; id: string; by: string; holds?: string } | undefined;
export const usePasskey = (email: string, id: string, by: string | undefined, wrapped: string | null) => inTurn(async () => {
  if (!by) return;
  const holds = wrapped ? await unwrap(by, 'passkey', wrapped).catch(() => undefined) : undefined;
  passkey = { email, id, by, holds };
  if (holds) keep(email, holds);
});
async function teachPasskey(me: Account, key: string) {
  if (passkey?.email !== me.email) return;
  const { id, by, holds } = passkey;
  if (holds !== key) await api('PUT', `/me/passkeys/${id}`, { wrapped: await wrap(by, 'passkey', key) });
  passkey = undefined;
}
