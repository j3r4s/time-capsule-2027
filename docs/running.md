# Running your own copy

## Put it online

1. `npx wrangler login`
2. `npx wrangler d1 create time-capsule-2027-eu --jurisdiction eu`, then add the `database_id` it prints to `wrangler.jsonc`
3. In Resend, add the domain `mail.srnk1.eu`, copy its DNS records to Cloudflare, and create an API key that can only send
4. Copy `.env.example` to `.env.local` and fill in your name and contact address, which the legal pages show
5. `npm run deploy`
6. `npx wrangler secret put RESEND_API_KEY`

To use another domain, change `routes`, `SITE_URL` and `MAIL_FROM` in `wrangler.jsonc`, the addresses in `src/year.ts`, and the share image address in `index.html`. `YEAR` in these places is filled in by the server.

Passkeys belong to one address. If the site moves to another one later, people have to add them again. Passwords and email links keep working.

Protect the Cloudflare account with two-factor sign-in. Whoever gets into it can change the code people are served.

## Email

Resend's free plan sends 100 emails a day. Opening-day emails that hit the limit are retried until they go out.

Whoever made a jar and saved it to an account with a confirmed address gets an email when someone asks to join, within about 10 minutes. Anyone with a jar's link can ask, so each person gets at most one of these every 3 hours, covering everyone who asked since the last one. The whole site sends at most 15 a day, which leaves room for sign-in emails. To change this, edit `JOIN_MAILS_PER_DAY` and `JOIN_MAIL_PAUSE` in `worker/index.ts`.

`public/email-logo.svg` is the BIMI version and `brand/email-logo.png` is for uploading to Google or Apple. Mail providers decide whether to show it.

## When the year changes

Nobody has to do anything. On December 31 at 12:00 UTC, when that year's jars open, the titles, dates, link preview and emails move on to the next year (`src/year.ts`). The address stays the same. Preview pictures are ready up to 2036. For more, raise `LAST` in `src/year.ts` and run `node scripts/share.mjs`.

## The old address

The site started at `2027.srnk1.eu`. Links to it lead to the same jar at `jar.srnk1.eu`. Browsers keep keys per address, so jar and account links open at the old address for a moment and bring that browser's keys along (`src/move.ts`). The keys travel after the `#`, so the server never sees them.

## If the time lock has to go

- To stop locking new answers, set `TIME_LOCK` to `false` in `src/api.ts` and deploy. Answers locked earlier still open.
- If drand stops working, each author's browser keeps the key to their own answers. A day after opening, it shares them with the group again without the lock, the next time the author visits. Answers from people who never come back, or lost their browser data and personal link, stay locked.
- To undo a whole release, run `npx wrangler rollback`. It does not undo database changes. Don't go back to a release from before passwords could sign in (January 1, 2027): it can't read accounts that have changed since, and tells people their password is wrong. Fix the problem and deploy again instead. The release right after that one doesn't know which addresses are confirmed, so it could email strangers and would treat an unconfirmed account with the owner's address as the owner's. Before going back to it, remove accounts where `confirmed` is 0. Commit `7315ecc` doesn't know that the special paper can be off: if `paper` is -1, going back to it shows "Made this website" on those notes again.

## Visitor numbers

```sh
npm run funnel          # last 30 days
npm run funnel -- 7     # last 7 days
```

Shows how often each step is reached, how often people leave there, errors, where they came from, and phone or desktop. These numbers are daily totals only (`src/steps.ts`), with no visitor ids, addresses or jar ids. The site also keeps one total per country, with no date, for the globe on the start page. [legal.md](legal.md) says more. Anyone can send made-up counts, so treat the numbers as a guide.

The same numbers are at `/stats` for whoever signs in with the address in the `OWNER_EMAIL` secret (`npx wrangler secret put OWNER_EMAIL`). That page can also delete a reported jar.

The same account gets one of four special papers in every jar, and a matching lid on the jars it makes. They choose it at `/account`, or turn it off there. The server marks these from the account, so nobody gets one by typing the same name. Papers and jars made while signed out stay ordinary, even after they are saved to the account: anyone can send a link that leads to that.

## Legal

The public pages are in `src/Legal.tsx`. Internal records and what to do about reports, data requests and leaks are in [legal.md](legal.md).
