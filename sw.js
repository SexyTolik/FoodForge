const prefix = 'food-forge-' + self.registration.scope + '-'
const version = prefix + '3'
const files = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './icons/mark.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/inter-cyrillic-wght-normal.woff2',
  './assets/inter-latin-wght-normal.woff2',
  './assets/main.webp',
  './assets/morning.webp',
  './assets/snack.webp',
  './assets/produce.webp',
  ...[
    'app',
    'constraints',
    'generator',
    'icons',
    'recipes',
    'scoring',
    'shopping-list',
    'storage',
    'ui',
    'imports',
    'prices',
    'price-ui',
  ].map((f) => './js/' + f + '.js'),
  ...['ingredients', 'flavor-profiles', 'cooking-templates', 'breakfasts', 'snacks', 'tyumen'].map(
    (f) => './data/' + f + '.json',
  ),
]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(files)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names.filter((n) => n.startsWith(prefix) && n !== version).map((n) => caches.delete(n)),
      )
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      return (await cache.match(event.request, { ignoreSearch: true })) || fetch(event.request)
    })(),
  )
})
