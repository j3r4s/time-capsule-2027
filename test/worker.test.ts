import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { createWorker } from '../worker/index.ts';

import { newKey, random, seal, toBytes, toText } from '../src/crypto.ts';
import { readAnswers, readJar, sealEntry, sealJar } from '../src/api.ts';
import { forgetVault, passwordKey, passwordProof, setVaultPassword, signInWithPassword, signUp, syncVault, unlockVault, usePasskey } from '../src/vault.ts';
import { roundFor } from '../src/drand.ts';
import { closing, fill, FIRST, LAST, MOVED, OLD_SITE, opening, SENDER, SITE, yearAt } from '../src/year.ts';

const SECRET = 'Zanzibar-secret';
const T0 = Date.parse('2027-01-01T00:00:00Z'), LOCK = Date.parse('2027-01-31T12:00:00Z'), OPEN = Date.parse('2027-12-31T12:00:00Z');
let proxy: any, env: any, now = T0, mails: any[] = [], mailStatus = 200, limited = false, strict = 0, drandCalls = 0;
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
    DB: proxy.env.DB, SITE_URL: SITE, MAIL_FROM: `The YEAR jar <${SENDER}>`, RESEND_API_KEY: 'test-key', OWNER_EMAIL: 'boss@example.com',
    AUTH_LIMIT: { limit: async () => { strict++; return { success: !limited }; } }, WRITE_LIMIT: limiter, STATS_LIMIT: limiter,
    ASSETS: { fetch: async () => new Response(readFileSync(new URL('../index.html', import.meta.url), 'utf8')) },
  };
  const sql = ['0001_init', '0002_encrypted', '0003_colors_vaults', '0004_join_mails', '0005_password_passkeys', '0006_confirmed', '0007_owner_paper', '0008_countries', '0009_split'].map((f) => readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8').replace(/^--.*$/gm, '')).join('\n');
  await env.DB.batch(sql.split(/;[ \t]*(?:\n|$)/).map((s) => s.trim()).filter(Boolean).map((s) => env.DB.prepare(s)));
});
after(() => proxy.dispose());
beforeEach(async () => {
  now = T0; mails = []; drandCalls = 0; drand = () => null; mailStatus = 200; limited = false; env.RESEND_API_KEY = 'test-key';
  await env.DB.batch(['stats', 'countries', 'world', 'beacons', 'reminders', 'join_mails', 'entries', 'capsules', 'vaults', 'passkeys', 'challenges', 'sessions', 'login_tokens', 'users'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

type Opts = { cookie?: string; token?: string; origin?: string; site?: string };
async function call(method: string, path: string, body?: unknown, { cookie, token, site = SITE, origin = site }: Opts = {}) {
  const res = await worker.fetch(new Request(site + path, {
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

test('split defaults to false and accepts only a boolean when making a jar', async () => {
  const view = async (id: string) => (await call('GET', `/api/capsules/${id}`)).body;
  assert.equal((await view((await make()).id)).split, false);
  const data = await sealJar(key, 'Crew', ['Who wins?'], OPEN);
  const create = (split: unknown) => call('POST', '/api/capsules', { data, openAt: OPEN, split });
  for (const split of [true, false]) {
    const { status, body } = await create(split);
    assert.equal(status, 201);
    assert.equal((await view(body.id)).split, split);
  }
  for (const bad of [null, 1, 'false', [], {}]) assert.equal((await create(bad)).status, 400);
});

test('only the maker can change split, even after the jar opens', async () => {
  const { id, ownerToken } = await make(), path = `/api/capsules/${id}`;
  const sam = (await join(id, 'Sam', { token: ownerToken })).body;
  const view = async (token: string) => (await call('GET', path, undefined, { token })).body;
  const change = (split: unknown, token?: string) => call('POST', path + '/split', { split }, { token });
  assert.equal((await view(sam.entryToken)).member, true);
  for (const token of [undefined, sam.entryToken]) assert.equal((await change(true, token)).status, 403);
  for (const bad of [undefined, null, 0, 'true', [], {}]) assert.equal((await change(bad, ownerToken)).status, 400);
  for (const t of [T0, LOCK, OPEN]) {
    now = t;
    const before = await view(ownerToken), split = t !== LOCK;
    assert.equal(before.split, !split);
    const res = await change(split, ownerToken);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ...before, split });
    assert.equal((await view(sam.entryToken)).split, split);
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
  const fill = (approved: number, n: number) => env.DB.batch(Array.from({ length: n }, (_, i) => env.DB.prepare('INSERT INTO entries (id, capsule_id, name, answers, token_hash, user_id, approved, created_at, released, color) VALUES (?,?,?,?,?,NULL,?,?,NULL,0)').bind(`${approved}-${i}`, b.id, row.name, row.answers, 'x', approved, now)));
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
  assert.deepEqual((await call('GET', '/api/me', undefined, { cookie: sam })).body.jars, [{ id: jar.id, data: (await call('GET', `/api/capsules/${jar.id}`)).body.data, old: true, owner: true, entries: [e.id], people: 0, waiting: 1 }]);
});

test('deleting an account removes the email but keeps the group\'s jar', async () => {
  const cookie = await signIn('sam@example.com');
  const { id } = await make({ cookie });
  assert.equal((await call('DELETE', '/api/me', undefined, { cookie })).status, 204);
  assert.equal((await call('GET', '/api/me', undefined, { cookie })).body, null);
  for (const t of ['users', 'sessions']) assert.equal(await count(t), 0);
  assert.equal(await count("login_tokens WHERE email != '' OR expires_at > 0"), 0);
  assert.equal((await call('GET', `/api/capsules/${id}`)).status, 200);
});

test('deleting accounts does not reset the daily limit for sign-in emails', async () => {
  let sent = 0;
  for (; sent < 90; sent++) {
    if ((await call('POST', '/api/auth/request', { email: 'loop@example.com' })).status !== 200) break;
    const cookie = (await call('POST', '/api/auth/verify', { token: linkToken(), confirm: true })).setCookie!.split(';')[0];
    await call('POST', '/api/auth/request', { email: 'loop@example.com' }); sent++;
    const unused = linkToken();
    assert.equal((await call('DELETE', '/api/me', undefined, { cookie })).status, 204);
    assert.equal((await call('POST', '/api/auth/verify', { token: unused, confirm: true })).status, 400);
  }
  assert.equal(sent, 80);
  now += 25 * 3_600_000; await worker.scheduled({} as any, env);
  assert.equal(await count('login_tokens'), 0);
  await signIn('loop@example.com');
});

test('opening emails go out once, only on opening day, and respect opt-outs', async () => {
  const sam = await signIn('sam@example.com'), mia = await signIn('mia@example.com');
  await signIn('nojars@example.com');
  const { id } = await make({ cookie: sam });
  const { body } = await join(id, 'Mia', { cookie: mia });
  await call('POST', `/api/capsules/${id}/entries/${body.id}/approve`, undefined, { cookie: sam });
  await call('PATCH', '/api/me', { remind: false }, { cookie: mia });
  mails = [];
  now = OPEN - 1; await worker.scheduled({} as any, env);
  assert.equal(mails.length, 0);
  now = OPEN; mailStatus = 429; await worker.scheduled({} as any, env);
  // A sender Resend does not accept yet must not cost anyone their email either.
  mailStatus = 403; await worker.scheduled({} as any, env);
  mailStatus = 200;
  await worker.scheduled({} as any, env); await worker.scheduled({} as any, env);
  assert.deepEqual(mails.map((m) => m.to), ['sam@example.com']);
  assert.ok(!mails[0].html.includes(SECRET));
  const path = mails[0].headers['List-Unsubscribe'].slice(1, -1).replace(SITE, '');
  assert.equal((await call('POST', path, undefined, { origin: '' })).status, 204);
  assert.equal(await count('users WHERE remind = 1 AND email = ?', 'sam@example.com'), 0);
});

test('whoever made a jar is emailed when someone asks to join, and a flood stays one email', async () => {
  const MINUTE = 60_000, HOUR = 60 * MINUTE, run = async (at: number) => { now = at; mails = []; await worker.scheduled({} as any, env); return mails; };
  const sam = await signIn('sam@example.com'), mia = await signIn('mia@example.com');
  const { id } = await make({ cookie: sam }), anonymous = await make();
  await join(id, 'Sam', { cookie: sam });
  assert.equal((await run(T0 + 10 * MINUTE)).length, 0); // the maker's own predictions
  await join(anonymous.id, 'Leo');
  await join(id, 'Mia-secret', { cookie: mia }); await join(id, 'Leo');
  assert.equal((await run(now)).length, 0); // may still be being saved
  // A failed email is tried again.
  mailStatus = 429; await run(now + 10 * MINUTE); mailStatus = 200;
  const [mail, ...more] = await run(now + 10 * MINUTE);
  assert.equal(more.length, 0);
  assert.equal(mail.to, 'sam@example.com');
  assert.match(mail.subject, /wants to join your 2027 jar/);
  assert.ok(mail.text.includes(`${SITE}/account`) && mail.headers['List-Unsubscribe'].includes(`${SITE}/api/unsubscribe?t=`));
  for (const secret of [id, key, 'Mia-secret', 'Crew-secret', SECRET]) assert.ok(!JSON.stringify(mail).includes(secret));
  const sent = now;
  assert.equal((await run(now + 24 * HOUR)).length, 0); // nobody new
  now = sent + 24 * HOUR; await join(id, 'Zoe');
  const second = now + 10 * MINUTE;
  assert.equal((await run(second)).length, 1);
  for (let i = 0; i < 5; i++) await join(id, `P${i}`);
  assert.equal((await run(second + 2 * HOUR)).length, 0);
  assert.equal((await Promise.all([run(second + 4 * HOUR), worker.scheduled({} as any, env)])).length && mails.length, 1);
  // Someone let in or turned away before the email goes out needs none.
  now += 24 * HOUR;
  const a = (await join(id, 'A')).body, b = (await join(id, 'B')).body;
  await call('POST', `/api/capsules/${id}/entries/${a.id}/approve`, undefined, { cookie: sam });
  await call('DELETE', `/api/capsules/${id}/entries/${b.id}`, undefined, { cookie: sam });
  assert.equal((await run(now + 10 * MINUTE)).length, 0);
  await call('PATCH', '/api/me', { remind: false }, { cookie: sam });
  await join(id, 'C');
  assert.equal((await run(now + 10 * MINUTE)).length, 0);
});

test('emails about join requests leave room for sign-in emails', async () => {
  const people = Array.from({ length: 18 }, (_, i) => `u${i}`), row = await entry('x', 'P');
  await env.DB.batch(people.flatMap((u) => [
    env.DB.prepare('INSERT INTO users (id, email, unsubscribe, created_at) VALUES (?, ?, ?, ?)').bind(u, `${u}@example.com`, u, T0),
    env.DB.prepare("INSERT INTO capsules (id, data, owner_hash, user_id, lock_at, open_at, created_at) VALUES (?, 'x', 'x', ?, ?, ?, ?)").bind(u, u, LOCK, OPEN, T0),
    env.DB.prepare('INSERT INTO entries (id, capsule_id, name, answers, token_hash, user_id, approved, created_at, released, color) VALUES (?,?,?,?,?,NULL,0,?,NULL,0)').bind(u, u, row.name, row.answers, 'x', T0),
  ]));
  for (let i = 1; i < 6; i++) { now = T0 + i * 600_000; await worker.scheduled({} as any, env); }
  assert.equal(new Set(mails.map((m) => m.to)).size, 15);
  assert.equal(mails.length, 15);
  now = T0 + 25 * 3_600_000; await worker.scheduled({} as any, env);
  assert.equal(new Set(mails.map((m) => m.to)).size, 18); // the rest are late, not lost
  assert.equal(mails.length, 18);
});

test('the daily limit for join emails is fair, survives deleted accounts and keeps no history', async () => {
  const HOUR = 3_600_000, run = (at: number) => { now = at; return worker.scheduled({} as any, env); };
  const old = await signIn('old@example.com'), { id } = await make({ cookie: old });
  await join(id, 'A'); await run(T0 + HOUR);
  assert.equal(mails.at(-1).to, 'old@example.com');
  await env.DB.batch(Array.from({ length: 14 }, () => env.DB.prepare('INSERT INTO join_mails (at) VALUES (?)').bind(now)));
  now += 4 * HOUR; await join(id, 'B');
  // Someone new asks later, and someone who was emailed and deleted their account frees no place.
  now += HOUR; const fresh = await signIn('new@example.com'), jar = await make({ cookie: fresh }); await join(jar.id, 'C');
  const gone = await signIn('gone@example.com'); await call('DELETE', '/api/me', undefined, { cookie: gone });
  mails = []; await run(now + HOUR);
  assert.equal(mails.length, 0);
  // One place left: it goes to whoever waited longest.
  await env.DB.prepare('DELETE FROM join_mails WHERE id = (SELECT max(id) FROM join_mails)').run();
  await run(now + HOUR);
  assert.deepEqual(mails.map((m) => m.to), ['old@example.com']);
  await run(now + 25 * HOUR);
  assert.deepEqual(mails.map((m) => m.to), ['old@example.com', 'new@example.com']);
  await run(now + 25 * HOUR);
  assert.equal(await count('join_mails'), 0);
});

test('a join email that was sent but not confirmed never hides a later request', async () => {
  // Like Resend: the same key again sends nothing.
  const keys = new Set<string>(); let timeout = true;
  const flaky = createWorker(() => now, (async (_: string, init: any) => {
    const k = init.headers['Idempotency-Key'];
    if (!keys.has(k)) { keys.add(k); mails.push(k); }
    if (timeout) throw new DOMException('timed out', 'TimeoutError');
    return Response.json({ id: 'x' });
  }) as any);
  const cookie = await signIn('sam@example.com'), { id } = await make({ cookie });
  await join(id, 'Leo');
  mails = []; now += 600_000; await flaky.scheduled({} as any, env);
  now += 600_000; await flaky.scheduled({} as any, env);
  assert.equal(mails.length, 1); // same request, no second email
  assert.equal(await count('join_mails'), 0);
  await join(id, 'Mia');
  timeout = false; now += 600_000; await flaky.scheduled({} as any, env);
  assert.equal(mails.length, 2);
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
  assert.deepEqual(await readAnswers(key, 'j', 'Sam', due.body, signature, newKey()), [SECRET]); // a wrong spare key hides nothing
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
  assert.equal(body.totals.mine, 0, 'everyone\'s jars count, and only those of this account count as mine');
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

test('papers get random colors that spread out, and everyone sees the same ones', async () => {
  const { id, ownerToken } = await make();
  for (let i = 0; i < 9; i++) await join(id, `P${i}`, { token: ownerToken });
  const colors = async () => (await call('GET', `/api/capsules/${id}`, undefined, { token: ownerToken })).body.entries.map((e: any) => e.color);
  const first = await colors();
  assert.equal(new Set(first.slice(0, 8)).size, 8);
  assert.ok(first.every((c: number) => Number.isInteger(c) && c >= 0 && c < 8));
  assert.deepEqual(await colors(), first);
  const starts = new Set<number>();
  for (let i = 0; i < 30; i++) { const j = await make(); await join(j.id, 'A', { token: j.ownerToken }); starts.add((await call('GET', `/api/capsules/${j.id}`, undefined, { token: j.ownerToken })).body.entries[0].color); }
  assert.ok(starts.size > 3, 'the first paper is random too');
});

test('only the account that runs the site gets the special paper and lid, and everyone sees the same one', async () => {
  const boss = await signIn('boss@example.com'), sam = await signIn('sam@example.com');
  const theirs = await make({ cookie: sam }), own = await make({ cookie: boss });
  const body = await entry(theirs.id, 'Boss'), fake = await entry(theirs.id, 'Boss');
  await call('POST', `/api/capsules/${theirs.id}/entries`, body, { cookie: boss });
  await call('POST', `/api/capsules/${theirs.id}/entries`, { ...fake, mark: 2 }, { token: undefined });
  const see = async (id: string, opts: Opts = {}) => (await call('GET', `/api/capsules/${id}`, undefined, opts)).body;
  const choose = (paper: unknown, opts: Opts = { cookie: boss }) => call('PUT', '/api/owner/paper', { paper }, opts);

  // Sam made the jar, so Sam sees both requests. The same name without the account gets an ordinary paper.
  const seen = await see(theirs.id, { cookie: sam });
  const real = seen.entries.find((e: any) => e.id === body.id), copy = seen.entries.find((e: any) => e.id === fake.id);
  assert.ok(Number.isInteger(real.mark) && real.mark >= 0 && real.mark < 4);
  assert.ok(!('mark' in copy) && !('mark' in seen), 'neither a borrowed name nor someone else\'s jar is special');
  assert.ok(Number.isInteger((await see(own.id)).mark), 'the lid shows before joining');

  // Nothing chosen: one paper per jar, always the same there, and not the same in all.
  assert.equal((await call('GET', '/api/me', undefined, { cookie: boss })).body.paper, null);
  assert.equal((await see(theirs.id, { cookie: boss })).entries[0].mark, real.mark);
  const marks = new Set<number>();
  for (let i = 0; i < 30; i++) marks.add((await see((await make({ cookie: boss })).id)).mark);
  assert.equal(marks.size, 4);

  // A choice counts everywhere at once.
  for (const paper of [0, 1, 2, 3]) {
    assert.equal((await choose(paper)).status, 204);
    assert.equal((await see(theirs.id, { cookie: sam })).entries.find((e: any) => e.id === body.id).mark, paper);
    assert.equal((await see(own.id)).mark, paper);
    assert.equal((await call('GET', '/api/me', undefined, { cookie: boss })).body.paper, paper);
  }
  for (const bad of [4, -2, 1.5, '1', undefined, true, [1]]) assert.equal((await choose(bad)).status, 400);
  for (const opts of [{}, { cookie: sam }]) assert.equal((await choose(1, opts)).status, 404);
  assert.equal((await choose(1, { cookie: boss, origin: 'https://evil.example' })).status, 403);
  assert.equal((await see(own.id)).mark, 3);
  assert.equal((await choose(null)).status, 204);
  assert.equal((await see(theirs.id, { cookie: sam })).entries.find((e: any) => e.id === body.id).mark, real.mark);
  assert.ok(!('paper' in (await call('GET', '/api/me', undefined, { cookie: sam })).body));

  // Off: nobody can tell it from any other account, and it can be turned on again.
  assert.equal((await choose(-1)).status, 204);
  assert.equal((await call('GET', '/api/me', undefined, { cookie: boss })).body.paper, -1);
  for (const [id, cookie] of [[theirs.id, sam], [theirs.id, boss], [own.id, boss], [own.id, undefined]] as const) assert.ok(!JSON.stringify(await see(id, { cookie })).includes('"mark"'));
  assert.equal((await choose(null)).status, 204);
  assert.ok('mark' in await see(own.id));

  // A personal link from someone else ends up in this account at the next sign-in. Their words must not look like the owner's.
  const trap = await make(), words = (await join(trap.id, 'Boss', { token: trap.ownerToken })).body;
  assert.equal((await call('POST', '/api/me/claim', { jars: [{ id: trap.id, ownerToken: trap.ownerToken, entryId: words.id, entryToken: words.entryToken }] }, { cookie: boss })).body.saved, 2);
  const caught = await see(trap.id, { cookie: boss });
  assert.ok(caught.owner && caught.entries[0].mine && !('mark' in caught) && !('mark' in caught.entries[0]));

  // The release before this one claims without saying so. The database notices.
  const older = await make();
  await env.DB.prepare("UPDATE capsules SET user_id = (SELECT id FROM users WHERE email = 'boss@example.com') WHERE id = ?").bind(older.id).run();
  assert.ok((await see(older.id, { cookie: boss })).owner && !('mark' in await see(older.id)));

  // Without the address, or while it isn't confirmed, nobody is special.
  await env.DB.prepare("UPDATE users SET confirmed = 0 WHERE email = 'boss@example.com'").run();
  assert.ok(!('mark' in await see(own.id)));
  await env.DB.prepare("UPDATE users SET confirmed = 1 WHERE email = 'boss@example.com'").run();
  env.OWNER_EMAIL = undefined;
  assert.ok(!('mark' in await see(own.id)));
  env.OWNER_EMAIL = 'boss@example.com';
});

test('only new entries with counting on add to the country total', async () => {
  const { id } = await make(), path = `/api/capsules/${id}/entries`;
  const send = async (country: string, body: unknown, headers = {}, url = path) => {
    const req = new Request(SITE + url, { method: 'POST', body: JSON.stringify(body), headers: { origin: SITE, 'content-type': 'application/json', ...headers } });
    return (await worker.fetch(Object.assign(req, { cf: { country } }) as any, env)).status;
  };
  const paper = async () => ({ ...await entry(id, 'Sam'), count: true });
  const first = await paper();
  assert.equal(await send('SK', first), 201);
  assert.equal(await send('SK', first), 201);
  assert.equal(await send('SK', await paper()), 201);
  assert.equal(await send('SK', { ...await paper(), name: 'Sam' }), 400);
  assert.equal(await send('SK', await entry(id, 'Sam')), 201);
  assert.equal(await send('SK', await paper(), { DNT: '1' }), 201);
  assert.equal(await send('SK', await paper(), { 'Sec-GPC': '1' }), 201);
  for (const country of ['XX', 'T1']) assert.equal(await send(country, await paper()), 201);
  assert.equal(await send('SK', { kind: 'step', step: 'join_sent', source: 'direct' }, {}, '/api/seen'), 204);
  assert.deepEqual((await env.DB.prepare('SELECT * FROM countries').all()).results, [{ country: 'SK', n: 2 }]);
  await assert.rejects(env.DB.prepare('SELECT rowid FROM countries').all(), /rowid/);

  await env.DB.prepare(`CREATE TRIGGER fail_count BEFORE INSERT ON countries BEGIN SELECT RAISE(FAIL, 'no count'); END`).run();
  try {
    const next = await paper();
    assert.equal(await send('AT', next), 201);
    assert.equal(await count('entries WHERE id = ?', next.id), 1);
  } finally { await env.DB.prepare('DROP TRIGGER fail_count').run(); }
});

test('the daily list shows countries with at least 10 sets of predictions', async () => {
  const world = async () => (await call('GET', '/api/world')).body;
  const run = () => worker.scheduled({} as any, env);
  await env.DB.prepare(`INSERT INTO countries VALUES ('SK', 10), ('AT', 9)`).run();
  assert.deepEqual(await world(), []);
  now += 23 * 3_600_000;
  await run();
  assert.deepEqual(await world(), ['SK']);
  await env.DB.prepare(`UPDATE countries SET n = 10 WHERE country = 'AT'`).run();
  now += 600_000;
  await run();
  assert.deepEqual(await world(), ['SK']);
  now = T0 + 86_400_000;
  assert.deepEqual(await world(), ['SK']);
  await run();
  assert.deepEqual(await world(), ['AT', 'SK']);
  now = T0 + 732 * 86_400_000;
  await run();
  assert.deepEqual(await world(), ['AT', 'SK']);
});

test('the color migration spreads existing papers and changes nothing else', async () => {
  const sql = readFileSync(new URL('../migrations/0003_colors_vaults.sql', import.meta.url), 'utf8');
  const update = sql.match(/UPDATE entries[\s\S]*?;/)![0];
  const { id, ownerToken } = await make();
  for (let i = 0; i < 5; i++) await join(id, `P${i}`, { token: ownerToken });
  await env.DB.prepare('UPDATE entries SET color = 0').run();
  const rows = async () => (await env.DB.prepare('SELECT * FROM entries ORDER BY id').all()).results as any[];
  const before = await rows();
  await env.DB.prepare(update).run();
  const after = await rows();
  assert.equal(new Set(after.map((r) => r.color)).size, 5);
  assert.deepEqual(after.map((r) => ({ ...r, color: 0 })), before);
});

test('the account holds encrypted keys for its owner only, and devices cannot overwrite each other', async () => {
  const sam = await signIn('sam@example.com'), mia = await signIn('mia@example.com');
  const put = (body: unknown, cookie?: string, origin?: string) => call('PUT', '/api/me/vault', body, { cookie, origin });
  const get = async (cookie: string) => (await call('GET', '/api/me/vault', undefined, { cookie })).body;
  const v = (version: unknown, data = 'A'.repeat(60)) => ({ salt: 's'.repeat(22), data, version, email: 'sam@example.com' });
  assert.equal((await put(v(0))).status, 401);
  assert.equal((await call('GET', '/api/me/vault')).status, 401);
  assert.equal((await put(v(0), sam, 'https://evil.example')).status, 403);
  assert.equal(await get(sam), null);
  assert.deepEqual((await put(v(1), sam)).body, { saved: false });
  assert.deepEqual((await Promise.all([put(v(0), sam), put(v(0), sam)])).map((r) => r.body.saved).sort(), [false, true]);
  assert.deepEqual((await put(v(1, 'B'.repeat(60)), sam)).body, { saved: true });
  assert.deepEqual((await put(v(1, 'C'.repeat(60)), sam)).body, { saved: false });
  assert.deepEqual(await get(sam), { salt: 's'.repeat(22), data: 'B'.repeat(60), version: 2, wrapped: null });
  assert.equal(await get(mia), null);
  assert.equal((await put(v(0), mia)).status, 409); // meant for another account
  assert.equal((await put({ ...v(2), email: undefined }, sam)).status, 409);
  for (const bad of [{ ...v(2), salt: 'x' }, { ...v(2), version: '2' }, { ...v(2), version: 1.5 }, v(2, 'readable text, not encrypted, but long enough to pass a length check')]) assert.equal((await put(bad, sam)).status, 400);
  assert.equal((await put(v(2, 'A'.repeat(100_001)), sam)).status, 400);
  assert.equal((await put(v(2, 'A'.repeat(110_000)), sam)).status, 413);
  assert.equal((await call('DELETE', '/api/me', undefined, { cookie: sam })).status, 204);
  assert.equal(await count('vaults'), 0);
});

// Browsers with their own storage and session, talking to the real server code.
async function browsers(work: (use: (name: string, cookie?: string) => Map<string, string>, wire: () => string) => Promise<void>) {
  const all = new Map<string, Map<string, string>>(), cookies = new Map<string, string | undefined>();
  let name = '', wire = '';
  const box = () => all.get(name)!;
  const g = globalThis as any, realFetch = g.fetch, had = ['localStorage', 'location', 'history'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const);
  const storage = new Proxy({ getItem: (k: string) => box().get(k) ?? null, setItem: (k: string, v: string) => void box().set(k, v), removeItem: (k: string) => void box().delete(k) } as any, {
    ownKeys: () => [...box().keys()], getOwnPropertyDescriptor: (_, k) => (box().has(k as string) ? { value: box().get(k as string), enumerable: true, configurable: true, writable: true } : undefined),
  });
  Object.defineProperty(g, 'localStorage', { value: storage, configurable: true, writable: true });
  g.location = { hash: '', origin: SITE }; g.history = { replaceState: () => {} };
  g.fetch = async (path: string, init: any) => {
    wire += init.body ?? '';
    const cookie = init.credentials === 'omit' ? '' : cookies.get(name), res = await worker.fetch(new Request(SITE + path, { ...init, headers: { ...init.headers, origin: SITE, ...(cookie && { cookie }) } }), env);
    if (res.headers.get('set-cookie')) cookies.set(name, res.headers.get('set-cookie')!.split(';')[0]);
    return res;
  };
  try {
    await work((who, cookie) => { name = who; if (!all.has(who)) all.set(who, new Map()); cookies.set(who, cookie ?? cookies.get(who)); return box(); }, () => wire);
  } finally { g.fetch = realFetch; for (const [k, d] of had) if (d) Object.defineProperty(g, k, d); else delete g[k]; }
}
const SAM = 'sam@example.com', MIA = 'mia@example.com', PASS = 'correct horse battery';

test('a password opens every jar on a new device, and the server learns nothing', async () => {
  const { saved, fetchJar } = await import('../src/api.ts');
  const sam = await signIn(SAM), jar = await make({ cookie: sam }), mine = (await join(jar.id, 'Sam', { cookie: sam })).body;
  const recovery = newKey();
  await browsers(async (use, wire) => {
    use('phone', sam);
    saved.set(jar.id, { key, ownerToken: jar.ownerToken, entryId: mine.id, entryToken: mine.entryToken, recovery });
    saved.set('not-mine', { key: newKey() });
    const phone = saved.get(jar.id);
    assert.equal((await syncVault()).status, 'none');
    await setVaultPassword(SAM, PASS, 'new');
    await setVaultPassword(SAM, PASS, 'new'); // the first answer got lost, so the same form was sent again
    const state = await syncVault();
    assert.deepEqual([state.status, state.held], ['open', [jar.id]]);
    assert.deepEqual({ ...saved.get(jar.id), spares: undefined }, { ...phone, spares: undefined });

    const box = use('laptop', sam);
    assert.equal((await syncVault()).status, 'locked');
    await assert.rejects(setVaultPassword(SAM, 'another password', 'new'), /already chose/);
    await assert.rejects(setVaultPassword(SAM, 'another password', 'change'), /changed on another/);
    await assert.rejects(unlockVault(SAM, 'correct horse batterz'), /isn’t your password/);
    assert.equal(box.size, 0);
    await unlockVault(SAM, PASS);
    await syncVault();
    // The key and the spare answer key arrive, the tokens do not, and the account alone makes this person the owner.
    assert.deepEqual(saved.get(jar.id), { key, spares: { [mine.id]: recovery } });
    assert.deepEqual(saved.get('not-mine'), {});
    const seen = await fetchJar(jar.id);
    assert.deepEqual([seen.owner, seen.member, seen.title, seen.entries[0].mine, seen.entries[0].name], [true, true, 'Crew-secret', true, 'Sam']);

    // A jar made on the laptop reaches the phone without asking again.
    const second = await make({ cookie: sam });
    saved.set(second.id, { key, ownerToken: second.ownerToken });
    await syncVault();
    use('phone');
    assert.equal((await syncVault()).held.length, 2);
    assert.equal(saved.get(second.id).key, key);

    // After a change only the new password works, and a device that was open stays in step.
    await setVaultPassword(SAM, 'a brand new password', 'change');
    use('laptop');
    await assert.rejects(unlockVault(SAM, PASS));
    await unlockVault(SAM, 'a brand new password');
    assert.equal((await syncVault()).held.length, 2);

    // Signing out takes away what the account brought, and keeps what was made there.
    forgetVault(await syncVault());
    assert.deepEqual([saved.get(jar.id), saved.get(second.id)], [{}, { key, ownerToken: second.ownerToken }]);
    await setVaultPassword(SAM, 'third password here', 'forgot');
    assert.deepEqual((await syncVault()).held, [second.id]);
    // The phone still has everything and puts the lost jar back.
    use('phone');
    await unlockVault(SAM, 'third password here');
    assert.equal((await syncVault()).held.length, 2);

    // Reset elsewhere by a device that has nothing: signing out here must not remove the last copy.
    use('laptop');
    saved.drop(second.id);
    await unlockVault(SAM, 'third password here'); await syncVault();
    use('empty', sam);
    await setVaultPassword(SAM, 'fourth password here', 'forgot');
    use('laptop');
    forgetVault(await syncVault());
    assert.deepEqual([saved.get(jar.id).key, saved.get(second.id).key], [key, key]);
    await unlockVault(SAM, 'fourth password here');
    assert.equal((await syncVault()).held.length, 2);

    // A password change whose answer is lost, with and without having been saved. Either way this browser keeps working.
    const real = globalThis.fetch;
    for (const arrives of [true, false]) {
      (globalThis as any).fetch = async (path: string, init: any) => { if (init.method !== 'PUT') return real(path, init); if (arrives) await real(path, init); throw new TypeError('gone'); };
      await assert.rejects(setVaultPassword(SAM, `fifth password ${arrives}`, 'change'), /No connection/);
      globalThis.fetch = real;
      assert.equal((await syncVault()).held.length, 2);
      await setVaultPassword(SAM, 'sixth password here', 'change');
      assert.equal((await syncVault()).held.length, 2);
    }

    use('stranger', await signIn(MIA));
    assert.deepEqual(await syncVault(), { status: 'none', jars: [], held: [] });
    const dump = JSON.stringify((await env.DB.prepare('SELECT * FROM vaults').all()).results) + wire();
    for (const word of [PASS, key, recovery, jar.ownerToken, 'brand new']) assert.ok(!dump.includes(word), word);
  });
  const s = 'a'.repeat(22);
  assert.equal(await passwordKey('ﬁ and é, twelve', s), await passwordKey('fi and e\u0301, twelve', s)); // the same letters typed on different keyboards
  assert.notEqual(await passwordKey('password one', s), await passwordKey('password one', 'b'.repeat(22)));
});

test('two people sharing a browser never lose or gain each other\'s access', async () => {
  const { saved, fetchJar } = await import('../src/api.ts');
  const sam = await signIn(SAM), mia = await signIn(MIA);
  // Sam owns the jar and wrote in it. Mia is a member.
  const jar = await make({ cookie: sam }), his = (await join(jar.id, 'Sam', { cookie: sam })).body, hers = (await join(jar.id, 'Mia', { cookie: mia })).body;
  const r1 = newKey(), r2 = newKey();
  await browsers(async (use) => {
    use('her phone', mia);
    saved.set(jar.id, { key, entryId: hers.id, entryToken: hers.entryToken, recovery: r2 });
    await setVaultPassword(MIA, PASS, 'new');
    use('shared', sam);
    const before = { key, ownerToken: jar.ownerToken, entryId: his.id, entryToken: his.entryToken, recovery: r1 };
    saved.set(jar.id, before);
    use('shared', mia);
    await unlockVault(MIA, PASS); await syncVault();
    assert.deepEqual(saved.get(jar.id), { ...before, spares: { [hers.id]: r2 } });
    forgetVault(await syncVault());
    assert.deepEqual(saved.get(jar.id), before);
    // Even when her entry, and with it the jar, has left her account since.
    const old = (await join(jar.id, 'Mia', { cookie: mia })).body;
    use('her phone');
    const phone = saved.get(jar.id);
    saved.set(jar.id, { entryId: old.id, entryToken: old.entryToken, recovery: newKey() });
    await syncVault();
    saved.set(jar.id, { ...phone, spares: undefined });
    const cafe = use('cafe', mia);
    await unlockVault(MIA, PASS); await syncVault();
    assert.equal(Object.keys(saved.get(jar.id).spares!).length, 2);
    await call('DELETE', `/api/capsules/${jar.id}/entries/${old.id}`, undefined, { cookie: mia });
    const state = await syncVault();
    await env.DB.prepare('UPDATE entries SET user_id = NULL WHERE id = ?').bind(hers.id).run();
    const gone = await syncVault();
    assert.deepEqual([state.held, gone.jars], [[jar.id], []]);
    forgetVault(gone);
    assert.equal(cafe.size, 0);
    await env.DB.prepare('UPDATE entries SET user_id = (SELECT id FROM users WHERE email = ?) WHERE id = ?').bind(MIA, hers.id).run();
    use('her phone');
    await syncVault();
    assert.deepEqual(saved.get(jar.id), { key, entryId: hers.id, entryToken: hers.entryToken, recovery: r2, spares: saved.get(jar.id).spares });
    assert.equal(saved.get(jar.id).spares![hers.id], r2);
    assert.equal((await fetchJar(jar.id)).owner, false);

    // A page left open from Sam's account cannot touch the vault of Mia, who signed in since.
    use('shared', mia);
    await assert.rejects(setVaultPassword(SAM, 'another password', 'forgot'), /no longer signed in/);
    await assert.rejects(unlockVault(SAM, PASS), /no longer signed in/);
    await unlockVault(MIA, PASS);
  });
});

test('a new or broken personal link never harms what the account keeps', async () => {
  const { saved, fetchJar } = await import('../src/api.ts');
  const sam = await signIn(SAM), jar = await make({ cookie: sam }), one = (await join(jar.id, 'Sam', { cookie: sam })).body, r1 = newKey(), r2 = newKey();
  await browsers(async (use) => {
    use('laptop', sam);
    saved.set(jar.id, { key, ownerToken: jar.ownerToken, entryId: one.id, entryToken: one.entryToken, recovery: r1 });
    await setVaultPassword(SAM, PASS, 'new');
    // Elsewhere the entry is replaced, and that device's personal link is opened here.
    await call('DELETE', `/api/capsules/${jar.id}/entries/${one.id}`, undefined, { cookie: sam });
    const two = (await join(jar.id, 'Sam', { cookie: sam })).body;
    (globalThis as any).location.hash = `#${key}.${jar.ownerToken}.${two.id}.${two.entryToken}.${r2}`;
    const real = history.replaceState; (globalThis as any).history.replaceState = () => { (globalThis as any).location.hash = ''; };
    await fetchJar(jar.id);
    await syncVault(); await syncVault();
    const now = saved.get(jar.id);
    assert.deepEqual([now.entryId, now.entryToken, now.recovery, now.spares![two.id]], [two.id, two.entryToken, r2, r2]);
    // A cut-off link, and a wrong key left in storage.
    (globalThis as any).location.hash = `#${key}.${jar.ownerToken.slice(0, 10)}`;
    await fetchJar(jar.id);
    await syncVault();
    use('new phone', sam);
    await unlockVault(SAM, PASS);
    saved.set(jar.id, { key: newKey() });
    assert.deepEqual((await syncVault()).held, [jar.id]);
    assert.equal(saved.get(jar.id).key, key);
    const c = await fetchJar(jar.id);
    assert.deepEqual([c.owner, c.entries.filter((e) => e.mine).map((e) => e.id)], [true, [two.id]]);

    // Without an account: a cut-off link changes nothing, and a good one still works like before.
    const open = async (...parts: string[]) => { (globalThis as any).location.hash = `#${parts.join('.')}`; return fetchJar(jar.id); };
    use('no account', '');
    const good = await open(key, jar.ownerToken, two.id, two.entryToken, r2);
    assert.deepEqual([good.owner, good.member], [true, true]);
    const kept = { key, ownerToken: jar.ownerToken, entryId: two.id, entryToken: two.entryToken, recovery: r2 };
    assert.deepEqual(saved.get(jar.id), kept);
    for (const cut of [[key, jar.ownerToken.slice(0, 9)], [key, '', two.id, two.entryToken.slice(0, 20)], [key, jar.ownerToken, two.id], [key, jar.ownerToken, two.id, two.entryToken, r2.slice(0, 9)], [key]]) {
      assert.equal((await open(...cut)).member, true);
      assert.deepEqual(saved.get(jar.id), kept);
    }
    // Another entry's link with a damaged answer key never gets paired with the old one.
    const three = (await join(jar.id, 'Leo', { token: jar.ownerToken })).body;
    await open(key, '', three.id, three.entryToken, 'broken');
    assert.deepEqual([saved.get(jar.id).entryId, saved.get(jar.id).recovery], [three.id, undefined]);
    (globalThis as any).history.replaceState = real;
  });
});

test('one password signs in and opens the jars, and the server cannot open anything with what it gets', async () => {
  const { saved } = await import('../src/api.ts');
  const sam = await signIn(SAM), jar = await make({ cookie: sam });
  await browsers(async (use, wire) => {
    use('phone', sam);
    saved.set(jar.id, { key, ownerToken: jar.ownerToken });
    await setVaultPassword(SAM, PASS, 'new'); await syncVault();
    const box = use('laptop', '');
    await assert.rejects(signInWithPassword(SAM, 'not the password'), /don’t go together/);
    assert.equal(box.size, 0);
    mails = [];
    await signInWithPassword(' Sam@Example.com ', PASS);
    assert.deepEqual((await syncVault()).held, [jar.id]);
    assert.equal(saved.get(jar.id).key, key);
    assert.equal(mails.length, 0);

    const row = await env.DB.prepare('SELECT * FROM vaults').first() as any, passKey = await passwordKey(PASS, row.salt), proof = await passwordProof(passKey);
    const account = JSON.parse(use('phone').get('jar-vault')!).keys[0], seen = JSON.stringify(row) + wire();
    assert.ok(wire().includes(proof) && !JSON.stringify(row).includes(proof));
    for (const word of [PASS, passKey, account, key]) assert.ok(!seen.includes(word));

    // Changing it ends the other sessions, and the old password stops working.
    await setVaultPassword(SAM, 'a brand new password', 'change');
    assert.equal((await syncVault()).status, 'open');
    use('laptop');
    await assert.rejects(syncVault().then((v) => { if (v.status === 'none') throw new Error('signed out'); }), /signed out/);
    await assert.rejects(signInWithPassword(SAM, PASS), /don’t go together/);
    await signInWithPassword(SAM, 'a brand new password');
    assert.equal((await syncVault()).status, 'open');

    // An account from before this keeps working, and its password can sign in once a browser that knows it has been by.
    const old = await passwordKey(PASS, 'o'.repeat(22));
    await env.DB.prepare('UPDATE vaults SET salt = ?, data = ?, wrapped = NULL, login = NULL').bind('o'.repeat(22), await seal(old, 'vault', { jars: { [jar.id]: { key } } }, 1024)).run();
    use('older', '');
    await assert.rejects(signInWithPassword(SAM, PASS), /don’t go together/);
    const older = use('older', await signIn(SAM));
    // An older release may still answer for a moment. Then nothing changes, and the password still opens the account.
    const real = globalThis.fetch;
    globalThis.fetch = (async (path: string, init: any) => path.endsWith('/vault/password') ? Response.json({ error: 'Not found.' }, { status: 404 }) : real(path, init)) as any;
    older.set('jar-vault', JSON.stringify({ email: SAM, keys: [old], brought: [] }));
    await assert.rejects(syncVault(), /Not found/);
    globalThis.fetch = real;
    assert.ok(JSON.parse(older.get('jar-vault')!).keys.includes(old));
    older.set('jar-vault', JSON.stringify({ email: SAM, keys: [old], brought: [] }));
    now += 48 * 3_600_000;
    const waiting = await syncVault(); // opens as before, but someone signed in long ago can't add a way in
    assert.deepEqual([waiting.held, waiting.older, (await env.DB.prepare('SELECT login FROM vaults').first()).login], [[jar.id], true, null]);
    const again = use('older', await signIn(SAM));
    assert.equal(again, older);
    const done = await syncVault();
    assert.deepEqual([done.held, done.older], [[jar.id], undefined]);
    assert.equal(JSON.parse(older.get('jar-vault')!).keys.length, 1);
    use('fresh', '');
    await signInWithPassword(SAM, PASS);
    assert.deepEqual((await syncVault()).held, [jar.id]);
  });
});

test('passwords cannot be guessed online, and signing in does not tell who has an account', async () => {
  const cookie = await signIn(SAM), good = random(32), salt = random(16);
  const v = { salt, data: 'A'.repeat(60), version: 0, email: SAM, wrapped: 'W'.repeat(60), proof: good };
  assert.equal((await call('PUT', '/api/me/vault', { ...v, proof: undefined }, { cookie })).status, 400);
  assert.deepEqual((await call('PUT', '/api/me/vault', v, { cookie })).body, { saved: true });
  const attempt = (proof: unknown, email = SAM) => call('POST', '/api/auth/password', { email, proof });
  const nobody = await call('POST', '/api/auth/salt', { email: 'nobody@example.com' });
  assert.deepEqual((await call('POST', '/api/auth/salt', { email: SAM })).body, { salt });
  const made = await Promise.all(Array.from({ length: 20 }, async (_, i) => (await call('POST', '/api/auth/salt', { email: `nobody${i}@example.com` })).body.salt as string));
  for (const s of [nobody.body.salt, ...made]) assert.equal(toText(toBytes(s)), s); // 16 bytes, like a real one
  assert.ok(made.every((s) => toBytes(s).length === 16) && /[A-Z]/.test(made.join('')) && /[g-z]/.test(made.join('')));
  assert.deepEqual((await call('POST', '/api/auth/salt', { email: 'nobody@example.com' })).body, nobody.body);
  strict = 0;
  const miss = await attempt(random(32));
  await call('POST', '/api/auth/salt', { email: SAM }); await call('POST', '/api/auth/passkey/start', {}); await call('POST', '/api/auth/passkey', {});
  assert.equal(strict, 2); // a typo must not use up someone's tries twice as fast
  assert.equal(miss.status, 400); assert.equal(miss.setCookie, null);
  for (const other of [await attempt(good, 'nobody@example.com'), await attempt(undefined), await attempt('x'), await attempt(null)]) assert.deepEqual([other.status, other.body], [miss.status, miss.body]);
  assert.equal((await attempt(good)).status, 200); // and starts the count again
  await Promise.all(Array.from({ length: 12 }, () => attempt(random(32))));
  assert.deepEqual((await attempt(good)).body, miss.body);
  now += 16 * 60_000;
  assert.equal((await attempt(good)).status, 200);
  assert.equal((await call('POST', '/api/auth/password', { email: SAM, proof: good }, { origin: 'https://evil.example' })).status, 403);
  // Signed in too long ago to change how the account is signed in to, but not to save jars.
  const late = { ...v, version: 1, salt: random(16) };
  now = T0 + 61 * 60_000;
  assert.equal((await call('PUT', '/api/me/vault', late, { cookie })).status, 403);
  assert.equal((await call('PUT', '/api/me/vault', { ...v, version: 1 }, { cookie })).status, 403);
  // Even on an account from before passwords could sign in, and with the same salt.
  const { wrapped, login } = await env.DB.prepare('SELECT wrapped, login FROM vaults').first();
  await env.DB.prepare('UPDATE vaults SET wrapped = NULL, login = NULL').run();
  assert.equal((await call('PUT', '/api/me/vault', { ...v, version: 1 }, { cookie })).status, 403);
  await env.DB.prepare('UPDATE vaults SET wrapped = ?, login = ?').bind(wrapped, login).run();
  // Another device was faster. That is no reason to ask for a new sign-in.
  assert.deepEqual((await call('PUT', '/api/me/vault', { salt, data: 'C'.repeat(60), version: 7, email: SAM }, { cookie })).body, { saved: false });
  assert.deepEqual((await call('PUT', '/api/me/vault', { salt, data: 'B'.repeat(60), version: 1, email: SAM }, { cookie })).body, { saved: true });
  assert.equal((await attempt(good)).status, 200);
  // A page from before this release can't read the account, so it must not reset it either.
  now += 16 * 60_000;
  const recent = await signIn(SAM);
  const reset = await call('PUT', '/api/me/vault', { salt: random(16), data: 'D'.repeat(60), version: 2, email: SAM }, { cookie: recent });
  assert.deepEqual([reset.status, /out of date/.test(reset.body.error)], [400, true]);
  // The release before this one would save a new salt and nothing else that changed. The database refuses.
  await assert.rejects(env.DB.prepare('UPDATE vaults SET salt = ?, data = ?, version = version + 1').bind(random(16), 'E'.repeat(60)).run(), /newer account/);
  assert.equal((await attempt(good)).status, 200);
  // The made-up salts don't depend on anything that gets replaced.
  env.RESEND_API_KEY = 'another-key';
  assert.deepEqual((await call('POST', '/api/auth/salt', { email: 'nobody@example.com' })).body, nobody.body);
});

test('an email and a password make an account at once, with every jar this browser knows', async () => {
  const { saved, claimSaved } = await import('../src/api.ts');
  const jar = await make();
  await browsers(async (use, wire) => {
    use('phone', '');
    saved.set(jar.id, { key, ownerToken: jar.ownerToken });
    await signUp(' Sam@Example.com ', PASS); await claimSaved();
    assert.deepEqual([(await syncVault()).held, mails.length], [[jar.id], 0]);
    use('laptop', '');
    await signInWithPassword(SAM, PASS);
    assert.deepEqual((await syncVault()).held, [jar.id]);
    // Signing up twice with the right password just signs in. With another one it changes nothing.
    use('tablet', '');
    await assert.rejects(signUp(SAM, 'some other password'), /already an account/);
    assert.equal(use('tablet').size, 0);
    await signUp(SAM, PASS);
    assert.deepEqual((await syncVault()).held, [jar.id]);
    assert.equal(await count('users'), 1);
    assert.ok(!wire().includes(PASS) && !wire().includes(key));

    // Opening the emailed link where they are signed in confirms the address and keeps everything.
    const box = use('phone'), { api } = await import('../src/api.ts');
    assert.equal((await api<any>('GET', '/me')).confirmed, false);
    await api('POST', '/auth/request', { email: SAM });
    assert.deepEqual(await api('POST', '/auth/verify', { token: linkToken() }), { email: SAM });
    await api('POST', '/auth/verify', { token: linkToken(), confirm: true });
    assert.equal((await api<any>('GET', '/me')).confirmed, true);
    assert.deepEqual((await syncVault()).held, [jar.id]);
    // From now on a link alone is enough in a browser that has opened the account before, and nothing asks for the password.
    now += 31 * 24 * 3_600_000;
    assert.equal((await syncVault()).out, true);
    assert.equal(use('phone', await signIn(SAM)), box);
    assert.deepEqual([(await syncVault()).status, (await syncVault()).held], ['open', [jar.id]]);
  });
});

test('a mistyped address is easy to undo, and sharing a browser does not hand over jars', async () => {
  const { api, saved, claimSaved } = await import('../src/api.ts');
  const jar = await make(), jars = async () => (await api<any>('GET', '/me')).jars.length;
  await browsers(async (use) => {
    use('shared', '');
    saved.set(jar.id, { key, ownerToken: jar.ownerToken });
    await signUp('sam@exmaple.com', PASS); await claimSaved();
    forgetVault(await syncVault());
    use('shared', '');
    await signUp(MIA, 'another good password'); await claimSaved();
    assert.equal(await jars(), 0);
    use('shared', '');
    await signInWithPassword('sam@exmaple.com', PASS);
    assert.equal(await jars(), 1);
    await api('DELETE', '/me'); forgetVault();
    await signUp(SAM, PASS); await claimSaved();
    assert.deepEqual((await syncVault()).held, [jar.id]);
  });
});

test('signing up with someone else\'s address gives no power over them', async () => {
  const body = (email: string) => ({ email, salt: random(16), proof: random(32), wrapped: 'W'.repeat(60), data: 'A'.repeat(60) });
  const signup = async (email: string, b: any = body(email), opts: Opts = {}) => ({ ...await call('POST', '/api/auth/signup', b, opts), proof: b.proof });
  const cookieOf = (r: { setCookie: string | null }) => r.setCookie!.split(';')[0];
  strict = 0;
  const squat = await signup(SAM), thief = cookieOf(squat);
  assert.deepEqual([squat.status, strict], [201, 1]);
  assert.match(squat.setCookie!, /Secure; HttpOnly; SameSite=Lax/);
  // No emails to an address nobody has confirmed, neither about requests nor on opening day.
  const jar = await make({ cookie: thief });
  await join(jar.id, 'Mia');
  now += 60 * 60_000; await worker.scheduled({} as any, env);
  now = OPEN + 1000; await worker.scheduled({} as any, env);
  assert.equal(mails.length, 0);
  now = T0 + 2 * 3_600_000;

  // The real owner of the address asks for a link. It never lets them into the squatted account unaware.
  await call('POST', '/api/auth/request', { email: SAM });
  const token = linkToken();
  for (const confirm of [undefined, true]) {
    const r = await call('POST', '/api/auth/verify', { token, confirm });
    assert.deepEqual([r.body, r.setCookie], [{ email: SAM, unconfirmed: true }, null]);
  }
  // Nor does a session of somebody else.
  const mia = await signIn(MIA);
  assert.equal((await call('POST', '/api/auth/verify', { token, confirm: true }, { cookie: mia })).body.unconfirmed, true);
  const mine = await call('POST', '/api/auth/verify', { token, confirm: true, reset: true });
  const me = (await call('GET', '/api/me', undefined, { cookie: cookieOf(mine) })).body;
  assert.deepEqual([me.email, me.confirmed, me.jars, me.passkeys], [SAM, true, [], []]);
  assert.equal((await call('GET', '/api/me', undefined, { cookie: thief })).body, null);
  assert.equal((await call('POST', '/api/auth/password', { email: SAM, proof: squat.proof })).status, 400);
  assert.equal((await call('GET', '/api/me/vault', undefined, { cookie: cookieOf(mine) })).body, null);
  assert.equal((await call('POST', '/api/auth/verify', { token, confirm: true, reset: true })).status, 400); // used
  // The jar stays with its group, and its token still works.
  assert.equal((await call('GET', `/api/capsules/${jar.id}`, undefined, { token: jar.ownerToken })).body.owner, true);

  // A confirmed account can't be replaced or reset this way.
  const again = await signup(SAM);
  assert.deepEqual([again.status, again.body, again.setCookie], [200, { email: SAM, made: false }, null]);
  assert.equal(await count('vaults'), 0);
  await call('POST', '/api/auth/request', { email: SAM });
  assert.equal((await call('POST', '/api/auth/verify', { token: linkToken(), confirm: true, reset: true })).status, 200);
  assert.equal((await call('GET', '/api/me', undefined, { cookie: cookieOf(mine) })).body.email, SAM);

  // Knowing the address of the person who runs the site opens nothing.
  const boss = cookieOf(await signup('boss@example.com'));
  assert.equal((await call('GET', '/api/me', undefined, { cookie: boss })).body.runsSite, undefined);
  assert.equal((await call('GET', '/api/owner/stats', undefined, { cookie: boss })).status, 404);

  // Removing such an account doesn't cancel links sent to the real owner, nor allow more emails than usual.
  const LEO = 'leo@example.com', ask = () => call('POST', '/api/auth/request', { email: LEO });
  assert.equal((await ask()).status, 200);
  const first = linkToken(), sentBefore = mails.length;
  for (let i = 0; i < 3; i++) {
    const c = cookieOf(await signup(LEO));
    await ask(); await ask(); await ask();
    assert.equal((await call('DELETE', '/api/me', undefined, { cookie: c })).status, 204);
  }
  assert.equal(mails.length - sentBefore, 2);
  assert.equal((await call('POST', '/api/auth/verify', { token: first, confirm: true })).status, 200);

  // Someone else's wrong guesses can't keep the right person out once they hold a link. The link has its own limit.
  const ZOE = 'zoe@example.com', zoe = await signup(ZOE), guess = (proof: string, link?: string, email = ZOE) => call('POST', '/api/auth/password', { email, proof, token: link });
  for (let i = 0; i < 10; i++) await guess(random(32));
  await call('POST', '/api/auth/request', { email: ZOE });
  const link = linkToken();
  assert.equal((await guess(zoe.proof)).status, 400);
  assert.equal((await guess(zoe.proof, first)).status, 400); // used, and for another address
  const inside = await guess(zoe.proof, link);
  assert.equal(inside.status, 200);
  await Promise.all(Array.from({ length: 31 }, () => guess(random(32), link)));
  assert.equal((await guess(zoe.proof, link)).status, 400);
  // The release before this one would sign the address's owner in to an account someone else made. The database refuses.
  await assert.rejects(env.DB.prepare('UPDATE users SET email = email WHERE email = ?').bind(ZOE).run(), /unconfirmed account/);
  assert.deepEqual((await call('POST', '/api/auth/verify', { token: link, confirm: true }, { cookie: cookieOf(inside) })).body, { email: ZOE });

  for (const bad of [{ proof: 'x' }, { salt: 'x' }, { data: 'A'.repeat(2_001) }, { wrapped: undefined }, { email: 'x' }]) assert.equal((await signup('new@example.com', { ...body('new@example.com'), ...bad })).status, 400);
  assert.equal(await count('users WHERE email = ?', 'new@example.com'), 0);
  assert.equal((await signup('new@example.com', undefined, { origin: 'https://evil.example' })).status, 403);

  // Nobody's address is kept for long if they never confirmed it. Confirmed accounts stay.
  now += 31 * 24 * 3_600_000; await worker.scheduled({} as any, env);
  assert.deepEqual([await count('users WHERE confirmed = 0'), await count('users')], [0, 4]);
});

// A passkey in software. Signs exactly what a phone or security key would.
async function authenticator(rpId = new URL(SITE).hostname) {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey), id = crypto.getRandomValues(new Uint8Array(16)), b = (...n: number[]) => Uint8Array.from(n);
  const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p])), hash = async (x: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', x as BufferSource));
  let uses = 0;
  const client = (type: string, challenge: string, origin: string) => new TextEncoder().encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const head = async (flags: number) => join(await hash(new TextEncoder().encode(rpId)), b(flags, 0, 0, 0, uses));
  const wrap = (response: object) => ({ id: toText(id), rawId: toText(id), type: 'public-key', clientExtensionResults: {}, response });
  return {
    id: toText(id),
    async create(challenge: string, { origin = SITE, flags = 0x45 } = {}) {
      const cose = join(b(0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 32), toBytes(jwk.x!), b(0x22, 0x58, 32), toBytes(jwk.y!));
      const auth = join(await head(flags), new Uint8Array(16), b(0, id.length), id, cose), t = (s: string) => join(b(0x60 + s.length), new TextEncoder().encode(s));
      const attestation = join(b(0xa3), t('fmt'), t('none'), t('attStmt'), b(0xa0), t('authData'), b(0x58, auth.length), auth);
      return wrap({ clientDataJSON: toText(client('webauthn.create', challenge, origin) as any), attestationObject: toText(attestation as any) });
    },
    async get(challenge: string, { origin = SITE, flags = 5, user = undefined as string | undefined, count = ++uses } = {}) {
      uses = count;
      const auth = await head(flags), data = client('webauthn.get', challenge, origin);
      const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, join(auth, await hash(data)) as BufferSource));
      const int = (x: Uint8Array) => { let i = 0; while (i < 31 && !x[i]) i++; const v = x[i] > 127 ? join(b(0), x.slice(i)) : x.slice(i); return join(b(2, v.length), v); };
      const rs = join(int(raw.slice(0, 32)), int(raw.slice(32)));
      return wrap({ clientDataJSON: toText(data as any), authenticatorData: toText(auth as any), signature: toText(join(b(0x30, rs.length), rs) as any), ...(user && { userHandle: toText(new TextEncoder().encode(user) as any) }) });
    },
  };
}

test('passkeys sign in, and only a real answer to our own question counts', async () => {
  const sam = await signIn(SAM), mia = await signIn(MIA), userId = async (email: string) => (await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()).id;
  const ask = async (cookie: string) => (await call('POST', '/api/me/passkeys/start', {}, { cookie })).body, add = (response: unknown, cookie?: string) => call('POST', '/api/me/passkeys', { response }, { cookie });
  const key1 = await authenticator();
  assert.equal((await call('POST', '/api/me/passkeys/start', {})).status, 401);
  const options = await ask(sam);
  assert.deepEqual([options.rp.id, options.user.name, options.authenticatorSelection.userVerification, options.authenticatorSelection.residentKey], ['jar.srnk1.eu', SAM, 'required', 'required']);
  // Another person's question, a made-up one, another site, another site's key, no fingerprint or screen lock.
  assert.equal((await add(await key1.create(options.challenge), mia)).status, 400);
  assert.equal((await add(await key1.create(random(32)), sam)).status, 400);
  assert.equal((await add(await key1.create((await ask(sam)).challenge, { origin: 'https://evil.example' }), sam)).status, 400);
  assert.equal((await add(await key1.create((await ask(sam)).challenge, { origin: OLD_SITE }), sam)).status, 400);
  assert.equal((await add(await (await authenticator('evil.example')).create((await ask(sam)).challenge), sam)).status, 400);
  assert.equal((await add(await key1.create((await ask(sam)).challenge, { flags: 0x41 }), sam)).status, 400);
  for (const junk of [undefined, null, 'x', {}, { id: 'a', response: {} }]) assert.equal((await add(junk, sam)).status, 400);
  assert.equal(await count('passkeys'), 0);
  const made = await key1.create(options.challenge);
  assert.deepEqual([(await add(made, sam)).status, (await add(made, sam)).status], [201, 400]);
  assert.deepEqual((await ask(sam)).excludeCredentials.map((k: any) => k.id), [key1.id]);

  const start = async () => (await call('POST', '/api/auth/passkey/start', {})).body.challenge, enter = (response: unknown) => call('POST', '/api/auth/passkey', { response });
  const answer = await key1.get(await start(), { user: await userId(SAM) }), ok = await enter(answer);
  assert.deepEqual([ok.status, ok.body], [200, { email: SAM, id: key1.id, wrapped: null }]);
  const cookie = ok.setCookie!.split(';')[0];
  assert.match(ok.setCookie!, /^__Host-session=.*Secure; HttpOnly; SameSite=Lax/);
  assert.equal((await call('GET', '/api/me', undefined, { cookie })).body.email, SAM);
  const bad = [
    answer, // used before
    await key1.get(random(32)), await key1.get((await ask(sam)).challenge), // never asked, or asked for something else
    await key1.get(await start(), { origin: 'https://evil.example' }), await key1.get(await start(), { flags: 1 }),
    await key1.get(await start(), { user: await userId(MIA) }),
    await (await authenticator()).get(await start()),
    { ...await (await authenticator()).get(await start()), id: key1.id, rawId: key1.id },
    undefined, null, {}, { id: key1.id }, { id: key1.id, rawId: key1.id, type: 'public-key', response: {} },
  ];
  for (const [i, r] of bad.entries()) { const res = await enter(r); assert.deepEqual([i, res.status, res.setCookie], [i, 400, null]); }
  assert.equal((await enter(await key1.get(await start(), { count: 50 }))).status, 200);
  assert.equal((await enter(await key1.get(await start(), { count: 20 }))).status, 400); // a copy of the key that lags behind
  const slow = await key1.get(await start(), { count: 51 }); now += 6 * 60_000;
  assert.equal((await enter(slow)).status, 400);
  await worker.scheduled({} as any, env);
  assert.equal(await count('challenges'), 0);

  // Others can neither see, change nor remove it.
  const w = { wrapped: 'W'.repeat(60) };
  assert.equal((await call('PUT', `/api/me/passkeys/${key1.id}`, w, { cookie: mia })).status, 404);
  await call('DELETE', `/api/me/passkeys/${key1.id}`, undefined, { cookie: mia });
  assert.equal((await call('PUT', `/api/me/passkeys/${key1.id}`, w, { cookie })).status, 204);
  assert.deepEqual((await call('GET', '/api/me', undefined, { cookie })).body.passkeys, [{ id: key1.id, at: T0, opens: true }]);
  assert.deepEqual((await call('GET', '/api/me', undefined, { cookie: mia })).body.passkeys, []);
  now = T0 + 61 * 60_000;
  assert.equal((await call('POST', '/api/me/passkeys/start', {}, { cookie: mia })).status, 403);
  const thief = (await enter(await key1.get(await start(), { count: 55 }))).setCookie!.split(';')[0];
  assert.equal((await call('DELETE', `/api/me/passkeys/${key1.id}`, undefined, { cookie })).status, 204);
  assert.equal((await call('GET', '/api/me', undefined, { cookie: thief })).body, null);
  assert.equal((await call('GET', '/api/me', undefined, { cookie })).body.email, SAM);
  assert.equal((await enter(await key1.get(await start(), { count: 60 }))).status, 400);

  const again = (await call('POST', '/api/auth/request', { email: SAM })) && (await call('POST', '/api/auth/verify', { token: linkToken(), confirm: true })).setCookie!.split(';')[0];
  for (let i = 0; i < 10; i++) assert.equal((await add(await (await authenticator()).create((await ask(again)).challenge), again)).status, 201);
  assert.equal((await call('POST', '/api/me/passkeys/start', {}, { cookie: again })).status, 403);
  await call('DELETE', '/api/me', undefined, { cookie: again });
  assert.equal(await count('passkeys') + await count('challenges WHERE user_id IS NOT NULL'), 0);
});

test('a passkey opens the jars too, also after the password changed, and learns it again after a reset', async () => {
  const { saved } = await import('../src/api.ts');
  const sam = await signIn(SAM), jar = await make({ cookie: sam }), by = newKey();
  await env.DB.prepare("INSERT INTO passkeys SELECT 'the-passkey', id, 'x', 0, NULL, 0 FROM users").run();
  const wrapped = async () => (await env.DB.prepare('SELECT wrapped FROM passkeys').first('wrapped')) as string | null;
  const passkeyIn = async (browser: string) => { now += 16 * 60_000; use2(browser, await signIn(SAM)); await usePasskey(SAM, 'the-passkey', by, await wrapped()); return syncVault(); };
  let use2: any;
  await browsers(async (use, wire) => {
    use2 = use;
    use('phone', sam);
    saved.set(jar.id, { key, ownerToken: jar.ownerToken });
    await usePasskey(SAM, 'the-passkey', by, null);
    assert.equal((await syncVault()).status, 'none');
    await setVaultPassword(SAM, PASS, 'new'); await syncVault();
    assert.ok(await wrapped()); // taught as soon as there was something to open
    assert.deepEqual((await passkeyIn('laptop')).held, [jar.id]);
    await setVaultPassword(SAM, 'a brand new password', 'change');
    assert.deepEqual((await passkeyIn('tablet')).held, [jar.id]);

    // Reset by a browser that can't open the account: the passkey signs in, and asks for the password once.
    use('reset', await signIn(SAM));
    saved.set(jar.id, { key });
    await setVaultPassword(SAM, 'third password here', 'forgot'); await syncVault();
    assert.equal(await wrapped(), null); // the list no longer says it opens the jars
    assert.equal((await passkeyIn('new phone')).status, 'locked');
    await unlockVault(SAM, 'third password here');
    assert.equal((await syncVault()).status, 'open');
    assert.deepEqual((await passkeyIn('newer phone')).held, [jar.id]);
    assert.ok(!(wire() + await wrapped()).includes(by));
  });
});

test('two devices saving at once both get their jars in, long after signing in', async () => {
  const { saved } = await import('../src/api.ts');
  const sam = await signIn(SAM), one = await make({ cookie: sam }), two = await make({ cookie: sam });
  await browsers(async (use) => {
    use('phone', sam);
    await setVaultPassword(SAM, PASS, 'new'); await syncVault();
    now += 2 * 3_600_000;
    saved.set(one.id, { key });
    // The other device gets in between reading and saving.
    const real = globalThis.fetch;
    let raced = false;
    globalThis.fetch = (async (path: string, init: any) => {
      if (init.method === 'PUT' && !raced) { raced = true; await env.DB.prepare('UPDATE vaults SET version = version + 1').run(); }
      return real(path, init);
    }) as any;
    assert.deepEqual((await syncVault()).held, [one.id]);
    assert.ok(raced);
    globalThis.fetch = real;
    saved.set(two.id, { key });
    assert.deepEqual((await syncVault()).held.sort(), [one.id, two.id].sort());
  });
});

test('the year turns when most jars open, and everything a year needs is ready', () => {
  assert.equal(yearAt(Date.parse('2026-12-30T00:00:00Z')), 2027);
  assert.equal(yearAt(OPEN - 1), 2027);
  assert.equal(yearAt(OPEN), 2028);
  assert.equal(yearAt(Date.parse('2028-06-01T00:00:00Z')), 2028);
  assert.equal(yearAt(Date.parse('2050-01-01T00:00:00Z')), 2050);
  assert.equal(opening(2027), OPEN);
  assert.equal(closing(2027), LOCK);
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  for (const site of [SITE, OLD_SITE]) assert.ok(config.includes(`"pattern": "${new URL(site).host}"`), site);
  assert.ok(config.includes(`"SITE_URL": "${SITE}"`));
  assert.ok(config.includes(`<${SENDER}>`));
  for (let y = FIRST; y <= LAST; y++) {
    assert.equal(readFileSync(new URL(`../public/share/${y}.png`, import.meta.url)).readUInt32BE(16), 1200, `picture ${y}`);
  }
});

test('pages follow the year at one address, and the old address leads there', async () => {
  const get = async (url: string) => { const r = await worker.fetch(new Request(url, { redirect: 'manual' }), env); return { status: r.status, to: r.headers.get('location'), html: await r.text(), headers: r.headers }; };
  for (const [at, year] of [[T0, 2027], [OPEN, 2028]]) {
    now = at;
    const home = await get(`${SITE}/`);
    assert.equal(home.status, 200);
    assert.match(home.html, new RegExp(`<title>What will ${year} do to your friends\\?</title>`));
    assert.match(home.html, new RegExp(`data-year="${year}"`));
    assert.ok(home.html.includes(`content="${SITE}/share/${year}.png"`));
    assert.doesNotMatch(home.html, /YEAR/);
    assert.equal(home.headers.get('etag'), null);
    assert.equal(home.headers.get('referrer-policy'), 'same-origin');
    for (const path of ['/', '/new', '/?from=x', '/privacy', '/unsubscribe', '/constant']) {
      const old = await get(OLD_SITE + path);
      assert.deepEqual([old.status, old.to, old.headers.get('referrer-policy')], [302, SITE + path, null]);
    }
    // These open at the old address first, because the browser may have keys there.
    for (const path of ['/c/abc', '/account', '/signin']) {
      const old = await get(OLD_SITE + path);
      assert.deepEqual([old.status, old.headers.get('referrer-policy')], [200, 'origin'], path);
      assert.equal((await get(SITE + path)).headers.get('referrer-policy'), 'same-origin');
    }
  }
  // A path can never send people to another site.
  assert.equal(new URL((await get(`${OLD_SITE}//evil.example/`)).to!).host, new URL(SITE).host);
  assert.equal((await get('https://evil.example/c/abc')).to, `${SITE}/c/abc`);
});

test('the next year takes new jars, and pages still open at the old address keep working', async () => {
  const data = await sealJar(newKey(), 'x', ['q'], OPEN);
  const old = await call('POST', '/api/capsules', { data, openAt: OPEN }, { site: OLD_SITE });
  assert.equal(old.status, 201);
  // Each address only takes requests from its own pages.
  const token = old.body.ownerToken;
  assert.equal((await call('DELETE', `/api/capsules/${old.body.id}`, undefined, { token, origin: OLD_SITE })).status, 403);
  assert.equal((await call('DELETE', `/api/capsules/${old.body.id}`, undefined, { token, site: OLD_SITE, origin: SITE })).status, 403);
  assert.equal((await call('POST', '/api/auth/request', { email: 'a@example.com' }, { site: 'https://2028.srnk1.eu' })).status, 403);
  assert.equal((await join(old.body.id, 'Sam', { token, site: OLD_SITE })).status, 201);
  assert.equal((await call('GET', `/api/capsules/${old.body.id}`, undefined, { token })).body.owner, true);
  now = LOCK;
  assert.match((await call('POST', '/api/capsules', { data, openAt: OPEN })).body.error, /too late to make a jar for 2027/);
  now = OPEN;
  const made = await call('POST', '/api/capsules', { data, openAt: opening(2028) });
  assert.equal(made.status, 201);
  const jar = (await call('GET', `/api/capsules/${made.body.id}`, undefined, { token: made.body.ownerToken })).body;
  assert.deepEqual([jar.lockAt, jar.openAt], [closing(2028), opening(2028)]);
  assert.equal((await call('POST', '/api/capsules', { data, openAt: opening(2029) + 86_400_000 })).status, 400);
  assert.equal((await call('DELETE', `/api/capsules/${old.body.id}`, undefined, { token })).status, 204);
});

test('emails carry the right year and link to the right address', async () => {
  const cookie = await signIn('a@example.com');
  assert.equal(mails[0].from, `The 2027 jar <${SENDER}>`);
  await call('POST', '/api/capsules', { data: await sealJar(newKey(), 'x', ['q'], OPEN), openAt: OPEN }, { cookie });
  now = OPEN; mails = [];
  await worker.scheduled({} as any, env);
  // Sent after the year turned, but about a jar made for the year before.
  assert.match(mails[0].subject, /2027/);
  assert.ok(mails[0].text.includes(`${SITE}/account`));
  assert.doesNotMatch(mails[0].html + mails[0].headers['List-Unsubscribe'], /2028|2027\.srnk1/);
  const later = await signIn('a@example.com');
  await call('POST', '/api/capsules', { data: await sealJar(newKey(), 'x', ['q'], opening(2028)), openAt: opening(2028) }, { cookie: later });
  assert.ok(T0 < MOVED);
  assert.deepEqual((await call('GET', '/api/me', undefined, { cookie: later })).body.jars.map((j: any) => j.old).sort(), [false, true]);
  mails = [];
  assert.equal((await call('POST', '/api/auth/request', { email: 'b@example.com' })).status, 200);
  assert.equal(mails[0].from, `The 2028 jar <${SENDER}>`);
  assert.ok(mails[0].text.includes(`${SITE}/signin#`));
  // A page still open at the old address has its keys there, so its link goes through there.
  assert.equal((await call('POST', '/api/auth/request', { email: 'c@example.com' }, { site: OLD_SITE })).status, 200);
  assert.ok(mails[1].text.includes(`${OLD_SITE}/signin#`));
  assert.equal(fill('YEAR-YEAR', 2030), '2030-2030');
});
