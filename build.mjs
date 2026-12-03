// Rebuilds dist/. Only needed after editing source: `npm install` then `npm run build`.
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { delimiter } from 'node:path';

const { build } = createRequire(import.meta.url)('esbuild');
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/public', { recursive: true });

const common = { bundle: true, format: 'esm', logLevel: 'warning', nodePaths: (process.env.NODE_PATH ?? '').split(delimiter).filter(Boolean) };
await Promise.all([
  build({ ...common, entryPoints: ['src/main.tsx'], outfile: 'dist/public/app.js', jsx: 'automatic', minify: true,
    define: { 'process.env.NODE_ENV': '"production"' } }),
  build({ ...common, entryPoints: ['server.ts'], outfile: 'dist/server.mjs', platform: 'node', target: 'node18' }),
  build({ ...common, entryPoints: { engine: 'src/ml/engine.ts', evaluate: 'src/ml/evaluate.ts' }, outdir: 'dist/lib', outExtension: { '.js': '.mjs' } }),
]);
cpSync('index.html', 'dist/public/index.html');
cpSync('src/styles.css', 'dist/public/styles.css');
console.log('Built dist/');
