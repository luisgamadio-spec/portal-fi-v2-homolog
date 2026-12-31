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
  SERVICO: 'O serviço de voz está indisponível no momento. Escreva a pergunta.',
  FALA_INDISPONIVEL: 'O serviço de voz está indisponível no momento. A resposta continua na tela.',
  FALA_BLOQUEADA: 'O navegador bloqueou o áudio. Toque em Ouvir de novo.',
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
  return acao === 'falar' ? 'FALA_INDISPONIVEL' : 'SERVICO';
}

/* O que a voz lê: a medida principal, a variação, a frase, os alertas e o aviso. Mensagens (dúvida, recusa, erro) são lidas inteiras. */
export function textoParaFalar(estado) {
  if (!estado) return '';
  const t = estado.tela;
  const partes = t
    ? [t.heroi.cru == null ? t.heroi.rotulo : t.heroi.rotulo + ': ' + t.heroi.valor, t.variacao && t.variacao.fala, t.fala || t.frase]
      .concat((t.alertas || []).map((a) => a.texto), t.aviso)
    : [estado.mensagem];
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

// ------------------------------------------------------------------ player único

export const CHAVE_PLAYER = '__BRV2_AUDIO_SINGLETON';

/* UM player para a página inteira. Fica em globalThis porque o mesmo arquivo pode ser carregado duas vezes (com ?v=
   diferente) e cada cópia teria o seu. entrada.js usa o `calar` daqui sem precisar importar este módulo.
     falaId       sobe a cada fala, em qualquer instância, e nunca volta
     ativoFalaId  a única fala que pode tocar; 0 = silêncio */
function player() {
  const g = globalThis;
  if (!g[CHAVE_PLAYER]) {
    const p = g[CHAVE_PLAYER] = { audio: null, falaId: 0, ativoFalaId: 0, controle: null, avisar: null, calar: null };
    p.calar = () => {
      const { audio, controle, avisar } = p;
      p.ativoFalaId = 0;
      p.controle = p.avisar = null;
      if (controle) controle.abort();
      if (audio) {
        // sem ouvintes antes de parar: o pause e o src vazio disparam eventos que já não são de ninguém
        audio.onplaying = audio.onpause = audio.onended = audio.onerror = null;
        try { audio.pause(); } catch (e) { /* nada tocando */ }
        try { audio.currentTime = 0; } catch (e) { /* sem mídia carregada */ }
        audio.src = '';
      }
      if (avisar) avisar(false);
    };
  }
  return g[CHAVE_PLAYER];
}

/* Silêncio imediato: aborta a busca em curso, para e zera o player, e invalida qualquer resposta que ainda chegue. */
export function calarGlobal() { player().calar(); }

/* avisos: { aoMicrofone('gravando' | 'transcrevendo' | null), aoTexto(texto), aoErro(mensagem, codigo),
             aoErroFala(mensagem, codigo), aoFalando(true | false), pedidoAtual() } — os três últimos são opcionais;
             sem aoErroFala, a falha da narração também vai para aoErro */
export function criarVoz(avisos, deps) {
  const d = Object.assign(padroes(), deps || {});
  let sessao = null;      // gravação ou transcrição em curso; trocar o objeto invalida tudo que ficou para trás
  let morto = false;

  async function chamar(corpo, controle) {
    const cfg = d.config();
    let token = null;
    try { token = await d.token(); } catch (e) { token = null; }
    if (!token) throw new ErroDeVoz('SESSAO');
    const indisponivel = erroDoServico(0, corpo.acao);
    if (!cfg.supabaseUrl) throw new ErroDeVoz(indisponivel);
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
      // Função fora do ar responde 404 já na consulta de CORS, e o navegador entrega isso como falha de rede.
      // Só é falta de internet quando o próprio aparelho diz que está sem conexão.
      throw new ErroDeVoz(d.nav && d.nav.onLine === false ? 'REDE' : indisponivel);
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

  function elemento() {
    const p = player();
    if (!p.audio) p.audio = new d.Audio();
    return p.audio;
  }

  /* Chamado dentro do toque em Ouvir: o iPhone só deixa tocar depois um elemento já usado no toque. */
  function destravar() {
    if (morto || !d.Audio || player().ativoFalaId) return;
    const audio = elemento();
    audio.src = SILENCIO;
    try { const p = audio.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* tenta de novo na resposta */ }
  }

  /* Toca `texto` e cala o que estiver tocando ou a caminho, desta ou de outra instância.
     pedidoId: a pergunta que esta fala responde. Se a pergunta mudou enquanto o áudio vinha, ele é descartado. */
  async function falar(textoCru, pedidoId) {
    const p = player();
    p.calar();
    const texto = String(textoCru || '').trim().slice(0, MAX_TEXTO_FALA);
    if (morto || !texto) return;
    const falaId = p.ativoFalaId = ++p.falaId;
    const controle = p.controle = new AbortController();
    const vale = () => !morto && p.ativoFalaId === falaId && (pedidoId == null || !avisos.pedidoAtual || avisos.pedidoAtual() === pedidoId);

    let tocando = false;
    const avisar = p.avisar = (ativo) => {
      if (tocando === ativo) return;
      tocando = ativo;
      if (avisos.aoFalando) avisos.aoFalando(ativo);
    };
    // Fim da fala, por qualquer motivo. Só a fala ativa encerra; a que perdeu a vez já foi calada.
    const terminar = (codigo) => {
      if (p.ativoFalaId !== falaId) return;
      p.calar();
      if (codigo) (avisos.aoErroFala || avisos.aoErro)(MENSAGENS[codigo], codigo);
    };

    try {
      const corpo = await chamar({ acao: 'falar', texto }, controle);
      if (!vale()) return terminar();
      if (!corpo || !corpo.audio_base64) throw new ErroDeVoz('FALA_FALHOU');
      const audio = elemento();
      audio.onplaying = () => { if (vale()) avisar(true); else terminar(); };
      audio.onpause = () => avisar(false);   // pausa do aparelho (fone desconectado); se voltar, `playing` avisa de novo
      audio.onended = () => terminar();
      audio.onerror = () => terminar('FALA_FALHOU');
      audio.src = 'data:' + (corpo.mime || 'audio/mpeg') + ';base64,' + corpo.audio_base64;
      if (!vale()) return terminar(); // última conferência, colada no play
      await audio.play();
      if (!vale()) return terminar();
      if (!audio.paused) avisar(true);
    } catch (erro) {
      if (!vale()) return terminar(); // interrompida de propósito
      terminar(erro instanceof ErroDeVoz ? erro.codigo : erro && erro.name === 'NotAllowedError' ? 'FALA_BLOQUEADA' : 'FALA_FALHOU');
    }
  }

  return {
    alternarMicrofone, cancelarMicrofone, destravar, falar, calar: calarGlobal,
    microfone: () => (sessao ? sessao.fase : null),
    destruir() {
      if (morto) return;
      cancelarMicrofone();
      calarGlobal();
      morto = true;
    }
  };
}
