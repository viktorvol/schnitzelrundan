// Läser .env-filer (utan beroenden). Riktiga miljövariabler vinner.
import { readFileSync, existsSync } from 'node:fs';
export function loadEnv(...files) {
  const out = {};
  for (const f of files) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return { ...out, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('VITE_') || k.startsWith('FIRE') || k.startsWith('GOOGLE'))) };
}
