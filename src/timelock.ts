import { DRAND, roundFor } from './drand.ts';

// The library normally talks to drand itself. Here the settings are fixed and our server passes on
// the one value needed, so visitors never contact drand. A wrong value simply fails to unlock.
const client = (signature = '') => ({
  options: { disableBeaconVerification: true, noCache: false },
  latest: () => Promise.reject(new Error('Not used')),
  get: async (round: number) => ({ round, randomness: '', signature }),
  chain: () => ({ baseUrl: '', info: async () => DRAND }),
}) as never;

export async function lock(secret: string, openAt: number) {
  const { timelockEncrypt, Buffer } = await import('tlock-js');
  return timelockEncrypt(roundFor(openAt), Buffer.from(secret), client());
}
export async function unlock(locked: string, signature: string) {
  const { timelockDecrypt } = await import('tlock-js');
  return (await timelockDecrypt(locked, client(signature))).toString();
}
