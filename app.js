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
audio.addEventListener('play', () => player.atualizar());
audio.addEventListener('pause', () => { player.atualizar(); player.salvar(true); });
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

// ------------------------------------------------------------------ telas

function desenhar(soAtualizar = false) {
  if (soAtualizar && document.activeElement && document.activeElement.tagName === 'INPUT') return;
  const partes = location.hash.replace(/^#\/?/, '').split('/');
  if (!conta()) return telaBoasVindas();
  if (partes[0] === 'livro' && catalogos()[decodeURIComponent(partes[1])]) return telaLivro(decodeURIComponent(partes[1]));
  telaBiblioteca();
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

function telaBiblioteca() {
  const c = conta(), cats = Object.values(catalogos());
  cats.sort((a, b) => (Date.parse(progressoLocal(b.slug)?.atualizado_em || 0) || 0) - (Date.parse(progressoLocal(a.slug)?.atualizado_em || 0) || 0)
    || String(b.criado_em).localeCompare(String(a.criado_em)));
  const ultimo = catalogos()[ler('ultimo', '')] || cats.find(x => progressoLocal(x.slug));
  const primeiroNome = (c.nome || c.email).split(' ')[0];
  $('#tela').innerHTML = `
    <div class="cabecalho">
      <div><div class="ola">Olá, ${esc(primeiroNome)}</div><h1>Sua biblioteca</h1>
        <button class="sync" id="sync" style="background:none;border:0;padding:0"></button></div>
      <button class="avatar" id="conta" aria-label="Conta">${esc((c.nome || c.email)[0].toUpperCase())}</button>
    </div>
    ${ultimo ? cartaoContinuar(ultimo) : ''}
    <h2>Livros</h2>
    <div class="livros">${cats.length ? cats.map(cartaoLivro).join('') :
      `<div class="vazio cartao"><div class="grande">📚</div><p><b>Nenhum livro ainda</b></p>
        <p class="pequeno" style="margin-top:6px">No computador, abra o seu perfil, clique em <b>Conectar ao Google</b> e adicione um livro. Ele aparece aqui sozinho.</p></div>`}</div>`;
  atualizarSync();
  $('#sync').onclick = () => sincronizar(true);
  $('#conta').onclick = () => folha(`<h3>${esc(c.nome || '')}</h3><p>${esc(c.email)}</p><div class="opcoes">
    <button id="f-sync">⟳ Sincronizar agora</button><button id="f-sair" style="color:var(--erro)">Sair da conta</button></div>`, f => {
    $('#f-sync', f).onclick = () => { fecharFolha(); sincronizar(true); };
    $('#f-sair', f).onclick = () => { fecharFolha(); sair(); };
  });
  document.querySelectorAll('[data-livro]').forEach(el => el.onclick = () => { location.hash = '#/livro/' + encodeURIComponent(el.dataset.livro); });
  const cont = $('#continuar'); if (cont) cont.onclick = e => {
    e.stopPropagation();
    if (player.slug === cont.dataset.slug) return audio.paused ? audio.play() : audio.pause();
    player.continuar(cont.dataset.slug);
  };
}

function cartaoContinuar(cat) {
  const p = progressoLocal(cat.slug), pos = posicaoNoLivro(cat, p), total = cat.duracao_total || 1;
  const tocando = player.slug === cat.slug && !audio.paused;
  return `<div class="cartao destaque" data-livro="${esc(cat.slug)}">
    ${capa(cat.titulo, 'p')}
    <div class="texto"><div class="rotulo">Continuar ouvindo</div><b>${esc(cat.titulo)}</b>
      <div class="pequeno suave">${p ? `Faltam ${duracao(Math.max(0, total - pos)) || 'poucos minutos'}` : 'Comece a ouvir'}</div>
      <div class="barra"><div style="width:${100 * pos / total}%"></div></div></div>
    <button class="redondo" id="continuar" data-slug="${esc(cat.slug)}" aria-label="Tocar">${tocando ? '❚❚' : '▶'}</button>
  </div>`;
}

function cartaoLivro(cat) {
  const p = progressoLocal(cat.slug), pos = posicaoNoLivro(cat, p), total = cat.duracao_total || 1;
  const d = situacaoDownload(cat.slug), baixando = downloads[cat.slug];
  const selo = baixando ? `<span class="selo parcial">⬇ Baixando ${baixando.feitos}/${baixando.total}</span>` :
    d.total && d.feitos === d.total ? '<span class="selo">✓ Baixado</span>' :
    d.feitos ? `<span class="selo parcial">${d.feitos}/${d.total} baixados</span>` : '';
  const gerando = cat.status !== 'concluido' ? ` · gerando ${cat.blocos.length}/${cat.blocos_total}` : '';
  return `<button class="livro" data-livro="${esc(cat.slug)}">${capa(cat.titulo, 'p')}
    <div class="texto"><b>${esc(cat.titulo)}</b>
      <div class="meta">${duracao(cat.duracao_total) || 'gerando áudio'}${gerando}${p ? ' · ' + Math.floor(100 * pos / total) + '% ouvido' : ''}</div>
      ${p ? `<div class="barra"><div style="width:${100 * pos / total}%"></div></div>` : ''}${selo}</div></button>`;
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

atualizarRede();
desenhar();
