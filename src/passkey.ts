import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api, type Account } from './api.ts';
import { random, toText } from './crypto.ts';
import { usePasskey } from './vault.ts';

export const canPasskey = () => browserSupportsWebAuthn();

// Asks the passkey to make a key as well, always the same one for this site. Devices that can't do it ignore this.
const extensions: any = { prf: { eval: { first: new TextEncoder().encode('2027-jar/account-key') } } };
// The key has to stay in this browser, so it is taken out of the answer before that goes to the server.
function takeKey(answer: { clientExtensionResults: unknown }) {
  const prf = (answer.clientExtensionResults as any)?.prf, first = prf?.results?.first;
  answer.clientExtensionResults = {};
  return { able: Boolean(prf?.enabled || first), key: first ? toText(ArrayBuffer.isView(first) ? new Uint8Array(first.buffer as ArrayBuffer, first.byteOffset, first.byteLength) : new Uint8Array(first)) : undefined };
}
// The names browsers give to "you closed the window" and "you waited too long".
function explain(err: unknown): never {
  const name = (err as Error)?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') throw new Error('No passkey was used. Try again if you didn’t mean to stop.');
  if (name === 'InvalidStateError') throw new Error('This device already has a passkey for your account.');
  throw new Error('Your browser couldn’t use a passkey here. Use your password or an email link.');
}

export async function signInWithPasskey() {
  const optionsJSON = await api<any>('POST', '/auth/passkey/start', {});
  const response = await startAuthentication({ optionsJSON: { ...optionsJSON, extensions } }).catch(explain);
  const { key } = takeKey(response);
  const { email, id, wrapped } = await api<{ email: string; id: string; wrapped: string | null }>('POST', '/auth/passkey', { response });
  await usePasskey(email, id, key, wrapped);
}

// The caller syncs the vault afterwards, which teaches the new passkey to open it.
export async function addPasskey(me: Account) {
  const optionsJSON = await api<any>('POST', '/me/passkeys/start', {});
  // Someone else may have signed in from another tab since this page was opened.
  if (optionsJSON.user.name !== me.email) throw new Error('You’re no longer signed in to this account here. Reload the page.');
  const response = await startRegistration({ optionsJSON: { ...optionsJSON, extensions: { ...optionsJSON.extensions, ...extensions } } }).catch(explain);
  let { able, key } = takeKey(response);
  const { id } = await api<{ id: string }>('POST', '/me/passkeys', { response });
  // Some devices only make the key when the passkey is used. If this second step is skipped, the next sign-in does it.
  if (able && !key) {
    const again = await startAuthentication({ optionsJSON: { challenge: random(32), rpId: optionsJSON.rp.id, allowCredentials: [{ id, type: 'public-key' }], userVerification: 'required', extensions } }).catch(() => null);
    if (again) ({ key } = takeKey(again));
  }
  await usePasskey(me.email, id, key, null);
}
