// Public settings of drand's "quicknet", a random beacon run by about 20 independent organisations.
// Every 3 seconds they publish a value nobody can work out beforehand. Answers are locked to one of those values.
export const DRAND = {
  public_key: '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a',
  period: 3,
  genesis_time: 1692803367,
  hash: '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971',
  groupHash: 'f477d5c89f21a17c863a7f937c6a6d15859414d2be09cd448d4279af331c5d3e',
  schemeID: 'bls-unchained-g1-rfc9380',
  metadata: { beaconID: 'quicknet' },
};
export const MIRRORS = ['https://api.drand.sh', 'https://drand.cloudflare.com', 'https://api2.drand.sh'];
// The first value published at or after the opening time.
export const roundFor = (openAt: number) => Math.ceil((openAt / 1000 - DRAND.genesis_time) / DRAND.period) + 1;
