import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { moving } from '../src/move.ts';
import { OLD_SITE, SITE } from '../src/year.ts';

// Two addresses with their own storage, and a browser that follows location.replace between them.
class Store {
  getItem(k: string) { return Object.hasOwn(this, k) ? (this as any)[k] : null; }
  setItem(k: string, v: string) { (this as any)[k] = String(v); }
  removeItem(k: string) { delete (this as any)[k]; }
}
const g = globalThis as any, ID = 'AAAAbbbbCCCCdddd', OTHER = 'EEEEffffGGGGhhhh';
let old: Store, fresh: Store, hops: string[] = [];
beforeEach(() => { old = new Store(); fresh = new Store(); });
function visit(link: string, referrer = '', between: (url: string) => void = () => {}) {
  hops = [];
  for (let next: string | null = link; next;) {
    assert.ok(hops.push(next) < 8, 'goes round in circles');
    between(next);
    const url = new URL(next), from = referrer;
    next = null;
    g.localStorage = url.origin === OLD_SITE ? old : fresh;
    g.document = { referrer: from };
    g.location = { origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash, replace: (to: string) => { next = to; } };
    g.history = { replaceState: (_: unknown, __: string, to: string) => { const u = new URL(to, url); g.location.hash = u.hash; g.location.pathname = u.pathname; } };
    assert.equal(moving(), next !== null);
    referrer = `${url.origin}/`;
  }
  return g.location.origin + g.location.pathname + g.location.search + g.location.hash;
}
const put = (s: Store, k: string, v: unknown) => s.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
const read = (s: Store, k: string) => JSON.parse(s.getItem(k) ?? 'null');
const mine = { key: 'K', ownerToken: 'O', entryId: 'E', entryToken: 'T', recovery: 'R', spares: { x: 'y' } };

test('an old link opens the same jar, and the keys come along', () => {
  put(old, `jar:${ID}`, mine); put(old, `jar:${OTHER}`, { key: 'K2' }); put(old, 'jar-nocount', '1'); put(old, 'unrelated', 'x');
  put(old, 'jar-vault', { email: 'a@b.c', keys: ['V'], brought: [OTHER] });
  assert.equal(visit(`${OLD_SITE}/c/${ID}#K`), `${SITE}/c/${ID}#K`);
  assert.deepEqual(read(fresh, `jar:${ID}`), mine);
  assert.equal(read(fresh, `jar:${OTHER}`).key, 'K2');
  assert.deepEqual(read(fresh, 'jar-vault'), { email: 'a@b.c', keys: ['V'], brought: [OTHER] });
  assert.equal(fresh.getItem('jar-nocount'), '1');
  assert.equal(fresh.getItem('unrelated'), null);
  // Nothing of ours is left behind, and the next visit goes straight through.
  assert.deepEqual(Object.keys(old), ['unrelated']);
  assert.equal(visit(`${OLD_SITE}/c/${ID}#K`), `${SITE}/c/${ID}#K`);
  assert.equal(hops.length, 2);
});

test('links without anything to bring, and links with a token, arrive whole', () => {
  for (const rest of [`/c/${ID}#K.O.E.T.R`, '/signin#token', '/account', '/c/x?a=1#K']) {
    assert.equal(visit(OLD_SITE + rest), SITE + rest);
    put(old, `jar:${ID}`, mine);
    assert.equal(visit(OLD_SITE + rest), SITE + rest);
    old = new Store(); fresh = new Store();
  }
});

test('nothing is replaced or lost when the two addresses differ', () => {
  put(old, `jar:${ID}`, mine); put(fresh, `jar:${ID}`, { key: 'K', entryId: 'other', entryToken: 'other' });
  put(old, `jar:${OTHER}`, { ...mine, spares: { a: '1' } }); put(fresh, `jar:${OTHER}`, { key: 'K', spares: { b: '2' } });
  visit(`${OLD_SITE}/account`);
  assert.equal(read(fresh, `jar:${ID}`).entryToken, 'other');
  assert.deepEqual(read(old, `jar:${ID}`), mine);
  assert.deepEqual(read(fresh, `jar:${OTHER}`), { ...mine, spares: { a: '1', b: '2' } });
  assert.equal(old.getItem(`jar:${OTHER}`), null);
});

test('the old copy stays unless the new address really stored it', () => {
  put(old, `jar:${ID}`, mine);
  fresh.setItem = () => { throw new Error('full'); };
  assert.equal(visit(`${OLD_SITE}/c/${ID}#K`), `${SITE}/c/${ID}#K`);
  assert.deepEqual(read(old, `jar:${ID}`), mine);
  // A page still open at the old address saves something while the keys are on their way.
  fresh = new Store();
  visit(`${OLD_SITE}/c/${ID}#K`, '', (url) => { if (url.startsWith(`${SITE}/`) && url.includes('#move=')) put(old, `jar:${ID}`, { ...mine, spares: { z: 'new' } }); });
  assert.equal(read(old, `jar:${ID}`).spares.z, 'new');
  visit(`${OLD_SITE}/c/${ID}#K`);
  assert.equal(read(fresh, `jar:${ID}`).spares.z, 'new');
  assert.equal(old.getItem(`jar:${ID}`), null);
});

test('a made-up link can neither plant keys nor delete them', () => {
  const evil = encodeURIComponent(JSON.stringify({ id: 'x', keys: [`jar:${ID}`], items: { [`jar:${ID}`]: '{"key":"evil"}' }, hash: '#h' }));
  for (const from of ['', 'https://evil.example/', `${SITE}/`]) {
    assert.equal(visit(`${SITE}/c/${ID}#move=${evil}`, from), `${SITE}/c/${ID}#h`);
    assert.equal(fresh.getItem(`jar:${ID}`), null);
  }
  put(old, `jar:${ID}`, mine);
  visit(`${OLD_SITE}/c/${ID}#moved=${evil}`);
  assert.deepEqual(read(old, `jar:${ID}`), mine);
  // Going through the old address, so that the new one sees it as the sender.
  const nested = encodeURIComponent(JSON.stringify({ id: 'x', keys: [], hash: `#move=${evil}` }));
  for (const start of [`#move=${evil}`, `#moved=${nested}`]) {
    old = new Store(); fresh = new Store();
    assert.equal(visit(`${OLD_SITE}/c/${ID}${start}`), `${SITE}/c/${ID}`);
    put(old, `jar:${OTHER}`, { key: 'K' });
    assert.equal(visit(`${OLD_SITE}/c/${ID}${start}`), `${SITE}/c/${ID}`);
    assert.equal(fresh.getItem(`jar:${ID}`), null);
  }
  for (const junk of ['#move=', '#move=%', '#move=null', '#move=3']) for (const site of [OLD_SITE, SITE]) assert.equal(visit(`${site}/c/${ID}${junk}`, `${OLD_SITE}/`), `${SITE}/c/${ID}`);
  assert.equal(visit(`${OLD_SITE}/c/${ID}#moved=%7B`), `${SITE}/c/${ID}`);
});
