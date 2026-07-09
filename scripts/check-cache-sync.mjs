// CI guard (§E7): sw.js CACHE_NAME must equal js/version.js CACHE_LABEL —
// the Backup screen shows CACHE_LABEL, and a drift means it lies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const version = fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8');

const cacheName = sw.match(/const CACHE_NAME = '([^']+)'/)?.[1];
const cacheLabel = version.match(/export const CACHE_LABEL = '([^']+)'/)?.[1];

if (!cacheName || !cacheLabel) {
  console.error(`could not extract CACHE_NAME (${cacheName}) or CACHE_LABEL (${cacheLabel})`);
  process.exit(1);
}
if (cacheName !== cacheLabel) {
  console.error(`CACHE_NAME (${cacheName}) !== CACHE_LABEL (${cacheLabel})`);
  process.exit(1);
}
console.log(`cache name in sync: ${cacheName}`);
