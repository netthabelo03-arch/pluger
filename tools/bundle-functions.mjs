// Bundles each Edge Function and the shared files it uses into one file
// (dist-functions/<name>.ts), for deploying from the Supabase dashboard
// editor, which takes a single file. `supabase functions deploy` doesn't need this.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'functions');
const OUT = resolve(ROOT, '..', '..', 'dist-functions');

export function bundle(entry) {
  const seen = new Set();
  const external = new Map(); // module -> Set of import lines
  const bodies = [];
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const lines = readFileSync(file, 'utf8').split('\n');
    const body = [];
    for (let i = 0; i < lines.length; i += 1) {
      let line = lines[i];
      if (/^import\b/.test(line)) {
        while (!/from\s+['"][^'"]+['"];?\s*$/.test(line) && i + 1 < lines.length) line += ` ${lines[++i].trim()}`;
        const from = /from\s+['"]([^'"]+)['"]/.exec(line)[1];
        if (from.startsWith('.')) visit(resolve(dirname(file), from));
        else external.set(line.trim(), true);
        continue;
      }
      body.push(line);
    }
    bodies.push(`// ---- ${file.slice(ROOT.length + 1)}\n${body.join('\n').trim()}\n`);
  }
  visit(entry);
  // Drop a type-only import when another line already imports that name from the same module.
  const lines = [...external.keys()];
  const kept = lines.filter((line) => {
    const m = /^import type \{([^}]*)\} from (['"][^'"]+['"])/.exec(line);
    if (!m) return true;
    const names = m[1].split(',').map((n) => n.trim());
    return !lines.some((other) => other !== line && other.includes(m[2]) && names.every((n) => new RegExp(`\\b${n}\\b`).test(other)));
  });
  external.clear();
  for (const line of kept) external.set(line, true);
  return `// Bundled by tools/bundle-functions.mjs from supabase/functions. Edit the sources, not this file.\n${[...external.keys()].join('\n')}\n\n${bodies.join('\n')}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(OUT, { recursive: true });
  for (const name of readdirSync(ROOT)) {
    const entry = join(ROOT, name, 'index.ts');
    if (name.startsWith('_') || !existsSync(entry)) continue;
    writeFileSync(join(OUT, `${name}.ts`), bundle(entry));
    console.log(name);
  }
}
