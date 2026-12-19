/**
 * Service Worker von Kobold-Raid (Prompt 25) – ERZEUGT von tools/update-sw.mjs,
 * nicht von Hand ändern (Vorlage: tools/sw-template.js).
 *
 * Alle Spieldateien liegen in einem versionierten Cache, damit das Spiel
 * offline startet (Einzelspieler geht offline, Mehrspieler braucht Internet;
 * Firebase und andere fremde Adressen laufen immer übers Netz).
 * Neue Version: wird im Hintergrund geladen und wartet; das Spiel zeigt
 * «Update verfügbar – neu laden» und schickt dann {type: 'skipWaiting'}.
 */
const VERSION = '__VERSION__';
const CACHE = `kobold-raid-${VERSION}`;
const FILES = /* __FILES__ */ [];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('kobold-raid-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // Netz (Firebase usw.)
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Adresse ohne ?replay=… usw. (Teilen-Links öffnen offline das Spiel)
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch {
      return (await cache.match('./')) ?? Response.error();
    }
  })());
});
