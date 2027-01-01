# The jar

Write predictions about the year with your friends, seal them in a jar, and read them together on December 31.

**[Make a jar at jar.srnk1.eu](https://jar.srnk1.eu)**. It's free, and you don't need an account.

![Three phone screens: making a jar with questions, a friend adding predictions, and five people's notes dropping into the jar](docs/screens.png)

## How it works

1. Someone makes a jar, picks up to eight questions like "Who moves away first?", and sends the link to the group.
2. Everyone answers on their own. Whoever made the jar lets each person in, up to 50 people.
3. The jar closes on January 31. On opening day, the same link shows who wrote what.

An account is optional, and takes an email address with either a password or an emailed link. With a password or passkey it opens your jars on your other devices. Once the address is confirmed, it also emails you when someone asks to join your jar and when it opens.

## Who can read the answers

Until opening day, nobody. That includes whoever made the jar and whoever runs the site.

- **Encrypted in the browser.** Group names, questions, names and answers are encrypted with AES-256-GCM before they are sent ([`src/crypto.ts`](src/crypto.ts)). The key is the part of the link after the `#`, which browsers never send to a server.
- **Locked until the date.** Answers are also time-locked with [drand](https://drand.love), a public network run by independent organizations ([`src/timelock.ts`](src/timelock.ts)). Even someone with the link and a copy of the database can't open them early.
- **A link isn't enough to get in.** It only lets someone ask to join. The server checks the owner's approval on every request.
- **Nothing stored that signs someone in.** You can sign in with an emailed link that works once, a password or a passkey. The database holds account holders' email addresses, but only hashes of links, sessions, tokens and password proofs, and the public half of passkeys.
- **The password never leaves the browser.** The browser makes two separate values from it. One unlocks the keys saved with an account and stays there, and the other only proves the password to the server ([`src/vault.ts`](src/vault.ts)). Passkeys can unlock the same keys on devices that support it ([`src/passkey.ts`](src/passkey.ts)). Nobody can recover a forgotten password.

What this can't protect against:

- Whoever runs the site could serve changed code. That's true of every web app, and the reason this code is public.
- If everyone in a group loses the link and nobody saved it to an account, that jar stays closed for good.
- The time lock relies on drand's operators not working together to publish values early.

Found a hole? Please report it privately, using the contact on the [privacy page](https://jar.srnk1.eu/privacy).

## What it's built with

| Part | Where |
|---|---|
| React, TypeScript and Vite | `src/` |
| One Cloudflare Worker with a D1 database | `worker/`, `migrations/` |
| The jar: Matter.js for falling notes, GSAP for folding paper and the shaking hand | `src/Jar.tsx`, `src/Paper.tsx`, `src/Hand.tsx` |
| Email through Resend | `worker/emails.ts` |
| Tests for the server, encryption, time lock and key storage | `test/` |

## Run it on your computer

You need Node.js 22.18 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:8787. No email is sent locally. The sign-in links are printed in the terminal.

```sh
npm test           # needs internet, because one test unlocks real answers through drand
npm run typecheck
```

To put your own copy online, or to look after one, see [docs/running.md](docs/running.md).

## Credits

The jar's physics follows the idea of Gravity from [Fancy Components](https://github.com/danielpetho/fancy) (MIT) and runs on Matter.js. The globe is [cobe](https://github.com/shuding/cobe) (MIT), smooth scrolling is [Lenis](https://github.com/darkroomengineering/lenis) (MIT), and the paper folding uses [GSAP](https://gsap.com) under its standard no-charge license.

## License

MIT
