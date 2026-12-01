/* =====================================================================
   Service Worker - "Consejo Escolar" (IES Virgen de Villadiego)
   Ruta: /ce/sw.js   |   Ámbito (scope): /ce/

   IMPORTANTE (coexistencia con el SW del portal iesvilladiego.github.io):
   - Este SW solo se registra con scope '/ce/' (registro relativo './'
     desde /ce/index.html). Los ámbitos más específicos tienen prioridad,
     por lo que las páginas bajo /ce/ las controla ESTE SW y no el del
     portal (scope '/').
   - En el evento 'fetch' solo se atienden peticiones cuya URL esté
     DENTRO de this.registration.scope ('/ce/'). Todo lo demás se
     devuelve sin interceptar (undefined), de modo que el SW del portal,
     el navegador o la red los gestionan con normalidad.
   - No usa skipWaiting()/clients.claim() globales agresivos: la
     activación se limita a los clientes de este mismo ámbito, y la
     limpieza de cachés antiguas solo afecta a las de esta app (prefijo
     'ce-cache-').
   ===================================================================== */

const CACHE_NAME = 'ce-cache-v1.0.1';

/* Recursos propios de la app (rutas RELATIVAS al scope /ce/). */
const APP_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './img/icon-192.png',
    './img/icon-512.png',
    './img/icon-maskable-192.png',
    './img/icon-maskable-512.png',
    './img/apple-touch-icon.png',
    './img/favicon-64.png'
];

/* Instalación: precachear el "app shell" local. Si un recurso falla,
   no se rompe la instalación de los demás (allSettled suave vía catch). */
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) =>
                Promise.allSettled(APP_ASSETS.map((url) => cache.add(url)))
            )
            .then(() => self.skipWaiting()) /* solo toma clientes de /ce/ al activar */
    );
});

/* Activación: borrar cachés antiguas SOLO de esta app (prefijo 'ce-cache-')
   y tomar el control únicamente de los clientes dentro del ámbito. */
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((k) => k.startsWith('ce-cache-') && k !== CACHE_NAME)
                        .map((k) => caches.delete(k))
                )
            )
            .then(() => self.clients.claim())
    );
});

/* Fetch: ÚNICAMENTE para peticiones dentro de /ce/ (mismo origen y scope).
   - Documentos HTML: red primero, caché como respaldo (offline).
   - Resto de recursos del scope: caché primero, luego red (y se cachea).
   - Cualquier otra petión (CDN Tailwind, Google Fonts, Font Awesome,
     SheetJS, otras rutas del portal...) NO se intercepta. */
self.addEventListener('fetch', (event) => {
    const req = event.request;
    const scope = self.registration.scope; /* https://iesvilladiego.github.io/ce/ */

    /* Ignorar peticiones fuera de este SW: nunca interferir con el
       service worker del portal ni con recursos externos. */
    if (req.method !== 'GET' || !req.url.startsWith(scope)) {
        return; /* sin respondWith => el navegador/SW del portal decide */
    }

    /* Navegaciones (index.html): red primero para tener siempre la
       última versión, con respaldo en caché para uso sin conexión. */
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
                    return res;
                })
                .catch(() =>
                    caches.match('./index.html').then((r) => r || caches.match('./'))
                )
        );
        return;
    }

    /* Resto de recursos propios (iconos, manifest...): caché primero. */
    event.respondWith(
        caches.match(req).then((cached) => {
            if (cached) return cached;
            return fetch(req).then((res) => {
                if (res && res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((c) => c.put(req, copy));
                }
                return res;
            }).catch(() => cached);
        })
    );
});
