// Leitor de Livros — app do celular (PWA).
// Lê do Google Drive da própria pessoa só o que o programa do computador enviou (escopo drive.file).
// Os áudios baixados ficam no aparelho (Cache Storage) e tocam sem internet.
'use strict';

const CLIENT_ID = '568882408428-e88has420khrf215i05siqjm0brpaffr.apps.googleusercontent.com';
const ESCOPO = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const CACHE_AUDIO = 'leitor-audios-v2';

// ------------------------------------------------------------------ utilidades

const $ = (sel, el = document) => el.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ler = (k, padrao) => { try { const v = localStorage.getItem(k); return v === null ? padrao : JSON.parse(v); } catch { return padrao; } };
const gravar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const tempo = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const duracao = s => { if (!s) return ''; const h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60); return h ? `${h} h ${m} min` : `${m} min`; };
const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';

// ícones (os mesmos do programa do computador)
const ICONES = {
  livros: '<path d="M4 19V5a2 2 0 0 1 2-2h3v18H6a2 2 0 0 1-2-2zM9 3h3v18H9M15 4.5l3-.8 3.5 15.4-3 .7z"/>',
  fone: '<path d="M3 14v-2a9 9 0 0 1 18 0v2"/><path d="M21 15a3 3 0 0 1-3 3h-1v-6h1a3 3 0 0 1 3 3zM3 15a3 3 0 0 0 3 3h1v-6H6a3 3 0 0 0-3 3z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  engrenagem: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  tocar: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
  pausar: '<path d="M7 4h3v16H7zM14 4h3v16h-3z" fill="currentColor"/>',
};
const icone = nome => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] || ''}</svg>`;
document.querySelectorAll('[data-icone]').forEach(el => el.outerHTML = icone(el.dataset.icone));

let temporizadorAviso;
function aviso(texto, erro = false) {
  const el = $('#aviso'); el.textContent = texto; el.className = 'aviso' + (erro ? ' erro' : ''); el.hidden = false;
  clearTimeout(temporizadorAviso); temporizadorAviso = setTimeout(() => el.hidden = true, erro ? 6000 : 3000);
}

function folha(html, aoAbrir) {
  const f = $('#folha');
  f.innerHTML = `<div class="conteudo">${html}</div>`; f.hidden = false;
  f.onclick = e => { if (e.target === f) f.hidden = true; };
  if (aoAbrir) aoAbrir(f);
  return f;
}
const fecharFolha = () => { $('#folha').hidden = true; };
function confirmar(titulo, texto, rotulo, perigo = false) {
  return new Promise(resolve => {
    folha(`<h3>${esc(titulo)}</h3><p>${texto}</p><div class="opcoes">
      <button id="f-sim" style="${perigo ? 'color:var(--erro)' : ''}">${esc(rotulo)}</button><button id="f-nao">Cancelar</button></div>`, f => {
      $('#f-sim', f).onclick = () => { fecharFolha(); resolve(true); };
      $('#f-nao', f).onclick = () => { fecharFolha(); resolve(false); };
    });
  });
}

const PALETAS = [['#8b7bff', '#5a46e0'], ['#5fd1c1', '#2a8f9c'], ['#ff8a7a', '#c2446b'], ['#f5b453', '#d06b2f'],
  ['#6aa8ff', '#3b5bd6'], ['#b47bff', '#7a3fc4'], ['#4cd08a', '#23866b'], ['#ff7ab8', '#a8418f']];
function capa(titulo, tamanho = 'm') {
  let h = 0; for (const c of String(titulo)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b] = PALETAS[h % PALETAS.length];
  return `<div class="capa ${tamanho}" style="background:linear-gradient(150deg,${a},${b})">
    <span class="letra">${esc((String(titulo).trim()[0] || '?').toUpperCase())}</span><span class="nome">${esc(titulo)}</span></div>`;
}

// ------------------------------------------------------------------ dados locais

const conta = () => ler('conta', null);
const catalogos = () => ler('catalogos', {});
const progressoLocal = slug => ler('prog:' + slug, null);
const baixados = slug => ler('baixados:' + slug, {});
const velocidade = () => +(ler('vel', 1));

function salvarProgressoLocal(slug, bloco, segundo) {
  const p = { bloco, segundo: Math.round(segundo * 10) / 10, atualizado_em: new Date().toISOString(), pendente: true };
  gravar('prog:' + slug, p); gravar('ultimo', slug);
  return p;
}

function posicaoNoLivro(cat, p) {
  if (!cat || !p) return 0;
  let antes = 0;
  for (const b of cat.blocos) { if (b.numero >= p.bloco) break; antes += b.duracao || 0; }
  return antes + (p.segundo || 0);
}

// ------------------------------------------------------------------ login (Google Identity Services)
// O acesso dura 1 hora e fica só na memória. Renovar não pede senha: a janela do Google abre e fecha sozinha.

let token = null, tokenExpira = 0, cliente = null, pedindo = null;

function clienteGoogle() {
  if (!cliente && window.google?.accounts?.oauth2) {
    cliente = google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: ESCOPO, callback: () => {} });
  }
  return cliente;
}

function pedirToken(interativo = false) {
  if (token && Date.now() < tokenExpira) return Promise.resolve(token);
  if (pedindo) return pedindo;
  const c = clienteGoogle();
  if (!c) return Promise.reject(new Error('O login do Google ainda está carregando. Tente de novo.'));
  pedindo = new Promise((resolve, rejeitar) => {
    c.callback = r => {
      pedindo = null;
      if (r.error) return rejeitar(new Error(r.error === 'access_denied' ? 'Acesso não autorizado.' : r.error));
      token = r.access_token; tokenExpira = Date.now() + ((+r.expires_in || 3600) - 120) * 1000;
      resolve(token);
    };
    c.error_callback = e => { pedindo = null; rejeitar(new Error(e?.type === 'popup_closed' ? 'Login cancelado.' : 'Não consegui abrir o login do Google.')); };
    c.requestAccessToken({ prompt: interativo ? 'select_account' : '', login_hint: conta()?.email || '' });
  });
  return pedindo;
}

const temToken = () => token && Date.now() < tokenExpira;

async function drive(url, opcoes = {}, tentativa = 0) {
  const t = await pedirToken(false);
  const r = await fetch(url, { ...opcoes, headers: { ...(opcoes.headers || {}), Authorization: 'Bearer ' + t } });
  if (r.status === 401 && !tentativa) { token = null; return drive(url, opcoes, 1); }
  if (!r.ok) throw new Error('O Google Drive respondeu ' + r.status);
  return r;
}

async function entrar() {
  try {
    await pedirToken(true);
    const eu = await (await drive('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)')).json();
    gravar('conta', { email: eu.user.emailAddress, nome: eu.user.displayName });
    location.hash = '#/';
    await sincronizar();
  } catch (e) { aviso(e.message, true); }
}

async function sair() {
  if (!await confirmar('Sair da conta?', 'Os livros baixados neste celular serão apagados daqui. Nada muda no Google Drive nem no computador.', 'Sair e apagar daqui', true)) return;
  player.parar();
  if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
  token = null; localStorage.clear(); await caches.delete(CACHE_AUDIO);
  location.hash = '#/'; desenhar();
}

// ------------------------------------------------------------------ sincronização com o Drive

const sync = { estado: 'parado', mensagem: '', ultimo: ler('ultimo-sync', null) };

async function sincronizar(interativo = false) {
  if (!conta() || !navigator.onLine || sync.estado === 'sincronizando') return;
  if (!temToken() && !interativo && !estadoInteracao.houve) return; // sem toque ainda: o navegador bloquearia a janela
  sync.estado = 'sincronizando'; atualizarSync();
  try {
    const q = encodeURIComponent("appProperties has { key='leitor' and value='catalogo' } and trashed = false");
    const lista = await (await drive(`${API}?q=${q}&fields=files(id,modifiedTime,appProperties)&pageSize=1000&spaces=drive`)).json();
    const antigos = catalogos(), novos = {};
    for (const f of lista.files) {
      const slug = f.appProperties?.slug;
      if (!slug) continue;
      if (antigos[slug] && antigos[slug]._arquivo === f.id && antigos[slug]._modificado === f.modifiedTime) { novos[slug] = antigos[slug]; continue; }
      const cat = await (await drive(`${API}/${f.id}?alt=media`)).json();
      novos[slug] = { ...cat, _arquivo: f.id, _modificado: f.modifiedTime };
    }
    // livros excluídos no computador: some daqui também
    for (const slug of Object.keys(antigos)) if (!novos[slug]) await apagarDownload(slug, true);
    gravar('catalogos', novos);
    for (const slug of Object.keys(novos)) await sincronizarProgresso(slug);
    sync.estado = 'ok'; sync.ultimo = new Date().toISOString(); gravar('ultimo-sync', sync.ultimo);
  } catch (e) {
    sync.estado = 'erro'; sync.mensagem = e.message;
  }
  atualizarSync();
  desenhar(true);
}

async function sincronizarProgresso(slug) {
  const cat = catalogos()[slug];
  if (!cat?.progresso_id) return;
  const local = progressoLocal(slug);
  let remoto = null;
  try { remoto = await (await drive(`${API}/${cat.progresso_id}?alt=media`)).json(); } catch { /* sem progresso remoto */ }
  const tLocal = Date.parse(local?.atualizado_em || 0) || 0, tRemoto = Date.parse(remoto?.atualizado_em || 0) || 0;
  if (remoto && tRemoto > tLocal) {
    if (player.slug === slug && !player.audio.paused) return; // tocando agora: o daqui vence
    gravar('prog:' + slug, { bloco: remoto.bloco, segundo: remoto.segundo, atualizado_em: remoto.atualizado_em });
    if (player.slug === slug) player.posicionar(remoto.bloco, remoto.segundo);
  } else if (local && local.pendente) {
    await enviarProgresso(slug);
  }
}

async function enviarProgresso(slug) {
  const cat = catalogos()[slug], p = progressoLocal(slug);
  if (!cat?.progresso_id || !p || !temToken() || !navigator.onLine) return;
  try {
    const { pendente, ...dados } = p;
    await drive(`${UPLOAD}/${cat.progresso_id}?uploadType=media`, { method: 'PATCH',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
    const atual = progressoLocal(slug);
    if (atual && atual.atualizado_em === p.atualizado_em) gravar('prog:' + slug, dados);
  } catch { /* tenta de novo na próxima sincronização */ }
}

function atualizarSync() {
  const el = $('#sync');
  if (!el) return;
  const quando = sync.ultimo ? new Date(sync.ultimo).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;
  const [classe, texto] = !navigator.onLine ? ['', 'Sem internet'] :
    sync.estado === 'sincronizando' ? ['trabalhando', 'Sincronizando…'] :
    sync.estado === 'erro' ? ['erro', 'Não sincronizou · toque para tentar'] :
    !temToken() ? ['', quando ? `Sincronizado às ${quando} · toque para atualizar` : 'Toque para sincronizar'] :
    ['ok', `Sincronizado às ${quando}`];
  el.innerHTML = `<span class="ponto ${classe}"></span>${texto}`;
}

// a janela do Google só pode abrir depois de um toque: o primeiro toque no app já sincroniza
const estadoInteracao = { houve: false };
document.addEventListener('click', ev => {
  if (estadoInteracao.houve) return;
  // o toque no "Baixar o app" é só para a instalação: se abrisse o login aqui, o Chrome recusaria instalar
  if (ev.target.closest && ev.target.closest('#faixa-instalar')) return;
  estadoInteracao.houve = true;
  if (conta() && navigator.onLine && !temToken()) sincronizar();
}, true);

// ------------------------------------------------------------------ downloads (Cache Storage)

const chaveAudio = (slug, n) => `/audio/${encodeURIComponent(slug)}/${n}`;
const downloads = {}; // slug -> {feitos, total}

async function baixarBloco(slug, bloco) {
  const cache = await caches.open(CACHE_AUDIO);
  const r = await drive(`${API}/${bloco.mp3.id}?alt=media`);
  await cache.put(chaveAudio(slug, bloco.numero), new Response(await r.blob(), { headers: { 'Content-Type': 'audio/mpeg' } }));
  const b = baixados(slug); b[bloco.numero] = bloco.mp3.versao; gravar('baixados:' + slug, b);
}

const blocoBaixado = (slug, bloco) => baixados(slug)[bloco.numero] === bloco.mp3.versao;

async function baixarLivro(slug) {
  const cat = catalogos()[slug];
  if (!cat || downloads[slug]) return;
  if (!navigator.onLine) return aviso('Sem internet para baixar.', true);
  try { await pedirToken(false); } catch (e) { return aviso(e.message, true); }
  const faltam = cat.blocos.filter(b => !blocoBaixado(slug, b));
  downloads[slug] = { feitos: 0, total: faltam.length };
  desenhar(true);
  try {
    for (const b of faltam) {
      if (!downloads[slug]) break; // cancelado
      await baixarBloco(slug, b);
      downloads[slug].feitos++; desenhar(true);
    }
    if (downloads[slug]) aviso('Livro baixado. Dá para ouvir sem internet.');
  } catch (e) { aviso('O download parou: ' + e.message, true); }
  delete downloads[slug]; desenhar(true);
}

async function apagarDownload(slug, tudo = false) {
  delete downloads[slug];
  const cache = await caches.open(CACHE_AUDIO);
  for (const n of Object.keys(baixados(slug))) await cache.delete(chaveAudio(slug, n));
  localStorage.removeItem('baixados:' + slug);
  if (tudo) { localStorage.removeItem('prog:' + slug); if (player.slug === slug) player.parar(); }
}

function situacaoDownload(slug) {
  const cat = catalogos()[slug];
  if (!cat) return { feitos: 0, total: 0, bytes: 0 };
  const feitos = cat.blocos.filter(b => blocoBaixado(slug, b)).length;
  return { feitos, total: cat.blocos.length, bytes: cat.blocos.reduce((s, b) => s + (b.mp3.tamanho || 0), 0) };
}

// ------------------------------------------------------------------ player

const audio = $('#audio');
const player = {
  audio, slug: null, bloco: 1, url: null, carregando: false, timer: null, timerFim: null, timerFimDoBloco: false,
  ultimoSalvo: 0,

  cat() { return catalogos()[this.slug]; },
  info(n = this.bloco) { return this.cat()?.blocos.find(b => b.numero === n); },

  async abrir(slug, bloco, segundo = 0, tocar = true) {
    const cat = catalogos()[slug];
    const b = cat?.blocos.find(x => x.numero === bloco);
    if (!b) return aviso('Esse trecho ainda não chegou do computador.');
    if (this.slug && (this.slug !== slug || this.bloco !== bloco)) this.salvar(true);
    this.slug = slug; this.bloco = bloco; this.carregando = true; this.atualizar();
    try {
      let resp = await (await caches.open(CACHE_AUDIO)).match(chaveAudio(slug, bloco));
      if (!resp || !blocoBaixado(slug, b)) {
        if (!navigator.onLine) { this.carregando = false; this.atualizar(); return aviso('Este bloco não foi baixado e não há internet.', true); }
        await baixarBloco(slug, b);
        resp = await (await caches.open(CACHE_AUDIO)).match(chaveAudio(slug, bloco));
      }
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = URL.createObjectURL(await resp.blob());
      audio.src = this.url;
      await new Promise(r => { audio.onloadedmetadata = r; audio.onerror = r; });
      audio.currentTime = Math.min(segundo || 0, Math.max(0, (audio.duration || 1) - 1));
      audio.playbackRate = velocidade();
      this.carregando = false;
      this.mediaSession();
      if (tocar) await audio.play().catch(() => {});
      this.preBaixar();
    } catch (e) {
      this.carregando = false; aviso('Não consegui abrir o áudio: ' + e.message, true);
    }
    $('#mini').hidden = false;
    this.atualizar(); desenhar(true);
  },

  // posição que chegou de outro aparelho (só quando não está tocando)
  posicionar(bloco, segundo) {
    if (bloco !== this.bloco) this.abrir(this.slug, bloco, segundo, false);
    else audio.currentTime = segundo;
  },

  async continuar(slug) {
    const p = progressoLocal(slug) || { bloco: 1, segundo: 0 };
    const cat = catalogos()[slug];
    const ultimo = cat?.blocos[cat.blocos.length - 1];
    // terminou o livro? recomeça do início
    if (ultimo && p.bloco >= ultimo.numero && p.segundo >= (ultimo.duracao || 0) - 2) return this.abrir(slug, cat.blocos[0].numero, 0);
    return this.abrir(slug, p.bloco, p.segundo);
  },

  async preBaixar() {
    // com internet, deixa os 2 próximos blocos prontos (a tela bloqueada não espera download)
    const cat = this.cat(); if (!cat || !navigator.onLine || !temToken()) return;
    for (const b of cat.blocos.filter(x => x.numero > this.bloco).slice(0, 2)) {
      if (!blocoBaixado(this.slug, b)) { try { await baixarBloco(this.slug, b); } catch { return; } }
    }
  },

  async proximo(direcao = 1) {
    const cat = this.cat(); if (!cat) return;
    const i = cat.blocos.findIndex(b => b.numero === this.bloco) + direcao;
    if (i < 0) return (audio.currentTime = 0);
    if (i >= cat.blocos.length) {
      this.salvar(true); this.atualizar();
      return aviso(cat.status === 'concluido' ? 'Fim do livro. 🎉' : 'Fim do que já chegou. O resto do livro ainda está sendo gerado no computador.');
    }
    await this.abrir(this.slug, cat.blocos[i].numero, 0, true);
  },

  salvar(forcar = false) {
    if (!this.slug || this.carregando || !audio.src) return;
    const agora = Date.now();
    if (!forcar && agora - this.ultimoSalvo < 5000) return;
    this.ultimoSalvo = agora;
    salvarProgressoLocal(this.slug, this.bloco, audio.currentTime || 0);
    if (forcar) enviarProgresso(this.slug);
  },

  parar() {
    audio.pause(); audio.removeAttribute('src'); this.slug = null;
    $('#mini').hidden = true; $('#player').hidden = true; this.cancelarTimer();
  },

  mediaSession() {
    if (!('mediaSession' in navigator)) return;
    const cat = this.cat();
    navigator.mediaSession.metadata = new MediaMetadata({
      title: cat.titulo, artist: `Bloco ${this.bloco} de ${cat.blocos_total}`, album: 'Leitor de Livros',
      artwork: [{ src: 'icone-512.png', sizes: '512x512', type: 'image/png' }] });
    const ms = navigator.mediaSession, acoes = {
      play: () => audio.play(), pause: () => audio.pause(),
      seekbackward: () => { audio.currentTime = Math.max(0, audio.currentTime - 15); },
      seekforward: () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 30); },
      previoustrack: () => this.proximo(-1), nexttrack: () => this.proximo(1),
      seekto: d => { audio.currentTime = d.seekTime; },
    };
    for (const [acao, fn] of Object.entries(acoes)) { try { ms.setActionHandler(acao, fn); } catch { /* não suportado */ } }
  },

  // timer para dormir
  definirTimer(minutos) {
    this.cancelarTimer();
    if (minutos === 'bloco') this.timerFimDoBloco = true;
    else if (minutos) { this.timerFim = Date.now() + minutos * 60000; this.timer = setInterval(() => this.verificarTimer(), 1000); }
    this.atualizar();
  },
  verificarTimer() {
    if (this.timerFim && Date.now() >= this.timerFim) { audio.pause(); this.cancelarTimer(); this.atualizar(); }
    else this.atualizar();
  },
  cancelarTimer() { clearInterval(this.timer); this.timer = null; this.timerFim = null; this.timerFimDoBloco = false; },

  atualizar() {
    const cat = this.cat();
    if (!cat) return;
    const b = this.info();
    const tocando = !audio.paused;
    const total = cat.duracao_total || 1;
    const pos = posicaoNoLivro(cat, { bloco: this.bloco, segundo: audio.currentTime || 0 });
    $('#mini-capa').innerHTML = capa(cat.titulo, 'p');
    $('#mini-titulo').textContent = cat.titulo;
    $('#mini-sub').textContent = this.carregando ? 'Carregando…' : `Bloco ${this.bloco} de ${cat.blocos_total} · ${Math.floor(100 * pos / total)}%`;
    $('#mini-tocar').textContent = tocando ? '❚❚' : '▶';
    $('#mini-barra').style.width = (100 * pos / total) + '%';
    if ($('#player').hidden) return;
    const pc = $('#p-capa');
    if (pc.dataset.titulo !== cat.titulo) { pc.innerHTML = capa(cat.titulo, 'g'); pc.dataset.titulo = cat.titulo; }
    $('#p-titulo').textContent = cat.titulo;
    $('#p-sub').textContent = `Bloco ${this.bloco} de ${cat.blocos_total}` + (b?.paginas?.inicio ? ` · páginas ${b.paginas.inicio}–${b.paginas.fim}` : '');
    $('#p-tocar').textContent = this.carregando ? '…' : tocando ? '❚❚' : '▶';
    const barra = $('#p-barra');
    if (!barra.matches(':active') && audio.duration) barra.value = Math.round(1000 * audio.currentTime / audio.duration);
    $('#p-atual').textContent = tempo(audio.currentTime);
    $('#p-restante').textContent = '−' + tempo((audio.duration || 0) - (audio.currentTime || 0));
    $('#p-vel').textContent = velocidade().toString().replace('.', ',') + '×';
    const t = $('#p-aviso-timer');
    t.hidden = !this.timerFim && !this.timerFimDoBloco;
    t.textContent = this.timerFimDoBloco ? '☾ No fim do bloco' : this.timerFim ? '☾ ' + tempo((this.timerFim - Date.now()) / 1000) : '';
  },
};

audio.addEventListener('timeupdate', () => { player.atualizar(); player.salvar(false);
  if ('mediaSession' in navigator && audio.duration && navigator.mediaSession.setPositionState) {
    try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate }); } catch { }
  } });
audio.addEventListener('play', () => { player.atualizar(); if ($('#estante')) desenhar(true); });
audio.addEventListener('pause', () => { player.atualizar(); player.salvar(true); if ($('#estante')) desenhar(true); });
audio.addEventListener('ended', () => {
  if (player.timerFimDoBloco) { player.cancelarTimer(); player.salvar(true); player.atualizar(); return; }
  player.proximo(1);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) player.salvar(true); });

// controles
$('#mini-tocar').onclick = e => { e.stopPropagation(); audio.paused ? audio.play() : audio.pause(); };
$('#mini').onclick = () => { $('#player').hidden = false; player.atualizar(); };
$('#p-fechar').onclick = () => { $('#player').hidden = true; };
$('#p-tocar').onclick = () => audio.paused ? audio.play() : audio.pause();
$('#p-volta').onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 15); };
$('#p-avanca').onclick = () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 30); };
$('#p-ant').onclick = () => player.proximo(-1);
$('#p-prox').onclick = () => player.proximo(1);
$('#p-barra').oninput = e => { if (audio.duration) audio.currentTime = audio.duration * e.target.value / 1000; };
$('#p-vel').onclick = () => {
  const atual = velocidade();
  folha(`<h3>Velocidade</h3><div class="opcoes">${[0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map(v =>
    `<button data-v="${v}" class="${v === atual ? 'marcado' : ''}">${String(v).replace('.', ',')}×${v === 1 ? ' (normal)' : ''}</button>`).join('')}</div>`, f => {
    f.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
      gravar('vel', +b.dataset.v); audio.playbackRate = +b.dataset.v; fecharFolha(); player.atualizar(); });
  });
};
$('#p-timer').onclick = () => {
  folha(`<h3>Timer para dormir</h3><p>A leitura pausa sozinha.</p><div class="opcoes">
    ${[15, 30, 45, 60].map(m => `<button data-m="${m}">${m} minutos</button>`).join('')}
    <button data-m="bloco">No fim deste bloco</button><button data-m="0">Desligar o timer</button></div>`, f => {
    f.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
      const m = b.dataset.m; player.definirTimer(m === 'bloco' ? 'bloco' : +m); fecharFolha();
      aviso(m === '0' ? 'Timer desligado.' : 'Timer ligado.'); });
  });
};

// ------------------------------------------------------------------ foto → leitura (Fase 3)
// Caminho principal: a foto vai para o Drive; o computador lê, gera o áudio com a voz dele e devolve.
// Reserva: computador desligado, sem resposta ou sem internet → o próprio celular lê (OCR + voz do Android).

const PASTA = 'application/vnd.google-apps.folder';
const COMPUTADOR_LIGADO_S = 180;   // o computador avisa no Drive a cada 60 s que está ligado
const ESPERA_PEGAR_S = 40;         // se ele não começar a ler em 40 s, o celular assume
const ESPERA_TOTAL_S = 180;        // tempo máximo esperando o áudio do computador
const MAX_FOTOS = 30;
const chaveFotoAudio = id => `/foto/${id}/audio`;
const chaveFotoImagem = id => `/foto/${id}/imagem`;
const fotosLidas = () => ler('fotos', []);
const salvarFotos = lista => gravar('fotos', lista.slice(0, MAX_FOTOS));
const esperar = ms => new Promise(r => setTimeout(r, ms));

function atualizarItemFoto(id, mudancas) {
  const lista = fotosLidas(), i = lista.findIndex(f => f.id === id);
  if (i < 0) return null;
  lista[i] = { ...lista[i], ...mudancas }; salvarFotos(lista);
  desenharFotos();
  return lista[i];
}

// prepara a foto: de pé (como foi tirada), no máximo 2400 px, JPEG; e uma miniatura para a lista
async function prepararFoto(arquivo) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const tela = document.createElement('canvas');
  tela.width = Math.round(bmp.width * escala); tela.height = Math.round(bmp.height * escala);
  tela.getContext('2d').drawImage(bmp, 0, 0, tela.width, tela.height);
  const jpeg = await new Promise(r => tela.toBlob(r, 'image/jpeg', 0.85));
  const mini = document.createElement('canvas'), em = 140 / Math.max(tela.width, tela.height);
  mini.width = Math.round(tela.width * em); mini.height = Math.round(tela.height * em);
  mini.getContext('2d').drawImage(tela, 0, 0, mini.width, mini.height);
  return { jpeg, miniatura: mini.toDataURL('image/jpeg', 0.7) };
}

async function guardar(chave, blob, tipo) {
  await (await caches.open(CACHE_AUDIO)).put(chave, new Response(blob, { headers: { 'Content-Type': tipo } }));
}
async function pegar(chave) {
  const r = await (await caches.open(CACHE_AUDIO)).match(chave);
  return r ? r.blob() : null;
}

// pastas "Leitor de Livros" e "Fotos" no Drive (acha pelas marcas; cria se não existirem)
async function acharOuCriarPasta(nome, props, pai) {
  const filtros = [`mimeType = '${PASTA}'`, 'trashed = false',
    ...Object.entries(props).map(([k, v]) => `appProperties has { key='${k}' and value='${v}' }`)];
  if (pai) filtros.push(`'${pai}' in parents`);
  const q = encodeURIComponent(filtros.join(' and '));
  const achadas = (await (await drive(`${API}?q=${q}&fields=files(id,appProperties)&spaces=drive`)).json()).files;
  if (achadas.length) return achadas[0];
  const meta = { name: nome, mimeType: PASTA, appProperties: props, ...(pai ? { parents: [pai] } : {}) };
  return (await drive(`${API}?fields=id,appProperties`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(meta) })).json();
}

async function computadorLigado(raizId) {
  const r = await (await drive(`${API}/${raizId}?fields=appProperties`)).json();
  const visto = +(r.appProperties?.computador || 0);
  return Date.now() / 1000 - visto < COMPUTADOR_LIGADO_S;
}

async function marcarFoto(id, props) {
  await drive(`${API}/${id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appProperties: props }) });
}

// ponto de entrada: a pessoa escolheu ou tirou a foto
async function lerFoto(arquivo) {
  let preparada;
  try { preparada = await prepararFoto(arquivo); } catch { return aviso('Não consegui abrir essa imagem.', true); }
  const id = String(Date.now());
  await guardar(chaveFotoImagem(id), preparada.jpeg, 'image/jpeg');
  salvarFotos([{ id, quando: new Date().toISOString(), miniatura: preparada.miniatura, estado: 'enviando',
    mensagem: 'Enviando a foto…' }, ...fotosLidas()]);
  limparFotosVelhas();
  desenharFotos();
  await processarFoto(id);
}

async function processarFoto(id) {
  const jpeg = await pegar(chaveFotoImagem(id));
  if (!jpeg) return atualizarItemFoto(id, { estado: 'erro', mensagem: 'A foto não está mais no celular.' });
  if (!navigator.onLine) return lerNoCelular(id, 'Sem internet: lendo no próprio celular.');
  let fotoDrive;
  try {
    atualizarItemFoto(id, { estado: 'enviando', mensagem: 'Enviando a foto…' });
    const raiz = await acharOuCriarPasta('Leitor de Livros', { leitor: 'raiz' });
    if (!await computadorLigado(raiz.id)) return lerNoCelular(id, 'O computador está desligado: lendo no próprio celular.');
    const pasta = await acharOuCriarPasta('Fotos', { leitor: 'fotos' }, raiz.id);
    const meta = { name: `foto-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`, parents: [pasta.id],
      appProperties: { leitor: 'foto', estado: 'pendente' } };
    const corpo = new FormData();
    corpo.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    corpo.append('file', jpeg);
    fotoDrive = (await (await drive(`${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', body: corpo })).json()).id;
  } catch (e) {
    return lerNoCelular(id, 'Não consegui enviar ao computador: lendo no próprio celular.');
  }

  atualizarItemFoto(id, { estado: 'computador', mensagem: 'O computador está lendo a página…', fotoDrive });
  const inicio = Date.now();
  while (true) {
    await esperar(3000);
    const passou = (Date.now() - inicio) / 1000;
    let props = {};
    try { props = (await (await drive(`${API}/${fotoDrive}?fields=appProperties`)).json()).appProperties || {}; }
    catch { if (!navigator.onLine) break; continue; }
    if (props.estado === 'pronto') {
      try {
        const mp3 = await (await drive(`${API}/${props.audio}?alt=media`)).blob();
        const texto = await (await drive(`${API}/${props.texto}?alt=media`)).text();
        await guardar(chaveFotoAudio(id), mp3, 'audio/mpeg');
        atualizarItemFoto(id, { estado: 'pronto', origem: 'computador', texto: texto.slice(0, 20000),
          duracao: +props.duracao || 0, mensagem: '', traduzidoDe: props.traduzido_de || '' });
        return tocarFoto(id);
      } catch { break; }
    }
    if (props.estado === 'erro') {
      if (/texto/i.test(props.erro || '')) {
        return atualizarItemFoto(id, { estado: 'erro', mensagem: 'Não encontrei texto nessa foto. Tente com a página mais perto e bem iluminada.' });
      }
      break;
    }
    if ((props.estado === 'pendente' && passou > ESPERA_PEGAR_S) || passou > ESPERA_TOTAL_S) {
      marcarFoto(fotoDrive, { estado: 'celular' }).catch(() => {}); // o computador não precisa mais ler
      break;
    }
    atualizarItemFoto(id, { mensagem: props.estado === 'lendo' ? 'O computador está gerando o áudio…' : 'Esperando o computador…' });
  }
  return lerNoCelular(id, 'O computador não respondeu: lendo no próprio celular.');
}

// ---- reserva: OCR no celular (Tesseract.js, arquivos servidos pelo próprio app) + voz do Android

let tesseractCarregando = null;
function carregarTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tesseractCarregando) tesseractCarregando = new Promise((ok, falha) => {
    const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js';
    s.onload = ok; s.onerror = () => { tesseractCarregando = null; falha(new Error('Não consegui carregar a leitura do celular.')); };
    document.head.appendChild(s);
  });
  return tesseractCarregando;
}

async function criarLeitorOCR(aoProgresso) {
  await carregarTesseract();
  return Tesseract.createWorker('por', 1, {
    workerPath: 'vendor/tesseract/worker.min.js', corePath: 'vendor/tesseract/', langPath: 'vendor/tesseract',
    workerBlobURL: false, gzip: true,
    logger: m => { if (aoProgresso && m.status === 'recognizing text') aoProgresso(m.progress); },
  });
}

// deixa a leitura da reserva pronta para quando faltar internet (baixa ~5 MB uma vez só)
async function prepararReserva() {
  if (ler('reserva-pronta', false) || !navigator.onLine) return;
  try { const w = await criarLeitorOCR(); await w.terminate(); gravar('reserva-pronta', true); } catch { /* tenta outra hora */ }
}

// mesma ideia do computador: cada ponto é comparado com a média da vizinhança (luz desigual, mesa escura)
function binarizarAdaptativo(tela) {
  const ctx = tela.getContext('2d'), { width: w, height: h } = tela;
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const cinza = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) cinza[i] = 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2];
  const soma = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let linha = 0;
    for (let x = 0; x < w; x++) { linha += cinza[y * w + x]; soma[(y + 1) * (w + 1) + x + 1] = soma[y * (w + 1) + x + 1] + linha; }
  }
  const r = Math.max(12, Math.floor(Math.min(w, h) / 40));
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const area = (y1 - y0) * (x1 - x0);
      const media = (soma[y1 * (w + 1) + x1] - soma[y0 * (w + 1) + x1] - soma[y1 * (w + 1) + x0] + soma[y0 * (w + 1) + x0]) / area;
      const v = cinza[y * w + x] < media - 12 ? 0 : 255, i = 4 * (y * w + x);
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tela;
}

// limpeza simples: junta palavras quebradas com hífen e linhas do mesmo parágrafo; tira lixo do OCR
function limparTexto(bruto) {
  return bruto.replace(/[|¦]/g, '').replace(/(\w)[-‐]\n(\w)/g, '$1$2')
    .split(/\n\s*\n/).map(p => p.split('\n').map(l => l.trim()).filter(l => (l.match(/[\p{L}\p{N}]/gu) || []).length > 2).join(' ')
      .replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n\n');
}

async function lerNoCelular(id, motivo) {
  atualizarItemFoto(id, { estado: 'celular', mensagem: motivo + ' Pode levar alguns segundos.' });
  let leitor;
  try {
    const jpeg = await pegar(chaveFotoImagem(id));
    const bmp = await createImageBitmap(jpeg);
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const tela = document.createElement('canvas');
    tela.width = Math.round(bmp.width * escala); tela.height = Math.round(bmp.height * escala);
    tela.getContext('2d').drawImage(bmp, 0, 0, tela.width, tela.height);
    binarizarAdaptativo(tela);
    leitor = await criarLeitorOCR(p => atualizarItemFoto(id, { mensagem: `Lendo no celular… ${Math.round(p * 100)}%` }));
    const { data } = await leitor.recognize(tela);
    gravar('reserva-pronta', true);
    const texto = limparTexto(data.text || '');
    if ((texto.match(/[\p{L}\p{N}]/gu) || []).length < 3) {
      return atualizarItemFoto(id, { estado: 'erro', mensagem: 'Não encontrei texto nessa foto. Tente com a página mais perto e bem iluminada.' });
    }
    // sem o computador não há tradução: página em outro idioma é lida com uma voz desse idioma
    atualizarItemFoto(id, { estado: 'pronto', origem: 'celular', texto: texto.slice(0, 20000), mensagem: '',
      idioma: detectarIdioma(texto) });
    tocarFoto(id);
  } catch (e) {
    atualizarItemFoto(id, { estado: 'erro', mensagem: navigator.onLine ? 'Não consegui ler a foto no celular.' :
      'Sem internet e a leitura do celular ainda não foi preparada. Abra esta tela uma vez com internet.' });
  } finally { if (leitor) leitor.terminate().catch(() => {}); }
}

// ---- tocar a página lida (áudio do computador ou voz do celular)

const somFoto = new Audio();
const falaFoto = { id: null, frases: [], i: 0, falando: false };
const fotoTocando = () => (!somFoto.paused && somFoto.dataset.id) || (falaFoto.falando && falaFoto.id) || null;

const IDIOMA_FALA = { pt: 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR', it: 'it-IT', de: 'de-DE' };
const NOMES_IDIOMA = { en: 'inglês', es: 'espanhol', fr: 'francês', it: 'italiano', de: 'alemão' };
const PALAVRAS_COMUNS = {
  pt: 'de que não uma para com os no se na por mais as dos como mas ao ele das à seu sua ou quando muito também só pelo pela isso ela era você',
  en: 'the of and to is was that for it with his on be at by this had not are but from have they which you were her she would their what',
  es: 'el los del las por con una su al lo como más pero sus le ya porque esta cuando muy sin sobre también hasta hay donde',
  fr: 'le et les des du une est pour qui dans par plus pas au sur ne il sont avec elle mais nous tout je être cette',
  it: 'di il che è non una con del della al lo più sono ma ha anche gli nel alla questo suo dei delle io essere',
  de: 'der die und den von zu das mit sich des auf für ist im dem nicht ein eine als auch werden aus er hat dass',
};
function detectarIdioma(texto) {
  const palavras = (texto.toLowerCase().match(/\p{L}+/gu) || []).slice(0, 3000);
  if (palavras.length < 20) return 'pt';
  const pontos = Object.entries(PALAVRAS_COMUNS).map(([c, l]) => { const s = new Set(l.split(' ')); return [c, palavras.filter(p => s.has(p)).length]; })
    .sort((a, b) => b[1] - a[1]);
  return pontos[0][1] >= palavras.length * 0.1 && pontos[0][1] > pontos[1][1] * 1.3 ? pontos[0][0] : 'pt';
}

function vozDoIdioma(idioma = 'pt') {
  const prefixo = (IDIOMA_FALA[idioma] || 'pt-BR').replace('-', '[-_]');
  const vozes = speechSynthesis.getVoices().filter(v => new RegExp('^' + prefixo, 'i').test(v.lang));
  const mesmaLingua = vozes.length ? vozes : speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith(idioma));
  return mesmaLingua.find(v => /google/i.test(v.name)) || mesmaLingua[0] || null;
}

function falarDaFrase() {
  const u = new SpeechSynthesisUtterance(falaFoto.frases[falaFoto.i]);
  u.lang = IDIOMA_FALA[falaFoto.idioma] || 'pt-BR'; u.rate = velocidade();
  const v = vozDoIdioma(falaFoto.idioma); if (v) u.voice = v;
  u.onend = () => {
    if (!falaFoto.falando) return;
    falaFoto.i++;
    if (falaFoto.i < falaFoto.frases.length) falarDaFrase(); else { falaFoto.falando = false; falaFoto.i = 0; desenharFotos(); }
  };
  u.onerror = () => { falaFoto.falando = false; desenharFotos(); };
  speechSynthesis.speak(u);
}

function pararFoto() {
  somFoto.pause();
  falaFoto.falando = false; speechSynthesis.cancel();
}

async function tocarFoto(id) {
  const item = fotosLidas().find(f => f.id === id);
  if (!item || item.estado !== 'pronto') return;
  if (fotoTocando() === id) { pararFoto(); return desenharFotos(); } // tocar de novo = pausar
  pararFoto(); audio.pause();
  if (item.origem === 'computador') {
    const mp3 = await pegar(chaveFotoAudio(id));
    if (!mp3) return aviso('O áudio desta página não está mais no celular.', true);
    if (somFoto.dataset.id !== id) {
      if (somFoto.src) URL.revokeObjectURL(somFoto.src);
      somFoto.src = URL.createObjectURL(mp3); somFoto.dataset.id = id;
    }
    somFoto.playbackRate = velocidade();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'Página lida', artist: 'Leitor de Livros',
        artwork: [{ src: 'icone-512.png', sizes: '512x512', type: 'image/png' }] });
      navigator.mediaSession.setActionHandler('play', () => somFoto.play());
      navigator.mediaSession.setActionHandler('pause', () => somFoto.pause());
    }
    await somFoto.play().catch(() => {});
  } else {
    if (falaFoto.id !== id) { falaFoto.id = id; falaFoto.i = 0; falaFoto.idioma = item.idioma || 'pt'; falaFoto.frases = (item.texto || '').split(/(?<=[.!?…:;])\s+|\n\n/).filter(f => f.trim()); }
    falaFoto.falando = true; falarDaFrase();
  }
  desenharFotos();
}
somFoto.addEventListener('timeupdate', () => {
  const b = document.querySelector(`[data-foto-barra="${somFoto.dataset.id}"]`);
  if (b && somFoto.duration) b.style.width = (100 * somFoto.currentTime / somFoto.duration) + '%';
});
['play', 'pause', 'ended'].forEach(ev => somFoto.addEventListener(ev, () => desenharFotos()));
audio.addEventListener('play', () => { if (fotoTocando()) { pararFoto(); desenharFotos(); } if (player.cat()) player.mediaSession(); });

async function apagarFoto(id) {
  if (fotoTocando() === id) pararFoto();
  const cache = await caches.open(CACHE_AUDIO);
  await cache.delete(chaveFotoAudio(id)); await cache.delete(chaveFotoImagem(id));
  salvarFotos(fotosLidas().filter(f => f.id !== id)); desenharFotos();
}

async function limparFotosVelhas() {
  const manter = new Set(fotosLidas().map(f => f.id));
  const cache = await caches.open(CACHE_AUDIO);
  for (const req of await cache.keys()) {
    const m = new URL(req.url).pathname.match(/^\/foto\/(\d+)\//);
    if (m && !manter.has(m[1])) await cache.delete(req);
  }
}

// retoma o que ficou no meio (app fechado durante a leitura)
function retomarFotos() {
  for (const f of fotosLidas()) {
    if (['enviando', 'computador', 'celular'].includes(f.estado)) {
      atualizarItemFoto(f.id, { estado: 'erro', mensagem: 'A leitura foi interrompida. Toque em "Tentar de novo".' });
    }
  }
}

// ------------------------------------------------------------------ telas

function desenhar(soAtualizar = false) {
  if (soAtualizar && document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;
  const partes = location.hash.replace(/^#\/?/, '').split('/');
  const logado = !!conta();
  $('#menu').hidden = !logado;
  document.body.classList.toggle('com-menu', logado);
  if (!logado) return telaBoasVindas();
  const rota = partes[0] === 'livro' ? 'biblioteca' : partes[0] || 'biblioteca';
  document.querySelectorAll('#menu [data-rota]').forEach(a => a.classList.toggle('ativo', a.dataset.rota === rota));
  if (partes[0] === 'livro' && catalogos()[decodeURIComponent(partes[1])]) return telaLivro(decodeURIComponent(partes[1]));
  if (partes[0] === 'foto') return telaFoto();
  if (partes[0] === 'ouvindo') return telaOuvindo();
  // perfil e ajustes não mudam com o player: não redesenha (manteria a lista de velocidade fechando sozinha)
  if (partes[0] === 'perfil') return soAtualizar && $('#sync-agora') ? null : telaPerfil();
  if (partes[0] === 'configuracoes') return soAtualizar && $('#vel') ? null : telaConfiguracoes();
  telaBiblioteca(soAtualizar);
}

function telaFoto() {
  if (document.querySelector('#lista-fotos')) return desenharFotos(); // já está na tela: só atualiza a lista
  $('#tela').innerHTML = `
    <button class="voltar" id="voltar">← Biblioteca</button>
    <h1>Ler uma página</h1>
    <p class="suave" style="margin-top:8px">Fotografe a página. O computador lê com a mesma voz dos livros.
      Se ele estiver desligado ou sem internet, o celular lê sozinho, com a voz do Android.</p>
    <div class="acoes foto-acoes">
      <label class="botao largo foto-botao">📷 Tirar foto<input type="file" id="f-camera" accept="image/*" capture="environment" hidden></label>
      <label class="botao secundario largo foto-botao">🖼️ Galeria<input type="file" id="f-galeria" accept="image/*" hidden></label>
    </div>
    <p class="pequeno suave dica">Dica: página inteira na foto, de frente, com boa luz.</p>
    <h2>Páginas lidas</h2>
    <div id="lista-fotos" class="fotos"></div>`;
  $('#voltar').onclick = () => { location.hash = '#/'; };
  for (const campo of ['#f-camera', '#f-galeria']) {
    $(campo).onchange = e => { const a = e.target.files[0]; e.target.value = ''; if (a) lerFoto(a); };
  }
  desenharFotos();
  prepararReserva();
}

function desenharFotos() {
  const lista = $('#lista-fotos');
  if (!lista) { if (!location.hash.startsWith('#/foto')) atualizarCartaoFoto(); return; }
  const fotos = fotosLidas(), tocando = fotoTocando();
  lista.innerHTML = fotos.length ? fotos.map(f => {
    const ativo = tocando === f.id;
    const quando = new Date(f.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const trabalhando = ['enviando', 'computador', 'celular'].includes(f.estado);
    const origem = (f.origem === 'computador' ? '<span class="selo">🖥️ voz do computador</span>' :
      f.origem === 'celular' ? '<span class="selo parcial">📱 voz do celular</span>' : '') +
      (f.traduzidoDe ? ` <span class="selo">🌐 traduzido do ${NOMES_IDIOMA[f.traduzidoDe] || f.traduzidoDe}</span>` :
        f.origem === 'celular' && f.idioma && f.idioma !== 'pt' ? ` <span class="selo parcial">🌐 em ${NOMES_IDIOMA[f.idioma] || f.idioma}, sem tradução</span>` : '');
    return `<div class="foto ${ativo ? 'ativa' : ''}">
      <img class="miniatura" src="${f.miniatura}" alt="">
      <div class="texto">
        <div class="meta">${quando}${f.duracao ? ' · ' + tempo(f.duracao) : ''}</div>
        ${f.estado === 'pronto' ? `<div class="trecho">${esc((f.texto || '').slice(0, 140))}…</div>${origem}
          ${f.origem === 'computador' ? `<div class="barra"><div data-foto-barra="${f.id}" style="width:${somFoto.dataset.id === f.id && somFoto.duration ? 100 * somFoto.currentTime / somFoto.duration : 0}%"></div></div>` : ''}` :
          `<div class="estado-foto ${f.estado === 'erro' ? 'erro' : ''}">${trabalhando ? '<span class="girando"></span>' : '⚠️ '}${esc(f.mensagem || '')}</div>`}
        <div class="botoes-foto">
          ${f.estado === 'pronto' ? `<button class="pilula" data-ver="${f.id}">Ver texto</button>` : ''}
          ${f.estado === 'erro' ? `<button class="pilula" data-de-novo="${f.id}">Tentar de novo</button>` : ''}
          ${trabalhando ? '' : `<button class="pilula suave" data-apagar="${f.id}">Apagar</button>`}
        </div>
      </div>
      ${f.estado === 'pronto' ? `<button class="redondo" data-tocar="${f.id}" aria-label="Tocar ou pausar">${ativo ? '❚❚' : '▶'}</button>` : ''}
    </div>`; }).join('') :
    `<div class="vazio cartao"><div class="grande">📄</div><p><b>Nenhuma página lida ainda</b></p>
      <p class="pequeno" style="margin-top:6px">Toque em <b>Tirar foto</b> e aponte para a página.</p></div>`;
  lista.querySelectorAll('[data-tocar]').forEach(b => b.onclick = () => tocarFoto(b.dataset.tocar));
  lista.querySelectorAll('[data-apagar]').forEach(b => b.onclick = () => apagarFoto(b.dataset.apagar));
  lista.querySelectorAll('[data-de-novo]').forEach(b => b.onclick = () => processarFoto(b.dataset.deNovo));
  lista.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => {
    const f = fotosLidas().find(x => x.id === b.dataset.ver);
    folha(`<h3>Texto da página</h3><div class="texto-foto">${esc(f.texto).replace(/\n\n/g, '<br><br>')}</div>
      <div class="opcoes"><button id="f-ok">Fechar</button></div>`, fl => { $('#f-ok', fl).onclick = fecharFolha; });
  });
}

function cartaoFoto() {
  const trabalhando = fotosLidas().find(f => ['enviando', 'computador', 'celular'].includes(f.estado));
  return `<button class="cartao cartao-foto" id="ir-foto"><span class="icone-foto">📷</span>
    <span class="texto"><b>Ler uma página</b><span id="cartao-foto-sub">${trabalhando ? esc(trabalhando.mensagem) : 'Tire uma foto e ouça na hora'}</span></span>
    <span class="seta">›</span></button>`;
}
function atualizarCartaoFoto() {
  const sub = $('#cartao-foto-sub'); if (!sub) return;
  const t = fotosLidas().find(f => ['enviando', 'computador', 'celular'].includes(f.estado));
  sub.textContent = t ? t.mensagem : 'Tire uma foto e ouça na hora';
}

function telaBoasVindas() {
  $('#tela').innerHTML = `<div class="boas-vindas">
    <img src="icone-512.png" alt="">
    <h1>Leitor de Livros</h1>
    <p>Entre com a mesma conta do Google que você conectou no computador. Seus livros aparecem aqui para ouvir, até sem internet.</p>
    <button class="botao" id="entrar"><svg width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
      Entrar com Google</button>
  </div>`;
  $('#entrar').onclick = entrar;
}

// ------------------------------------------------------------------ estante (igual à do programa do computador)

function corDoLivro(titulo) {
  let h = 0; for (const c of String(titulo)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { cores: PALETAS[h % PALETAS.length], altura: 82 + h % 18 };
}

function situacaoLivro(cat) {
  const p = progressoLocal(cat.slug), total = cat.duracao_total || 0;
  const pos = posicaoNoLivro(cat, p);
  const terminado = !!p && cat.status === 'concluido' && total > 0 && pos >= total - 30;
  return { p, pos, total, terminado, ouvido: total ? Math.min(1, pos / total) : 0 };
}

const IDIOMAS_CURTOS = { en: 'EN', es: 'ES', fr: 'FR', it: 'IT', de: 'DE' };

function livroNaEstante(cat) {
  const { cores: [a, b], altura } = corDoLivro(cat.titulo);
  const s = situacaoLivro(cat);
  const d = situacaoDownload(cat.slug), baixando = downloads[cat.slug];
  const tocando = player.slug === cat.slug && !audio.paused;
  const selos = [
    cat.traduzido_de ? `<span class="selo-capa">${esc(IDIOMAS_CURTOS[cat.traduzido_de] || cat.traduzido_de.toUpperCase())}→PT</span>` : '',
    baixando ? `<span class="selo-capa">⬇ ${baixando.feitos}/${baixando.total}</span>` :
      d.total && d.feitos === d.total ? '<span class="selo-capa" title="Baixado no celular">✓</span>' : '',
  ].join('');
  const gerado = cat.blocos_total ? cat.blocos.length / cat.blocos_total : 0;
  const rodape = s.terminado ? '<span class="pilula-capa">✓ Ouvido</span>' :
    !cat.blocos.length ? `<span class="pilula-capa"><span class="girando-mini"></span>${Math.round(gerado * 100)}%</span>` :
    s.p ? `<div class="barra-capa"><div style="width:${Math.round(s.ouvido * 100)}%"></div></div>` : '';
  return `<div class="livro-estante" data-livro="${esc(cat.slug)}" style="height:${altura}%;--a:${a};--b:${b}">
    <div class="selos-capa">${selos}</div>
    <span class="titulo-capa">${esc(cat.titulo)}</span>
    <div class="rodape-capa">${rodape}</div>
    ${cat.blocos.length ? `<button class="tocar-capa" data-tocar="${esc(cat.slug)}" aria-label="${tocando ? 'Pausar' : 'Tocar'}">${icone(tocando ? 'pausar' : 'tocar')}</button>` : ''}
  </div>`;
}

function telaBiblioteca(soAtualizar = false) {
  const c = conta(), cats = Object.values(catalogos());
  cats.sort((a, b) => (Date.parse(progressoLocal(b.slug)?.atualizado_em || 0) || 0) - (Date.parse(progressoLocal(a.slug)?.atualizado_em || 0) || 0)
    || String(b.criado_em).localeCompare(String(a.criado_em)));
  if (!soAtualizar || !$('#estante')) {
    $('#tela').innerHTML = `
      <div class="cabecalho">
        <div><div class="ola">Olá, ${esc((c.nome || c.email).split(' ')[0])}</div><h1>Sua estante</h1>
          <button class="sync" id="sync" style="background:none;border:0;padding:0"></button></div>
        <button class="avatar" id="conta" aria-label="Perfil">${esc((c.nome || c.email)[0].toUpperCase())}</button>
      </div>
      <label class="busca">${icone('busca')}<input type="search" id="busca" placeholder="Buscar livro" autocomplete="off"></label>
      <div class="pequeno suave" id="resumo-estante"></div>
      <div id="estante" class="estante"></div>`;
    $('#sync').onclick = () => sincronizar(true);
    $('#conta').onclick = () => { location.hash = '#/perfil'; };
    $('#busca').oninput = () => montarEstante(cats);
  }
  atualizarSync();
  montarEstante(cats);
}

function montarEstante(cats) {
  const el = $('#estante'); if (!el) return;
  const f = ($('#busca')?.value || '').trim().toLowerCase();
  const visiveis = cats.filter(x => !f || x.titulo.toLowerCase().includes(f));
  const comSituacao = visiveis.map(cat => [cat, situacaoLivro(cat)]);
  const grupos = [
    ['Ouvindo agora', comSituacao.filter(([cat, s]) => s.p && !s.terminado && cat.blocos.length)],
    ['Prontos para ouvir', comSituacao.filter(([cat, s]) => !s.p && cat.blocos.length)],
    ['Preparando no computador', comSituacao.filter(([cat]) => !cat.blocos.length)],
    ['Já ouvidos', comSituacao.filter(([, s]) => s.terminado)],
  ].filter(([, lista]) => lista.length);
  const resumo = $('#resumo-estante');
  if (resumo) resumo.textContent = cats.length ? `${cats.length} ${cats.length === 1 ? 'livro' : 'livros'} · ${duracao(cats.reduce((t, x) => t + (x.duracao_total || 0), 0)) || 'gerando áudio'} de áudio` : '';
  const html = !cats.length ?
    `<div class="vazio estante-vazia"><div class="prateleira-vazia"></div><p><b>Sua estante está vazia.</b></p>
      <p class="pequeno" style="margin-top:6px">No computador, abra o seu perfil, clique em <b>Conectar ao Google</b> e adicione um livro. Ele aparece aqui sozinho.</p></div>` :
    !grupos.length ? `<div class="vazio">Nenhum livro com “${esc(f)}”.</div>` :
    grupos.map(([nome, lista]) => `<section class="prateleira"><div class="nome-prateleira">${nome}<span>${lista.length}</span></div>
      <div class="livros-prateleira">${lista.map(([cat]) => `<div class="vaga">${livroNaEstante(cat)}</div>`).join('')}</div></section>`).join('');
  if (el.dataset.html === html) return;
  el.dataset.html = html; el.innerHTML = html;
  el.querySelectorAll('[data-livro]').forEach(x => x.onclick = () => { location.hash = '#/livro/' + encodeURIComponent(x.dataset.livro); });
  el.querySelectorAll('[data-tocar]').forEach(x => x.onclick = ev => {
    ev.stopPropagation();
    const slug = x.dataset.tocar;
    if (player.slug === slug) return audio.paused ? audio.play() : audio.pause();
    player.continuar(slug);
  });
}

// ------------------------------------------------------------------ ouvindo agora, perfil e ajustes

function telaOuvindo() {
  const ultimo = (player.slug && catalogos()[player.slug]) || catalogos()[ler('ultimo', '')] ||
    Object.values(catalogos()).find(x => { const s = situacaoLivro(x); return s.p && !s.terminado; });
  if (ultimo) return location.replace('#/livro/' + encodeURIComponent(ultimo.slug));
  $('#tela').innerHTML = `<h1>Ouvindo agora</h1><div class="vazio cartao" style="margin-top:22px"><div class="grande">🎧</div>
    <p><b>Nenhum livro em andamento.</b></p><p class="pequeno" style="margin-top:6px">Escolha um livro na <a href="#/">estante</a> e toque em ▶.</p></div>`;
}

function telaPerfil() {
  const c = conta();
  $('#tela').innerHTML = `
    <h1>Perfil</h1>
    <p class="suave pequeno" style="margin-top:6px">Os livros e o ponto onde parou vêm do Google Drive desta conta.</p>
    <div class="cartao perfil-cartao">
      <div class="avatar grande">${esc((c.nome || c.email)[0].toUpperCase())}</div>
      <div style="flex:1;min-width:0"><b>${esc(c.nome || '')}</b><div class="pequeno suave" style="overflow-wrap:anywhere">${esc(c.email)}</div></div>
    </div>
    <h2>Google Drive</h2>
    <div class="lista-ajustes cartao">
      <div class="linha-ajuste"><div><b>Sincronização</b><div class="pequeno suave" id="sync-perfil"></div></div>
        <button class="botao pequeno secundario" id="sync-agora">⟳ Agora</button></div>
      <div class="linha-ajuste"><div><b>Sair da conta</b><div class="pequeno suave">Os áudios baixados continuam no celular.</div></div>
        <button class="botao pequeno perigo" id="sair">Sair</button></div>
    </div>`;
  const s = $('#sync-perfil'); if (s) s.textContent = sync.ultimo ? 'Última: ' + new Date(sync.ultimo).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'Ainda não sincronizou';
  $('#sync-agora').onclick = () => sincronizar(true);
  $('#sair').onclick = async () => { if (await confirmar('Sair da conta?', 'Os áudios baixados continuam no celular.', 'Sair', true)) sair(); };
}

async function telaConfiguracoes() {
  const vel = velocidade();
  $('#tela').innerHTML = `
    <h1>Ajustes</h1>
    <p class="suave pequeno" style="margin-top:6px">Deste celular.</p>
    <div class="lista-ajustes cartao" style="margin-top:22px">
      <div class="linha-ajuste"><div><b>Velocidade de leitura</b><div class="pequeno suave">Também muda no player.</div></div>
        <select id="vel">${[0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map(v => `<option value="${v}" ${v === vel ? 'selected' : ''}>${String(v).replace('.', ',')}×</option>`).join('')}</select></div>
      <div class="linha-ajuste"><div><b>Espaço usado</b><div class="pequeno suave">Áudios baixados para ouvir sem internet.</div></div>
        <span class="pilula" id="espaco">…</span></div>
      <div class="linha-ajuste"><div><b>Versão do app</b><div class="pequeno suave">Atualiza só quando você toca em Atualizar.</div></div>
        <span class="pilula" id="versao-app">…</span></div>
    </div>
    <p class="pequeno suave" style="margin-top:16px">Adicionar livros, traduzir e corrigir o texto ficam no programa do computador.</p>`;
  $('#vel').onchange = e => { gravar('vel', +e.target.value); audio.playbackRate = +e.target.value; player.atualizar(); };
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if ($('#espaco')) $('#espaco').textContent = est?.usage ? mb(est.usage) : '—';
  const versao = await caches.keys().then(k => (k.find(n => n.startsWith('leitor-app-')) || '').replace('leitor-app-', '')).catch(() => '');
  if ($('#versao-app')) $('#versao-app').textContent = versao || '—';
}

function telaLivro(slug) {
  const cat = catalogos()[slug], p = progressoLocal(slug);
  const pos = posicaoNoLivro(cat, p), total = cat.duracao_total || 1;
  const d = situacaoDownload(slug), baixando = downloads[slug];
  const tudoBaixado = d.total && d.feitos === d.total;
  const rolagem = window.scrollY;
  $('#tela').innerHTML = `
    <button class="voltar" id="voltar">← Biblioteca</button>
    <div class="livro-topo">${capa(cat.titulo, 'm')}
      <div><h1>${esc(cat.titulo)}</h1>
        <div class="suave pequeno" style="margin-top:6px">${duracao(cat.duracao_total)} · ${cat.blocos_total} blocos
          ${cat.status !== 'concluido' ? ` · <span style="color:var(--alerta)">ainda gerando no computador (${cat.blocos.length} prontos)</span>` : ''}</div></div>
    </div>
    ${p ? `<div class="barra" style="margin-top:18px"><div style="width:${100 * pos / total}%"></div></div>
      <div class="pequeno suave" style="margin-top:6px">${Math.floor(100 * pos / total)}% ouvido · parou no bloco ${p.bloco}, ${tempo(p.segundo)}</div>` : ''}
    <div class="acoes">
      <button class="botao largo" id="ouvir">▶ ${p ? 'Continuar de onde parou' : 'Começar a ouvir'}</button>
      ${baixando ? `<button class="botao secundario largo" id="cancelar">Baixando ${baixando.feitos} de ${baixando.total}… · cancelar</button>
        <div class="barra download"><div style="width:${100 * baixando.feitos / (baixando.total || 1)}%"></div></div>` :
        tudoBaixado ? `<button class="botao perigo largo" id="apagar">Apagar do celular (libera ${mb(d.bytes)})</button>` :
        `<button class="botao secundario largo" id="baixar">⬇ Baixar para ouvir sem internet (${mb(d.bytes)})</button>`}
    </div>
    <h2>Blocos</h2>
    <div class="blocos">${cat.blocos.map(b => {
      const ok = blocoBaixado(slug, b), atual = (player.slug === slug ? player.bloco : p?.bloco) === b.numero;
      return `<button class="bloco ${atual ? 'atual' : ''}" data-bloco="${b.numero}"><span class="num">${b.numero}</span>
        <span class="texto"><span>${b.paginas?.inicio ? `Páginas ${esc(b.paginas.inicio)}–${esc(b.paginas.fim)}` : 'Bloco ' + b.numero}</span>
        <span class="meta" style="display:block">${tempo(b.duracao)}</span></span>
        <span class="estado">${ok ? '✓' : ''}</span></button>`; }).join('')}</div>`;
  window.scrollTo(0, rolagem);
  $('#voltar').onclick = () => { location.hash = '#/'; };
  $('#ouvir').onclick = () => { player.continuar(slug); $('#player').hidden = false; };
  const bx = $('#baixar'); if (bx) bx.onclick = () => baixarLivro(slug);
  const cc = $('#cancelar'); if (cc) cc.onclick = () => { delete downloads[slug]; desenhar(); };
  const ap = $('#apagar'); if (ap) ap.onclick = async () => {
    if (!await confirmar('Apagar do celular?', 'O áudio sai só deste celular. O livro continua na biblioteca e pode ser baixado de novo.', 'Apagar', true)) return;
    if (player.slug === slug) player.parar();
    await apagarDownload(slug); desenhar();
  };
  document.querySelectorAll('[data-bloco]').forEach(el => el.onclick = () => { player.abrir(slug, +el.dataset.bloco, 0); $('#player').hidden = false; });
}

// ------------------------------------------------------------------ internet, atualização e início

function atualizarRede() {
  $('#faixa-offline').hidden = navigator.onLine;
  atualizarSync();
  if (navigator.onLine && temToken()) sincronizar();
}
addEventListener('online', atualizarRede); addEventListener('offline', atualizarRede);
addEventListener('hashchange', () => { window.scrollTo(0, 0); desenhar(); });
if (navigator.storage?.persist) navigator.storage.persist();

// Instalar na tela inicial: faixa fixa no topo enquanto o app estiver aberto no navegador (não instalado).
const instalacao = { evento: null };
const abertoComoApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// O botão "Instalar" abre direto a instalação do Chrome. Ele só aparece quando o Chrome permite instalar
// (quando o app já está instalado no celular, o Chrome não oferece de novo e a faixa fica escondida).
function atualizarFaixaInstalar() {
  $('#faixa-instalar').hidden = abertoComoApp() || !instalacao.evento;
}
$('#btn-instalar').onclick = async () => {
  const e = instalacao.evento;
  if (!e) return;
  try {
    await e.prompt();  // abre a janela "Instalar app" do Chrome
  } catch (erro) {
    aviso('Não consegui abrir a instalação. Toque em "Baixar o app" de novo.');
    return;  // mantém o botão: o pedido do Chrome continua valendo
  }
  const r = await e.userChoice.catch(() => ({}));
  instalacao.evento = null;  // o Chrome só deixa usar o pedido uma vez
  atualizarFaixaInstalar();
  if (r.outcome !== 'accepted') aviso('Instalação cancelada. O botão volta quando o Chrome permitir de novo.');
};
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalacao.evento = e; atualizarFaixaInstalar(); });
addEventListener('appinstalled', () => { instalacao.evento = null; atualizarFaixaInstalar(); aviso('App instalado. Abra pelo ícone Leitor na tela inicial.'); });
atualizarFaixaInstalar();

// Atualização: a versão nova fica esperando. Só troca quando a pessoa toca em "Atualizar".
let atualizando = false;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    const oferecer = sw => {
      if (!sw || !navigator.serviceWorker.controller) return;
      $('#faixa-atualizacao').hidden = false;
      $('#btn-atualizar').onclick = () => { atualizando = true; player.salvar(true); sw.postMessage('atualizar'); };
    };
    oferecer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw.addEventListener('statechange', () => { if (sw.state === 'installed') oferecer(sw); });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (atualizando) location.reload(); });
}

// sincroniza de tempos em tempos enquanto o app está aberto (só se o acesso ainda vale: não abre janela sozinho)
setInterval(() => { if (temToken() && !document.hidden) sincronizar(); }, 2 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && temToken()) sincronizar(); });

retomarFotos();
atualizarRede();
desenhar();
