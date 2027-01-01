// Everything people write is encrypted here, before it leaves the browser.
// The key lives after the # in the jar's link. Browsers never send that part to a server.
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
type Bytes = Uint8Array<ArrayBuffer>;

export function toText(bytes: Bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
export const toBytes = (s: string): Bytes => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export const isKey = (s: unknown): s is string => typeof s === 'string' && /^[\w-]{43}$/.test(s);
export const random = (bytes: number) => toText(crypto.getRandomValues(new Uint8Array(bytes)));
export const newKey = () => random(32);
const load = (key: string) => crypto.subtle.importKey('raw', toBytes(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
// Ties each ciphertext to its place, so the server cannot pass one off as another.
const params = (iv: Bytes, place: string) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(`2027-jar/1/${place}`) });

// Pads to a multiple of `block` bytes, so the stored size does not show how much was written.
export async function seal(key: string, place: string, value: unknown, block: number) {
  const raw = enc.encode(JSON.stringify(value));
  const padded = new Uint8Array(Math.ceil(raw.length / block) * block).fill(32);
  padded.set(raw);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt(params(iv, place), await load(key), padded));
  const out = new Uint8Array(12 + body.length);
  out.set(iv); out.set(body, 12);
  return toText(out);
}
// Throws when the key is wrong or anything was changed.
export async function unseal(key: string, place: string, sealed: string): Promise<unknown> {
  const all = toBytes(sealed);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt(params(all.slice(0, 12), place), await load(key), all.slice(12))));
}
