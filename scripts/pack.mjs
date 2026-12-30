// Packs the Worker and the page into one file for a deploy through the Cloudflare API.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const [, , esbuild, out] = process.argv;
const worker = execFileSync(esbuild, ['src/index.js', '--bundle', '--format=esm', '--target=es2024', '--external:cloudflare:workers', '--loader:.json=json', '--charset=utf8'], { maxBuffer: 1e8 }).toString();
const files = Object.fromEntries(readdirSync('web').map((f) => [`/${f}`, readFileSync(`web/${f}`).toString('base64')]));
const body = JSON.stringify({ worker, files });
// Two parts, because one database row holds at most 2 MB.
writeFileSync(out, body);
console.log(body.length, createHash('sha256').update(body).digest('hex'));
