import { joinMail, openMail, signInMail, type Mail } from './emails.ts';
import { askKnown, askNew, checkKnown, checkNew } from './passkeys.ts';
import { DRAND, MIRRORS, roundFor } from '../src/drand.ts';
import { DEVICES, SOURCES, STEPS } from '../src/steps.ts';
import { COUNTRIES } from '../src/countries.ts';
import { closing, fill, MOVED, OLD_SITE, opening, yearAt } from '../src/year.ts';

const MIN = 60_000, DAY = 86_400_000;
// The server only sees ciphertext, so it can limit size but not content. Browsers check the content.
const LIMITS = { data: 9_000, name: 400, answers: 14_000, people: 50, waiting: 100, body: 20_480, newVault: 2_000, vault: 100_000, vaultBody: 102_400, wrapped: 400 };
const COLORS = 8; // as many as src/style.css has papers
const LOGIN_TTL = 15 * MIN, SESSION_TTL = 30 * DAY;
const LOGINS_PER_EMAIL = 3; // per LOGIN_TTL
const LOGINS_PER_DAY = 80; // site-wide, to stay inside Resend's free 100 emails a day. Raise it with your plan.
const JOIN_MAILS_PER_DAY = 15; // site-wide, so sign-in emails always fit in the same 100
const JOIN_MAIL_PAUSE = 180 * MIN; // per person, because anyone with a jar's link can ask to join
const TRIES = 10, TRIES_PAUSE = 15 * MIN; // wrong passwords per account. Email links and passkeys keep working.
const LINK_TRIES = 30; // for someone who also holds a link we sent to the address, so others can't lock them out
const FRESH = 60 * MIN; // how long after signing in someone may change how the account is signed in to
const CHALLENGE_TTL = 5 * MIN, PASSKEYS = 10;
const SHOW_COUNTRY = 10; // sets of predictions before a country can appear on the start page
const COOKIE = '__Host-session';
// The special papers of whoever runs the site, drawn in src/style.css and src/Lid.tsx.
const OWN_PAPERS = 4, NO_PAPER = -1;
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=' 'sha256-h3GYPBFE6Av6zUWOZYeC83lN95g5tnhsj1pyM3woz/c='; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'",
  'Strict-Transport-Security': 'max-age=31536000',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

type Capsule = { id: string; split: number; data: string; owner_hash: string; user_id: string | null; claimed: number; lock_at: number; open_at: number };
type Entry = { id: string; name: string; answers: string; released: string | null; token_hash: string; user_id: string | null; claimed: number; approved: number; color: number };
type Viewer = { user: User | null; hashes: string[] };
type User = { id: string; email: string; remind: number; confirmed: number; session: string; expires_at: number };
type Passkey = { id: string; user_id: string; public_key: string; counter: number; wrapped: string | null; created_at: number };
type SiteOwner = { id: string; paper: number | null };
type Json = Record<string, unknown>;
type Result = { status?: number; data?: unknown; cookie?: string };

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
class MailError extends Error {
  retry: boolean;
  constructor(status: number, name: string) { super(`Resend ${status} ${name}`); this.retry = [401, 403, 429].includes(status) || status >= 500; }
}

const base64url = (raw: Uint8Array) => btoa(String.fromCharCode(...raw)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const secret = (bytes: number) => base64url(crypto.getRandomValues(new Uint8Array(bytes)));
// Every token is random and long, so a fast hash is enough. Only hashes are stored.
async function sha256(s: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}
// Tokens someone holds without an account. Hashes are compared, so timing reveals nothing usable.
async function heldHashes(req: Request) {
  const tokens = req.headers.get('authorization')?.match(/^Bearer ([\w-]+(?:,[\w-]+)?)$/)?.[1].split(',') ?? [];
  return Promise.all(tokens.map(sha256));
}
const owns = (v: Viewer, c: Capsule) => Boolean(v.user && c.user_id === v.user.id) || v.hashes.includes(c.owner_hash);
const wrote = (v: Viewer, e: Entry) => Boolean(v.user && e.user_id === v.user.id) || v.hashes.includes(e.token_hash);

function sealed(value: unknown, max: number) {
  if (typeof value !== 'string' || value.length < 38 || value.length > max || !/^[\w-]+$/.test(value)) throw new HttpError(400, 'That was not encrypted properly. Reload the page and try again.');
  return value;
}
function splitNotes(value: unknown) {
  if (typeof value !== 'boolean') throw new HttpError(400, 'Choose one note per person or one per answer.');
  return Number(value);
}
function emailAddress(value: unknown) {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (s.length > 254 || !/^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) throw new HttpError(400, 'That email address does not look right. Check it and try again.');
  return s;
}

async function readJson(req: Request, max = LIMITS.body): Promise<Json> {
  if (!/^application\/json\b/.test(req.headers.get('content-type') ?? '')) throw new HttpError(415, 'Send JSON.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new HttpError(413, 'That is too much text for one jar.'); }
    chunks.push(value);
  }
  try {
    const body: unknown = JSON.parse(await new Blob(chunks as BlobPart[]).text());
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Json;
  } catch { /* reported below */ }
  throw new HttpError(400, 'That request was not valid JSON.');
}

// Which of our addresses a request came to. The old one still answers pages that were open when the site moved.
const siteAt = (env: Env, url: URL) => [env.SITE_URL, OLD_SITE].find((site) => new URL(site).host === url.host);

function logError(event: string, err: unknown) {
  console.error(JSON.stringify({ event, message: err instanceof Error ? err.message : String(err) }));
}

export function createWorker(clock: () => number = Date.now, post: typeof fetch = (...args) => fetch(...args)) {
  async function send(env: Env, year: number, to: string, mail: Mail, idempotencyKey: string, headers?: Record<string, string>) {
    if (!env.RESEND_API_KEY) {
      // Local development only: the live site must never put sign-in links in its logs.
      if (env.SITE_URL.startsWith('http://localhost:')) return console.log(`[email to ${to}] ${mail.subject}\n${mail.text}`);
      throw new Error('RESEND_API_KEY is not set');
    }
    const res = await post('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ from: fill(env.MAIL_FROM, year), to: [to], ...mail, headers }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new MailError(res.status, (await res.json<{ name?: string }>().catch(() => null))?.name ?? '');
    await res.body?.cancel();
  }

  async function currentUser(req: Request, env: Env) {
    const token = req.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!token) return null;
    return env.DB.prepare('SELECT u.id, u.email, u.remind, u.confirmed, s.hash AS session, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires_at > ?')
      .bind(await sha256(token), clock()).first<User>();
  }
  async function startSession(env: Env, userId: string) {
    const session = secret(32);
    await env.DB.prepare('INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(session), userId, clock() + SESSION_TTL).run();
    return `${COOKIE}=${session}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL / 1000}`;
  }
  // A new password or passkey opens the account for good, so an old session someone left open is not enough to add one.
  const isFresh = (user: User) => user.expires_at > clock() + SESSION_TTL - FRESH;
  function needFresh(user: User) {
    if (!isFresh(user)) throw new HttpError(403, 'For your safety, sign in again first. Then you have an hour to change this.');
  }
  // Jars and predictions stay with their groups. Whoever holds their tokens can add them to an account again.
  const removeUser = (env: Env, id: string) => [
    env.DB.prepare('UPDATE capsules SET user_id = NULL WHERE user_id = ?').bind(id),
    env.DB.prepare('UPDATE entries SET user_id = NULL WHERE user_id = ?').bind(id),
    ...['sessions', 'vaults', 'passkeys', 'challenges'].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ?`).bind(id)),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ];
  async function findCapsule(env: Env, id: string) {
    const c = await env.DB.prepare('SELECT * FROM capsules WHERE id = ?').bind(id).first<Capsule>();
    if (!c) throw new HttpError(404, 'This jar does not exist. It may have been deleted, or the link is incomplete.');
    return c;
  }
  // drand publishes the value that unlocks answers. Two mirrors must agree before it is kept,
  // and browsers cannot unlock anything with a wrong one.
  async function beacon(env: Env, openAt: number) {
    const round = roundFor(openAt);
    const kept = await env.DB.prepare('SELECT signature FROM beacons WHERE round = ?').bind(round).first<{ signature: string }>();
    if (kept) return kept.signature;
    const found = (await Promise.all(MIRRORS.map(async (host) => {
      try {
        const res = await post(`${host}/${DRAND.hash}/public/${round}`, { signal: AbortSignal.timeout(4_000) });
        const b = await res.json<{ round: number; signature: string }>();
        return res.ok && b.round === round && /^[0-9a-f]{96}$/.test(b.signature) ? b.signature : null;
      } catch { return null; }
    }))).filter((s) => s !== null);
    const agreed = found.find((s, i) => found.indexOf(s) !== i);
    if (agreed) await env.DB.prepare('INSERT OR IGNORE INTO beacons (round, signature) VALUES (?, ?)').bind(round, agreed).run();
    return agreed ?? found[0] ?? null;
  }

  // Strangers with the link get only what the join form needs, and how the notes go in. Names go to approved people,
  // answers go to approved people after opening. Everything here is still ciphertext.
  async function view(env: Env, c: Capsule, v: Viewer) {
    const now = clock(), opened = now >= c.open_at, owner = owns(v, c);
    // Always asks for both, so the time it takes doesn't tell whether anyone here has an account.
    const [{ results }, { results: [boss] }] = await env.DB.batch([env.DB.prepare('SELECT * FROM entries WHERE capsule_id = ? ORDER BY created_at, rowid').bind(c.id), siteOwner(env)]) as [D1Result<Entry>, D1Result<SiteOwner>];
    const member = owner || results.some((e) => e.approved && wrote(v, e));
    // Found through the account, never through a name. Without a chosen paper, each jar always shows the same one.
    const mark = (x: Capsule | Entry) => boss && boss.paper !== NO_PAPER && x.user_id === boss.id && !x.claimed && { mark: boss.paper ?? [...c.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % OWN_PAPERS };
    return {
      id: c.id, data: c.data, split: Boolean(c.split), lockAt: c.lock_at, openAt: c.open_at, now, locked: now >= c.lock_at, opened, owner, member, ...mark(c),
      ...(opened && member && { beacon: await beacon(env, c.open_at) }),
      entries: results.filter((e) => owner || wrote(v, e) || (member && e.approved)).map((e) => ({
        id: e.id, name: e.name, mine: wrote(v, e), approved: Boolean(e.approved), color: e.color, ...mark(e),
        ...(opened && member && e.approved && { answers: e.answers, released: e.released }),
      })),
    };
  }

  async function requestLogin(req: Request, env: Env, site: string): Promise<Result> {
    const email = emailAddress((await readJson(req)).email);
    const now = clock();
    const token = secret(32), hash = await sha256(token);
    // One statement, so parallel requests cannot slip past either limit.
    const { meta } = await env.DB.prepare(`INSERT INTO login_tokens (hash, email, created_at, expires_at)
      SELECT ?1, ?2, ?3, ?4
      WHERE (SELECT count(*) FROM login_tokens WHERE email = ?2 AND created_at > ?5) < ?6
        AND (SELECT count(*) FROM login_tokens WHERE created_at > ?7) < ?8`)
      .bind(hash, email, now, now + LOGIN_TTL, now - LOGIN_TTL, LOGINS_PER_EMAIL, now - DAY, LOGINS_PER_DAY).run();
    if (!meta.changes) throw new HttpError(429, 'Too many sign-in emails were sent. Use the latest one, or try again later.');
    try {
      const year = yearAt(now);
      await send(env, year, email, signInMail(`${site}/signin#${token}`, year), `login-${hash}`);
    } catch (err) {
      logError('sign_in_mail_failed', err);
      await env.DB.prepare('UPDATE login_tokens SET expires_at = 0 WHERE hash = ?').bind(hash).run();
      throw new HttpError(503, 'The email could not be sent. Check the address, or try again in a few minutes.');
    }
    return { data: { ok: true } };
  }

  async function verifyLogin(req: Request, env: Env): Promise<Result> {
    const { token, confirm, reset } = await readJson(req);
    const hash = await sha256(typeof token === 'string' ? token : '');
    const now = clock();
    const expired = new HttpError(400, 'This sign-in link was already used or has expired. Ask for a new one.');
    const asked = await env.DB.prepare('SELECT email FROM login_tokens WHERE hash = ? AND expires_at > ?').bind(hash, now).first<{ email: string }>();
    if (!asked) throw expired;
    // Someone signed up with this address and a password, and never showed it is theirs. If it was this person, they are
    // signed in to that account here. If not, it must not become theirs, because someone else knows its password.
    const mine = (await currentUser(req, env))?.id ?? '';
    const other = await env.DB.prepare('SELECT id FROM users WHERE email = ? AND confirmed = 0 AND id != ?').bind(asked.email, mine).first<string>('id');
    // Shows whose account this is before signing in, and keeps mail scanners from using up the link.
    if (confirm !== true || (other && reset !== true)) return { data: { email: asked.email, ...(other && { unconfirmed: true }) } };
    // Rows are kept until cleanup so the rate limits still count used links.
    const row = await env.DB.prepare('UPDATE login_tokens SET expires_at = 0 WHERE hash = ? AND expires_at > ? RETURNING email').bind(hash, now).first<{ email: string }>();
    if (!row) throw expired;
    // Never confirms an account that someone else made a moment ago.
    const made = await env.DB.batch<{ id: string }>([...(other ? removeUser(env, other) : []), env.DB.prepare(`INSERT INTO users (id, email, unsubscribe, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT (email) DO UPDATE SET confirmed = 1 WHERE confirmed = 1 OR id = ? RETURNING id`).bind(secret(12), row.email, secret(24), now, mine)]);
    const user = made.at(-1)!.results[0];
    if (!user) throw expired;
    return { data: { email: row.email }, cookie: await startSession(env, user.id) };
  }

  // An account with nothing but an address and a password, ready at once. This does tell whether an address has an account,
  // which can't be avoided without an email in between. The strict limit keeps anyone from trying many.
  async function signUp(req: Request, env: Env): Promise<Result> {
    const body = await readJson(req), email = emailAddress(body.email), { salt, proof } = body, id = secret(12);
    if (typeof salt !== 'string' || !/^[\w-]{22}$/.test(salt) || typeof proof !== 'string' || !/^[\w-]{43}$/.test(proof)) throw new HttpError(400, 'Reload the page and try again.');
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, email, unsubscribe, created_at, confirmed) VALUES (?, ?, ?, ?, 0) ON CONFLICT (email) DO NOTHING').bind(id, email, secret(24), clock()),
      env.DB.prepare('INSERT INTO vaults (user_id, salt, data, version, wrapped, login) SELECT id, ?2, ?3, 1, ?4, ?5 FROM users WHERE id = ?1')
        .bind(id, salt, sealed(body.data, LIMITS.newVault), sealed(body.wrapped, LIMITS.wrapped), await sha256(proof)),
    ]);
    if (!meta.changes) return { data: { email, made: false } };
    return { status: 201, data: { email, made: true }, cookie: await startSession(env, id) };
  }

  // The browser needs the salt before it can turn a password into anything. An address without a password gets a made-up
  // one that stays the same, so one answer does not tell who has an account. It does change when a password is set or changed.
  async function passwordSalt(req: Request, env: Env): Promise<Result> {
    const email = emailAddress((await readJson(req)).email);
    const row = await env.DB.prepare(`SELECT value, (SELECT v.salt FROM vaults v JOIN users u ON u.id = v.user_id WHERE u.email = ? AND v.login IS NOT NULL) AS salt
      FROM secrets WHERE name = 'salt'`).bind(email).first<{ value: string; salt: string | null }>();
    if (!row) throw new Error('The secret for salts is missing');
    // Written exactly like a real one: 16 bytes in base64url.
    const made = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`salt/${row.value}/${email}`))).slice(0, 16);
    return { data: { salt: row.salt ?? base64url(made) } };
  }

  // `proof` is made from the password in the browser. The password itself, and the key it makes, never get here.
  async function passwordLogin(req: Request, env: Env): Promise<Result> {
    const body = await readJson(req), email = emailAddress(body.email), { proof, token } = body, now = clock();
    const wrong = new HttpError(400, 'That email and password don’t go together. Check both, or get a link by email. After 10 wrong tries we stop checking for 15 minutes.');
    if (typeof proof !== 'string' || !/^[\w-]{43}$/.test(proof)) throw wrong;
    // Counted before checking and in one statement, so parallel guesses cannot slip past the limit.
    // The second statement is a dead row, so that an address without an account takes a write as well, and as long.
    const [{ results: [row] }] = await env.DB.batch<{ user_id: string; login: string }>([env.DB.prepare(`UPDATE vaults SET tries = CASE WHEN tries_at > ?2 THEN tries + 1 ELSE 1 END, tries_at = CASE WHEN tries_at > ?2 THEN tries_at ELSE ?3 END
      WHERE user_id = (SELECT id FROM users WHERE email = ?1) AND login IS NOT NULL AND (tries < ${TRIES} OR tries_at <= ?2
        OR (tries < ${LINK_TRIES} AND EXISTS (SELECT 1 FROM login_tokens WHERE hash = ?4 AND email = ?1 AND expires_at > ?3))) RETURNING user_id, login`)
      .bind(email, now - TRIES_PAUSE, now, await sha256(typeof token === 'string' ? token : '')), env.DB.prepare('INSERT INTO challenges (challenge, expires_at) VALUES (?, 0)').bind(secret(32))]);
    // Hashes are compared, so timing reveals nothing usable.
    if (await sha256(proof) !== row?.login) throw wrong;
    await env.DB.prepare('UPDATE vaults SET tries = 0 WHERE user_id = ?').bind(row.user_id).run();
    return { data: { email }, cookie: await startSession(env, row.user_id) };
  }

  const newChallenge = (env: Env, challenge: string, userId: string | null) => env.DB.prepare('INSERT INTO challenges (challenge, user_id, expires_at) VALUES (?, ?, ?)').bind(challenge, userId, clock() + CHALLENGE_TTL).run();
  const takeChallenge = (env: Env, userId: string | null) => async (challenge: string) => (await env.DB.prepare('DELETE FROM challenges WHERE challenge = ? AND user_id IS ? AND expires_at > ?').bind(challenge, userId, clock()).run()).meta.changes > 0;

  async function passkeyLogin(req: Request, env: Env): Promise<Result> {
    const { response } = await readJson(req), id = (response as Json | undefined)?.id;
    const key = typeof id === 'string' && await env.DB.prepare('SELECT p.*, u.email FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.id = ?').bind(id).first<Passkey & { email: string }>();
    const counter = key ? await checkKnown(env.SITE_URL, response, takeChallenge(env, null), key) : null;
    if (!key || counter === null) throw new HttpError(400, 'That passkey didn’t work here. It may have been removed from your account. Use your password, or get a link by email.');
    await env.DB.prepare('UPDATE passkeys SET counter = ? WHERE id = ?').bind(counter, key.id).run();
    return { data: { email: key.email, id: key.id, wrapped: key.wrapped }, cookie: await startSession(env, key.user_id) };
  }

  async function passkeys(req: Request, env: Env, path: string, user: User): Promise<Result> {
    if (path === '/api/me/passkeys/start' && req.method === 'POST') {
      needFresh(user);
      const have = (await env.DB.prepare('SELECT id FROM passkeys WHERE user_id = ?').bind(user.id).all<{ id: string }>()).results.map((k) => k.id);
      if (have.length >= PASSKEYS) throw new HttpError(403, `An account can have ${PASSKEYS} passkeys. Remove one first.`);
      const options = await askNew(env.SITE_URL, user, have);
      await newChallenge(env, options.challenge, user.id);
      return { data: options };
    }
    if (path === '/api/me/passkeys' && req.method === 'POST') {
      needFresh(user);
      const key = await checkNew(env.SITE_URL, (await readJson(req)).response, takeChallenge(env, user.id));
      const { meta } = key ? await env.DB.prepare(`INSERT INTO passkeys (id, user_id, public_key, counter, created_at) SELECT ?1, ?2, ?3, ?4, ?5
        WHERE (SELECT count(*) FROM passkeys WHERE user_id = ?2) < ${PASSKEYS} ON CONFLICT DO NOTHING`).bind(key.id, user.id, key.public_key, key.counter, clock()).run() : { meta: { changes: 0 } };
      if (!key || !meta.changes) throw new HttpError(400, 'The passkey could not be added. Try again.');
      return { status: 201, data: { id: key.id } };
    }
    const id = path.match(/^\/api\/me\/passkeys\/([\w-]+)$/)?.[1];
    if (id && req.method === 'PUT') {
      const { meta } = await env.DB.prepare('UPDATE passkeys SET wrapped = ? WHERE id = ? AND user_id = ?').bind(sealed((await readJson(req)).wrapped, LIMITS.wrapped), id, user.id).run();
      if (!meta.changes) throw new HttpError(404, 'That passkey is already gone.');
      return { status: 204 };
    }
    if (id && req.method === 'DELETE') {
      // Whoever signed in with it is signed out too. Otherwise a stolen phone could add the next one right away.
      await env.DB.batch([
        env.DB.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').bind(id, user.id),
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND hash != ?').bind(user.id, user.session),
      ]);
      return { status: 204 };
    }
    throw new HttpError(405, 'Not supported.');
  }

  // The person who runs the site, signed in with the address in the OWNER_EMAIL secret. Without it, nobody.
  const ownerEmail = (env: Env) => env.OWNER_EMAIL?.trim().toLowerCase();
  const runsSite = (env: Env, user: User | null) => Boolean(user?.confirmed && ownerEmail(env) && user.email === ownerEmail(env));
  const siteOwner = (env: Env) => env.DB.prepare("SELECT id, paper FROM users WHERE email = ? AND email != '' AND confirmed = 1").bind(ownerEmail(env) ?? '');

  async function ownerOnly(req: Request, env: Env, url: URL, user: User | null): Promise<Result> {
    // Same answer as a page that does not exist.
    if (!runsSite(env, user)) throw new HttpError(404, 'Not found.');
    const now = clock();
    if (url.pathname === '/api/owner/stats' && req.method === 'GET') {
      const days = Math.min(366, Math.max(1, Math.trunc(Number(url.searchParams.get('days'))) || 30));
      const [rows, totals, opening] = await env.DB.batch([
        env.DB.prepare('SELECT day, kind, step, source, device, n FROM stats WHERE day > ? ORDER BY day').bind(new Date(now - days * DAY).toISOString().slice(0, 10)),
        env.DB.prepare(`SELECT (SELECT count(*) FROM capsules) AS jars, (SELECT count(*) FROM capsules WHERE open_at <= ?) AS opened,
          (SELECT count(*) FROM entries WHERE approved = 1) AS people, (SELECT count(*) FROM entries WHERE approved = 0) AS waiting, (SELECT count(*) FROM users) AS accounts, (SELECT count(*) FROM capsules WHERE user_id = ?) AS mine`).bind(now, user!.id),
        env.DB.prepare('SELECT open_at, count(*) AS jars FROM capsules GROUP BY open_at ORDER BY jars DESC, open_at LIMIT 12'),
      ]);
      return { data: { rows: rows.results, totals: totals.results[0], opening: opening.results } };
    }
    if (url.pathname === '/api/owner/paper' && req.method === 'PUT') {
      const { paper } = await readJson(req);
      if (paper !== null && !(Number.isInteger(paper) && (paper as number) >= NO_PAPER && (paper as number) < OWN_PAPERS)) throw new HttpError(400, 'Choose one of the papers.');
      await env.DB.prepare('UPDATE users SET paper = ? WHERE id = ?').bind(paper, user!.id).run();
      return { status: 204 };
    }
    const id = url.pathname.match(/^\/api\/owner\/jars\/([\w-]+)$/)?.[1];
    if (id && req.method === 'DELETE') {
      await findCapsule(env, id);
      await env.DB.batch([env.DB.prepare('DELETE FROM entries WHERE capsule_id = ?').bind(id), env.DB.prepare('DELETE FROM capsules WHERE id = ?').bind(id)]);
      return { status: 204 };
    }
    throw new HttpError(404, 'Not found.');
  }

  async function account(req: Request, env: Env, path: string, user: User | null): Promise<Result> {
    const signedOut = `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
    if (path === '/api/me' && req.method === 'GET') {
      if (!user) return { data: null };
      const { results } = await env.DB.prepare(`SELECT c.id, c.data, c.created_at, c.user_id IS ?1 AS owner,
          (SELECT count(*) FROM entries WHERE capsule_id = c.id AND approved = 1) AS people,
          (SELECT count(*) FROM entries WHERE capsule_id = c.id AND approved = 0) AS waiting
        FROM capsules c WHERE c.user_id = ?1 OR EXISTS (SELECT 1 FROM entries e WHERE e.capsule_id = c.id AND e.user_id = ?1)
        ORDER BY c.created_at DESC LIMIT 200`).bind(user.id).all<{ id: string; data: string; created_at: number; owner: number; people: number; waiting: number }>();
      const mine = (await env.DB.prepare('SELECT id, capsule_id FROM entries WHERE user_id = ?').bind(user.id).all<{ id: string; capsule_id: string }>()).results;
      const keys = (await env.DB.prepare('SELECT id, created_at, wrapped IS NOT NULL AS opens FROM passkeys WHERE user_id = ? ORDER BY created_at').bind(user.id).all<{ id: string; created_at: number; opens: number }>()).results;
      return { data: { email: user.email, remind: Boolean(user.remind), confirmed: Boolean(user.confirmed), fresh: isFresh(user), passkeys: keys.map((k) => ({ id: k.id, at: k.created_at, opens: Boolean(k.opens) })), ...(runsSite(env, user) && { runsSite: true, paper: (await siteOwner(env).first<SiteOwner>())?.paper ?? null }), jars: results.map((j) => {
        const owner = Boolean(j.owner);
        return { id: j.id, data: j.data, old: j.created_at < MOVED, owner, entries: mine.filter((e) => e.capsule_id === j.id).map((e) => e.id), ...(owner && { people: j.people, waiting: j.waiting }) };
      }) } };
    }
    if (!user) throw new HttpError(401, 'You are signed out. Sign in and try again.');
    if (path === '/api/me' && req.method === 'PATCH') {
      const { remind } = await readJson(req);
      if (typeof remind !== 'boolean') throw new HttpError(400, 'Choose whether you want the reminder.');
      await env.DB.prepare('UPDATE users SET remind = ? WHERE id = ?').bind(remind ? 1 : 0, user.id).run();
      return { status: 204 };
    }
    if (path === '/api/me' && req.method === 'DELETE') {
      await env.DB.batch([
        // The links stop working and the address goes, but the rows still count towards the daily limit until cleanup.
        // Otherwise signing in and deleting the account over and over could use up everyone's sign-in emails.
        // Links to an address that was never confirmed belong to whoever reads its mail, so they are left alone.
        env.DB.prepare("UPDATE login_tokens SET email = '', expires_at = 0 WHERE email = ? AND ? = 1").bind(user.email, user.confirmed),
        ...removeUser(env, user.id),
      ]);
      return { status: 204, cookie: signedOut };
    }
    if (path === '/api/me/signout' && req.method === 'POST') {
      // Ends every session, so a lost phone is signed out too.
      await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
      return { status: 204, cookie: signedOut };
    }
    if (path === '/api/me/passkeys' || path.startsWith('/api/me/passkeys/')) return passkeys(req, env, path, user);
    // The keys to this person's jars, encrypted with a password the server never sees.
    if (path === '/api/me/vault' && req.method === 'GET') {
      const v = await env.DB.prepare('SELECT salt, data, version, wrapped FROM vaults WHERE user_id = ?').bind(user.id).first();
      return { data: v };
    }
    // Saves that change how someone signs in have a path of their own, so an older release refuses them instead of saving half.
    if ((path === '/api/me/vault' || path === '/api/me/vault/password') && req.method === 'PUT') {
      const body = await readJson(req, LIMITS.vaultBody), data = sealed(body.data, LIMITS.vault), { salt, version } = body;
      if (typeof salt !== 'string' || !/^[\w-]{22}$/.test(salt) || !Number.isSafeInteger(version)) throw new HttpError(400, 'Reload the page and try again.');
      // The browser says whose keys these are, in case another account signed in from another tab meanwhile.
      if (body.email !== user.email) throw new HttpError(409, 'You’re no longer signed in to this account here. Reload the page.');
      // Saves only over the version the browser read, so two devices can't undo each other.
      const old = await env.DB.prepare('SELECT salt, wrapped FROM vaults WHERE user_id = ? AND version = ?').bind(user.id, version).first<{ salt: string; wrapped: string | null }>();
      if (version !== 0 && !old) return { data: { saved: false } };
      // Another salt means another password. A proof changes how this account is signed in to, even with the same one.
      const changes = old?.salt !== salt, both = body.wrapped !== undefined || body.proof !== undefined;
      if (changes || both) needFresh(user);
      // Pages from before passwords could sign in send no proof, and can't read a newer account. Their reset would empty it.
      if (old?.wrapped && changes && !both) throw new HttpError(400, 'This page is out of date. Reload it and try again.');
      if (both && (typeof body.proof !== 'string' || !/^[\w-]{43}$/.test(body.proof))) throw new HttpError(400, 'Reload the page and try again.');
      if (both && old?.wrapped && !changes) throw new HttpError(400, 'Reload the page and try again.');
      const wrapped = both ? sealed(body.wrapped, LIMITS.wrapped) : null, login = both ? await sha256(body.proof as string) : null;
      const write = version === 0
        ? env.DB.prepare('INSERT INTO vaults (user_id, salt, data, version, wrapped, login) VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT DO NOTHING').bind(user.id, salt, data, wrapped, login)
        : both || changes
          ? env.DB.prepare('UPDATE vaults SET salt = ?, data = ?, wrapped = ?, login = ?, tries = 0, version = version + 1 WHERE user_id = ? AND version = ?').bind(salt, data, wrapped, login, user.id, version)
          : env.DB.prepare('UPDATE vaults SET data = ?, version = version + 1 WHERE user_id = ? AND version = ?').bind(data, user.id, version);
      // Only if this very change was saved, which its new salt tells. Whoever knew the old password should not stay signed in
      // with it, and after a reset the passkeys hold a key that opens nothing any more.
      const ours = 'AND EXISTS (SELECT 1 FROM vaults WHERE user_id = ?1 AND salt = ?2)';
      const [{ meta }] = await env.DB.batch([write, ...(old && changes ? [
        env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND hash != ?3 ${ours}`).bind(user.id, salt, user.session),
        ...(body.reset === true ? [env.DB.prepare(`UPDATE passkeys SET wrapped = NULL WHERE user_id = ?1 ${ours}`).bind(user.id, salt)] : []),
      ] : [])]);
      return { data: { saved: meta.changes > 0 } };
    }
    if (path === '/api/me/claim' && req.method === 'POST') {
      const { jars } = await readJson(req);
      if (!Array.isArray(jars) || jars.length > 20) throw new HttpError(400, 'Too many jars at once.');
      let saved = 0;
      for (const j of jars as (Json | null)[]) {
        if (typeof j?.id !== 'string') continue;
        if (typeof j.ownerToken === 'string') {
          saved += (await env.DB.prepare('UPDATE capsules SET user_id = ?, claimed = 1 WHERE id = ? AND owner_hash = ? AND user_id IS NULL').bind(user.id, j.id, await sha256(j.ownerToken)).run()).meta.changes;
        }
        if (typeof j.entryId === 'string' && typeof j.entryToken === 'string') {
          saved += (await env.DB.prepare('UPDATE entries SET user_id = ?, claimed = 1 WHERE id = ? AND capsule_id = ? AND token_hash = ? AND user_id IS NULL').bind(user.id, j.entryId, j.id, await sha256(j.entryToken)).run()).meta.changes;
        }
      }
      return { data: { saved } };
    }
    throw new HttpError(405, 'Not supported.');
  }

  async function createCapsule(req: Request, env: Env, user: User | null): Promise<Result> {
    const body = await readJson(req), { split = false } = body;
    const data = sealed(body.data, LIMITS.data), openAt = body.openAt;
    const now = clock(), year = yearAt(now), closes = closing(year), local = env.SITE_URL.startsWith('http://localhost:');
    if (now >= closes) throw new HttpError(403, `It is too late to make a jar for ${year}.`);
    // Noon UTC only, so jars share a few unlock values. Local tests may open sooner.
    if (typeof openAt !== 'number' || !Number.isSafeInteger(openAt) || openAt > opening(year + 1) || (!local && (openAt < now + DAY || openAt % DAY !== DAY / 2))) {
      throw new HttpError(400, `Pick an opening date between two days from now and December 31, ${year + 1}.`);
    }
    const lockAt = Math.min(closes, openAt);
    const id = secret(12), ownerToken = secret(24);
    await env.DB.prepare('INSERT INTO capsules (id, data, owner_hash, user_id, lock_at, open_at, created_at, split) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, data, await sha256(ownerToken), user?.id ?? null, lockAt, openAt, now, splitNotes(split)).run();
    return { status: 201, data: { id, ownerToken } };
  }

  async function addEntry(req: Request, env: Env, c: Capsule, v: Viewer): Promise<Result> {
    const body = await readJson(req);
    const name = sealed(body.name, LIMITS.name), answers = sealed(body.answers, LIMITS.answers);
    // The browser picks the id and token, so sending the same entry again after a lost connection is safe.
    const { id, token } = body;
    if (typeof id !== 'string' || !/^[\w-]{12}$/.test(id) || typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) throw new HttpError(400, 'Reload the page and try again.');
    const tokenHash = await sha256(token), now = clock(), approved = owns(v, c) ? 1 : 0;
    // A random color among those this jar has used least, so a small group never ends up all one color.
    const used = new Array<number>(COLORS).fill(0);
    for (const r of (await env.DB.prepare('SELECT color, count(*) AS n FROM entries WHERE capsule_id = ? GROUP BY color').bind(c.id).all<{ color: number; n: number }>()).results) used[r.color] = r.n;
    const free = used.flatMap((n, i) => (n === Math.min(...used) ? [i] : []));
    const color = free[Math.floor(Math.random() * free.length)];
    // Checks the closing time and size in the same statement that writes. Requests have their own
    // limit, so strangers cannot use up the places of people who were let in.
    const { meta } = await env.DB.prepare(`INSERT INTO entries (id, capsule_id, name, answers, token_hash, user_id, approved, created_at, color)
      SELECT ?1, c.id, ?3, ?4, ?5, ?6, ?7, ?8, ?10 FROM capsules c
      WHERE c.id = ?2 AND c.lock_at > ?8 AND (SELECT count(*) FROM entries WHERE capsule_id = c.id AND approved = ?7) < ?9
      ON CONFLICT DO NOTHING`)
      .bind(id, c.id, name, answers, tokenHash, v.user?.id ?? null, approved, now, approved ? LIMITS.people : LIMITS.waiting, color).run();
    if (!meta.changes) {
      const same = await env.DB.prepare('SELECT approved FROM entries WHERE id = ? AND capsule_id = ? AND token_hash = ?').bind(id, c.id, tokenHash).first<{ approved: number }>();
      if (same) return { status: 201, data: { approved: Boolean(same.approved) } };
      const latest = await findCapsule(env, c.id);
      throw new HttpError(403, now >= latest.lock_at ? 'This jar is already closed, so no one can add to it.' : approved ? `This jar is full. It holds ${LIMITS.people} people.` : 'Too many people are waiting to join. Ask the person who made this jar to go through the list.');
    }
    if (body.count === true && req.headers.get('DNT') !== '1' && req.headers.get('Sec-GPC') !== '1') {
      // Cloudflare derives the country from the internet address. Only the country goes into the total.
      const country = (req as { cf?: { country?: string } }).cf?.country ?? '';
      if (COUNTRIES.has(country)) {
        try {
          await env.DB.prepare('INSERT INTO countries (country, n) VALUES (?, 1) ON CONFLICT DO UPDATE SET n = n + 1').bind(country).run();
        } catch { /* The entry is already saved. */ }
      }
    }
    return { status: 201, data: { approved: Boolean(approved) } };
  }

  async function api(req: Request, env: Env, url: URL): Promise<Result> {
    const path = url.pathname, write = req.method !== 'GET';
    if (write) {
      const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
      // The strict limit is for what checks or sends something. The step before it gives nothing away.
      const strict = path.startsWith('/api/auth/') && path !== '/api/auth/salt' && path !== '/api/auth/passkey/start';
      const limiter = strict ? env.AUTH_LIMIT : path === '/api/seen' ? env.STATS_LIMIT : env.WRITE_LIMIT;
      if (!(await limiter.limit({ key: ip })).success) throw new HttpError(429, 'Too many changes at once. Wait a minute and try again.');
    }
    // Mail apps send one-click unsubscribes without an Origin; the token is the permission.
    if (path === '/api/unsubscribe' && req.method === 'POST') {
      await env.DB.prepare('UPDATE users SET remind = 0 WHERE unsubscribe = ?').bind(url.searchParams.get('t') ?? '').run();
      return { status: 204 };
    }
    const site = siteAt(env, url);
    if (write && (!site || req.headers.get('origin') !== site)) throw new HttpError(403, 'This request came from another site.');
    if (path === '/api/seen' && req.method === 'POST') {
      const { kind, step, source } = await readJson(req);
      const device = /Mobi|Android/i.test(req.headers.get('user-agent') ?? '') ? DEVICES[0] : DEVICES[1];
      if (!['step', 'exit', 'error'].includes(kind as string) || !STEPS.includes(step as string) || !SOURCES.includes(source as string)) throw new HttpError(400, 'Unknown step.');
      await env.DB.prepare(`INSERT INTO stats (day, kind, step, source, device, n) VALUES (?, ?, ?, ?, ?, 1)
        ON CONFLICT DO UPDATE SET n = n + 1`).bind(new Date(clock()).toISOString().slice(0, 10), kind, step, source, device).run();
      return { status: 204 };
    }
    if (path === '/api/world' && req.method === 'GET') {
      const list = await env.DB.prepare('SELECT countries FROM world WHERE id = 1').first<string>('countries');
      return { data: JSON.parse(list ?? '[]') };
    }
    if (path === '/api/auth/request' && req.method === 'POST') return requestLogin(req, env, site!);
    if (path === '/api/auth/verify' && req.method === 'POST') return verifyLogin(req, env);
    if (path === '/api/auth/signup' && req.method === 'POST') return signUp(req, env);
    if (path === '/api/auth/salt' && req.method === 'POST') return passwordSalt(req, env);
    if (path === '/api/auth/password' && req.method === 'POST') return passwordLogin(req, env);
    if (path === '/api/auth/passkey/start' && req.method === 'POST') {
      const options = await askKnown(env.SITE_URL);
      await newChallenge(env, options.challenge, null);
      return { data: options };
    }
    if (path === '/api/auth/passkey' && req.method === 'POST') return passkeyLogin(req, env);

    const user = await currentUser(req, env);
    if (path === '/api/me' || path.startsWith('/api/me/')) return account(req, env, path, user);
    if (path.startsWith('/api/owner/')) return ownerOnly(req, env, url, user);
    if (path === '/api/capsules' && req.method === 'POST') return createCapsule(req, env, user);

    const [, id, action, entryId, change] = path.match(/^\/api\/capsules\/([\w-]+)(?:\/(entries|lock|split)(?:\/([\w-]+)(?:\/(approve|release))?)?)?$/) ?? [];
    if (!id) throw new HttpError(404, 'Not found.');
    const c = await findCapsule(env, id);
    const v: Viewer = { user, hashes: await heldHashes(req) };
    if (!action && req.method === 'GET') return { data: await view(env, c, v) };
    if (action === 'entries' && !entryId && req.method === 'POST') return addEntry(req, env, c, v);

    const owner = owns(v, c);
    if (!action && req.method === 'DELETE') {
      if (!owner) throw new HttpError(403, 'Only the person who made this jar can delete it.');
      await env.DB.batch([env.DB.prepare('DELETE FROM entries WHERE capsule_id = ?').bind(id), env.DB.prepare('DELETE FROM capsules WHERE id = ?').bind(id)]);
      return { status: 204 };
    }
    if (action === 'lock' && !entryId && req.method === 'POST') {
      if (!owner) throw new HttpError(403, 'Only the person who made this jar can close it.');
      await env.DB.prepare('UPDATE capsules SET lock_at = min(lock_at, ?) WHERE id = ?').bind(clock(), id).run();
      return { data: await view(env, await findCapsule(env, id), v) };
    }
    if (action === 'split' && !entryId && req.method === 'POST') {
      if (!owner) throw new HttpError(403, 'Only the person who made this jar can change how notes are shown.');
      const split = splitNotes((await readJson(req)).split);
      await env.DB.prepare('UPDATE capsules SET split = ? WHERE id = ?').bind(split, id).run();
      return { data: await view(env, await findCapsule(env, id), v) };
    }
    if (action === 'entries' && entryId) {
      const e = await env.DB.prepare('SELECT * FROM entries WHERE id = ? AND capsule_id = ?').bind(entryId, id).first<Entry>();
      if (change === 'approve' && req.method === 'POST') {
        if (!owner) throw new HttpError(403, 'Only the person who made this jar can let people in.');
        if (!e) throw new HttpError(404, 'That request is already gone.');
        const { meta } = await env.DB.prepare(`UPDATE entries SET approved = 1 WHERE id = ?1
          AND (approved = 1 OR (SELECT count(*) FROM entries WHERE capsule_id = ?2 AND approved = 1) < ?3)`).bind(entryId, id, LIMITS.people).run();
        if (!meta.changes) throw new HttpError(403, `This jar is full. It holds ${LIMITS.people} people.`);
        return { status: 204 };
      }
      if (change === 'release' && req.method === 'POST') {
        // Only if the time lock service fails: authors share their own answers again, after opening.
        if (!e || !wrote(v, e)) throw new HttpError(403, 'You can only share your own predictions.');
        const answers = sealed((await readJson(req)).answers, LIMITS.answers);
        if (clock() < c.open_at) throw new HttpError(403, 'This jar is not open yet.');
        await env.DB.prepare('UPDATE entries SET released = ? WHERE id = ? AND released IS NULL').bind(answers, entryId).run();
        return { status: 204 };
      }
      if (!change && req.method === 'DELETE') {
        if (!owner && !(e && wrote(v, e))) throw new HttpError(403, 'You can only delete your own predictions.');
        await env.DB.prepare('DELETE FROM entries WHERE id = ? AND capsule_id = ?').bind(entryId, id).run();
        return { status: 204 };
      }
    }
    throw new HttpError(405, 'Not supported.');
  }

  // Every page is the same file with the year filled in. Jar pages carry nothing about the jar, because the server cannot read it.
  async function page(env: Env, url: URL) {
    const site = siteAt(env, url), old = site === OLD_SITE && /^\/(c|account|signin)(\/|$)/.test(url.pathname);
    // Browsers may still have keys at the old address, so these pages open there for a moment and bring them along (src/move.ts).
    // The pages' referrer rule is left out of the redirect, because it would hide where a visitor came from.
    if (site !== env.SITE_URL && !old) {
      return new Response(null, { status: 302, headers: { 'Strict-Transport-Security': HEADERS['Strict-Transport-Security'], Location: env.SITE_URL + url.pathname + url.search, 'Cache-Control': 'no-store' } });
    }
    const file = await env.ASSETS.fetch(new Request(new URL('/', url)));
    return new Response(fill(await file.text(), yearAt(clock())), {
      // The new address only takes keys from a page that says it is the old one.
      headers: { ...HEADERS, ...(old && { 'Referrer-Policy': 'origin' }), 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...(url.pathname.startsWith('/c/') && { 'X-Robots-Tag': 'noindex' }) },
    });
  }

  const oneClick = (site: string, token: string) => ({
    'List-Unsubscribe': `<${site}/api/unsubscribe?t=${token}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  });

  // Tells people with an account that someone is waiting to join a jar they made. One email covers everyone who asked since the last one.
  async function joinMails(env: Env) {
    // Leaves out the last minute, so a request still being saved is covered by the next run instead of by none.
    const until = clock() - MIN, site = env.SITE_URL;
    // Whoever has waited longest goes first, so reaching the daily limit delays emails but never drops them.
    const { results } = await env.DB.prepare(`SELECT u.id, u.email, u.unsubscribe, u.asked_until, max(c.created_at) AS made, max(e.created_at) AS newest
      FROM users u JOIN capsules c ON c.user_id = u.id JOIN entries e ON e.capsule_id = c.id
      WHERE u.remind = 1 AND u.confirmed = 1 AND u.asked_until <= ?1 - ${JOIN_MAIL_PAUSE} AND c.open_at > ?1 AND e.approved = 0 AND e.created_at > u.asked_until AND e.created_at <= ?1
      GROUP BY u.id ORDER BY min(e.created_at) LIMIT 10`).bind(until).all<{ id: string; email: string; unsubscribe: string; asked_until: number; made: number; newest: number }>();
    for (const u of results) {
      // Both are marked before sending, so overlapping runs cannot slip past either limit.
      const slot = await env.DB.prepare(`INSERT INTO join_mails (at) SELECT ?1 WHERE (SELECT count(*) FROM join_mails WHERE at > ?1 - ${DAY}) < ${JOIN_MAILS_PER_DAY} RETURNING id`).bind(until).first<number>('id');
      if (slot === null) break;
      const free = env.DB.prepare('DELETE FROM join_mails WHERE id = ?').bind(slot);
      const { meta } = await env.DB.prepare('UPDATE users SET asked_until = ? WHERE id = ? AND asked_until = ?').bind(until, u.id, u.asked_until).run();
      if (!meta.changes) { await free.run(); continue; }
      const year = yearAt(u.made);
      try {
        // The key names the newest request, so a retry is only held back as a repeat if nobody else has asked meanwhile.
        await send(env, year, u.email, joinMail(`${site}/account`, `${site}/unsubscribe#${u.unsubscribe}`, year), `join-${u.id}-${u.newest}`, oneClick(site, u.unsubscribe));
      } catch (err) {
        logError('join_mail_failed', err);
        // As with opening emails: try again next run, unless the address itself was rejected.
        if (!(err instanceof MailError) || err.retry) {
          await env.DB.batch([free, env.DB.prepare('UPDATE users SET asked_until = ? WHERE id = ? AND asked_until = ?').bind(u.asked_until, u.id, until)]);
          break;
        }
      }
    }
  }

  async function openingMails(env: Env) {
    const now = clock();
    // Jars that opened in the last two weeks, that this person made or was let into, and was not told about.
    const due = `c.open_at <= ?1 AND c.open_at > ?1 - ${14 * DAY}
      AND (c.user_id = u.id OR EXISTS (SELECT 1 FROM entries e WHERE e.capsule_id = c.id AND e.user_id = u.id AND e.approved = 1))
      AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.user_id = u.id AND r.capsule_id = c.id)`;
    const { results } = await env.DB.prepare(`SELECT u.id, u.email, u.unsubscribe FROM users u
      WHERE u.remind = 1 AND u.confirmed = 1 AND EXISTS (SELECT 1 FROM capsules c WHERE ${due}) LIMIT 10`).bind(now).all<{ id: string; email: string; unsubscribe: string }>();
    for (const u of results) {
      // Marked before sending, so two overlapping runs never email the same person.
      const { results: jars } = await env.DB.prepare(`INSERT OR IGNORE INTO reminders (user_id, capsule_id)
        SELECT u.id, c.id FROM users u, capsules c WHERE u.id = ?2 AND ${due} RETURNING capsule_id`).bind(now, u.id).all<{ capsule_id: string }>();
      if (!jars.length) continue;
      const made = await env.DB.prepare('SELECT created_at FROM capsules WHERE id = ?').bind(jars[0].capsule_id).first<number>('created_at');
      const year = yearAt(made ?? now), site = env.SITE_URL;
      try {
        await send(env, year, u.email, openMail(`${site}/account`, `${site}/unsubscribe#${u.unsubscribe}`, year), `open-${u.id}-${jars[0].capsule_id}`, oneClick(site, u.unsubscribe));
      } catch (err) {
        logError('opening_mail_failed', err);
        // Quota, outage, timeout, or a key or domain Resend does not accept: try again next run. A rejected address is not retried.
        if (!(err instanceof MailError) || err.retry) {
          await env.DB.batch(jars.map((j) => env.DB.prepare('DELETE FROM reminders WHERE user_id = ? AND capsule_id = ?').bind(u.id, j.capsule_id)));
          break;
        }
      }
    }
  }

  return {
    async fetch(req: Request, env: Env): Promise<Response> {
      const url = new URL(req.url);
      const json = ({ status = 200, data, cookie }: Result) => new Response(status === 204 ? null : JSON.stringify(data), {
        status, headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(cookie && { 'Set-Cookie': cookie }) },
      });
      try {
        return url.pathname.startsWith('/api/') ? json(await api(req, env, url)) : await page(env, url);
      } catch (err) {
        if (err instanceof HttpError) return json({ status: err.status, data: { error: err.message } });
        // The route without its id, so logs never say which jar or passkey.
        logError(`request_failed ${req.method} ${url.pathname.replace(/^(\/(?:api\/capsules|api\/me\/passkeys|c)\/)[^/]+(\/entries\/[^/]+)?/, '$1…')}`, err);
        return json({ status: 500, data: { error: 'Something broke on our side. Try again in a minute.' } });
      }
    },
    async scheduled(_event: ScheduledController, env: Env): Promise<void> {
      const now = clock();
      await env.DB.batch([
        env.DB.prepare('DELETE FROM login_tokens WHERE created_at < ?').bind(now - DAY),
        env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
        env.DB.prepare('DELETE FROM challenges WHERE expires_at < ?').bind(now),
        env.DB.prepare('DELETE FROM join_mails WHERE at < ?').bind(now - DAY - MIN),
        // The storage times promised on the privacy page.
        env.DB.prepare('DELETE FROM entries WHERE capsule_id IN (SELECT id FROM capsules WHERE open_at < ?1) OR (approved = 0 AND capsule_id IN (SELECT id FROM capsules WHERE open_at < ?2))').bind(now - 365 * DAY, now - 30 * DAY),
        env.DB.prepare('DELETE FROM capsules WHERE open_at < ?').bind(now - 365 * DAY),
        env.DB.prepare(`DELETE FROM users WHERE created_at < CASE confirmed WHEN 1 THEN ? ELSE ? END AND NOT EXISTS (SELECT 1 FROM sessions WHERE user_id = users.id)
          AND NOT EXISTS (SELECT 1 FROM capsules WHERE user_id = users.id) AND NOT EXISTS (SELECT 1 FROM entries WHERE user_id = users.id)`).bind(now - 365 * DAY, now - 30 * DAY),
        env.DB.prepare('DELETE FROM stats WHERE day < ?').bind(new Date(now - 730 * DAY).toISOString().slice(0, 10)),
        // Publish once per UTC day so crossing the threshold isn't visible right away.
        env.DB.prepare(`INSERT OR REPLACE INTO world (id, countries, day)
          SELECT 1, (SELECT json_group_array(country) FROM (SELECT country FROM countries WHERE n >= ?1 ORDER BY country)), ?2
          WHERE NOT EXISTS (SELECT 1 FROM world WHERE id = 1 AND day = ?2)`).bind(SHOW_COUNTRY, new Date(now).toISOString().slice(0, 10)),
      ]);
      // Keep unlock values as soon as jars open, so they stay readable even if drand is gone later.
      const { results } = await env.DB.prepare('SELECT DISTINCT open_at FROM capsules WHERE open_at <= ? AND open_at > ?').bind(now, now - 14 * DAY).all<{ open_at: number }>();
      for (const c of results.slice(0, 5)) await beacon(env, c.open_at);
      await openingMails(env);
      await joinMails(env);
    },
  };
}

export default createWorker();
