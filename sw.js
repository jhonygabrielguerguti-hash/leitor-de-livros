// Service worker do Leitor de Livros.
// - Guarda o app no celular para abrir sem internet.
// - Versão nova NÃO entra sozinha: fica esperando até a pessoa tocar em "Atualizar" (mensagem "atualizar").
// Ao publicar uma versão nova, mude VERSAO.
const VERSAO = '1.3.0';
const CACHE_APP = 'leitor-app-' + VERSAO;
// leitura de foto no celular (Tesseract.js, ~5 MB): guardada à parte para não baixar de novo a cada versão
const CACHE_OCR = 'leitor-ocr-v1';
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
  if (new URL(req.url).pathname.includes('/vendor/')) {
    evento.respondWith((async () => {
      const cache = await caches.open(CACHE_OCR);
      const guardado = await cache.match(req, { ignoreSearch: true });
      if (guardado) return guardado;
      const r = await fetch(req);
      if (r.ok) await cache.put(req, r.clone());
      return r;
    })());
    return;
  }
  evento.respondWith((async () => {
    const cache = await caches.open(CACHE_APP);
    const guardado = await cache.match(req, { ignoreSearch: true });
    if (guardado) return guardado;
    try { return await fetch(req); }
    catch { return (await cache.match('index.html')) || Response.error(); }
  })());
});
