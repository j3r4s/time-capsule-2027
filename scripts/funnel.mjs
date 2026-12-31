// npm run funnel          last 30 days
// npm run funnel -- 7     last 7 days
import { execFileSync } from 'node:child_process';
import { FUNNELS } from '../src/steps.ts';

const days = Number(process.argv[2]) || 30;
const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--json', '--command',
  `SELECT kind, step, source, device, sum(n) AS n FROM stats WHERE day >= date('now', '-${Math.trunc(days)} days') GROUP BY 1, 2, 3, 4`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } });
const rows = JSON.parse(out.slice(out.indexOf('[')))[0].results;
const total = (kind, step) => rows.filter((r) => r.kind === kind && r.step === step).reduce((s, r) => s + r.n, 0);
const split = (key) => Object.entries(rows.filter((r) => r.kind === 'step').reduce((o, r) => ({ ...o, [r[key]]: (o[r[key]] ?? 0) + r.n }), {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');

console.log(`Last ${days} days. Page views, not people: a reload counts again.\n`);
for (const [name, steps] of Object.entries(FUNNELS)) {
  console.log(name);
  let before = 0;
  for (const step of steps) {
    const n = total('step', step), exits = total('exit', step), errors = total('error', step);
    console.log(`  ${step.padEnd(14)}${String(n).padStart(7)}${(before ? `${Math.round((n / before) * 100)}%` : '').padStart(7)}   left here ${exits}${errors ? `, errors ${errors}` : ''}`);
    before = n;
  }
  console.log();
}
const main = new Set(Object.values(FUNNELS).flat());
const rest = [...new Set(rows.map((r) => r.step))].filter((s) => !main.has(s));
if (rest.length) console.log('Other places\n' + rest.map((s) => `  ${s.padEnd(14)}${String(total('step', s)).padStart(7)}          left here ${total('exit', s)}`).join('\n') + '\n');
console.log(`Came from: ${split('source') || 'nothing yet'}\nDevice: ${split('device') || 'nothing yet'}`);
