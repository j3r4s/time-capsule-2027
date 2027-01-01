import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { DEVICES, FUNNELS, LABELS, SOURCES, WHOLE_SITE } from './steps.ts';

type Row = { day: string; kind: string; step: string; source: string; device: string; n: number };
type Data = { rows: Row[]; totals: { jars: number; opened: number; people: number; waiting: number; accounts: number; mine: number }; opening: { open_at: number; jars: number }[] };
const RANGES = [7, 30, 90, 365];
const short = (d: string | number) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const num = (n: number) => n.toLocaleString('en-US');

export default function Stats() {
  const [days, setDays] = useState(30);
  const [source, setSource] = useState('');
  const [device, setDevice] = useState('');
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api<Data>('GET', `/owner/stats?days=${days}`).then((d) => { if (live) { setData(d); setError(''); } }, (e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [days]);
  if (error) return <section className="sheet"><h1>Nothing here</h1><p>{error}</p><a className="button" href="/account">Sign in</a></section>;
  if (!data) return <p className="loading" role="status">Adding it all up</p>;

  const rows = data.rows.filter((r) => (!source || r.source === source) && (!device || r.device === device));
  const total = (kind: string, step?: string, list = rows) => list.reduce((s, r) => s + (r.kind === kind && (!step || r.step === step) ? r.n : 0), 0);
  // The two pages people land on. Everything else is reached from them.
  const visits = (r: Row) => r.kind === 'step' && (r.step === 'home' || r.step === 'join_shown');
  const byDay = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) byDay.set(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10), 0);
  for (const r of rows) if (visits(r) && byDay.has(r.day)) byDay.set(r.day, byDay.get(r.day)! + r.n);
  const daily = [...byDay], top = Math.max(1, ...daily.map(([, n]) => n)), all = daily.reduce((s, [, n]) => s + n, 0);
  const main = new Set<string>(Object.values(FUNNELS).flat());
  const group = (key: 'source' | 'device', names: string[]) => names.map((name) => ({ name, n: rows.reduce((s, r) => s + (visits(r) && r[key] === name ? r.n : 0), 0) })).sort((a, b) => b.n - a.n);
  const exits = Object.keys(LABELS).map((step) => ({ name: LABELS[step], n: total('exit', step) })).filter((r) => r.n).sort((a, b) => b.n - a.n);
  const rest = Object.keys(LABELS).filter((s) => !main.has(s)).map((step) => ({ name: LABELS[step], n: total('step', step) })).filter((r) => r.n).sort((a, b) => b.n - a.n);

  return (
    <section className="sheet stats">
      <h1>Statistics</h1>
      <p>Only you can see this page. It counts everyone on the whole site, in every jar, and you made {num(data.totals.mine)} of the {num(data.totals.jars)} jars so far. It counts page views, so someone who reloads is counted again.</p>
      <dl className="totals">
        {([['Jars', data.totals.jars], ['Opened', data.totals.opened], ['People let in', data.totals.people], ['Waiting to be let in', data.totals.waiting], ['Accounts', data.totals.accounts]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{num(v)}</dd></div>)}
      </dl>

      <div className="filters">
        <div role="group" aria-label="Time range">{RANGES.map((d) => <button type="button" key={d} aria-pressed={d === days} onClick={() => setDays(d)}>{d === 365 ? '1 year' : `${d} days`}</button>)}</div>
        <select aria-label="Where from" value={source} onChange={(e) => setSource(e.target.value)}><option value="">From anywhere</option>{SOURCES.map((s) => <option key={s} value={s}>{LABELS_FROM[s]}</option>)}</select>
        <select aria-label="Device" value={device} onChange={(e) => setDevice(e.target.value)}><option value="">Any device</option>{DEVICES.map((d) => <option key={d} value={d}>{d === 'phone' ? 'Phone' : 'Computer'}</option>)}</select>
      </div>

      <h2>Visits per day</h2>
      <p className="hint">{num(all)} in total, counting the start page and join pages. The busiest day had {num(all ? top : 0)}.</p>
      <div className="days" role="img" aria-label={`Visits per day for the last ${days} days. The same numbers are in the table below.`}>
        {daily.map(([d, n]) => <div className="day" key={d} data-tip={`${short(d)}: ${num(n)}`}><i style={{ height: `${(n / top) * 100}%` }} /></div>)}
      </div>
      <div className="axis"><span>{short(daily[0][0])}</span><span>{short(daily.at(-1)![0])}</span></div>
      <details><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>Visits</th></tr></thead><tbody>{daily.filter(([, n]) => n).reverse().map(([d, n]) => <tr key={d}><td>{short(d)}</td><td>{num(n)}</td></tr>)}</tbody></table></details>

      <Funnel title="The whole site" steps={WHOLE_SITE} total={total} />
      {Object.entries(FUNNELS).map(([title, steps]) => <Funnel key={title} title={title} steps={steps.map((s) => [LABELS[s], [s], []])} total={total} />)}

      <div className="pairs">
        <Bars title="Where visitors come from" rows={group('source', SOURCES).map((r) => ({ ...r, name: LABELS_FROM[r.name] }))} />
        <Bars title="Phone or computer" rows={group('device', DEVICES).map((r) => ({ ...r, name: r.name === 'phone' ? 'Phone' : 'Computer' }))} />
        <Bars title="Where people leave" rows={exits} />
        <Bars title="Other places reached" rows={rest} />
        <Bars title="Jars by opening day" rows={data.opening.map((o) => ({ name: new Date(o.open_at).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }), n: o.jars }))} />
      </div>
      <Remove />
    </section>
  );
}

const LABELS_FROM: Record<string, string> = { direct: 'Direct or unknown', tiktok: 'TikTok', instagram: 'Instagram', reddit: 'Reddit', google: 'Google', other: 'Other sites' };

function Funnel({ title, steps, total }: { title: string; steps: [string, string[], string[]][]; total: (kind: string, step: string) => number }) {
  const sum = (kind: string, names: string[]) => names.reduce((n, s) => n + total(kind, s), 0);
  const reached = steps.map(([, names]) => sum('step', names)), most = Math.max(1, ...reached);
  return (
    <div className="scroll">
      <h2>{title}</h2>
      <table className="funnel">
        <thead><tr><th>Step</th><th><span className="sr">Share</span></th><th>Reached</th><th>Of last step</th><th>Left here</th><th>Errors</th></tr></thead>
        <tbody>{steps.map(([label, names, places], i) => (
          <tr key={label}><th scope="row">{label}</th><td><i style={{ width: `${(reached[i] / most) * 100}%` }} /></td><td>{num(reached[i])}</td><td>{i && reached[i - 1] ? `${Math.round((reached[i] / reached[i - 1]) * 100)}%` : ''}</td><td>{num(sum('exit', [...names, ...places]))}</td><td>{num(sum('error', [...names, ...places]))}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Bars({ title, rows }: { title: string; rows: { name: string; n: number }[] }) {
  const most = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div><h2>{title}</h2>
      {rows.some((r) => r.n) ? <ul className="bars">{rows.map((r) => <li key={r.name}><span>{r.name}</span><b>{num(r.n)}</b><i style={{ width: `${(r.n / most) * 100}%` }} /></li>)}</ul> : <p className="hint">Nothing yet.</p>}
    </div>
  );
}

// For acting on reports. The key after the # is dropped before anything is sent.
function Remove() {
  const [link, setLink] = useState('');
  const [state, setState] = useState<'' | 'sure' | 'busy'>('');
  const [note, setNote] = useState('');
  const id = link.split('#')[0].match(/([\w-]{16})\/?\s*$/)?.[1];
  const remove = async () => {
    setState('busy');
    try { await api('DELETE', `/owner/jars/${id}`); setNote('The jar is deleted. If you know the maker’s email address, tell them what you did and why.'); setLink(''); } catch (e) { setNote((e as Error).message); }
    setState('');
  };
  return (
    <div className="takedown">
      <h2>Delete a reported jar</h2>
      <label htmlFor="takedown">Link to the jar</label>
      <input id="takedown" value={link} onChange={(e) => { setLink(e.target.value); setState(''); setNote(''); }} autoComplete="off" />
      {state === '' ? <button type="button" className="button second" disabled={!id} onClick={() => setState('sure')}>Delete this jar</button>
        : <p className="confirm">Delete jar {id} and everyone’s predictions? This can’t be undone. <button type="button" className="quiet" disabled={state === 'busy'} onClick={remove}>Yes, delete it</button> <button type="button" className="quiet" onClick={() => setState('')}>Keep it</button></p>}
      <p className="hint" role="status">{note}</p>
    </div>
  );
}
