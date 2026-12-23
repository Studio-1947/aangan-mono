#!/usr/bin/env node
/**
 * Compares the website (and PWA: the same code) with the mobile app and lists what drifted apart.
 *
 *   node scripts/parity-check.mjs [path to the app repo]      default: ../1-Darjeeling-Mobile-App
 *
 * 1. Server calls made on one side only: usually a feature the other side does not have yet.
 * 2. Exported constants with the same name and different values: a rule changed on one side only.
 *
 * Both are read from the source as it is on disk, so check out the branches you mean to compare.
 * Differences we have decided to keep are in docs/parity-known.json, each with its reason.
 * Exits 1 when there is a difference that is not listed there, 2 when it could not run.
 * What to do about the result: docs/PARITY.md.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appRoot = resolve(process.argv[2] || join(root, '..', '1-Darjeeling-Mobile-App'));
const web = join(root, 'frontend', 'src');
const appDirs = [join(appRoot, 'app'), join(appRoot, 'src')];
for (const d of [web, ...appDirs]) {
  if (!existsSync(d)) { console.error(`Not found: ${d}\nUsage: node scripts/parity-check.mjs <path to the app repo>`); process.exit(2); }
}
const known = JSON.parse(readFileSync(join(root, 'docs', 'parity-known.json'), 'utf8'));

function sources(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !/\.(test|spec|d)\.tsx?$/.test(f.name))
    .map((f) => join(f.parentPath ?? f.path, f.name))
    .filter((f) => !/__tests__|[\\/]data[\\/]sample/.test(f));
}

/** "/api/listings/${id}/reviews?page=1" -> "/listings/:x/reviews" */
function normalise(path) {
  return path
    .replace(/^\/api(?=\/)/, '')
    .replace(/([^/])\$\{.*$/, '$1') // a variable glued to a segment is a query string or a suffix
    .replace(/\$\{[^}]*\}/g, ':x')
    .replace(/\?.*$/, '')
    .replace(/\/+$/, '');
}

function scan(dirs, base) {
  const calls = new Map();
  const consts = new Map();
  const mentions = new Set(); // paths written outside an api.x() call: uploads, fetch(), a path kept in a variable
  for (const file of dirs.flatMap(sources)) {
    const text = readFileSync(file, 'utf8');
    const name = relative(base, file).replace(/\\/g, '/');
    const rest = text.replace(/\bapi\s*\.(get|post|put|patch|delete)\s*(?:<[^()]*>)?\(\s*(['"`])(\/[^'"`]*)\2/g, (_, verb, _q, path) => {
      // The server takes PUT and PATCH for the same edits, so they count as one.
      const key = `${verb === 'put' ? 'PATCH' : verb.toUpperCase()} ${normalise(path)}`;
      if (!calls.has(key)) calls.set(key, name);
      return '';
    });
    for (const m of rest.matchAll(/(['"`])(?:\$\{API_BASE\})?(\/[a-z][^'"`\s]*)\1/g)) mentions.add(normalise(m[2]));
    for (const m of text.matchAll(/^export const ([A-Z][A-Z0-9_]+)(?:\s*:[^=]+)?\s*=\s*(\[[^[\]{}()]*\]|'[^']*'|-?[\d_.]+)(?:\s+as const)?\s*;/gm)) {
      const value = m[2].replace(/\/\/.*$/gm, '').replace(/"/g, "'").replace(/\s+/g, ' ').replace(/,\s*\]/, ']').replace(/\[\s+/, '[').replace(/(\d)_(?=\d)/g, '$1').trim();
      consts.set(m[1], { value, name });
    }
  }
  return { calls, consts, mentions };
}

const w = scan([web], root);
const a = scan(appDirs, appRoot);
if (w.calls.size < 30 || a.calls.size < 30) {
  console.error(`Only ${w.calls.size} website and ${a.calls.size} app calls were found; the way calls are written must have changed. Fix the patterns in this script.`);
  process.exit(2);
}

let open = 0;
const used = new Set();
function section(title, rows) {
  const fresh = rows.filter((r) => { if (known[r.key]) { used.add(r.key); return false; } return true; });
  open += fresh.length;
  console.log(`\n${title}: ${fresh.length}`);
  for (const r of fresh) console.log(`  ${r.key}\n      ${r.where}`);
}
const only = (x, y) => [...x.calls].filter(([k]) => !y.calls.has(k) && !y.mentions.has(k.split(' ')[1])).sort(([p], [q]) => p.localeCompare(q)).map(([key, where]) => ({ key, where }));

console.log(`Website: ${w.calls.size} server calls. App: ${a.calls.size}.`);
section('Only the website calls', only(w, a));
section('Only the app calls', only(a, w));
section('Same name, different value', [...w.consts].filter(([k, v]) => a.consts.has(k) && a.consts.get(k).value !== v.value)
  .map(([k, v]) => ({ key: `const ${k}`, where: `website ${v.value} (${v.name})\n      app     ${a.consts.get(k).value} (${a.consts.get(k).name})` })));

const stale = Object.keys(known).filter((k) => !used.has(k));
if (stale.length) console.log(`\nIn docs/parity-known.json but no longer different, so remove:\n  ${stale.join('\n  ')}`);
console.log(open ? `\n${open} to look at. See docs/PARITY.md.` : '\nNothing new: the website and the app match.');
process.exit(open ? 1 : 0);
