const CACHE_NAME = "todolist-cache-v31";
const urlsToCache = [
  "./",
  "./index.html",
  "./manifest.json",
  "./sw.js",
  "./css/styles.css",
  "./js/vendor/supabase.js",
  "./js/app.js",
  "./js/task.js",
  "./js/taskbox.js",
  "./js/taskstorage.js",
  "./js/supabase.js",
  "./js/idb.js",
  "./images/Black_and_white_squares.png",
  "./icons/icon_32.png",
  "./icons/icon_512.png"
];

async function cleanResponse(response) {
  if (!response.redirected) return response.clone();
  const body = await response.blob();
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: { "Content-Type": response.headers.get("Content-Type") || "text/html" }
  });
}

self.addEventListener("install", event => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(
        urlsToCache.map(async url => {
          try {
            const res = await fetch(url, { cache: "reload" });
            if (!res.ok) throw new Error("HTTP " + res.status);
            await cache.put(url, res.clone());
          } catch (err) {
            console.error("FALLÓ:", url, err);
          }
        })
      );
    })()
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(names =>
        Promise.all(
          names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const getCached = async () =>
          (await caches.match("./index.html", { ignoreSearch: true, ignoreVary: true })) ||
          (await caches.match("./", { ignoreSearch: true, ignoreVary: true })
        );

        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3000);

          const response = await fetch(event.request, {
            signal: controller.signal,
            cache: "default"
          });
          clearTimeout(timer);

          if (response.status === 200) {
            const clean = await cleanResponse(response);
            const cache = await caches.open(CACHE_NAME);
            cache.put("./index.html", clean.clone());
            return clean;
          }
          return response.redirected ? await cleanResponse(response) : response;
        } catch (err) {
          const cached = await getCached();
          return cached
            ? await cleanResponse(cached)
            : new Response("<h1>Sin conexión</h1>", {
                headers: { "Content-Type": "text/html" }
              });
        }
      })()
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      return fetch(event.request)
        .then(async res => {
          if (res && res.status === 200) {
            const limpia = await cleanResponse(res.clone());
            const cache = await caches.open(CACHE_NAME);
            cache.put(event.request, limpia);
          }
          return res;
        })
        .catch(() => new Response("", { status: 503 }))
    })
  );
});