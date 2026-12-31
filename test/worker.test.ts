import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { createWorker } from '../worker/index.ts';

import { newKey } from '../src/crypto.ts';
import { readAnswers, readJar, sealEntry, sealJar } from '../src/api.ts';
import { roundFor } from '../src/drand.ts';

const SITE = 'https://2027.srnk1.eu', SECRET = 'Zanzibar-secret';
const T0 = Date.parse('2027-01-01T00:00:00Z'), LOCK = Date.parse('2027-01-31T12:00:00Z'), OPEN = Date.parse('2027-12-31T12:00:00Z');
let proxy: any, env: any, now = T0, mails: any[] = [], mailStatus = 200, limited = false, drandCalls = 0;
let drand: (url: string) => string | null = () => null;
const worker = createWorker(() => now, (async (url: string, init: any) => {
  if (url.includes('drand')) {
    drandCalls++;
    const signature = drand(url);
    return signature ? Response.json({ round: Number(url.split('/').pop()), signature }) : new Response('{}', { status: 503 });
  }
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(init.headers.Authorization, 'Bearer test-key');
  if (mailStatus !== 200) return Response.json({ name: 'some_error' }, { status: mailStatus });
  const mail = JSON.parse(init.body);
  mails.push({ ...mail, to: mail.to[0], key: init.headers['Idempotency-Key'] });
  return Response.json({ id: 'x' });
}) as any);

before(async () => {
  proxy = await getPlatformProxy({ persist: false, configPath: new URL('../wrangler.jsonc', import.meta.url).pathname });
  const limiter = { limit: async () => ({ success: !limited }) };
  env = {
    DB: proxy.env.DB, SITE_URL: SITE, MAIL_FROM: 'Jar <jar@2027.srnk1.eu>', RESEND_API_KEY: 'test-key', OWNER_EMAIL: 'boss@example.com',
    LOCK_AT: new Date(LOCK).toISOString(),
    AUTH_LIMIT: limiter, WRITE_LIMIT: limiter, STATS_LIMIT: limiter,
    ASSETS: { fetch: async () => new Response('<title>What will 2027 do to your friends?</title>') },
  };
  const sql = ['0001_init', '0002_encrypted'].map((f) => readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8').replace(/^--.*$/gm, '')).join('');
  await env.DB.batch(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => env.DB.prepare(s)));
});
after(() => proxy.dispose());
beforeEach(async () => {
  now = T0; mails = []; drandCalls = 0; drand = () => null; mailStatus = 200; limited = false; env.RESEND_API_KEY = 'test-key';
  await env.DB.batch(['stats', 'beacons', 'reminders', 'entries', 'capsules', 'sessions', 'login_tokens', 'users'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

type Opts = { cookie?: string; token?: string; origin?: string };
async function call(method: string, path: string, body?: unknown, { cookie, token, origin = SITE }: Opts = {}) {
  const res = await worker.fetch(new Request(SITE + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { origin, ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...(token && { authorization: `Bearer ${token}` }) },
  }), env);
  return { status: res.status, body: res.status === 204 ? null : await res.json() as any, setCookie: res.headers.get('set-cookie') };
}
const linkToken = () => mails.at(-1).text.match(/signin#([\w-]+)/)[1];
const count = async (sql: string, ...args: unknown[]) => (await env.DB.prepare(`SELECT count(*) n FROM ${sql}`).bind(...args).first()).n;
async function signIn(email: string) {
  assert.equal((await call('POST', '/api/auth/request', { email })).status, 200);
  const res = await call('POST', '/api/auth/verify', { token: linkToken(), confirm: true });
  assert.equal(res.status, 200);
  return res.setCookie!.split(';')[0];
}
const key = newKey();
const make = async (opts: Opts = {}, openAt: unknown = OPEN) => (await call('POST', '/api/capsules', { data: await sealJar(key, 'Crew-secret', ['Who moves?', 'Who wins?'], openAt as number), openAt }, opts)).body;
const entry = async (id: string, name: string) => (await sealEntry(key, id, name, [SECRET, 'Mia'], OPEN)).body;
const join = async (id: string, name: string, opts: Opts = {}) => {
  const body = await entry(id, name), res = await call('POST', `/api/capsules/${id}/entries`, body, opts);
  return res.status === 201 ? { ...res, body: { ...res.body, id: body.id, entryToken: body.token } } : res;
};

test('the server never receives or stores anything readable', async () => {
  const { id, ownerToken } = await make();
  await join(id, 'Samantha', { token: ownerToken });
  const dump = JSON.stringify([await env.DB.prepare('SELECT * FROM capsules').all(), await env.DB.prepare('SELECT * FROM entries').all()]);
  for (const word of ['Crew-secret', 'Samantha', SECRET, 'Who moves', key, ownerToken]) assert.ok(!dump.includes(word), word);
  const { body } = await call('GET', `/api/capsules/${id}`);
  assert.equal((await readJar(key, body.data)).title, 'Crew-secret');
  await assert.rejects(readJar(newKey(), body.data));
  // Readable text is refused, so an old or broken page cannot store any by accident.
  assert.equal((await call('POST', '/api/capsules', { title: 'Crew', questions: ['x'] })).status, 400);
  assert.equal((await call('POST', `/api/capsules/${id}/entries`, { name: 'Sam', answers: ['a plain answer that is long enough to pass a length check'] })).status, 400);
});

test('sealed text hides its length and cannot be changed or moved', async () => {
  const [short, long] = [(await sealEntry(key, 'jar1', 'Jo', ['a'], OPEN)).body, (await sealEntry(key, 'jar1', 'Aleksandra', ['b'.repeat(200)], OPEN)).body];
  assert.equal(short.name.length, long.name.length);
  assert.equal(short.answers.length, long.answers.length);
  const { unseal } = await import('../src/crypto.ts');
  assert.equal(await unseal(key, 'jar1/name', short.name), 'Jo');
  await assert.rejects(unseal(key, 'jar2/name', short.name));
  await assert.rejects(unseal(key, 'jar1/answers', short.name));
  await assert.rejects(unseal(key, 'jar1/name', short.name.slice(0, 30) + (short.name[30] === 'A' ? 'B' : 'A') + short.name.slice(31)));
});

test('a link alone shows no names, no answers and no head count, even after opening', async () => {
  const { id, ownerToken } = await make();
  await join(id, 'Sam', { token: ownerToken });
  const mia = (await join(id, 'Mia')).body;
  assert.equal(mia.approved, false);
  for (const t of [T0, LOCK, OPEN]) {
    now = t;
    for (const opts of [{}, { token: 'wrong' }, { token: 'wrong,wrong' }]) {
      const { body } = await call('GET', `/api/capsules/${id}`, undefined, opts);
      assert.deepEqual([body.entries, body.member, body.owner], [[], false, false]);
    }
    // Someone still waiting sees only their own request.
    const { body } = await call('GET', `/api/capsules/${id}`, undefined, { token: mia.entryToken });
    assert.deepEqual([body.entries.map((e: any) => e.id), body.member, 'answers' in body.entries[0]], [[mia.id], false, false]);
  }
});

test('only the owner can let people in, and only then do they see the group', async () => {
  const { id, ownerToken } = await make(), other = await make();
  const sam = (await join(id, 'Sam', { token: ownerToken })).body, mia = (await join(id, 'Mia')).body, leo = (await join(id, 'Leo')).body;
  assert.equal(sam.approved, true);
  const approve = (who: any, token?: string, jar = id) => call('POST', `/api/capsules/${jar}/entries/${who.id}/approve`, undefined, { token });
  for (const t of [undefined, mia.entryToken, sam.entryToken, other.ownerToken]) assert.equal((await approve(mia, t)).status, 403);
  // An owner cannot reach into another jar.
  assert.equal((await approve(mia, other.ownerToken, other.id)).status, 404);
  assert.equal((await approve(mia, ownerToken)).status, 204);
  assert.equal((await approve(leo, mia.entryToken)).status, 403);
  const seen = (await call('GET', `/api/capsules/${id}`, undefined, { token: mia.entryToken })).body;
  assert.deepEqual(seen.entries.map((e: any) => e.id), [sam.id, mia.id]);
  assert.equal((await call('GET', `/api/capsules/${id}`, undefined, { token: ownerToken })).body.entries.length, 3);
  assert.equal((await call('DELETE', `/api/capsules/${id}/entries/${leo.id}`, undefined, { token: ownerToken })).status, 204);
  assert.deepEqual((await call('GET', `/api/capsules/${id}`, undefined, { token: leo.entryToken })).body.entries, []);
});

test('nobody gets answers before opening, not even as ciphertext', async () => {
  const cookie = await signIn('sam@example.com');
  const { id, ownerToken } = await make({ cookie });
  await join(id, 'Sam', { cookie });
  for (const t of [T0, LOCK, OPEN - 1]) {
    now = t;
    const { body } = await call('GET', `/api/capsules/${id}`, undefined, { token: ownerToken, cookie });
    assert.equal(body.entries.length, 1);
    assert.ok(!('answers' in body.entries[0]));
  }
  now = OPEN;
  assert.ok((await call('GET', `/api/capsules/${id}`, undefined, { token: ownerToken })).body.entries[0].answers);
});

test('no one can join after the closing date or an early close, and floods of requests take no places', async () => {
  const a = await make();
  assert.equal((await call('POST', `/api/capsules/${a.id}/lock`, undefined, { token: 'wrong' })).status, 403);
  assert.equal((await call('POST', `/api/capsules/${a.id}/lock`, undefined, { token: a.ownerToken })).body.locked, true);
  assert.equal((await join(a.id, 'Sam')).status, 403);
  const b = await make(), row = await entry(b.id, 'P');
  const fill = (approved: number, n: number) => env.DB.batch(Array.from({ length: n }, (_, i) => env.DB.prepare('INSERT INTO entries VALUES (?,?,?,?,?,NULL,?,?,NULL)').bind(`${approved}-${i}`, b.id, row.name, row.answers, 'x', approved, now)));
  await fill(0, 100);
  assert.match((await join(b.id, 'Late')).body.error, /waiting/);
  assert.equal((await join(b.id, 'Owner', { token: b.ownerToken })).status, 201);
  await fill(1, 49);
  assert.match((await call('POST', `/api/capsules/${b.id}/entries/0-1/approve`, undefined, { token: b.ownerToken })).body.error, /full/);
  const c = await make();
  now = LOCK;
  assert.match((await join(c.id, 'Sam')).body.error, /closed/);
  assert.equal((await call('POST', '/api/capsules', { data: await sealJar(key, 'x', ['y'], OPEN), openAt: OPEN })).status, 403);
});

test('sign-in links work once, expire, and only hashes are stored', async () => {
  await call('POST', '/api/auth/request', { email: ' Sam@Example.com ' });
  assert.equal(mails[0].to, 'sam@example.com');
  const token = linkToken();
  assert.ok(!JSON.stringify((await env.DB.prepare('SELECT * FROM login_tokens').all()).results).includes(token));
  assert.equal((await call('POST', '/api/auth/verify', { token })).body.email, 'sam@example.com');
  const ok = await call('POST', '/api/auth/verify', { token, confirm: true });
  assert.match(ok.setCookie!, /^__Host-session=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000$/);
  assert.equal((await call('POST', '/api/auth/verify', { token, confirm: true })).status, 400);
  const session = ok.setCookie!.split(';')[0].split('=')[1];
  assert.ok(!JSON.stringify((await env.DB.prepare('SELECT * FROM sessions').all()).results).includes(session));
  await call('POST', '/api/auth/request', { email: 'mia@example.com' });
  now += 15 * 60_000;
  assert.equal((await call('POST', '/api/auth/verify', { token: linkToken(), confirm: true })).status, 400);
  for (const bad of [undefined, '', 5, {}]) assert.equal((await call('POST', '/api/auth/verify', { token: bad, confirm: true })).status, 400);
});

test('one link opened several times at once gives one session', async () => {
  await call('POST', '/api/auth/request', { email: 'sam@example.com' });
  const token = linkToken();
  const results = await Promise.all([1, 2, 3].map(() => call('POST', '/api/auth/verify', { token, confirm: true })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400, 400]);
});

test('sign-in emails are limited per address, even in parallel, and used links still count', async () => {
  await signIn('sam@example.com');
  const r = await Promise.all([1, 2, 3, 4].map(() => call('POST', '/api/auth/request', { email: 'sam@example.com' })));
  assert.equal(r.filter((x) => x.status === 200).length, 2);
  assert.equal(mails.length, 3);
  now += 15 * 60_000 + 1;
  assert.equal((await call('POST', '/api/auth/request', { email: 'sam@example.com' })).status, 200);
});

test('a failed or unconfigured email leaves no usable link and logs no link', async (t) => {
  const logs: string[] = [];
  for (const m of ['log', 'error'] as const) t.mock.method(console, m, (s: string) => { logs.push(s); });
  mailStatus = 422;
  assert.equal((await call('POST', '/api/auth/request', { email: 'sam@example.com' })).status, 503);
  env.RESEND_API_KEY = undefined;
  assert.equal((await call('POST', '/api/auth/request', { email: 'sam@example.com' })).status, 503);
  assert.equal(await count('login_tokens WHERE expires_at > ?', now), 0);
  assert.ok(logs.length && !logs.join().includes('signin#') && !logs.join().includes('sam@'));
});

test('sessions expire and signing out ends all of them', async () => {
  const a = await signIn('sam@example.com'), b = await signIn('sam@example.com');
  assert.equal((await call('GET', '/api/me', undefined, { cookie: a })).body.email, 'sam@example.com');
  assert.equal((await call('POST', '/api/me/signout', undefined, { cookie: a })).status, 204);
  assert.equal((await call('GET', '/api/me', undefined, { cookie: b })).body, null);
  const c = await signIn('mia@example.com');
  now += 30 * 86_400_000;
  assert.equal((await call('GET', '/api/me', undefined, { cookie: c })).body, null);
});

test('other sites cannot make changes, and signed-out visitors cannot use account routes', async () => {
  const cookie = await signIn('sam@example.com');
  for (const origin of ['https://evil.example', 'null', '']) assert.equal((await call('DELETE', '/api/me', undefined, { cookie, origin })).status, 403);
  for (const [m, p] of [['DELETE', '/api/me'], ['PATCH', '/api/me'], ['POST', '/api/me/claim'], ['POST', '/api/me/signout']]) assert.equal((await call(m, p, {})).status, 401);
});

test('people only control their own jars and predictions', async () => {
  const sam = await signIn('sam@example.com'), mia = await signIn('mia@example.com');
  const jar = await make({ cookie: sam });
  const e = (await join(jar.id, 'Mia', { cookie: mia })).body;
  const leo = (await join(jar.id, 'Leo')).body;
  assert.equal((await call('DELETE', `/api/capsules/${jar.id}`, undefined, { cookie: mia })).status, 403);
  assert.equal((await call('POST', `/api/capsules/${jar.id}/lock`, undefined, { cookie: mia })).status, 403);
  assert.equal((await call('DELETE', `/api/capsules/${jar.id}/entries/${leo.id}`, undefined, { cookie: mia, token: e.entryToken })).status, 403);
  assert.equal((await call('DELETE', `/api/capsules/${jar.id}/entries/${leo.id}`)).status, 403);
  const other = await make({ cookie: mia });
  assert.equal((await call('DELETE', `/api/capsules/${other.id}/entries/${leo.id}`, undefined, { cookie: mia })).status, 204);
  assert.equal(await count('entries WHERE id = ?', leo.id), 1);
  assert.equal((await call('DELETE', `/api/capsules/${jar.id}/entries/${leo.id}`, undefined, { token: leo.entryToken })).status, 204);
  assert.equal((await call('DELETE', `/api/capsules/${jar.id}/entries/${e.id}`, undefined, { cookie: mia })).status, 204);
  assert.equal((await call('DELETE', `/api/capsules/${jar.id}`, undefined, { cookie: sam })).status, 204);
});

test('jars made before signing in can be claimed only with their tokens, and only once', async () => {
  const jar = await make();
  const e = (await join(jar.id, 'Sam')).body;
  const sam = await signIn('sam@example.com'), mia = await signIn('mia@example.com');
  assert.equal((await call('POST', '/api/me/claim', { jars: [null, { id: jar.id, ownerToken: 'guess' }] }, { cookie: mia })).body.saved, 0);
  const claim = { jars: [{ id: jar.id, ownerToken: jar.ownerToken, entryId: e.id, entryToken: e.entryToken }] };
  assert.equal((await call('POST', '/api/me/claim', claim, { cookie: sam })).body.saved, 2);
  assert.equal((await call('POST', '/api/me/claim', claim, { cookie: mia })).body.saved, 0);
  assert.deepEqual((await call('GET', '/api/me', undefined, { cookie: sam })).body.jars, [{ id: jar.id, data: (await call('GET', `/api/capsules/${jar.id}`)).body.data, owner: true, people: 0, waiting: 1 }]);
});

test('deleting an account removes the email but keeps the group\'s jar', async () => {
  const cookie = await signIn('sam@example.com');
  const { id } = await make({ cookie });
  assert.equal((await call('DELETE', '/api/me', undefined, { cookie })).status, 204);
  assert.equal((await call('GET', '/api/me', undefined, { cookie })).body, null);
  for (const t of ['users', 'login_tokens', 'sessions']) assert.equal(await count(t), 0);
  assert.equal((await call('GET', `/api/capsules/${id}`)).status, 200);
});

test('opening emails go out once, only on opening day, and respect opt-outs', async () => {
  const sam = await signIn('sam@example.com'), mia = await signIn('mia@example.com');
  await signIn('nojars@example.com');
  const { id } = await make({ cookie: sam });
  await join(id, 'Mia', { cookie: mia });
  await call('PATCH', '/api/me', { remind: false }, { cookie: mia });
  mails = [];
  now = OPEN - 1; await worker.scheduled({} as any, env);
  assert.equal(mails.length, 0);
  now = OPEN; mailStatus = 429; await worker.scheduled({} as any, env);
  mailStatus = 200;
  await worker.scheduled({} as any, env); await worker.scheduled({} as any, env);
  assert.deepEqual(mails.map((m) => m.to), ['sam@example.com']);
  assert.ok(!mails[0].html.includes(SECRET));
  const path = mails[0].headers['List-Unsubscribe'].slice(1, -1).replace(SITE, '');
  assert.equal((await call('POST', path, undefined, { origin: '' })).status, 204);
  assert.equal(await count('users WHERE remind = 1 AND email = ?', 'sam@example.com'), 0);
});

test('jar pages reveal nothing and emails name no jar', async () => {
  const cookie = await signIn('sam@example.com');
  const { id } = await make({ cookie });
  assert.equal(mails.length, 1); // the sign-in link only: a jar's link holds its key, so it is never emailed
  const page = await worker.fetch(new Request(`${SITE}/c/${id}`), env), html = await page.text();
  assert.ok(html.includes('What will 2027 do to your friends?'));
  // With no-referrer, browsers send "Origin: null" from our own pages and every form fails.
  assert.equal(page.headers.get('referrer-policy'), 'same-origin');
  assert.match(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'), /Referrer-Policy: same-origin/);
});

test('bad input and floods are rejected', async () => {
  const { id } = await make();
  for (const bad of [{}, { name: 'x'.repeat(50) }, { ...(await entry(id, 'Leo')), answers: 'A'.repeat(14001) }, { ...(await entry(id, 'Leo')), name: '<b>'.repeat(20) }]) assert.equal((await call('POST', `/api/capsules/${id}/entries`, bad)).status, 400);
  assert.equal((await call('POST', '/api/capsules', { data: 'x'.repeat(30000) })).status, 413);
  for (const email of ['nope', 'a@b', 'a@b.com\r\nBcc: x@y.com', '<a@b.com>', 'a@b.com,c@d.com', null]) assert.equal((await call('POST', '/api/auth/request', { email })).status, 400);
  assert.equal(mails.length, 0);
  limited = true;
  assert.equal((await call('POST', '/api/auth/request', { email: 'a@b.com' })).status, 429);
});

test('the owner picks the opening date, within limits', async () => {
  const DAY = 86_400_000, march = Date.parse('2027-03-01T12:00:00Z'), soon = Date.parse('2027-01-10T12:00:00Z');
  for (const bad of [null, '2027-12-31', NaN, T0, T0 + DAY / 2, march + 1, Date.parse('2029-01-01T12:00:00Z'), 1e300]) assert.ok((await make({}, bad)).error, String(bad));
  const a = await make({}, march), b = await make({}, soon);
  const get = async (id: string) => (await call('GET', `/api/capsules/${id}`)).body;
  assert.deepEqual([(await get(a.id)).openAt, (await get(a.id)).lockAt], [march, LOCK]);
  assert.equal((await get(b.id)).lockAt, soon); // nobody can add answers after it opens
  now = march;
  assert.equal((await get(a.id)).opened, true);
});

test('the time lock holds against someone with the link and the whole database', async () => {
  const past = Date.now() - 60_000, future = Date.now() + 86_400_000;
  const real = async (t: number) => (await (await fetch(`https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/${roundFor(t)}`)).json() as any).signature;
  const signature = await real(past);
  const early = await sealEntry(key, 'j', 'Sam', [SECRET], future), due = await sealEntry(key, 'j', 'Sam', [SECRET], past);
  const { unseal } = await import('../src/crypto.ts');
  assert.ok(!JSON.stringify(await unseal(key, 'j/answers', early.body.answers)).includes(SECRET));
  await assert.rejects(readAnswers(key, 'j', 'Sam', early.body));
  await assert.rejects(readAnswers(key, 'j', 'Sam', early.body, signature));
  // The real network opens it once its time has come, and a forged value does not.
  assert.deepEqual(await readAnswers(key, 'j', 'Sam', due.body, signature), [SECRET]);
  await assert.rejects(readAnswers(key, 'j', 'Sam', due.body, await real(past - 30_000)));
  await assert.rejects(readAnswers(key, 'j', 'Mia', due.body, signature)); // answers cannot be moved to another name
  // The author's own copy works without the network.
  assert.deepEqual(await readAnswers(key, 'j', 'Sam', early.body, null, early.recovery), [SECRET]);
});

test('unlock values are kept once two mirrors agree', async () => {
  const { id, ownerToken } = await make(), good = 'ab'.repeat(48);
  const get = async (token?: string) => (await call('GET', `/api/capsules/${id}`, undefined, { token })).body;
  drand = () => good;
  assert.ok(!('beacon' in await get(ownerToken)));
  assert.equal(drandCalls, 0);
  now = OPEN;
  assert.ok(!('beacon' in await get()));
  drand = (u) => (u.includes('api.') ? good : 'not a signature');
  assert.equal((await get(ownerToken)).beacon, good);
  assert.equal(await count('beacons'), 0); // only one mirror said so
  drand = (u) => (u.includes('api2') ? 'cd'.repeat(48) : good);
  await worker.scheduled({} as any, env);
  drand = () => null;
  assert.equal((await get(ownerToken)).beacon, good); // still readable with the service gone
});

test('if the lock service fails, authors can share their own answers, only after opening', async () => {
  const { id, ownerToken } = await make();
  const sam = (await join(id, 'Sam', { token: ownerToken })).body, mia = (await join(id, 'Mia')).body;
  const { seal } = await import('../src/crypto.ts');
  const answers = await seal(key, `${id}/released`, { name: 'Sam', answers: [SECRET, 'x'] }, 1024);
  const release = (token: string) => call('POST', `/api/capsules/${id}/entries/${sam.id}/release`, { answers }, { token });
  assert.equal((await release(sam.entryToken)).status, 403);
  now = OPEN;
  assert.equal((await release(ownerToken)).status, 403);
  assert.equal((await release(mia.entryToken)).status, 403);
  assert.equal((await release(sam.entryToken)).status, 204);
  const e = (await call('GET', `/api/capsules/${id}`, undefined, { token: ownerToken })).body.entries[0];
  assert.deepEqual(await readAnswers(key, id, 'Sam', e), [SECRET, 'x']);
});

test('the funnel counts steps and stores nothing about people', async () => {
  const hit = (body: unknown) => call('POST', '/api/seen', body);
  const ok = { kind: 'step', step: 'home', source: 'tiktok' };
  await Promise.all([hit(ok), hit(ok), hit({ ...ok, kind: 'exit', id: 'someone' })]);
  const rows = (await env.DB.prepare('SELECT * FROM stats ORDER BY kind').all()).results;
  assert.deepEqual(rows, [{ day: '2027-01-01', kind: 'exit', step: 'home', source: 'tiktok', device: 'desktop', n: 1 }, { day: '2027-01-01', kind: 'step', step: 'home', source: 'tiktok', device: 'desktop', n: 2 }]);
  for (const bad of [{}, { ...ok, step: 'sam@example.com' }, { ...ok, source: 'https://x' }, { ...ok, kind: ['step'] }]) assert.equal((await hit(bad)).status, 400);
});

test('sending the same entry again never adds a second one, and ids cannot be hijacked', async () => {
  const { id } = await make(), other = await make(), body = await entry(id, 'Sam');
  const add = (b: unknown, jar = id) => call('POST', `/api/capsules/${jar}/entries`, b);
  assert.deepEqual((await Promise.all([add(body), add(body), add(body)])).map((r) => r.status), [201, 201, 201]);
  assert.equal(await count('entries'), 1);
  const thief = { ...(await entry(id, 'Eve')), id: body.id };
  assert.notEqual((await add(thief)).status, 201);
  assert.notEqual((await add(body, other.id)).status, 201);
  assert.equal(await count('entries WHERE name = ?', body.name), 1);
  for (const bad of [{ ...body, id: 'x' }, { ...body, token: 'short' }, { ...body, id: undefined }]) assert.equal((await add(bad)).status, 400);
});

test('statistics and takedowns are for the person who runs the site only', async () => {
  const { id, ownerToken } = await make();
  const boss = await signIn('boss@example.com'), sam = await signIn('sam@example.com');
  await call('POST', '/api/seen', { kind: 'step', step: 'home', source: 'direct' });
  for (const opts of [{}, { cookie: sam }, { token: ownerToken }]) {
    assert.equal((await call('GET', '/api/owner/stats', undefined, opts)).status, 404);
    assert.equal((await call('DELETE', `/api/owner/jars/${id}`, undefined, opts)).status, 404);
  }
  assert.ok(!('runsSite' in (await call('GET', '/api/me', undefined, { cookie: sam })).body));
  const { status, body } = await call('GET', '/api/owner/stats?days=7', undefined, { cookie: boss });
  assert.equal(status, 200);
  assert.deepEqual([body.rows.length, body.totals.jars, body.totals.accounts, body.opening], [1, 1, 2, [{ open_at: OPEN, jars: 1 }]]);
  assert.ok(!JSON.stringify(body).includes(id) && !JSON.stringify(body).includes('sam@'));
  env.OWNER_EMAIL = undefined;
  assert.equal((await call('GET', '/api/owner/stats', undefined, { cookie: boss })).status, 404);
  env.OWNER_EMAIL = 'boss@example.com';
  assert.equal((await call('DELETE', `/api/owner/jars/${id}`, undefined, { cookie: boss, origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('DELETE', `/api/owner/jars/${id}`, undefined, { cookie: boss })).status, 204);
  assert.equal(await count('capsules'), 0);
});

test('data is deleted when the privacy page says so, and not before', async () => {
  const DAY = 86_400_000, cookie = await signIn('sam@example.com');
  const { id, ownerToken } = await make({ cookie });
  await signIn('gone@example.com');
  await join(id, 'Sam', { token: ownerToken }); await join(id, 'Never let in');
  drand = () => 'ab'.repeat(48);
  const state = async () => { await worker.scheduled({} as any, env); return [await count('capsules'), await count('entries'), await count('users')]; };
  now = T0 + 364 * DAY; assert.deepEqual(await state(), [1, 2, 2]);
  now = OPEN + 29 * DAY; assert.deepEqual(await state(), [1, 2, 1]); // unused account made over a year ago
  now = OPEN + 31 * DAY; assert.deepEqual(await state(), [1, 1, 1]);
  now = OPEN + 364 * DAY; assert.deepEqual(await state(), [1, 1, 1]);
  now = OPEN + 366 * DAY; assert.deepEqual(await state(), [0, 0, 0]);
});
