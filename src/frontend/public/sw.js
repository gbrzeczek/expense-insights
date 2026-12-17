// The app's service worker: Angular's ngsw-worker.js plus one thing ngsw can't do, the Android
// share target (manifest `share_target`). A CSV shared to "Wydatki" arrives here as a POST; it is
// parked in Cache Storage and the app opens on /import, which uploads it through the normal path
// (with the XSRF header and progress). Nothing else belongs in this file.
//
// ngsw answers every fetch itself (Driver.onFetch calls respondWith), so this listener is
// registered first and stops the event from reaching it.
const SHARE_CACHE = 'expense-insights-share';
const SHARE_PATH = '/shared/statement';

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'POST' ||
    url.origin !== self.location.origin ||
    url.pathname !== '/share-target'
  ) {
    return;
  }
  event.stopImmediatePropagation();
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const file = form.getAll('statement').find((f) => f instanceof File && f.size > 0);
        if (file) {
          const cache = await caches.open(SHARE_CACHE);
          await cache.put(
            SHARE_PATH,
            new Response(file, {
              headers: {
                'content-type': file.type || 'text/csv',
                'x-file-name': encodeURIComponent(file.name || 'wyciag.csv'),
              },
            }),
          );
        }
      } catch {
        // Nothing usable was shared: just open the import page.
      }
      return Response.redirect('/import?shared=1', 303);
    })(),
  );
});

importScripts('./ngsw-worker.js');
