// Minimal service worker for the recitation test page, so Android can install it
// on the home screen. It caches nothing on purpose: the model files live in the
// transformers cache, and a cached build would hide the newest deployment.

self.addEventListener("install", () => {
  void self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Drop anything an earlier version of this worker left behind.
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("quranlab-test-")).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

// No respondWith anywhere: every request goes straight to the network, so the
// next open after a deployment gets the new build.
self.addEventListener("fetch", () => {});
