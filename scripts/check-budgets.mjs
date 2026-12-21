// Fails the build when the published site or any file goes over budget (docs/PLAN.md §5).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = 'dist';
const MB = 1024 * 1024;
const fail = [];
let total = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else check(p, st.size);
  }
}

function check(path, size) {
  total += size;
  const rel = relative(DIST, path).split(sep).join('/');
  if (size > 40 * MB) fail.push(`${rel}: ${(size / MB).toFixed(1)} MB > 40 MB per-file limit`);
  if (/video-1080\.(mp4|webm)$/.test(rel) && size > 30 * MB) fail.push(`${rel} > 30 MB`);
  if (/video-720\.(mp4|webm)$/.test(rel) && size > 12 * MB) fail.push(`${rel} > 12 MB`);
  if (/poster\.webp$/.test(rel) && size > 150_000) fail.push(`${rel} > 150 KB`);
  if (/^assets\/.*\.js$/.test(rel)) js += gzipSync(readFileSync(path)).length;
  if (/^assets\/.*\.css$/.test(rel)) css += gzipSync(readFileSync(path)).length;
}

let js = 0;
let css = 0;
walk(DIST);
if (js > 40 * 1024) fail.push(`JS ${(js / 1024).toFixed(1)} KB gzip > 40 KB`);
if (css > 12 * 1024) fail.push(`CSS ${(css / 1024).toFixed(1)} KB gzip > 12 KB`);
if (total > 400 * MB) fail.push(`site ${(total / MB).toFixed(0)} MB > 400 MB`);

console.log(
  `budgets: site ${(total / MB).toFixed(1)} MB · JS ${(js / 1024).toFixed(1)} KB gz · CSS ${(css / 1024).toFixed(1)} KB gz`,
);
if (fail.length) {
  for (const f of fail) console.error(`  ✗ ${f}`);
  process.exit(1);
}
