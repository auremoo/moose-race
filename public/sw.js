// Service worker de Panache : le jeu reste jouable hors ligne après une première visite.
// Stratégie : réseau d'abord pour la page (mise à jour rapide), cache d'abord pour les fichiers versionnés.
// Le nom du cache dépend du build (paramètre ?v= à l'enregistrement).
const CACHE = `panache-${new URL(self.location.href).searchParams.get('v') || 'dev'}`;

// Fichiers versionnés du build (scripts, styles, polices) : liste inscrite ici par vite.config.ts.
const BUILD_FILES = /*__PRECACHE__*/ [];
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './manifest-en.webmanifest',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/apple-touch-icon.png',
];

/**
 * Recherche en cache sans tenir compte de l'en-tête Vary. Certains serveurs répondent « Vary: Origin »
 * (vite preview) ou « Vary: Accept-Encoding » : un fichier préchargé par le service worker n'était alors
 * pas retrouvé pour la requête de la page, et le jeu ne démarrait pas hors ligne. Les fichiers du jeu
 * sont versionnés et identiques quelle que soit l'origine : l'ignorer est sans risque.
 */
const MATCH = { ignoreVary: true };

/** Délai au-delà duquel une navigation est servie depuis le cache. */
const NAVIGATION_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  // Tout le jeu est mis en cache à l'installation : jouable hors ligne dès la fin de la première visite.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([...SHELL, ...BUILD_FILES])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin) return;
  if (req.mode === 'navigate') {
    // Réseau d'abord, mais sans attendre indéfiniment : si le réseau n'a pas répondu en 3 s
    // (hors ligne, ou connexion qui ne répond pas), la page en cache est servie.
    const cached = () => caches.match(req, MATCH).then((r) => r || caches.match('./index.html', MATCH));
    const network = fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS));
    event.respondWith(
      Promise.race([network.catch(() => undefined), timeout])
        .then((res) => res || cached())
        // Rien en cache (ne devrait pas arriver après l'installation) : on attend le réseau.
        .then((res) => res || network),
    );
    return;
  }
  event.respondWith(
    caches.match(req, MATCH).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok || res.type === 'opaque') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
