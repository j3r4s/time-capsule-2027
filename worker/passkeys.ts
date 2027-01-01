import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';

// What the passkey library needs to know about this site. Everything that touches the database stays in index.ts.
const ALGORITHMS = [-7, -257, -8]; // ES256, RS256, EdDSA
type Check = (challenge: string) => Promise<boolean>;
type Key = { id: string; public_key: string; counter: number };
const text = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const bytes = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const handle = (userId: string) => new TextEncoder().encode(userId);

export const askNew = (site: string, user: { id: string; email: string }, have: string[]) => generateRegistrationOptions({
  rpName: 'The jar', rpID: new URL(site).hostname, userName: user.email, userID: handle(user.id), attestationType: 'none', supportedAlgorithmIDs: ALGORITHMS,
  excludeCredentials: have.map((id) => ({ id })), authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
});
export const askKnown = (site: string) => generateAuthenticationOptions({ rpID: new URL(site).hostname, userVerification: 'required' });

// Both return null for anything that does not check out. Callers say the same thing whatever the reason.
export async function checkNew(site: string, response: any, fresh: Check): Promise<Key | null> {
  try {
    const { verified, registrationInfo } = await verifyRegistrationResponse({ response, expectedChallenge: fresh, expectedOrigin: site, expectedRPID: new URL(site).hostname, requireUserVerification: true, supportedAlgorithmIDs: ALGORITHMS });
    const key = registrationInfo?.credential;
    return verified && key ? { id: key.id, public_key: text(key.publicKey), counter: key.counter } : null;
  } catch { return null; }
}
export async function checkKnown(site: string, response: any, fresh: Check, key: Key & { user_id: string }): Promise<number | null> {
  try {
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({ response, expectedChallenge: fresh, expectedOrigin: site, expectedRPID: new URL(site).hostname, requireUserVerification: true, credential: { id: key.id, publicKey: bytes(key.public_key), counter: key.counter } });
    const who = response.response.userHandle;
    return verified && (!who || who === text(handle(key.user_id))) ? authenticationInfo.newCounter : null;
  } catch { return null; }
}
