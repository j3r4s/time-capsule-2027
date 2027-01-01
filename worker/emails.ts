const INK = '#14286f', COBALT = '#2450d3', RED = '#d5341f', FONT = "'Hanken Grotesk','Avenir Next','Segoe UI',Arial,sans-serif";
const SLIPS = ['#ffd84a', '#ffabc8', '#ffffff', '#a6e4c6'];

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export type Mail = { subject: string; html: string; text: string };
type Parts = { subject: string; preview: string; slips: string[]; heading: string; body: string[]; action: string; url: string; note: string; unsubscribe?: string };

// Tables and inline styles only: many mail apps drop everything else.
function layout(p: Parts): Mail {
  const e = escapeHtml;
  const gingham = [0, 1].map((row) => `<tr>${Array.from({ length: 14 }, (_, i) =>
    `<td height="10" bgcolor="${(i + row) % 2 ? '#ffffff' : RED}" style="height:10px;line-height:10px;font-size:0">&nbsp;</td>`).join('')}</tr>`).join('');
  const slips = p.slips.map((s, i) =>
    `<span style="display:inline-block;margin:4px 3px;padding:7px 12px;background:${SLIPS[i % 4]};color:${INK};font:600 15px/20px ${FONT}">${e(s)}</span>`).join(' ');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${e(p.subject)}</title></head>
<body style="margin:0;padding:0;background:${COBALT}">
<div style="display:none;max-height:0;overflow:hidden">${e(p.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COBALT}"><tr><td align="center" style="padding:36px 16px 44px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
<tr><td align="center"><table role="presentation" width="252" cellpadding="0" cellspacing="0" border="0">${gingham}</table>
<table role="presentation" width="280" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" valign="bottom" height="112" bgcolor="#4d72e0" style="height:112px;padding:14px;border:3px solid #a9bdf4;border-radius:22px 22px 38px 38px">${slips}</td></tr></table></td></tr>
<tr><td style="padding:32px 0 0;color:#ffffff;font:500 17px/26px ${FONT}">
<h1 style="margin:0 0 14px;color:#ffffff;font:600 32px/36px ${FONT};letter-spacing:-0.5px">${e(p.heading)}</h1>
${p.body.map((s) => `<p style="margin:0 0 14px;color:#ffffff">${e(s)}</p>`).join('')}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0"><tr><td bgcolor="#ffd84a" style="border-radius:8px"><a href="${e(p.url)}" style="display:inline-block;padding:15px 28px;color:${INK};font:600 18px/22px ${FONT};text-decoration:none">${e(p.action)}</a></td></tr></table>
<p style="margin:0;padding-top:18px;border-top:1px solid #6d8ae6;color:#dbe4ff;font-size:14px;line-height:21px">${e(p.note)}${p.unsubscribe ? ` <a href="${e(p.unsubscribe)}" style="color:#ffffff">Stop these emails</a>` : ''}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [p.heading, ...p.body, `${p.action}: ${p.url}`, p.note, p.unsubscribe && `Stop these emails: ${p.unsubscribe}`].filter(Boolean).join('\n\n');
  return { subject: p.subject, html, text };
}

export const signInMail = (url: string) => layout({
  subject: 'Your sign-in link for the 2027 jar',
  preview: 'It works once, for 15 minutes.',
  slips: ['one link', 'no password', '15 minutes'],
  heading: 'Here is your sign-in link',
  body: ['The link works once and expires after 15 minutes.'],
  action: 'Sign in', url,
  note: 'Don’t forward this email, because anyone with the link can sign in as you. If you didn’t ask for it, you can ignore it.',
});

// Names no jar: the server cannot read what they are called.
export const openMail = (url: string, unsubscribe: string) => layout({
  subject: 'Your 2027 jar is open',
  preview: 'Go and see who was right.',
  slips: ['2027', 'who was right?'],
  heading: 'Your jar is open',
  body: ['You can now read what everyone in your group predicted.', 'On a new phone or computer, sign in and enter your jar password. If you never chose one, use the link your group shared, because it has the key.'],
  action: 'Read the predictions', url,
  note: 'You’re getting this because you saved the jar to your account.', unsubscribe,
});
