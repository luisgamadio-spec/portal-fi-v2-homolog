/* Brabus Resultados v2 — dono único do estado.
   Toda mudança passa por despachar(evento) → reduzir(estado, evento) → desenhar.
   Cada pergunta ganha um pedidoId; resposta de pedido antigo é descartada.
   Só um controlador vive no documento (window.__BRV2_CONTROLADOR); o substituído não pergunta nem fala.
   A tela só muda por ação da pessoa ou pela chegada da resposta que ela pediu. O único temporizador é o
   limite da leitura: sem ele, uma consulta que nunca volta deixaria o Perguntar desabilitado para sempre. O palco 3D só é importado quando for usado. */
import { ESTADOS } from './contratos.mjs?v=20261231v14';
import { interpretar } from './interpretar.mjs?v=20261231v14';
import { consultar, limparCache, prebuscar } from './consultar.mjs?v=20261231v14';
import { montar, veiculoDe } from './montar.mjs?v=20261231v14';
import { criarPalco as criarPalcoLeve, TEXTO_ABERTURA, TONS_CSS } from './palco2d.mjs?v=20261231v14';
import { criarGestorDePalco } from './modo.mjs?v=20261231v14';
import { criarVoz, textoParaFalar } from './voz.mjs?v=20261231v14';

const VERSAO_3D = '20261231v14';

const LIMITE_LEITURA_MS = 60000;

const INICIO = [
  { rotulo: 'Grupo neste mês', pergunta: 'Resultado do grupo neste mês' },
  { rotulo: 'Ranking de lojas', pergunta: 'Ranking de lojas neste mês' },
  { rotulo: 'Análise de modelos', pergunta: 'Análise de modelos neste mês' }
];

/* microfone: null, ESTADOS.OUVINDO ou ESTADOS.TRANSCREVENDO. Fica fora de `nome` porque gravar
   uma pergunta não apaga a resposta que está na tela.
   falada: pergunta falada que não pôde ser enviada na hora; espera num botão próprio até ser enviada ou descartada.
   aoVivo: o ditado em curso quando há rascunho no campo; aparece no mesmo lugar da falada. Sem rascunho, vai no campo.
   veiculo: o carro da pergunta em curso, para o SUV já estar em cena quando o Eclipse virar gráfico. */
export const estadoInicial = () => ({
  nome: ESTADOS.ABRINDO, pedidoId: 0, pergunta: '', veiculo: null, tela: null, mensagem: '', sugestoes: INICIO, ouvir: false, microfone: null, falada: '', aoVivo: '', leve: false, status: ''
});

const STATUS_MICROFONE = {
  [ESTADOS.OUVINDO]: 'Gravando. Toque no microfone de novo para enviar (até 30 segundos).',
  [ESTADOS.TRANSCREVENDO]: 'Transcrevendo a pergunta.'
};
const STATUS_DITADO = 'Ouvindo. Fale a pergunta: ela é enviada quando você parar (até 30 segundos).';
const STATUS_MODO = {
  lento: 'Modo leve ligado: o 3D ficou lento neste aparelho.',
  'falha-3d': 'Modo leve ligado: o 3D não abriu.',
  'sem-webgl': 'Modo leve ligado: este aparelho não abre o 3D.'
};

const comoSugestoes = (lista) => (lista || []).map((s) => (typeof s === 'string' ? { rotulo: s, pergunta: s } : s));

/* Máquina de estados pura. Evento desconhecido ou atrasado devolve o MESMO objeto. */
export function reduzir(estado, ev) {
  const ir = (nome, mais) => Object.assign({}, estado, { nome, tela: null, mensagem: '', status: '' }, mais);
  switch (ev.tipo) {
    case 'PRONTO':
      return estado.nome === ESTADOS.ABRINDO ? ir(ESTADOS.PRONTO) : estado;
    case 'PERGUNTAR':
      // pedidoId sobe em toda pergunta, inclusive nas que não consultam: assim qualquer busca pendente morre
      return ir(ESTADOS.BUSCANDO, { pedidoId: estado.pedidoId + 1, pergunta: ev.texto, veiculo: ev.veiculo || null, sugestoes: [] });
    case 'RESPOSTA':
    case 'DUVIDA':
    case 'RECUSA':
    case 'FORA_ESCOPO':
    case 'ERRO':
      if (ev.pedidoId !== estado.pedidoId || estado.nome !== ESTADOS.BUSCANDO) return estado;
      if (ev.tipo === 'RESPOSTA') return ir(ESTADOS.RESPOSTA, { tela: ev.tela, sugestoes: ev.tela.sugestoes });
      return ir(ESTADOS[ev.tipo], { mensagem: ev.mensagem, sugestoes: ev.sugestoes && ev.sugestoes.length ? comoSugestoes(ev.sugestoes) : INICIO });
    case 'ALTERNAR_OUVIR':
      return Object.assign({}, estado, { ouvir: !estado.ouvir, status: '' });
    case 'FALA_FALHOU': // o botão não pode dizer que está ouvindo se a voz não saiu
      return Object.assign({}, estado, { ouvir: false, status: ev.mensagem || '' });
    case 'MICROFONE':
      return Object.assign({}, estado, { microfone: ev.fase || null, aoVivo: '', status: ev.ditado ? STATUS_DITADO : STATUS_MICROFONE[ev.fase] || '' });
    case 'AO_VIVO':
      return Object.assign({}, estado, { aoVivo: ev.texto || '' });
    case 'FALADA':
      return Object.assign({}, estado, { falada: ev.texto || '', status: ev.mensagem || '' });
    case 'MODO':
      return Object.assign({}, estado, { leve: ev.leve, status: STATUS_MODO[ev.motivo] || estado.status });
    case 'STATUS':
      return Object.assign({}, estado, { status: ev.mensagem || '' });
    default:
      return estado;
  }
}

// ------------------------------------------------------------------ DOM

function el(tag, classe, texto, atributos) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  if (texto != null) n.textContent = texto;
  Object.keys(atributos || {}).forEach((k) => n.setAttribute(k, atributos[k]));
  return n;
}

function icone(caminhos) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  caminhos.forEach((d) => { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.appendChild(p); });
  return svg;
}

function casca() {
  const raiz = el('div', 'bv2Overlay', null, { id: 'bv2Raiz', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Brabus Resultados' });
  const app = el('div', 'bv2App');

  const topo = el('header', 'bv2Topo');
  const ouvir = el('button', 'bv2Botao bv2Ouvir', null, { type: 'button', 'aria-pressed': 'false' });
  const ouvirTexto = el('span', '', 'Ouvir');
  ouvir.append(icone(['M4 10v4h4l5 4V6L8 10z', 'M16 9.5a4 4 0 0 1 0 5']), ouvirTexto);
  const leve = el('button', 'bv2Botao bv2Leve', 'Modo leve', { type: 'button', 'aria-pressed': 'false', title: 'Troca o palco 3D por uma versão mais leve' });
  const fechar = el('button', 'bv2Botao', 'Fechar', { type: 'button' });
  const acoes = el('div', 'bv2Acoes');
  acoes.append(ouvir, leve, fechar);
  topo.append(el('span', 'bv2Marca', 'Brabus Resultados'), acoes);

  const meio = el('div', 'bv2Meio');
  const painel = el('section', 'bv2Painel', null, { 'aria-live': 'polite', 'aria-label': 'Resposta', tabindex: '0' }); // rola por dentro: precisa do teclado
  const palco = el('section', 'bv2Palco');
  const rotulos = el('div', 'bv2Rotulos');
  const convite = el('p', 'bv2Convite', TEXTO_ABERTURA);
  palco.append(rotulos, convite);
  // Um canvas não troca de 2D para WebGL: cada palco recebe o seu e o anterior sai.
  const novoCanvas = () => {
    palco.querySelectorAll('canvas').forEach((c) => c.remove());
    const canvas = el('canvas', 'bv2Canvas', null, { 'aria-hidden': 'true' });
    palco.prepend(canvas);
    return canvas;
  };
  meio.append(painel, palco);

  const doca = el('footer', 'bv2Doca');
  const status = el('p', 'bv2Status', '', { role: 'status' });
  // Recolhidas: a lista só aparece quando a pessoa toca em "Perguntas sugeridas".
  const verSugestoes = el('button', 'bv2VerSugestoes', 'Perguntas sugeridas', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'bv2Sugestoes' });
  const sugestoes = el('div', 'bv2Sugestoes', null, { id: 'bv2Sugestoes', role: 'group', 'aria-label': 'Perguntas sugeridas' });
  const form = el('form', 'bv2Form');
  const campo = el('input', 'bv2Campo', null, { type: 'text', maxlength: '220', autocomplete: 'off', enterkeyhint: 'send', placeholder: 'Pergunte sobre lojas, modelos, planos ou seguro', 'aria-label': 'Pergunta' });
  const mic = el('button', 'bv2Mic', null, { type: 'button', 'aria-label': 'Perguntar por voz', 'aria-pressed': 'false' });
  mic.append(icone(['M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z', 'M6 11a6 6 0 0 0 12 0', 'M12 17v4']));
  const enviarBotao = el('button', 'bv2Enviar', 'Perguntar', { type: 'submit' });
  form.append(campo, mic, enviarBotao);
  const linha = el('div', 'bv2DocaLinha');
  linha.append(verSugestoes, el('span', 'bv2Mais', 'Role para ver mais', { 'aria-hidden': 'true' }));
  const falada = el('div', 'bv2Falada', null, { role: 'group', 'aria-label': 'Pergunta falada' });
  const faladaTexto = el('p', ''), faladaEnviar = el('button', 'bv2Botao', 'Enviar', { type: 'button', 'aria-label': 'Enviar a pergunta falada' });
  const faladaDescartar = el('button', 'bv2Botao', 'Descartar', { type: 'button', 'aria-label': 'Descartar a pergunta falada' });
  falada.append(faladaTexto, faladaEnviar, faladaDescartar);
  doca.append(status, linha, sugestoes, falada, form);

  app.append(topo, meio, doca);
  raiz.append(app);
  return { raiz, meio, painel, novoCanvas, rotulos, convite, status, verSugestoes, sugestoes, falada, faladaTexto, faladaEnviar, faladaDescartar, form, campo, mic, enviarBotao, ouvir, leve, fechar };
}

const SETAS = { subindo: '▲', caindo: '▼', estavel: '●' };
const DIRECAO_POR_EXTENSO = { subindo: 'subindo', caindo: 'caindo', estavel: 'estável' };

function comCru(no, cru) {
  if (cru != null) no.setAttribute('data-cru', String(cru));
  return no;
}

/* Seta + texto. A direção também vai escrita para leitor de tela: a cor e a seta nunca informam sozinhas. */
function sinal(classe, direcao, texto) {
  const no = el('span', classe + ' bv2Sinal ' + direcao);
  no.append(el('i', '', SETAS[direcao], { 'aria-hidden': 'true' }), el('span', 'bv2SoLeitor', DIRECAO_POR_EXTENSO[direcao] + ' '), el('span', '', texto));
  return no;
}

/* A variação e, pequeno ao lado ou abaixo, o valor do período anterior: "▼ −20,0%  nov: 100". */
function comparacao(classe, item, quando) {
  const no = el('span', 'bv2Comparacao');
  no.append(sinal(classe, item.direcao, item.variacao));
  if (item.anterior && quando) no.append(el('span', 'bv2Anterior', quando + ': ' + item.anterior));
  return no;
}

function blocoHeroi(tela) {
  const caixa = el('header', 'bv2Topico bv2BlocoHeroi');
  caixa.append(el('h1', 'bv2Titulo', tela.titulo), el('p', 'bv2HeroiRotulo', tela.heroi.rotulo), comCru(el('p', 'bv2Heroi', tela.heroi.valor), tela.heroi.cru));
  if (tela.variacao) {
    const linha = el('p', 'bv2Variacao', null, { 'data-direcao': tela.variacao.direcao });
    const contra = el('span', 'bv2VariacaoContra', tela.variacao.contra);
    if (tela.variacao.contra && tela.variacao.anterior) contra.append(el('span', 'bv2VariacaoAnterior', ' (' + tela.variacao.anterior + ')'));
    linha.append(sinal('bv2VariacaoValor', tela.variacao.direcao, tela.variacao.valor), contra);
    caixa.append(comCru(linha, tela.variacao.cru));
  }
  if (tela.frase) caixa.append(el('p', 'bv2Frase', tela.frase));
  return caixa;
}

function blocoKpis(kpis, quando) {
  const lista = el('dl', 'bv2Topico bv2Kpis');
  kpis.forEach((k) => {
    const item = el('div', 'bv2Kpi'), valor = el('dd', 'bv2KpiValor');
    valor.append(comCru(el('strong', '', k.valor), k.cru));
    if (k.variacao && k.direcao) valor.append(comparacao('bv2KpiVariacao', k, quando));
    item.append(el('dt', '', k.rotulo), valor);
    lista.append(item);
  });
  return lista;
}

function blocoAlertas(alertas) {
  const lista = el('ul', 'bv2Topico bv2Alertas', null, { 'aria-label': 'Destaques e alertas' });
  alertas.forEach((a) => lista.append(el('li', 'bv2Alerta ' + a.tipo, a.texto)));
  return lista;
}

function blocoTendencia(t) {
  const caixa = el('section', 'bv2Topico bv2Tendencia'), titulo = el('h2', 'bv2Subtitulo', t.rotulo), meses = el('ol', 'bv2Meses');
  titulo.append(el('span', '', t.medida));
  t.meses.forEach((m) => {
    const item = el('li', 'bv2Mes' + (m.atual ? ' atual' : '')), cabeca = el('p', 'bv2MesNome', m.nome);
    if (m.direcao) cabeca.append(sinal('bv2MesSinal', m.direcao, ''));
    item.append(cabeca, comCru(el('strong', 'bv2MesValor', m.valor), m.cru), el('p', 'bv2MesApoio', m.apoio), el('p', 'bv2MesPeriodo', m.periodo));
    meses.append(item);
  });
  caixa.append(titulo, meses);
  return caixa;
}

function blocoDetalhe(b, quando) {
  const caixa = el('section', 'bv2Topico bv2Detalhe'), lista = el('ul', 'bv2Linhas');
  b.linhas.forEach((l) => {
    const item = el('li', 'bv2Linha' + (l.destaque ? ' destaque' : '')), cabeca = el('div', 'bv2LinhaTopo'), pe = el('div', 'bv2LinhaPe');
    cabeca.append(el('span', 'bv2LinhaNome', l.nome), comCru(el('strong', '', l.valor), l.cru));
    const apoio = el('span', 'bv2Apoio');
    l.apoio.forEach((texto, i) => {
      const medida = el('span', 'bv2Medida', texto);
      const anterior = l.apoioAnterior[i];
      if (quando && anterior) medida.append(el('span', 'bv2ApoioAnterior', ' (' + quando + ': ' + anterior + ')'));
      apoio.append(medida);
    });
    pe.append(apoio);
    if (l.variacao && l.direcao) pe.append(comparacao('bv2LinhaSinal', l, quando));
    const trilho = el('div', 'bv2Trilho', null, { 'aria-hidden': 'true' }), barra = el('i', '');
    barra.style.width = (l.parte * 100).toFixed(1) + '%';
    trilho.append(barra);
    item.append(cabeca, pe, trilho);
    lista.append(item);
  });
  caixa.append(el('h2', 'bv2Subtitulo', b.titulo), lista);
  return caixa;
}

/* Tudo de uma vez, na ordem em que se lê: resultado, KPIs, o que merece atenção, três meses e o detalhamento. */
function desenharPainel(painel, e) {
  // Abertura: sem resposta e sem saudação. O CSS recolhe o painel e a forma ocupa o palco inteiro.
  const abertura = e.nome === ESTADOS.ABRINDO || e.nome === ESTADOS.PRONTO;
  painel.setAttribute('tabindex', abertura ? '-1' : '0');
  if (abertura) { painel.replaceChildren(); return; }
  const nos = [];
  const tela = e.tela;
  if (tela) {
    nos.push(blocoHeroi(tela));
    if (tela.kpis.length) nos.push(blocoKpis(tela.kpis, tela.periodoAnterior));
    if (tela.alertas.length) nos.push(blocoAlertas(tela.alertas));
    if (tela.tendencia3m) nos.push(blocoTendencia(tela.tendencia3m));
    if (tela.detalhes.length) {
      const caixa = el('div', 'bv2Detalhes'); // grade própria: um bloco só ocupa a largura toda
      caixa.append(...tela.detalhes.map((b) => blocoDetalhe(b, tela.periodoAnterior)));
      nos.push(caixa);
    }
    if (tela.aviso) nos.push(el('p', 'bv2Aviso', tela.aviso));
  } else {
    const textos = {
      [ESTADOS.BUSCANDO]: ['', 'Analisando: ' + e.pergunta],
      [ESTADOS.DUVIDA]: [e.pergunta, e.mensagem],
      [ESTADOS.RECUSA]: ['', e.mensagem],
      [ESTADOS.FORA_ESCOPO]: [e.pergunta, e.mensagem],
      [ESTADOS.ERRO]: [e.pergunta, e.mensagem]
    }[e.nome] || ['', ''];
    if (textos[0]) nos.push(el('p', 'bv2Titulo', textos[0]));
    nos.push(el('h1', 'bv2Mensagem', textos[1]));
    if (e.nome === ESTADOS.BUSCANDO) nos.push(el('i', 'bv2Barra', null, { 'aria-hidden': 'true' }));
  }
  painel.replaceChildren(...nos);
  painel.scrollTop = 0;
}

/* Rótulos do gráfico: criados uma vez por resposta. Depois disso só mudam de
   lugar, e apenas quando a janela muda de tamanho. */
function criarRotulos(caixa, tela) {
  if (!tela || !tela.itens.length) { caixa.replaceChildren(); return []; }
  const proporcao = tela.forma === 'proporcao';
  const lista = tela.itens.map((item, i) => {
    const valor = el('div', 'bv2Rotulo' + (item.heroi ? ' heroi' : ''));
    const nome = el('div', 'bv2RotuloNome');
    if (proporcao) {
      const cor = el('i', 'bv2Cor');
      cor.style.background = TONS_CSS[Math.min(i, TONS_CSS.length - 1)];
      nome.append(cor);
    }
    nome.append(el('span', '', item.nome));
    const texto = el('strong', '', item.texto);
    if (proporcao) { valor.append(nome, texto); return { valor, nome: null }; }
    valor.append(texto);
    return { valor, nome };
  });
  caixa.replaceChildren(...lista.flatMap((r) => [r.valor, r.nome].filter(Boolean)));
  return lista;
}

function posicionarRotulos(lista, medidas) {
  if (!medidas) return;
  lista.forEach((r, i) => {
    const b = medidas.barras[i];
    if (!b) return;
    r.valor.style.left = r.valor.style.top = '0';
    r.valor.style.width = b.rotuloW + 'px';
    r.valor.style.transform = 'translate(' + (b.rotuloX - b.rotuloW / 2) + 'px,' + b.rotuloY + 'px)' + (r.nome ? ' translateY(-100%)' : '');
    if (r.nome) {
      r.nome.style.width = b.rotuloW + 'px';
      r.nome.style.transform = 'translate(' + (b.rotuloX - b.rotuloW / 2) + 'px,' + b.nomeY + 'px)';
    }
  });
}

// ------------------------------------------------------------------ controlador

/* opcoes: { aoFechar(), aoEncerrar(), rotaAtiva(), deps, depsVoz, hoje(), urlCarro } */
export function abrir(opcoes) {
  const op = opcoes || {};
  if (window.__BRV2_CONTROLADOR) window.__BRV2_CONTROLADOR.fechar(false); // inclusive o de outra cópia deste arquivo
  const dom = casca();
  const focoAntes = document.activeElement;
  let estado = estadoInicial();
  let rotulos = [], fechado = false, falando = false;
  const vivo = () => !fechado && window.__BRV2_CONTROLADOR === eu;

  const gestor = criarGestorDePalco({
    novoCanvas: dom.novoCanvas,
    criarLeve: (canvas, extras) => criarPalcoLeve(canvas, Object.assign({ urlCarro: op.urlCarro }, extras)),
    carregar3d: (sinal) => import('./palco3d.mjs?v=' + VERSAO_3D).then((m) => m.carregar(sinal)),
    reduzido: () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    aoMedir: (m) => posicionarRotulos(rotulos, m),
    aoModo: (m) => despachar({ tipo: 'MODO', leve: m.leve, motivo: m.motivo }),
    aoSemPalco: () => dom.raiz.classList.add('bv2SemPalco') // sem canvas, a resposta em texto continua valendo
  });

  /* O ditado aparece no campo só quando ele estava vazio; aí o campo fica travado até o fim, para a fala não disputar com
     a digitação. Com rascunho, aparece em "Você falou" e o campo segue livre. */
  let ditadoNoCampo = false;
  const FASES = { ouvindo: ESTADOS.OUVINDO, gravando: ESTADOS.OUVINDO, transcrevendo: ESTADOS.TRANSCREVENDO };
  const voz = criarVoz({
    aoMicrofone: (fase) => {
      const ouvido = estado.aoVivo;
      if (fase === 'ouvindo') ditadoNoCampo = !dom.campo.value.trim();
      dom.campo.readOnly = fase === 'ouvindo' && ditadoNoCampo;
      despachar({ tipo: 'MICROFONE', fase: FASES[fase] || null, ditado: fase === 'ouvindo' });
      if (!fase && ouvido) despachar({ tipo: 'FALADA', texto: ouvido }); // numa falha, o que já foi ouvido fica para enviar
    },
    aoParcial: (texto) => {
      const visivel = texto.slice(0, 220);
      if (!ditadoNoCampo) { despachar({ tipo: 'AO_VIVO', texto: visivel }); return; }
      dom.campo.value = visivel;
      dom.campo.scrollLeft = dom.campo.scrollWidth; // as últimas palavras à vista
    },
    /* A voz nunca apaga o que a pessoa digitou. Com o campo vazio (ou com o mesmo texto) a falada vai
       direto. Com um rascunho, ou com outra pergunta em análise, ela espera no próprio botão. */
    aoTexto: (texto) => {
      const falada = texto.slice(0, 220), rascunho = dom.campo.value.trim(), analisando = estado.nome === ESTADOS.BUSCANDO;
      if (!analisando && (!rascunho || rascunho === falada)) { enviar(falada); return; }
      despachar({
        tipo: 'FALADA', texto: falada,
        mensagem: (rascunho ? 'Seu texto continua no campo. ' : '') + (analisando ? 'Envie a pergunta falada quando a análise atual terminar.' : 'A pergunta falada está pronta para enviar.')
      });
    },
    aoErro: (mensagem) => despachar({ tipo: 'STATUS', mensagem }),
    aoErroFala: (mensagem) => despachar({ tipo: 'FALA_FALHOU', mensagem }),
    aoFalando: (ativo) => { falando = ativo; manterVivo(); },
    pedidoAtual: () => (vivo() ? estado.pedidoId : null)
  }, op.depsVoz);

  /* A cena não para enquanto a voz toca nem enquanto a resposta não chega. Quem diz que a voz toca é o próprio player. */
  function manterVivo() {
    dom.raiz.setAttribute('data-falando', String(falando));
    gestor.definirFalando(falando || estado.nome === ESTADOS.BUSCANDO);
  }

  /* Ouvir ligado lê a resposta atual e as próximas. Pergunta nova ou Ouvir desligado cala na hora. */
  function narrar(antes) {
    const mudouTela = antes.nome !== estado.nome || antes.pedidoId !== estado.pedidoId || antes.tela !== estado.tela;
    if (!estado.ouvir) { if (antes.ouvir) voz.calar(); return; }
    if (antes.ouvir && !mudouTela) return;
    if (voz.microfone()) return; // microfone em uso: a narração entraria na gravação; a resposta fica só na tela
    const texto = textoParaFalar(estado);
    if (texto) voz.falar(texto, estado.pedidoId); else if (antes.ouvir) voz.calar();
  }

  function desenhar(antes) {
    dom.raiz.setAttribute('data-estado', estado.nome);
    dom.status.textContent = estado.status;
    dom.ouvir.setAttribute('aria-pressed', String(estado.ouvir));
    dom.enviarBotao.disabled = estado.nome === ESTADOS.BUSCANDO;
    dom.leve.setAttribute('aria-pressed', String(estado.leve));
    dom.raiz.setAttribute('data-modo', estado.leve ? 'leve' : '3d');
    const gravando = estado.microfone === ESTADOS.OUVINDO;
    dom.mic.setAttribute('aria-pressed', String(gravando));
    dom.mic.setAttribute('aria-label', gravando ? 'Parar e enviar a pergunta' : 'Perguntar por voz');
    dom.mic.setAttribute('aria-disabled', String(estado.microfone === ESTADOS.TRANSCREVENDO || !!estado.falada));
    const falada = estado.aoVivo || estado.falada;
    dom.falada.hidden = !falada;
    dom.faladaTexto.textContent = falada && 'Você falou: ' + falada;
    dom.faladaEnviar.disabled = dom.enviarBotao.disabled || !!estado.aoVivo;
    dom.faladaDescartar.disabled = !!estado.aoVivo; // ditado em curso: quem encerra é o microfone ou o Esc
    // Ouvir, microfone, pergunta falada e modo mexem só nos próprios botões e no status; a resposta fica como está.
    if (antes && antes.nome === estado.nome && antes.pedidoId === estado.pedidoId && antes.tela === estado.tela) return;

    desenharPainel(dom.painel, estado);
    const abertura = estado.nome === ESTADOS.ABRINDO || estado.nome === ESTADOS.PRONTO;
    dom.convite.hidden = !abertura;
    dom.meio.scrollTop = 0; // no celular quem rola é a página inteira da resposta
    dom.painel.setAttribute('aria-busy', String(estado.nome === ESTADOS.BUSCANDO));
    dom.sugestoes.replaceChildren(...estado.sugestoes.map((s) => el('button', 'bv2Sugestao', s.rotulo, { type: 'button', 'data-pergunta': s.pergunta })));
    // Dúvida e erro pedem uma escolha para seguir, então a lista já vem aberta; no resto, só com o toque.
    const escolher = estado.sugestoes !== INICIO && (estado.nome === ESTADOS.DUVIDA || estado.nome === ESTADOS.ERRO);
    dom.verSugestoes.hidden = escolher || !estado.sugestoes.length;
    abrirSugestoes(escolher);
    rotulos = criarRotulos(dom.rotulos, estado.tela);
    if (estado.tela && estado.tela.forma !== 'carro') gestor.grafico(estado.tela.forma, estado.tela.itens);
    else if (!estado.tela && (estado.nome === ESTADOS.ABRINDO || estado.nome === ESTADOS.PRONTO)) gestor.forma();
    else gestor.carro(estado.tela ? estado.tela.veiculo : estado.veiculo);
    manterVivo();
    marcarRolagem();
  }

  /* Avisa, por data-mais, que há resposta abaixo da dobra. Rola o meio (celular) ou o painel (telas em duas colunas). */
  function marcarRolagem() {
    const mais = estado.nome === ESTADOS.RESPOSTA && [dom.meio, dom.painel].some((n) => n.scrollHeight - n.clientHeight - n.scrollTop > 8);
    dom.raiz.setAttribute('data-mais', String(mais));
  }

  function abrirSugestoes(abertas) {
    dom.sugestoes.hidden = !abertas;
    dom.verSugestoes.setAttribute('aria-expanded', String(abertas));
  }

  /* Tudo que a pessoa envia passa por aqui: digitado, Enter, sugestão ou voz. O campo limpa na hora, salvo quando
     `manterCampo` diz que há nele um rascunho de outra pergunta. Durante uma análise nenhum envio dispara outra. */
  function enviar(textoCru, manterCampo) {
    if (!vivo() || estado.nome === ESTADOS.BUSCANDO) return;
    const texto = String(textoCru == null ? '' : textoCru).trim();
    if (!texto) { dom.campo.focus(); return; }
    if (!manterCampo) dom.campo.value = '';
    // No celular o foco vai para a resposta, o que recolhe o teclado; no computador fica no campo, pronto para a próxima.
    const toque = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (!toque) dom.campo.focus({ preventScroll: true });
    perguntar(texto);
    if (toque) dom.painel.focus({ preventScroll: true });
  }

  /* A leitura com prazo. No estouro o cache sai junto: ele guarda a promessa que não voltou. */
  function lerComPrazo(pedido) {
    let prazo = 0;
    const limite = new Promise((_, falhar) => {
      prazo = setTimeout(() => { limparCache(); falhar(Object.assign(new Error('Leitura sem resposta'), { state: 'DEMOROU' })); }, LIMITE_LEITURA_MS);
    });
    return Promise.race([consultar(pedido, op.deps), limite]).finally(() => clearTimeout(prazo));
  }

  function despachar(evento) {
    if (!vivo()) return estado;
    const antes = estado;
    estado = reduzir(estado, evento);
    if (estado !== antes) { desenhar(antes); narrar(antes); }
    return estado;
  }

  async function perguntar(textoCru) {
    const texto = String(textoCru == null ? '' : textoCru).trim();
    if (!vivo()) return estado;
    if (!texto) { dom.campo.focus(); return estado; }
    voz.cancelarMicrofone(); // perguntou por escrito: a gravação em curso não vale mais
    voz.calar();             // pergunta nova: a resposta anterior se cala antes de qualquer outra coisa
    let pedido = null, falha = null;
    try {
      pedido = interpretar(texto, op.hoje ? op.hoje() : new Date(), { adapter: (op.deps && op.deps.adapter) || window.NX_DASHBI_ADAPTER });
    } catch (erro) { falha = erro; }
    const veiculo = pedido && pedido.tipo === 'analise' ? veiculoDe(pedido) : null;
    const pedidoId = despachar({ tipo: 'PERGUNTAR', texto, veiculo }).pedidoId;
    try {
      if (falha) throw falha;
      if (pedido.tipo === 'recusa') return despachar({ tipo: 'RECUSA', pedidoId, mensagem: pedido.mensagem });
      if (pedido.tipo === 'fora_escopo') return despachar({ tipo: 'FORA_ESCOPO', pedidoId, mensagem: pedido.mensagem });
      if (pedido.tipo === 'duvida') return despachar({ tipo: 'DUVIDA', pedidoId, mensagem: pedido.mensagem, sugestoes: pedido.opcoes });
      const dados = await lerComPrazo(pedido);
      if (!vivo() || pedidoId !== estado.pedidoId) return estado;
      return despachar({ tipo: 'RESPOSTA', pedidoId, tela: montar(dados) });
    } catch (erro) {
      const sessao = erro && erro.state === 'SESSION_EXPIRED';
      return despachar({
        tipo: 'ERRO', pedidoId,
        mensagem: sessao ? 'Sua sessão expirou. Entre de novo no portal.' : erro && erro.state === 'DEMOROU' ? 'A Análise Geral demorou demais para responder.' : 'Não consegui ler a Análise Geral agora.',
        sugestoes: sessao ? [] : [{ rotulo: 'Tentar de novo', pergunta: texto }]
      });
    }
  }

  function fechar(navegar) {
    if (fechado) return;
    fechado = true;
    window.removeEventListener('hashchange', aoTrocarRota);
    document.removeEventListener('keydown', aoTeclar, true);
    document.removeEventListener('focusin', aoFocar);
    if (observador) observador.disconnect();
    voz.destruir();
    gestor.destruir();
    dom.raiz.remove();
    if (window.__BRV2_CONTROLADOR === eu) window.__BRV2_CONTROLADOR = null;
    document.body.classList.remove('bv2Aberto');
    limparCache();
    if (focoAntes && focoAntes.isConnected && focoAntes.focus) focoAntes.focus({ preventScroll: true });
    if (op.aoEncerrar) op.aoEncerrar();
    if (navegar && op.aoFechar) op.aoFechar();
  }

  function aoTrocarRota() {
    const ativa = op.rotaAtiva ? op.rotaAtiva() : /^#\/resultado-mes\b/.test(location.hash);
    if (!ativa) fechar(false);
  }

  // O shell foca o conteúdo da rota depois de abrir; com a tela cheia aberta, o foco volta ao campo.
  function aoFocar(e) {
    if (!dom.raiz.contains(e.target)) dom.campo.focus({ preventScroll: true });
  }

  function aoTeclar(e) {
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (voz.microfone()) voz.cancelarMicrofone(); else fechar(true); // com o microfone aberto, Esc só desiste da fala
      return;
    }
    if (e.key !== 'Tab') return;
    const alvos = Array.from(dom.raiz.querySelectorAll('button, input')).filter((n) => !n.disabled && n.getClientRects().length);
    const primeiro = alvos[0], ultimo = alvos[alvos.length - 1];
    if (!dom.raiz.contains(document.activeElement)) { e.preventDefault(); primeiro.focus(); }
    else if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }

  dom.form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (['ouvindo', 'encerrando', 'gravando'].includes(voz.microfone())) voz.alternarMicrofone(); // Perguntar durante a fala envia o que foi falado
    else enviar(dom.campo.value);
  });
  dom.sugestoes.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pergunta]');
    if (b) enviar(b.getAttribute('data-pergunta'));
  });
  dom.faladaEnviar.addEventListener('click', () => {
    const texto = estado.falada;
    despachar({ tipo: 'FALADA' });
    enviar(texto, true);
  });
  dom.faladaDescartar.addEventListener('click', () => {
    despachar({ tipo: 'FALADA' });
    dom.mic.focus({ preventScroll: true }); // o botão tocado sumiu; no microfone o teclado do celular não abre
  });
  dom.meio.addEventListener('scroll', marcarRolagem, { passive: true });
  dom.painel.addEventListener('scroll', marcarRolagem, { passive: true });
  const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(marcarRolagem) : null;
  if (observador) { observador.observe(dom.meio); observador.observe(dom.painel); }
  dom.verSugestoes.addEventListener('click', () => abrirSugestoes(dom.sugestoes.hidden));
  dom.ouvir.addEventListener('click', () => { if (!estado.ouvir) voz.destravar(); despachar({ tipo: 'ALTERNAR_OUVIR' }); });
  dom.mic.addEventListener('click', () => {
    // Uma pergunta falada por vez: a que espera só sai por Enviar ou Descartar, nunca trocada por outra.
    if (estado.falada && !voz.microfone()) { despachar({ tipo: 'STATUS', mensagem: 'Envie ou descarte a pergunta falada antes de falar outra.' }); return; }
    voz.calar(); // a narração não entra na gravação
    voz.alternarMicrofone();
  });
  dom.leve.addEventListener('click', () => { gestor.alternar(); });
  dom.fechar.addEventListener('click', () => fechar(true));
  window.addEventListener('hashchange', aoTrocarRota);
  document.addEventListener('keydown', aoTeclar, true);
  document.addEventListener('focusin', aoFocar);

  const eu = {
    raiz: dom.raiz,
    despachar,
    perguntar,
    fechar,
    estado: () => estado,
    palco: () => gestor.palco(),
    falando: () => falando,
    animando: () => gestor.animando(),     // há quadros sendo desenhados agora
    transicoes: () => gestor.transicoes()  // quantas trocas de cena já se animaram nesta abertura
  };
  window.__BRV2_CONTROLADOR = eu;

  document.body.appendChild(dom.raiz);
  document.body.classList.add('bv2Aberto');
  desenhar(null);
  dom.campo.focus({ preventScroll: true });
  despachar({ tipo: 'PRONTO' });
  gestor.iniciar(); // depois do PRONTO, que limpa o status: o motivo do modo leve precisa aparecer
  prebuscar(op.hoje ? op.hoje() : new Date(), op.deps); // sem esperar: a tela já aceita perguntas

  return eu;
}
