import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'assets', 'vendor', 'supabase-js.esm.js');

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: ['@supabase/supabase-js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  legalComments: 'none',
  mainFields: ['browser', 'module', 'main'],
  define: {
    'process.env.NODE_ENV': '"production"'
  },
  outfile: outFile
});

const stat = fs.statSync(outFile);
console.log(`Built ${path.relative(rootDir, outFile)} (${(stat.size / 1024).toFixed(1)} KB)`);
