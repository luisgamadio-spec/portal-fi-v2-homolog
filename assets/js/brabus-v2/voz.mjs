/* Brabus Resultados v2 — voz: microfone (pergunta falada) e Ouvir (resposta narrada).
   Fala só com a Edge Function brabus-v2-voz. A voz e o modelo são fixos no servidor.
   A transcrição volta sozinha, sem esperar narração nem tela.
   `deps` permite testar sem navegador: { nav, seguro, Gravador, Audio, fetch, token, config, agendar, desagendar, agora }. */
export const FUNCAO = '/functions/v1/brabus-v2-voz';
export const MAX_GRAVACAO_MS = 30000;
export const MIN_GRAVACAO_MS = 500;
export const MAX_TEXTO_FALA = 900;
const ESPERA_MS = 45000;
const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
const SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export const MENSAGENS = Object.freeze({
  INSEGURO: 'O microfone só funciona em conexão segura (https). Escreva a pergunta.',
  SEM_SUPORTE: 'Este navegador não grava áudio. Escreva a pergunta.',
  PERMISSAO: 'O microfone está bloqueado. Libere o acesso nas configurações do navegador e tente de novo.',
  SEM_MICROFONE: 'Nenhum microfone encontrado neste aparelho.',
  EM_USO: 'O microfone está em uso por outro programa. Feche-o e tente de novo.',
  FALHA_MICROFONE: 'Não consegui abrir o microfone. Tente de novo.',
  FALHA_GRAVACAO: 'A gravação falhou no meio. Tente de novo.',
  CURTO: 'A gravação ficou muito curta. Fale a pergunta e toque de novo no microfone.',
  VAZIO: 'Nenhum som foi gravado. Confira o microfone e tente de novo.',
  NAO_ENTENDI: 'Não entendi o áudio. Fale de novo ou escreva a pergunta.',
  GRANDE: 'A gravação ficou grande demais. Faça uma pergunta mais curta.',
  SESSAO: 'Sua sessão expirou. Entre de novo no portal.',
  SEM_ACESSO: 'A voz é exclusiva do perfil MASTER.',
  REDE: 'Sem conexão com o serviço de voz. Confira a internet e tente de novo.',
  DEMOROU: 'O serviço de voz demorou demais para responder. Tente de novo.',
  SERVICO: 'O serviço de voz está indisponível agora. Tente de novo em instantes.',
  FALA_BLOQUEADA: 'O navegador bloqueou o áudio. Desligue e ligue o Ouvir de novo.',
  FALA_FALHOU: 'Não consegui tocar a resposta em áudio.'
});

export class ErroDeVoz extends Error {
  constructor(codigo) { super(MENSAGENS[codigo] || MENSAGENS.SERVICO); this.name = 'ErroDeVoz'; this.codigo = codigo; }
}

/* Erro do getUserMedia → código de MENSAGENS. */
export function erroDoMicrofone(erro) {
  switch (erro && erro.name) {
    case 'NotAllowedError': case 'PermissionDeniedError': case 'SecurityError': return 'PERMISSAO';
    case 'NotFoundError': case 'DevicesNotFoundError': case 'OverconstrainedError': return 'SEM_MICROFONE';
    case 'NotReadableError': case 'TrackStartError': case 'AbortError': return 'EM_USO';
    case 'TypeError': case 'NotSupportedError': return 'SEM_SUPORTE';
    default: return 'FALHA_MICROFONE';
  }
}

/* Status HTTP da função → código de MENSAGENS. */
export function erroDoServico(status, acao) {
  if (status === 401) return 'SESSAO';
  if (status === 403) return 'SEM_ACESSO';
  if (status === 413) return 'GRANDE';
  if (status === 400) return acao === 'falar' ? 'FALA_FALHOU' : 'VAZIO';
  return 'SERVICO';
}

/* O que a voz lê: a medida principal, a frase e o aviso. Mensagens (dúvida, recusa, erro) são lidas inteiras. */
export function textoParaFalar(estado) {
  if (!estado) return '';
  const t = estado.tela;
  const partes = t ? [t.heroi.cru == null ? t.heroi.rotulo : t.heroi.rotulo + ': ' + t.heroi.valor, t.frase, t.aviso] : [estado.mensagem];
  const texto = partes.map((p) => String(p || '').replace(/\s*·\s*/g, ', ').replace(/\s+/g, ' ').trim()).filter(Boolean)
    .map((p) => (/[.!?]$/.test(p) ? p : p + '.')).join(' ');
  if (texto.length <= MAX_TEXTO_FALA) return texto;
  const corte = texto.slice(0, MAX_TEXTO_FALA);
  return corte.slice(0, Math.max(corte.lastIndexOf('. ') + 1, 0)) || corte;
}

export function paraBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(s);
}

function padroes() {
  const g = globalThis;
  return {
    nav: g.navigator, seguro: g.isSecureContext !== false, Gravador: g.MediaRecorder, Audio: g.Audio,
    fetch: (u, o) => g.fetch(u, o),
    token: () => (g.NX_AUTH && g.NX_AUTH.getAccessToken ? g.NX_AUTH.getAccessToken() : Promise.resolve(null)),
    config: () => g.NX_INTELLIGENCE_CONFIG || {},
    agendar: (f, ms) => setTimeout(f, ms), desagendar: (id) => clearTimeout(id), agora: () => Date.now()
  };
}

/* avisos: { aoMicrofone('gravando' | 'transcrevendo' | null), aoTexto(texto), aoErro(mensagem, codigo) } */
export function criarVoz(avisos, deps) {
  const d = Object.assign(padroes(), deps || {});
  let sessao = null;      // gravação ou transcrição em curso; trocar o objeto invalida tudo que ficou para trás
  let fala = null;        // narração em curso
  let audio = null;       // um só elemento: destravado uma vez no toque, vale para as próximas respostas
  let morto = false;

  async function chamar(corpo, controle) {
    const cfg = d.config();
    let token = null;
    try { token = await d.token(); } catch (e) { token = null; }
    if (!token) throw new ErroDeVoz('SESSAO');
    if (!cfg.supabaseUrl) throw new ErroDeVoz('SERVICO');
    let venceu = false;
    const prazo = d.agendar(() => { venceu = true; controle.abort(); }, ESPERA_MS);
    try {
      const r = await d.fetch(cfg.supabaseUrl + FUNCAO, {
        method: 'POST', signal: controle.signal,
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabasePublishableKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify(corpo)
      });
      if (!r.ok) throw new ErroDeVoz(erroDoServico(r.status, corpo.acao));
      return await r.json();
    } catch (erro) {
      if (erro instanceof ErroDeVoz) throw erro;
      if (venceu) throw new ErroDeVoz('DEMOROU');
      throw new ErroDeVoz(erro instanceof SyntaxError ? 'SERVICO' : 'REDE');
    } finally { d.desagendar(prazo); }
  }

  // ---------------------------------------------------------------- microfone

  const soltarMicrofone = (s) => { if (s.stream) s.stream.getTracks().forEach((t) => t.stop()); s.stream = null; d.desagendar(s.limite); };

  function encerrar(s, codigo) {
    if (sessao !== s) return;
    soltarMicrofone(s);
    sessao = null;
    avisos.aoMicrofone(null);
    if (codigo) avisos.aoErro(MENSAGENS[codigo], codigo);
  }

  async function gravar() {
    const nav = d.nav;
    const s = sessao = { fase: 'abrindo', partes: [], stream: null, rec: null, limite: 0, controle: new AbortController() };
    if (!d.seguro) return encerrar(s, 'INSEGURO');
    if (!nav || !nav.mediaDevices || !nav.mediaDevices.getUserMedia || !d.Gravador) return encerrar(s, 'SEM_SUPORTE');
    let stream;
    try { stream = await nav.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (erro) { return encerrar(s, erroDoMicrofone(erro)); }
    s.stream = stream;
    if (sessao !== s) return soltarMicrofone(s); // a pessoa desistiu enquanto o navegador pedia permissão
    try {
      const mime = MIMES.find((m) => { try { return d.Gravador.isTypeSupported(m); } catch (e) { return false; } });
      const rec = s.rec = mime ? new d.Gravador(stream, { mimeType: mime }) : new d.Gravador(stream);
      rec.ondataavailable = (e) => { if (e.data && e.data.size) s.partes.push(e.data); };
      rec.onerror = () => encerrar(s, 'FALHA_GRAVACAO');
      rec.onstop = () => { transcrever(s, rec.mimeType || mime || 'audio/webm'); };
      rec.start();
    } catch (erro) { return encerrar(s, 'SEM_SUPORTE'); }
    s.fase = 'gravando';
    s.inicio = d.agora();
    s.limite = d.agendar(() => parar(s), MAX_GRAVACAO_MS);
    avisos.aoMicrofone('gravando');
  }

  function parar(s) {
    if (sessao !== s || s.fase !== 'gravando') return;
    s.fase = 'transcrevendo';
    s.duracao = d.agora() - s.inicio;
    d.desagendar(s.limite);
    try { s.rec.stop(); } catch (e) { encerrar(s, 'FALHA_GRAVACAO'); }
  }

  async function transcrever(s, tipo) {
    if (sessao !== s) return;
    // o navegador também para sozinho se o microfone for desconectado
    if (s.fase === 'gravando') { s.fase = 'transcrevendo'; s.duracao = d.agora() - s.inicio; }
    soltarMicrofone(s);
    if (s.duracao < MIN_GRAVACAO_MS) return encerrar(s, 'CURTO');
    const blob = new Blob(s.partes, { type: tipo });
    s.partes = [];
    if (!blob.size) return encerrar(s, 'VAZIO');
    avisos.aoMicrofone('transcrevendo');
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const corpo = await chamar({ acao: 'transcrever', audio_base64: paraBase64(bytes), audio_mime: tipo }, s.controle);
      if (sessao !== s) return;
      const texto = String((corpo && corpo.texto) || '').trim();
      if (!texto) return encerrar(s, 'NAO_ENTENDI');
      encerrar(s);
      avisos.aoTexto(texto);
    } catch (erro) { encerrar(s, erro instanceof ErroDeVoz ? erro.codigo : 'SERVICO'); }
  }

  function cancelarMicrofone() {
    const s = sessao;
    if (!s) return;
    encerrar(s);
    s.controle.abort();
    if (s.rec && s.rec.state !== 'inactive') { try { s.rec.stop(); } catch (e) { /* já parado */ } }
  }

  /* Um toque grava, o outro envia. Durante a transcrição o toque não faz nada. */
  function alternarMicrofone() {
    if (morto) return Promise.resolve();
    if (!sessao) return gravar();
    if (sessao.fase === 'abrindo') cancelarMicrofone(); else parar(sessao);
    return Promise.resolve();
  }

  // ---------------------------------------------------------------- narração

  /* Chamado dentro do toque em Ouvir: o iPhone só deixa tocar depois um elemento já usado no toque. */
  function destravar() {
    if (morto || audio || !d.Audio) return;
    audio = new d.Audio();
    audio.src = SILENCIO;
    try { const p = audio.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* tenta de novo na resposta */ }
  }

  function calar() {
    if (fala) fala.abort();
    fala = null;
    if (!audio) return;
    try { audio.pause(); } catch (e) { /* nada tocando */ }
    audio.src = '';
  }

  async function falar(textoCru) {
    calar();
    const texto = String(textoCru || '').trim().slice(0, MAX_TEXTO_FALA);
    if (morto || !texto) return;
    const minha = fala = new AbortController();
    try {
      const corpo = await chamar({ acao: 'falar', texto }, minha);
      if (fala !== minha) return;
      if (!corpo || !corpo.audio_base64) throw new ErroDeVoz('FALA_FALHOU');
      if (!audio) audio = new d.Audio();
      audio.src = 'data:' + (corpo.mime || 'audio/mpeg') + ';base64,' + corpo.audio_base64;
      await audio.play();
    } catch (erro) {
      if (fala !== minha) return; // interrompida de propósito
      fala = null;
      const codigo = erro instanceof ErroDeVoz ? erro.codigo : erro && erro.name === 'NotAllowedError' ? 'FALA_BLOQUEADA' : 'FALA_FALHOU';
      avisos.aoErro(MENSAGENS[codigo], codigo);
    }
  }

  return {
    alternarMicrofone, cancelarMicrofone, destravar, falar, calar,
    microfone: () => (sessao ? sessao.fase : null),
    destruir() {
      if (morto) return;
      cancelarMicrofone();
      calar();
      morto = true;
      audio = null;
    }
  };
}
