#!/usr/bin/env node
/**
 * Fails if a client bundle contains a Supabase secret key or a service_role JWT.
 * Usage: node scripts/check-client-secrets.mjs <dir> [<dir> ...]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('usage: check-client-secrets.mjs <dir>...');
  process.exit(2);
}
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;
const SECRET_KEY = /sb_secret_[A-Za-z0-9_-]{20,}/g;
// Hermes packs string literals back to back, so our own "sb_secret_" guard string can sit
// next to an identifier (e.g. "sb_secret__fbBatchedBridgeConfig"). A real key body is random
// base64url: it does not start with "_" and contains digits.
const looksRandom = (body) => !body.startsWith('_') && /[0-9]/.test(body.slice(0, 32));
const TEXT = /\.(js|mjs|cjs|html|json|map|hbc|txt|css)$/;

let scanned = 0;
const findings = [];
function walk(p) {
  const s = statSync(p);
  if (s.isDirectory()) return readdirSync(p).forEach((f) => walk(join(p, f)));
  if (!TEXT.test(p)) return;
  scanned++;
  const body = readFileSync(p, 'latin1');
  for (const m of body.matchAll(SECRET_KEY)) if (looksRandom(m[0].slice(10))) findings.push(`${p}: Supabase secret key ${m[0].slice(0, 14)}…`);
  for (const m of body.matchAll(JWT)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
      if (payload.role === 'service_role') findings.push(`${p}: service_role JWT`);
    } catch {
      /* not a JWT */
    }
  }
}
dirs.forEach(walk);
if (findings.length) {
  console.error(`FAIL: ${findings.length} secret(s) in client bundles:\n${findings.join('\n')}`);
  process.exit(1);
}
console.log(`OK: no Supabase secret or service_role keys in ${scanned} client files.`);
