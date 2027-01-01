import { SOURCES } from './steps.ts';

// Counts steps, never people: no cookie, no visitor id, and nothing about which jar it was.
const done = new Set<string>();
let stage = 'other', moving = false;
const OFF = 'jar-nocount';
const refused = () => (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true || navigator.doNotTrack === '1';
export function counting() { try { return !refused() && !localStorage.getItem(OFF); } catch { return !refused(); } }
export function setCounting(on: boolean) { try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch { /* storage is blocked */ } }

function source() {
  if (!document.referrer) return 'direct';
  const host = new URL(document.referrer).hostname;
  // Last year's address sends people here, and that is still this site.
  const site = (name: string) => name.replace(/^\d{4}\./, '');
  if (site(host) === site(location.hostname)) return 'direct';
  return SOURCES.find((s) => host.includes(s)) ?? 'other';
}
function send(kind: string, step: string) {
  if (!counting() || location.pathname === '/stats') return;
  const body = JSON.stringify({ kind, step, source: source() });
  // keepalive lets the last one finish while the page closes. A lost count is fine.
  void fetch('/api/seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
export function seen(step: string) {
  stage = step;
  if (done.has(step)) return;
  done.add(step);
  send('step', step);
}
export const failed = () => send('error', stage);
// Moves within the site are not exits.
export function go(url: string, replace = false) { moving = true; if (replace) location.replace(url); else location.assign(url); }

export function watchExits() {
  addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.('a');
    if (a && a.origin === location.origin && !e.ctrlKey && !e.metaKey && !e.shiftKey) moving = true;
  });
  addEventListener('pagehide', () => { if (!moving) send('exit', stage); });
  addEventListener('pageshow', () => { moving = false; });
}
