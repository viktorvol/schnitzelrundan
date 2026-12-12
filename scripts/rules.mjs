// Skriver build-rules/firestore.rules med arrangörens e-post insatt.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { loadEnv } from './env.mjs';
const emu = process.argv.includes('--emulator');
const env = loadEnv(emu ? '.env.emulator' : '.env');
const email = (env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();
if (!/^[^@\s'\\]+@[^@\s'\\]+$/.test(email)) {
  console.error('VITE_ADMIN_EMAIL saknas eller är ogiltig (lägg den i .env).');
  process.exit(1);
}
mkdirSync('build-rules', { recursive: true });
writeFileSync('build-rules/firestore.rules', readFileSync('firestore.rules', 'utf8').replaceAll('__ADMIN_EMAIL__', email));
console.log('build-rules/firestore.rules skriven för', email);
