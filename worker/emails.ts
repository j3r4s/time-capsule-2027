const INK = '#14286f', COBALT = '#2450d3', RED = '#d5341f', FONT = "'Hanken Grotesk','Avenir Next','Segoe UI',Arial,sans-serif";
const SLIPS = ['#ffd84a', '#ffabc8', '#a6e4c6'];

// The paper's torn sides, a soft uneven wave like on the site. Each number pair is how far a curve goes and how long it is,
// in turns cutting into the paper and sticking out of it.
// Gradients need no picture, and a mail app that can't draw them shows a straight edge.
const WAVES = { left: [[4, 8], [3, 7], [2, 6], [4, 9], [5, 9], [3, 6], [3, 8], [4, 8]], right: [[3, 7], [4, 9], [5, 8], [2, 6], [3, 9], [4, 8], [4, 7], [3, 6]] };
const torn = (side: 'left' | 'right') => {
  let y = 0;
  const curves = WAVES[side].map(([deep, long], i) => {
    y += long;
    return `radial-gradient(${deep}px ${long / 2}px at ${side === 'left' ? 5 : 9}px ${y - long / 2}px,${i % 2 ? '#ffffff' : COBALT} 88%,transparent)`;
  });
  return `<td width="14" bgcolor="#ffffff" style="width:14px;font-size:0;background-color:#ffffff;background-image:${curves.join(',')},linear-gradient(to ${side === 'left' ? 'right' : 'left'},${COBALT} 5px,transparent 5px);background-size:14px ${y}px"></td>`;
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export type Mail = { subject: string; html: string; text: string };
type Parts = { subject: string; heading: string; body: string[]; action: string; url: string; note: string; slips: string[]; year: number; unsubscribe?: string };

// Tables and inline styles only: many mail apps drop everything else.
// Spam filters distrust hidden text, light text on dark, and more decoration than words, so the message is plain ink on paper.
function layout(p: Parts): Mail {
  const e = escapeHtml, site = new URL(p.url);
  const gingham = [0, 1].map((row) => `<tr>${Array.from({ length: 12 }, (_, i) => `<td height="12" bgcolor="${(i + row) % 2 ? '#ffffff' : RED}"></td>`).join('')}</tr>`).join('');
  const slips = p.slips.map((s, i) => `<span style="display:inline-block;margin:4px 3px;padding:7px 12px;background:${SLIPS[i % 3]};color:${INK};font:600 15px/20px ${FONT}">${e(s)}</span>`).join(' ');
  const about = `The ${p.year} jar is a free site where friends write predictions and open them together at the end of the year.`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${e(p.subject)}</title></head>
<body style="margin:0;padding:0;background:${COBALT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COBALT}"><tr><td align="center" style="padding:32px 16px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
<tr><td colspan="3"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:0;line-height:12px">${gingham}</table></td></tr>
<tr>${torn('left')}<td bgcolor="#ffffff" style="padding:30px 16px 28px;color:${INK};font:400 17px/26px ${FONT}">
<h1 style="margin:0 0 14px;color:${INK};font:600 28px/34px ${FONT}">${e(p.heading)}</h1>
${p.body.map((s) => `<p style="margin:0 0 14px">${e(s)}</p>`).join('\n')}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0"><tr><td bgcolor="#ffd84a" style="border-radius:8px"><a href="${e(p.url)}" style="display:inline-block;padding:14px 26px;color:${INK};font:600 18px/22px ${FONT};text-decoration:none">${e(p.action)}</a></td></tr></table>
<p style="margin:0 0 14px;font-size:15px;line-height:22px">If the button doesn’t work, copy this address into your browser:<br><a href="${e(p.url)}" style="color:${INK};word-break:break-all">${e(p.url)}</a></p>
<p style="margin:0 0 20px;font-size:15px;line-height:22px">${e(p.note)}${p.unsubscribe ? ` <a href="${e(p.unsubscribe)}" style="color:${INK}">Stop these emails</a>` : ''}</p>
<div>${slips}</div>
<p style="margin:20px 0 0;padding-top:16px;border-top:1px solid #c9d2ee;color:#4a5a96;font-size:14px;line-height:21px">${e(about)}<br><a href="${site.origin}" style="color:#4a5a96">${site.host}</a> and <a href="${site.origin}/privacy" style="color:#4a5a96">how we handle your data</a></p>
</td>${torn('right')}</tr></table></td></tr></table></body></html>`;
  const text = [p.heading, ...p.body, `${p.action}: ${p.url}`, p.note, p.unsubscribe && `Stop these emails: ${p.unsubscribe}`, `${about}\n${site.origin}`].filter(Boolean).join('\n\n');
  return { subject: p.subject, html, text };
}

export const signInMail = (url: string, year: number) => layout({
  year, url,
  subject: `Sign in to the ${year} jar`,
  heading: `Sign in to the ${year} jar`,
  body: [`Hi! You asked to sign in at ${new URL(url).host} with this email address. Press the button to go on. It works once, in the next 15 minutes.`],
  action: 'Sign in',
  note: 'If you didn’t ask for this, you can ignore it and nothing will happen. Please don’t forward it, because the link signs in whoever opens it.',
  slips: ['who moves?', 'who quits?', 'who was right?'],
});

// Names no jar: the server cannot read what they are called.
export const openMail = (url: string, unsubscribe: string, year: number) => layout({
  year, url, unsubscribe,
  subject: `Your ${year} jar is open`,
  heading: 'Your jar is open',
  body: ['You can now read what everyone in your group predicted.', 'On a new phone or computer, sign in with your password or passkey. If you never chose one, use the link your group shared, because it has the key.'],
  action: 'Read the predictions',
  note: 'You’re getting this because you saved the jar to your account.',
  slips: [String(year), 'who was right?'],
});

// Says neither who nor which jar: the server cannot read names.
export const joinMail = (url: string, unsubscribe: string, year: number) => layout({
  year, url, unsubscribe,
  subject: `Someone wants to join your ${year} jar`,
  heading: 'Someone wants to join your jar',
  body: ['They wrote their predictions and are waiting for you to let them in.', 'Names are encrypted, so we can’t tell you who it is. Open the jar to see their name, and only let in people you know.'],
  action: 'See who’s waiting',
  note: 'You’re getting this because you made a jar and saved it to your account.',
  slips: ['who is it?', String(year)],
});
