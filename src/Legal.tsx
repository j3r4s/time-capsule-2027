import { useEffect, useState, type ReactNode } from 'react';
import { YEAR } from './api.ts';
import { counting, seen, setCounting } from './track.ts';

// Full name and address of the person who runs the site, from .env.local. EU law requires them in the privacy policy.
const OPERATOR: string = import.meta.env.VITE_OPERATOR ?? '';
const CONTACT: string = import.meta.env.VITE_CONTACT ?? 'you@example.com', UPDATED = 'December 31, 2026', PRIVACY_UPDATED = 'January 2, 2027';
const who = OPERATOR ? `${OPERATOR}, a private person in Slovakia` : 'a private person in Slovakia';
const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

function Page({ step, title, updated = UPDATED, children }: { step: string; title: string; updated?: string; children: ReactNode }) {
  useEffect(() => seen(step), [step]);
  return <article className="sheet prose"><h1>{title}</h1>{children}<p className="small">Last changed {updated}.</p></article>;
}

export function Privacy() {
  const [on, setOn] = useState(counting);
  return (
    <Page step="privacy" title="Privacy" updated={PRIVACY_UPDATED}>
      <p>The {YEAR} jar is run by {who}, who is responsible for your data. Write to <Mail /> about anything on this page.</p>
      <h2>What we can’t read</h2>
      <p>Your browser encrypts group names, questions, first names and answers before sending them. The key is the part of your jar’s link after the # sign, and browsers don’t send that part to us. If everyone in a group loses the link, we can’t open the jar for them.</p>
      <p>If you choose a password, your account also keeps the keys to your jars. Your browser encrypts them first, in a way that only your password or one of your passkeys can undo. We never get the password. When you sign in with it, your browser sends us a proof made from it, which can’t open your jars. We can’t read the keys or tell you a password you forgot.</p>
      <h2>Who can read your answers, and when</h2>
      <p>Once the jar opens, the people its maker let in can read them. Before that nobody can, even with the link and a copy of our database. The answers are locked with drand, a public service run by about 20 organisations, which publishes the value that unlocks them on opening day.</p>
      <p>If drand ever shut down, your browser still has the key to your own answers, and so do your personal link and your account if you chose a password. When you visit the jar a day or more after it should have opened, your browser shares your answers with the group again without that lock.</p>
      <h2>What we store, and why</h2>
      <ul className="points">
        <li>Your jar and predictions, encrypted, with the dates it was made and opens, who was let in and how its notes are shown. We need this to run the jar you asked for (GDPR Article 6(1)(b)).</li>
        <li>Your email address, your jars, your email setting and when we last emailed you about them, if you make an account. We need this to sign you in and tell you when someone asks to join a jar you made or a jar opens (Article 6(1)(b)). If you sign up with a password, we only send those emails once you confirm your address.</li>
        <li>If you choose a password: the keys to your jars, encrypted, a scrambled proof of the password, and how many wrong passwords were tried lately and when. If you add a passkey: its public half, when you added it and how often it was used, if your device counts that. We need this to sign you in and open your jars on your other devices (Article 6(1)(b)). It’s deleted with your account.</li>
        <li>Your internet address, for about a minute, when you change something. It stops one person from flooding the site. Error reports may be kept for up to 7 days and don’t name your jar. We have a legitimate interest in keeping the site safe and working (Article 6(1)(f)).</li>
        <li>Daily totals of how often people reach each step, where they leave, whether they use a phone or computer and what kind of site they came from. We also keep one running total of sets of predictions per country, with no date or link to a jar or account. We get the country from your internet address, which we don’t keep for this. Comparing database backups could still show which country a recent set came from. Once a day we list the countries with at least 10 counted sets, and the start page shows them once there are three. We have a legitimate interest in seeing how people use the site and in showing where predictions come from (Article 6(1)(f)).</li>
      </ul>
      <p>You don’t have to give us any of this, but a jar can’t work without the first item and an account can’t work without the second. We don’t sell data, show ads, build profiles or make automatic decisions about you.</p>
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => { setCounting(e.target.checked); setOn(counting()); }} />Include me in daily totals and country counts</label>
      <p className="hint">If your browser sends a “do not track” or Global Privacy Control signal, we never count you.</p>
      <h2>How long we keep it</h2>
      <p>Jars are deleted one year after they open, and requests to join that nobody accepted go 30 days after opening. An account with no jars is deleted a year after it was made, once you’re signed out, or after 30 days if its address was never confirmed. Sign-in links are deleted after a day and daily totals after two years. Country totals have no time limit. Deleted data can stay in database backups for up to 30 days.</p>
      <h2>Who else handles it</h2>
      <p>Cloudflare hosts the site and sees your internet address when you visit. The database is stored in the European Union. Resend sends our emails, so it sees your address and the email we send you. Both are American companies that work for us under data processing contracts. They are certified under the EU-US Data Privacy Framework, and their contracts also include the EU’s standard clauses. Our server talks to drand for you, so drand doesn’t see you.</p>
      <h2>Cookies and storage</h2>
      <p>If you sign in, one cookie keeps you signed in for 30 days. Your browser also stores the keys to your jars, and your choice about counting if you turn it off. The site needs these to do what you ask, so there is no cookie banner. Use a private window on a shared computer. Before you close it, save your personal link or check that the jar is saved to your account.</p>
      <h2>Your rights</h2>
      <p>You can ask for a copy of your data, have it corrected, deleted or moved elsewhere, ask us to limit how we use it, or object to anything we do because of a legitimate interest. You can delete predictions, a jar or your account yourself. For the rest, write to us and we’ll answer within a month. We can’t decrypt a jar, so we can only send you its contents in encrypted form.</p>
      <p>You can also complain to the data protection authority where you live. In Slovakia that is the <a href="https://dataprotection.gov.sk" rel="noreferrer">Úrad na ochranu osobných údajov</a>.</p>
      <h2>Age</h2>
      <p>You have to be at least 16 to use this site. If someone younger has, write to us and we’ll delete their data.</p>
      <h2>What can still go wrong</h2>
      <p>Someone in your group could share what they read, and someone with access to your phone could open your jars. If our database or your email account were broken into, someone could try to guess your password, so pick a long one you don’t use anywhere else. Your browser also runs the code this site sends, so you’re trusting us to send honest code. If your data ever leaks and that puts you at risk, we’ll tell you by email or on this site.</p>
    </Page>
  );
}

export const Terms = () => (
  <Page step="terms" title="Terms">
    <p>The {YEAR} jar is a free hobby project run by {who}. By making a jar, joining one or creating an account, you agree to these terms. You can reach us in English or Slovak at <Mail />.</p>
    <h2>Who can use it</h2>
    <p>You have to be at least 16.</p>
    <h2>What you write</h2>
    <p>What you write stays yours. You allow us to store it and show it to your group, because the site can’t work without that. You’re responsible for it.</p>
    <p>Please keep predictions kind. Don’t use the site to:</p>
    <ul className="points">
      <li>threaten, bully or harass anyone, or spread lies that damage someone</li>
      <li>share sexual content, or anything sexual about people under 18</li>
      <li>write about someone’s health, sex life, religion or politics, or share their address or other private details, unless they’re fine with it</li>
      <li>break the law, or break or overload the site</li>
    </ul>
    <h2>If something breaks these rules</h2>
    <p>We can’t read jars, so nothing is checked in advance and no software decides for us. If someone <a href="/report">reports a jar</a>, a person looks at it. We may delete a jar or an account that breaks the law or these terms. If we know your email address, we tell you what we did and why. If you think we got it wrong, reply and we’ll look again. You can also go to court.</p>
    <h2>What we can’t promise</h2>
    <p>This is a free project, so it can have mistakes, be offline or shut down. If we plan to shut it down, we’ll say so on this site as early as we can. Keep your link safe, because we can’t replace it. Predictions are guesses for fun, so don’t bet money on them or make real decisions based on them.</p>
    <p>As far as the law allows, we aren’t liable for losses from using the site, such as a lost link or a jar that can’t be opened. We remain liable where the law says we must, including for harm we cause on purpose or through gross negligence. Your rights as a consumer stay as they are.</p>
    <h2>Leaving and changes</h2>
    <p>You can stop at any time and delete your jars and account. If we change these terms in a way that matters, we’ll put a notice on this site before the change applies. Slovak law applies, and you also keep the protection of the law where you live.</p>
    <h2>Software we use</h2>
    <p>The site is built with open source software and fonts. <a href="/licenses.txt">Read their licences</a>.</p>
  </Page>
);

const REPORT = `Link to the jar (or the part after /c/):

What is in it, and why do you think it is illegal or breaks the terms?

Your name (you can leave this out if you are reporting sexual abuse of a child):

I believe that what I wrote here is true and complete.`;

export const Report = () => (
  <Page step="report" title="Report a jar">
    <p>If a jar has something illegal in it, or something that breaks the <a href="/terms">terms</a>, tell us by email. The button opens a message with everything we need to know.</p>
    <a className="button" href={`mailto:${CONTACT}?subject=${encodeURIComponent('Report a jar')}&body=${encodeURIComponent(REPORT)}`}>Write a report</a>
    <h2>What happens next</h2>
    <p>We’ll confirm that we got your report, look at it ourselves, and tell you what we decided. If you disagree, reply to that email. You can also go to court.</p>
    <p>We can only read a jar if you send the whole link, including the part after the # sign. Send that only if you want us to look inside.</p>
    <h2>If someone is in danger</h2>
    <p>Call the police or 112 first. We have to report threats to someone’s life or safety to the authorities.</p>
    <h2>Authorities</h2>
    <p>Authorities, the European Commission and users can all contact us at <Mail /> in English or Slovak.</p>
  </Page>
);
