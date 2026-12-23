import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');

async function walk(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await walk(path.join(directory, entry.name), relative)));
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
  return files;
}

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const files = (await walk(dist))
  .map((file) => file.split(path.sep).join('/'))
  .filter((file) => {
    if (file === 'sw.js' || file === '_headers' || file.startsWith('.')) return false;
    if (file.endsWith('.map')) return false;
    if (file.startsWith('assets/content/')) return false;
    return true;
  })
  .sort();

const precache = files.map((file) => `/${file}`);

const swTemplate = `const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL_CACHE = 'vinte-shell-' + VERSION;
const CONTENT_CACHE = 'vinte-content-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('vinte-shell-') && key !== SHELL_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    const cache = await caches.open(CONTENT_CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request, navigation) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      if (navigation) {
        const cache = await caches.open(SHELL_CACHE);
        await cache.put('/index.html', response.clone());
      } else {
        const cache = await caches.open(CONTENT_CACHE);
        await cache.put(request, response.clone());
      }
    }
    return response;
  } catch (error) {
    if (navigation) {
      const cached = (await caches.match('/index.html')) || (await caches.match(request));
      if (cached) return cached;
    } else {
      const cached = await caches.match(request);
      if (cached) return cached;
    }
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request, false));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, true));
    return;
  }

  event.respondWith(cacheFirst(request));
});
`;

const sourceHash = createHash('sha256')
  .update(swTemplate)
  .update(JSON.stringify(precache))
  .update(JSON.stringify(packageJson.version))
  .digest('hex')
  .slice(0, 12);

const serviceWorker = swTemplate
  .replace('__VERSION__', sourceHash)
  .replace('__PRECACHE__', JSON.stringify(precache));

await writeFile(path.join(dist, 'sw.js'), serviceWorker, 'utf8');
console.log(`Built dist/sw.js (${sourceHash}) with ${precache.length} precached shell files.`);
