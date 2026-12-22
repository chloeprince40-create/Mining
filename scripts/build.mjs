import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist');
if (existsSync(dist)) rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
mkdirSync(join(dist, 'public'), { recursive: true });
mkdirSync(join(dist, 'public', 'icons'), { recursive: true });

// bundle app
await build({
  entryPoints: [join(root, 'src', 'app', 'main.js')],
  bundle: true,
  format: 'esm',
  minify: true,
  outfile: join(dist, 'public', 'app.js'),
  target: 'es2020',
  sourcemap: false,
  legalComments: 'none',
});

// bundle worker
await build({
  entryPoints: [join(root, 'src', 'worker.js')],
  bundle: true,
  format: 'esm',
  minify: true,
  outfile: join(dist, 'worker.js'),
  target: 'es2020',
  sourcemap: false,
  legalComments: 'none',
  external: [],
});

// copy public (except sw.js template handled separately)
for (const f of ['index.html', 'manifest.webmanifest']) {
  cpSync(join(root, 'public', f), join(dist, 'public', f));
}
cpSync(join(root, 'public', 'icons'), join(dist, 'public', 'icons'), { recursive: true });
cpSync(join(root, 'public', 'flags'), join(dist, 'public', 'flags'), { recursive: true });
// publish source zip if present
if (existsSync(join(root, 'public', 'vein-source.zip'))) {
  cpSync(join(root, 'public', 'vein-source.zip'), join(dist, 'public', 'vein-source.zip'));
}

// generate sw.js with cache name
const appJs = readFileSync(join(dist, 'public', 'app.js'));
const indexHtml = readFileSync(join(dist, 'public', 'index.html'));
const manifest = readFileSync(join(dist, 'public', 'manifest.webmanifest'));
const swTemplate = readFileSync(join(root, 'public', 'sw.js'), 'utf8');
const hash = createHash('sha256')
  .update(appJs)
  .update(indexHtml)
  .update(manifest)
  .digest('hex')
  .slice(0, 8);
const cacheName = `vein-v1-${hash}`;
const precache = JSON.stringify(['/', '/index.html', '/app.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']);
const sw = swTemplate.replace('__CACHE__', cacheName).replace('__PRECACHE__', precache);
writeFileSync(join(dist, 'public', 'sw.js'), sw);

// site manifest for Sites
const siteManifest = {
  entrypoint: 'worker.js',
  compatibilityDate: '2026-12-20',
  modules: [{ name: 'worker.js', type: 'esm', path: 'worker.js' }],
  assetsDirectory: 'public',
  spa: false,
};
writeFileSync(join(dist, 'manifest.json'), JSON.stringify(siteManifest, null, 2));

// size report
const { statSync } = await import('node:fs');
const appSize = statSync(join(dist, 'public', 'app.js')).size;
console.log('app.js bytes:', appSize);
console.log('build done, cache:', cacheName);
