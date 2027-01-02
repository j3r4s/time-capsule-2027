# Legal records

Not legal advice. Checked on December 31, 2026, and updated on January 1, 2027 for passwords and passkeys. The public texts are in `src/Legal.tsx`; keep both in step.

## Record of processing (GDPR Article 30)

Controller: the person named on the site's privacy page, Slovakia

| What | Whose | Why and legal basis | Kept | Shared with |
|---|---|---|---|---|
| Encrypted jars and answers, dates, note layout, who was let in | Jar makers and members, people named in answers | Running the jar, Art. 6(1)(b); for people named in it, legitimate interest, Art. 6(1)(f) | 1 year after opening; unanswered requests 30 days after | Cloudflare |
| Email address, email setting, sessions, time of the last email about join requests | Account holders | Sign-in, join request and opening emails, Art. 6(1)(b) | Until deleted; unused accounts 1 year, or 30 days if the address was never confirmed | Cloudflare, Resend |
| Keys to their jars, encrypted with a password or passkey we never get; hash of a proof made from the password; number and time of recent wrong tries; public keys of passkeys with date and use count | Account holders who choose one | Signing in and opening jars on other devices, Art. 6(1)(b) | Until the account is deleted | Cloudflare |
| IP address for rate limits, error logs without ids | Visitors | Security, Art. 6(1)(f) | About a minute; logs up to 7 days | Cloudflare |
| Daily step totals | Nobody identifiable | Improving the site, Art. 6(1)(f) | 2 years | Cloudflare |
| One running total of sets of predictions per country | People who add predictions | Showing where predictions come from, Art. 6(1)(f) | No time limit | Cloudflare |

Transfers to the US: Cloudflare and Resend, under the EU-US Data Privacy Framework and standard contractual clauses in their data processing addenda (cloudflare.com/cloudflare-customer-dpa, resend.com/legal/dpa). Database location: EU jurisdiction.

Security: end-to-end encryption, time lock, owner approval, hashed tokens, emailed sign-in links, strict content security policy, rate limits.

Cloudflare derives the country from the internet address. We don’t keep the address for this. Country totals have no date or link to a jar or account, but comparing two database backups could show which country a recent entry came from. Once a day we refresh the list of countries with at least 10 counted sets of predictions. The start page shows it from three countries on.

Legitimate interest check for both: the daily totals and country counts contain no visitor ids. Visitors can switch both off together. Both respect Do Not Track and Global Privacy Control.

## When a report comes in (Digital Services Act, Articles 16 to 18)

1. Reply that you got it.
2. Look at it soon. Open the jar only if the reporter sent the whole link.
3. If it is illegal or breaks the terms, delete it at `/stats`.
4. Tell the reporter what you decided, why, and that they can object or go to court.
5. If you know the jar maker's email, tell them what was deleted, the facts, the law or term it broke, and how to object.
6. A threat to someone's life or safety goes to the police right away. For child sexual abuse material, don't copy or forward it; report it to the police.

## When someone asks about their data

Answer within one month. Check it's really them by replying to the account's address. Send the account row and the encrypted jar rows, or delete them.

## If data leaks

1. Stop it: roll back (see the limit in `docs/running.md`) or fix it, change the Cloudflare and Resend keys, sign everyone out.
2. Write down what happened, whose data, and what you did.
3. If people could be harmed, tell the Slovak authority (dataprotection.gov.sk) within 72 hours of finding out.
4. If the risk is high, tell the people affected too.

## Before changing something

Ads, payments, sponsors, a shop, newsletters or third-party trackers bring new duties, such as a published postal address, consumer and tax rules, or a consent banner.
