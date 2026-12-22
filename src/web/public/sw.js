/*
 * Service worker do TRAK (app do gestor e app do motorista).
 *
 * Só faz uma coisa: se a página não carrega por falta de rede, mostra
 * /offline.html em vez da tela de erro do navegador. Nada de dado vai para
 * cache: a API e os módulos da aplicação vão sempre à rede. Um check-list
 * enviado sem conexão falha às claras, em vez de parecer salvo e se perder.
 *
 * Mudou algum arquivo de PRECACHE: suba a VERSAO, e o cache antigo é apagado.
 */
const VERSAO = 'trak-v1';
const PRECACHE = [
  '/offline.html',
  '/trak-simbolo.png',
  '/icones/gestor-192.png',
  '/icones/motorista-192.png'
];

self.addEventListener('install', evento => {
  evento.waitUntil(
    caches
      .open(VERSAO)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches
      .keys()
      .then(chaves => Promise.all(chaves.filter(c => c !== VERSAO).map(c => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', evento => {
  const { request } = evento;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    evento.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
    return;
  }
  // Só o que foi pré-guardado (ícones da página offline) sai do cache.
  if (PRECACHE.includes(url.pathname)) {
    evento.respondWith(caches.match(request).then(r => r ?? fetch(request)));
  }
});
