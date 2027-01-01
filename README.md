# The jar

A jar of predictions for your friend group. Make a jar, send one link, and everyone adds their answers. Nobody can read them until the jar opens, usually on December 31.

React and Vite in `src/`, one Cloudflare Worker with a D1 database in `worker/`, email through Resend.

## Run it on your computer

Needs Node.js 22.18 or newer. The tests also need internet, because one of them unlocks real answers through drand.

    npm install
    npm run dev

Open http://localhost:8787. Emails are not sent locally; their text, including sign-in links, is printed in the terminal.

    npm test
    npm run typecheck

## Put it online

1. `npx wrangler login`
2. `npx wrangler d1 create time-capsule-2027-eu --jurisdiction eu`, then add the `database_id` it prints to `wrangler.jsonc`
3. In Resend, add the domain `mail.srnk1.eu`, copy its DNS records to Cloudflare, and create an API key that can only send
4. Copy `.env.example` to `.env.local` and fill in your name and contact address, which the legal pages show
5. `npm run deploy`
6. `npx wrangler secret put RESEND_API_KEY`

To use another domain, change `routes`, `SITE_URL` and `MAIL_FROM` in `wrangler.jsonc`, the addresses in `src/year.ts`, and the share image address in `index.html`. `YEAR` in these places is filled in by the server.

## When the year changes

Nobody has to do anything. On December 31 at 12:00 UTC, when that year's jars open, the titles, dates, link preview and emails move on to the next year (`src/year.ts`). The address stays the same. Preview pictures are ready up to 2036. For more, raise `LAST` in `src/year.ts` and run `node scripts/share.mjs`.

## The old address

The site started at `2027.srnk1.eu`. Links to it lead to the same jar at `jar.srnk1.eu`. Browsers keep keys per address, so jar and account links open at the old address for a moment and bring that browser's keys along (`src/move.ts`). The keys travel after the `#`, so the server never sees them.

Resend's free plan sends 100 emails a day. Opening-day emails that hit the limit are retried until they go out.

## Security

- Sign-in uses emailed links instead of passwords. Links work once and expire after 15 minutes.
- Group names, questions, names and answers are encrypted in the browser with AES-256-GCM (`src/crypto.ts`). The key is in the link after the `#`, so it never reaches the server. If every copy of a link is lost, that jar cannot be opened.
- A link alone only lets someone ask to join. The jar's owner approves each person, and the server checks this on every request.
- Answers are also time-locked with [drand](https://drand.love) (`src/timelock.ts`), so even someone with a jar's link and the database cannot read them early. This holds as long as fewer than a threshold of drand's operators work together to publish values early.
- The server gives out encrypted answers only after opening, and only to approved people.
- Encryption cannot protect against the site serving changed code. Protect the Cloudflare account with two-factor sign-in.
- An account can hold the keys to someone's jars (`src/vault.ts`), so they don't need a personal link. Owner and entry tokens are not in it, and signing out removes the keys it brought to that browser. The browser encrypts them with a key made from their jar password (PBKDF2, 600,000 rounds). The server stores only the result, and a forgotten password cannot be reset.
- Only hashes of sign-in links, sessions, owner tokens and entry tokens are stored.

## If the time lock has to go

- To stop locking new answers, set `TIME_LOCK` to `false` in `src/api.ts` and deploy. Answers locked earlier still open.
- If drand stops working, each author's browser keeps the key to their own answers. A day after opening, it shares them with the group again without the lock, the next time the author visits. Answers from people who never come back, or lost their browser data and personal link, stay locked.
- To undo a whole release, run `npx wrangler rollback`. It does not undo database changes.

## Funnel

    npm run funnel          # last 30 days
    npm run funnel -- 7     # last 7 days

Shows how often each step is reached, how often people leave there, errors, where they came from, and phone or desktop. The site stores daily totals only (`src/steps.ts`), with no visitor ids, addresses or jar ids. Anyone can send made-up counts, so treat the numbers as a guide.

The same numbers are at `/stats` for whoever signs in with the address in the `OWNER_EMAIL` secret (`npx wrangler secret put OWNER_EMAIL`). That page can also delete a reported jar.

## Legal

The public pages are in `src/Legal.tsx`. Internal records and what to do about reports, data requests and leaks are in `docs/legal.md`.

## Sender logo in inboxes

`public/email-logo.svg` is the BIMI version and `brand/email-logo.png` is for uploading to Google or Apple. Mail providers decide whether to show it.

## Credits

The jar's physics follows the idea of Gravity from [Fancy Components](https://github.com/danielpetho/fancy) (MIT) and runs on Matter.js. The globe is [cobe](https://github.com/shuding/cobe) (MIT), smooth scrolling is [Lenis](https://github.com/darkroomengineering/lenis) (MIT), and the paper folding uses [GSAP](https://gsap.com) under its standard no-charge license.

## License

MIT
