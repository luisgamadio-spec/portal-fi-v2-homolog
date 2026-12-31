/* Brabus Resultados v2 — voz: microfone (pergunta falada) e Ouvir (resposta narrada).
   Microfone: ditado ao vivo pelo reconhecimento de fala do navegador. Sem ele, grava e transcreve pela Edge Function
   brabus-v2-voz-2, que também narra. A voz e os modelos são fixos no servidor.
   A transcrição volta sozinha, sem esperar narração nem tela.
   `deps` permite testar sem navegador: { nav, seguro, Reconhecimento, Gravador, Audio, fetch, token, config, agendar, desagendar, agora }. */
export const FUNCAO = '/functions/v1/brabus-v2-voz-2';
export const MAX_GRAVACAO_MS = 30000;
export const MIN_GRAVACAO_MS = 500;
export const MAX_TEXTO_FALA = 900;
export const SILENCIO_FINAL_MS = 1500;   // depois de um trecho confirmado, este silêncio encerra o ditado
export const SILENCIO_PARCIAL_MS = 3000; // trecho ainda não confirmado: pode ser só uma pausa no meio da frase
export const ESPERA_FIM_MS = 2000;       // depois de parar, quanto se espera o navegador confirmar o fim
export const ESPERA_INICIO_MS = 15000;   // inclui o tempo de a pessoa responder ao pedido de permissão
export const ESPERA_MS = 45000;          // maior que o prazo total da função (35 s): o erro específico dela chega antes
const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
const SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

/* `codigo` que a brabus-v2-voz-2 devolve quando o ElevenLabs falha → o que a pessoa lê. */
const MOTIVOS = {
  CHAVE_AUSENTE: 'a chave do ElevenLabs não está configurada no servidor',
  CHAVE_RECUSADA: 'o ElevenLabs recusou a chave do servidor',
  SEM_PERMISSAO: 'a chave do ElevenLabs não tem permissão para isso',
  COTA: 'a cota do ElevenLabs acabou',
  OCUPADO: 'o ElevenLabs está com pedidos demais agora',
  MODELO: 'o ElevenLabs recusou o modelo configurado',
  RECUSADO: 'o ElevenLabs não aceitou o pedido',
  FORA: 'o ElevenLabs não respondeu',
  DEMORA: 'o ElevenLabs demorou demais para responder'
};
const porMotivo = (prefixo, inicio, fim) => Object.fromEntries(Object.entries(MOTIVOS).map(([k, m]) => [prefixo + k, inicio + m + fim]));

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
  ACESSO: 'Não consegui verificar o seu acesso agora. Tente de novo.',
  DITADO_CAPTURA: 'O reconhecimento de fala não captou o microfone: ele está ausente ou em uso por outro programa.',
  DITADO_SILENCIO: 'Não ouvi nenhuma fala. Toque no microfone e fale a pergunta.',
  DITADO_REDE: 'O reconhecimento de fala do navegador está sem conexão. Toque de novo no microfone para gravar a pergunta.',
  DITADO_SERVICO: 'O reconhecimento de fala não está liberado neste navegador. Toque de novo no microfone para gravar a pergunta.',
  DITADO_NAO_INICIOU: 'O reconhecimento de fala do navegador não iniciou. Toque de novo no microfone para gravar a pergunta.',
  DITADO_FALHOU: 'O reconhecimento de fala do navegador falhou. Toque de novo no microfone para gravar a pergunta.',
  REDE: 'Sem conexão com o serviço de voz. Confira a internet e tente de novo.',
  DEMOROU: 'O servidor de voz demorou demais para responder. Tente de novo.',
  SERVICO: 'O servidor de voz do portal (brabus-v2-voz-2) está indisponível. Escreva a pergunta.',
  FALA_INDISPONIVEL: 'O servidor de voz do portal (brabus-v2-voz-2) está indisponível. A resposta continua na tela.',
  FALA_BLOQUEADA: 'O navegador bloqueou o áudio. Toque em Ouvir de novo.',
  FALA_FALHOU: 'Não consegui tocar a resposta em áudio.',
  ...porMotivo('TRANSCREVER_', 'A transcrição falhou: ', '. Escreva a pergunta.'),
  ...porMotivo('FALAR_', 'A narração falhou: ', '. A resposta continua na tela.')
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

/* Erro do SpeechRecognition → código de MENSAGENS. */
export function erroDoDitado(nome) {
  switch (nome) {
    case 'not-allowed': return 'PERMISSAO';
    case 'audio-capture': return 'DITADO_CAPTURA';
    case 'no-speech': return 'DITADO_SILENCIO';
    case 'network': return 'DITADO_REDE';
    case 'service-not-allowed': case 'language-not-supported': return 'DITADO_SERVICO';
    default: return 'DITADO_FALHOU';
  }
}
/* Nestas falhas quem não serviu foi o reconhecimento do navegador: o próximo toque grava. */
const SEM_DITADO = ['DITADO_REDE', 'DITADO_SERVICO', 'DITADO_NAO_INICIOU', 'DITADO_FALHOU'];
/* Nestas, a gravação funcionou e o problema foi o som: não é motivo para voltar ao ditado que já falhou. */
const SOM_RUIM = ['CURTO', 'VAZIO', 'NAO_ENTENDI'];

/* Junta os trechos do reconhecimento. O Chrome do Android manda trechos cumulativos ("ranking", "ranking de lojas"):
   o que repete o começo substitui em vez de somar. */
export function textoDitado(resultados) {
  let texto = '', parcial = false;
  Array.from(resultados || []).forEach((r) => {
    const trecho = String((r[0] && r[0].transcript) || '').replace(/\s+/g, ' ').trim();
    if (!trecho) return;
    if (!r.isFinal) parcial = true;
    texto = !texto || (trecho + ' ').toLowerCase().startsWith(texto.toLowerCase() + ' ') ? trecho : texto + ' ' + trecho;
  });
  return { texto, parcial };
}

/* Status HTTP e `codigo` da função → código de MENSAGENS. */
export function erroDoServico(status, acao, codigo) {
  if (codigo === 'ACESSO') return codigo;
  if (Object.hasOwn(MOTIVOS, String(codigo))) return (acao === 'falar' ? 'FALAR_' : 'TRANSCREVER_') + codigo;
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
    nav: g.navigator, seguro: g.isSecureContext !== false, Gravador: g.MediaRecorder,
    Reconhecimento: g.SpeechRecognition || g.webkitSpeechRecognition, Audio: g.Audio,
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

/* avisos: { aoMicrofone('ouvindo' | 'gravando' | 'transcrevendo' | null), aoTexto(texto), aoErro(mensagem, codigo),
             aoParcial(texto) — o ditado até aqui; '' quando foi enviado ou cancelado. Numa falha ele não é apagado,
             aoErroFala(mensagem, codigo), aoFalando(true | false), pedidoAtual() } — de aoParcial em diante são opcionais;
             sem aoErroFala, a falha da narração também vai para aoErro */
export function criarVoz(avisos, deps) {
  const d = Object.assign(padroes(), deps || {});
  let semDitado = false;  // o reconhecimento do navegador falhou: o próximo toque grava
  let sessao = null;      // ditado, gravação ou transcrição em curso; trocar o objeto invalida tudo que ficou para trás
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
      if (!r.ok) {
        const falha = await r.json().catch(() => null); // só o `codigo` interessa, e só se for conhecido
        throw new ErroDeVoz(erroDoServico(r.status, corpo.acao, falha && falha.codigo));
      }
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

  const soltarMicrofone = (s) => {
    if (s.stream) s.stream.getTracks().forEach((t) => t.stop());
    s.stream = null;
    d.desagendar(s.limite); d.desagendar(s.silencio);
    if (s.ditado) { // sem ouvintes antes de abortar: resultado atrasado não é mais de ninguém
      const rec = s.ditado;
      s.ditado = rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
      try { rec.abort(); } catch (e) { /* já encerrado */ }
    }
  };

  function encerrar(s, codigo) {
    if (sessao !== s) return;
    if (SEM_DITADO.includes(codigo)) semDitado = true;
    else if (codigo && !s.ditado && !SOM_RUIM.includes(codigo)) semDitado = false; // a gravação também falhou: volta ao ditado
    soltarMicrofone(s);
    sessao = null;
    avisos.aoMicrofone(null);
    if (codigo) avisos.aoErro(MENSAGENS[codigo], codigo);
  }

  /* Ditado ao vivo. Termina por silêncio, novo toque, limite de tempo ou porque o navegador encerrou; sai uma vez só,
     porque quem conclui antes solta a sessão. Nunca recomeça sozinho. */
  function ditar() {
    const s = sessao = { fase: 'abrindo', ditado: null, texto: '', limite: 0, silencio: 0 };
    if (!d.seguro) return encerrar(s, 'INSEGURO');
    try {
      const rec = s.ditado = new d.Reconhecimento();
      rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
      rec.onstart = () => {
        if (sessao !== s || s.fase !== 'abrindo') return;
        s.fase = 'ouvindo';
        d.desagendar(s.limite);
        s.limite = d.agendar(() => pararDitado(s), MAX_GRAVACAO_MS);
        avisos.aoMicrofone('ouvindo');
      };
      rec.onresult = (e) => {
        if (sessao !== s) return;
        const { texto, parcial } = textoDitado(e.results);
        s.texto = texto; // vazio também vale: o navegador pode retirar um trecho provisório, e ele não pode ser enviado
        if (avisos.aoParcial) avisos.aoParcial(texto);
        if (s.fase !== 'ouvindo') return; // já parando: é só a confirmação do que foi dito
        d.desagendar(s.silencio);
        if (!texto) return; // nada a enviar: segue ouvindo até o limite de tempo
        s.silencio = d.agendar(() => pararDitado(s), parcial ? SILENCIO_PARCIAL_MS : SILENCIO_FINAL_MS);
      };
      rec.onerror = (e) => {
        const codigo = erroDoDitado(e && e.error);
        if (codigo === 'DITADO_SILENCIO' && s.texto) concluirDitado(s); else encerrar(s, codigo);
      };
      rec.onend = () => { if (s.fase === 'abrindo') encerrar(s, 'DITADO_FALHOU'); else concluirDitado(s); };
      s.limite = d.agendar(() => encerrar(s, 'DITADO_NAO_INICIOU'), ESPERA_INICIO_MS);
      rec.start();
    } catch (erro) { encerrar(s, 'DITADO_FALHOU'); }
  }

  function pararDitado(s) {
    if (sessao !== s || s.fase !== 'ouvindo') return;
    s.fase = 'encerrando';
    d.desagendar(s.limite); d.desagendar(s.silencio);
    s.limite = d.agendar(() => concluirDitado(s), ESPERA_FIM_MS); // se o navegador não avisar o fim, vale o que está na tela
    try { s.ditado.stop(); } catch (e) { concluirDitado(s); }
  }

  function concluirDitado(s) {
    if (sessao !== s) return;
    if (!s.texto) return encerrar(s, 'DITADO_SILENCIO');
    if (avisos.aoParcial) avisos.aoParcial('');
    encerrar(s);
    avisos.aoTexto(s.texto);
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
    if (s.texto && avisos.aoParcial) avisos.aoParcial('');
    encerrar(s);
    if (s.controle) s.controle.abort();
    if (s.rec && s.rec.state !== 'inactive') { try { s.rec.stop(); } catch (e) { /* já parado */ } }
  }

  /* Um toque ouve, o outro envia. Durante a transcrição o toque não faz nada. */
  function alternarMicrofone() {
    if (morto) return Promise.resolve();
    if (!sessao) {
      calarGlobal(); // a narração para antes de o microfone abrir
      if (!d.Reconhecimento || semDitado) return gravar();
      ditar();
    } else if (sessao.fase === 'abrindo') cancelarMicrofone();
    else if (sessao.fase === 'ouvindo') pararDitado(sessao);
    else parar(sessao);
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
    if (morto || !texto || sessao) return; // microfone em uso: a narração entraria na pergunta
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
