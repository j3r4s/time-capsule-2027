// Writes the licence texts of everything the site ships, which those licences require.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dirs = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { encoding: 'utf8' }).trim().split('\n').slice(1);
const parts = [...new Set(dirs)].map((dir) => {
  const p = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const files = readdirSync(dir).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f));
  const text = files.map((f) => readFileSync(`${dir}/${f}`, 'utf8').trim()).join('\n\n');
  const author = typeof p.author === 'string' ? p.author : p.author?.name;
  return `${p.name} ${p.version}\nLicence: ${typeof p.license === 'string' ? p.license : JSON.stringify(p.license)}\n${text || `Author: ${author ?? 'see the package page'}\nhttps://www.npmjs.com/package/${p.name}`}`;
}).sort();
writeFileSync('dist/licenses.txt', `The 2027 jar uses the software and fonts below. Thank you to the people who made them.\n\n${parts.join(`\n\n${'-'.repeat(60)}\n\n`)}\n`);
console.log(`licenses.txt: ${parts.length} packages`);
