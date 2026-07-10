/**
 * Service worker KILL-SWITCH.
 *
 * A PWA service worker was shipped in commit be97e13 (Mar 2026) and later
 * removed from the repo — but removing the file never unregisters the worker
 * from browsers that already installed it, and the SPA fallback serving
 * index.html for /sw.js prevented the browser from ever updating it away.
 * The zombie worker intercepted API calls and returned offline responses
 * (e.g. "You are offline. Your request will be synced when you reconnect.").
 *
 * This replacement installs immediately, unregisters itself, and reloads any
 * open tabs so they detach from service-worker control. After all users have
 * loaded the site once (worker update checks run at most every 24h), this
 * file can be deleted again ONLY if the server then returns a real 404 for
 * /sw.js (a 404/410 on the script URL unregisters; an HTML fallback does not).
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Drop every cache the old worker created.
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      await self.registration.unregister();
      // Reload controlled tabs so they leave SW control immediately.
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((client) => client.navigate(client.url));
    })(),
  );
});
