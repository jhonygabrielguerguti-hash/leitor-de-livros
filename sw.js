// Service worker do Leitor de Livros.
// - Guarda o app no celular para abrir sem internet.
// - Versão nova NÃO entra sozinha: fica esperando até a pessoa tocar em "Atualizar" (mensagem "atualizar").
// Ao publicar uma versão nova, mude VERSAO.
const VERSAO = '1.0.4';
const CACHE_APP = 'leitor-app-' + VERSAO;
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];

self.addEventListener('install', evento => {
  evento.waitUntil(caches.open(CACHE_APP).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'reload' })))));
});

self.addEventListener('activate', evento => {
  evento.waitUntil((async () => {
    for (const nome of await caches.keys()) {
      if (nome.startsWith('leitor-app-') && nome !== CACHE_APP) await caches.delete(nome);
      if (nome === 'leitor-audios-v1') await caches.delete(nome); // áudio da página de teste
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', evento => {
  if (evento.data === 'atualizar') self.skipWaiting();
});

self.addEventListener('fetch', evento => {
  const req = evento.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Google: direto pela rede
  evento.respondWith((async () => {
    const cache = await caches.open(CACHE_APP);
    const guardado = await cache.match(req, { ignoreSearch: true });
    if (guardado) return guardado;
    try { return await fetch(req); }
    catch { return (await cache.match('index.html')) || Response.error(); }
  })());
});
