import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, renameSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tokensCss } from '../src/app/tokens.js';

const root = process.cwd();
const dist = join(root, 'dist');
if (existsSync(dist)) rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
mkdirSync(join(dist, 'public'), { recursive: true });
mkdirSync(join(dist, 'public', 'icons'), { recursive: true });

// bundle app to a temporary name, then publish under a content hash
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

// content-hash the app bundle and point index.html at it
const appTmp = join(dist, 'public', 'app.js');
const appJs = readFileSync(appTmp);
const appHash = createHash('sha256').update(appJs).digest('hex').slice(0, 10);
const appHashed = `app.${appHash}.js`;
renameSync(appTmp, join(dist, 'public', appHashed));

let indexHtml = readFileSync(join(root, 'public', 'index.html'), 'utf8');
indexHtml = indexHtml.split('./app.js').join('./' + appHashed);
indexHtml = indexHtml.split('__APP_HASH__').join(appHash);
// Inject the VEIN 2.0 design tokens (single source: src/app/tokens.js).
indexHtml = indexHtml.replace('/*__VEIN_TOKENS__*/', () => tokensCss());
writeFileSync(join(dist, 'public', 'index.html'), indexHtml);

// copy public assets
const manifest = readFileSync(join(root, 'public', 'manifest.webmanifest'));
writeFileSync(join(dist, 'public', 'manifest.webmanifest'), manifest);
cpSync(join(root, 'public', 'icons'), join(dist, 'public', 'icons'), { recursive: true });
cpSync(join(root, 'public', 'flags'), join(dist, 'public', 'flags'), { recursive: true });
if (existsSync(join(root, 'public', 'art'))) {
  cpSync(join(root, 'public', 'art'), join(dist, 'public', 'art'), { recursive: true });
}
for (const file of ['privacy.html', 'how-to-play.html', 'robots.txt', 'sitemap.xml']) {
  if (existsSync(join(root, 'public', file))) {
    cpSync(join(root, 'public', file), join(dist, 'public', file));
  }
}
if (existsSync(join(root, 'public', 'vein-source.zip'))) {
  cpSync(join(root, 'public', 'vein-source.zip'), join(dist, 'public', 'vein-source.zip'));
}

// generate sw.js with cache name and precache list
const swTemplate = readFileSync(join(root, 'public', 'sw.js'), 'utf8');
const hash = createHash('sha256')
  .update(appJs)
  .update(indexHtml)
  .update(manifest)
  .digest('hex')
  .slice(0, 8);
const cacheName = `vein-v3-${hash}`;
const precacheFiles = [
  '/',
  '/index.html',
  '/' + appHashed,
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/art/soil.jpg',
  '/art/rock.jpg',
];
if (existsSync(join(root, 'public', 'privacy.html'))) precacheFiles.push('/privacy.html');
if (existsSync(join(root, 'public', 'how-to-play.html'))) precacheFiles.push('/how-to-play.html');
const precache = JSON.stringify(precacheFiles);
if (!swTemplate.includes("'__CACHE__'") || !swTemplate.includes('__PRECACHE__')) {
  throw new Error('public/sw.js is missing cache placeholders');
}
const sw = swTemplate.replace("'__CACHE__'", JSON.stringify(cacheName)).replace('__PRECACHE__', precache);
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
const appSize = statSync(join(dist, 'public', appHashed)).size;
console.log('app bundle:', appHashed, appSize, 'bytes');
console.log('build done, cache:', cacheName);
