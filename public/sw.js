// Minimal passthrough Service Worker so Android Chrome recognizes Horadric Archive as a standalone PWA
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Always let the browser handle network requests live (no stale save/API cache)
});
