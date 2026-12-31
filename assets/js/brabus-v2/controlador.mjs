/* Brabus Resultados v2 — dono único do estado.
   Toda mudança passa por despachar(evento) → reduzir(estado, evento) → desenhar.
   Cada pergunta ganha um pedidoId; resposta de pedido antigo é descartada.
   Não existe temporizador aqui: a tela só muda por ação da pessoa ou pela
   chegada da resposta que ela pediu. */
import { ESTADOS } from './contratos.mjs?v=20261230v2';
import { interpretar } from './interpretar.mjs?v=20261230v2';
import { consultar, limparCache } from './consultar.mjs?v=20261230v2';
import { montar } from './montar.mjs?v=20261230v2';
import { criarPalco, TONS_CSS } from './palco2d.mjs?v=20261230v2';

const INICIO = [
  { rotulo: 'Grupo neste mês', pergunta: 'Resultado do grupo neste mês' },
  { rotulo: 'Ranking de lojas', pergunta: 'Ranking de lojas neste mês' },
  { rotulo: 'Análise de modelos', pergunta: 'Análise de modelos neste mês' }
];

export const estadoInicial = () => ({
  nome: ESTADOS.ABRINDO, pedidoId: 0, pergunta: '', tela: null, mensagem: '', sugestoes: INICIO, ouvir: false, status: ''
});

const comoSugestoes = (lista) => (lista || []).map((s) => (typeof s === 'string' ? { rotulo: s, pergunta: s } : s));

/* Máquina de estados pura. Evento desconhecido ou atrasado devolve o MESMO objeto. */
export function reduzir(estado, ev) {
  const ir = (nome, mais) => Object.assign({}, estado, { nome, tela: null, mensagem: '', status: '' }, mais);
  switch (ev.tipo) {
    case 'PRONTO':
      return estado.nome === ESTADOS.ABRINDO ? ir(ESTADOS.PRONTO) : estado;
    case 'PERGUNTAR':
      // pedidoId sobe em toda pergunta, inclusive nas que não consultam: assim qualquer busca pendente morre
      return ir(ESTADOS.BUSCANDO, { pedidoId: estado.pedidoId + 1, pergunta: ev.texto, sugestoes: [] });
    case 'RESPOSTA':
    case 'DUVIDA':
    case 'RECUSA':
    case 'FORA_ESCOPO':
    case 'ERRO':
      if (ev.pedidoId !== estado.pedidoId || estado.nome !== ESTADOS.BUSCANDO) return estado;
      if (ev.tipo === 'RESPOSTA') return ir(ESTADOS.RESPOSTA, { tela: ev.tela, sugestoes: ev.tela.sugestoes });
      return ir(ESTADOS[ev.tipo], { mensagem: ev.mensagem, sugestoes: ev.sugestoes && ev.sugestoes.length ? comoSugestoes(ev.sugestoes) : INICIO });
    case 'ALTERNAR_OUVIR':
      return Object.assign({}, estado, {
        ouvir: !estado.ouvir,
        status: !estado.ouvir ? 'Ouvir ligado. A narração ainda não está disponível nesta versão.' : 'Ouvir desligado.'
      });
    case 'MICROFONE':
      return Object.assign({}, estado, { status: 'A pergunta por voz ainda não está disponível nesta versão. Escreva a pergunta.' });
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
  const raiz = el('div', 'bv2Overlay', null, { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Brabus Resultados' });
  const app = el('div', 'bv2App');

  const topo = el('header', 'bv2Topo');
  const ouvir = el('button', 'bv2Botao bv2Ouvir', null, { type: 'button', 'aria-pressed': 'false' });
  const ouvirTexto = el('span', '', 'Ouvir: desligado');
  ouvir.append(icone(['M4 10v4h4l5 4V6L8 10z', 'M16 9.5a4 4 0 0 1 0 5']), ouvirTexto);
  const fechar = el('button', 'bv2Botao', 'Fechar', { type: 'button' });
  const acoes = el('div', 'bv2Acoes');
  acoes.append(ouvir, fechar);
  topo.append(el('span', 'bv2Marca', 'Brabus Resultados'), acoes);

  const meio = el('div', 'bv2Meio');
  const painel = el('section', 'bv2Painel', null, { 'aria-live': 'polite' });
  const palco = el('section', 'bv2Palco');
  const canvas = el('canvas', 'bv2Canvas', null, { 'aria-hidden': 'true' });
  const rotulos = el('div', 'bv2Rotulos');
  palco.append(canvas, rotulos);
  meio.append(painel, palco);

  const doca = el('footer', 'bv2Doca');
  const status = el('p', 'bv2Status', '', { role: 'status' });
  const sugestoes = el('div', 'bv2Sugestoes', null, { role: 'group', 'aria-label': 'Próximas perguntas' });
  const form = el('form', 'bv2Form');
  const campo = el('input', 'bv2Campo', null, { type: 'text', maxlength: '220', autocomplete: 'off', enterkeyhint: 'send', placeholder: 'Pergunte sobre lojas, modelos, planos ou seguro', 'aria-label': 'Pergunta' });
  const mic = el('button', 'bv2Mic', null, { type: 'button', 'aria-label': 'Perguntar por voz (ainda não disponível)', title: 'Pergunta por voz: ainda não disponível' });
  mic.append(icone(['M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z', 'M6 11a6 6 0 0 0 12 0', 'M12 17v4']));
  form.append(campo, mic, el('button', 'bv2Enviar', 'Perguntar', { type: 'submit' }));
  doca.append(status, sugestoes, form);

  app.append(topo, meio, doca);
  raiz.append(app);
  return { raiz, painel, canvas, rotulos, status, sugestoes, form, campo, mic, ouvir, ouvirTexto, fechar };
}

function desenharPainel(painel, e) {
  const nos = [];
  const tela = e.tela;
  if (tela) {
    nos.push(el('h1', 'bv2Titulo', tela.titulo), el('p', 'bv2HeroiRotulo', tela.heroi.rotulo));
    const heroi = el('p', 'bv2Heroi', tela.heroi.valor);
    if (tela.heroi.cru != null) heroi.setAttribute('data-cru', String(tela.heroi.cru));
    nos.push(heroi);
    if (tela.frase) nos.push(el('p', 'bv2Frase', tela.frase));
    if (tela.apoios.length) {
      const lista = el('dl', 'bv2Apoios');
      tela.apoios.forEach((a) => {
        const item = el('div', 'bv2Apoio');
        const valor = el('dd', '', a.valor);
        if (a.cru != null) valor.setAttribute('data-cru', String(a.cru));
        item.append(el('dt', '', a.rotulo), valor);
        lista.append(item);
      });
      nos.push(lista);
    }
    if (tela.aviso) nos.push(el('p', 'bv2Aviso', tela.aviso));
  } else {
    const textos = {
      [ESTADOS.ABRINDO]: ['', 'O que você quer ver?'],
      [ESTADOS.PRONTO]: ['Análise Geral do Grupo', 'O que você quer ver?'],
      [ESTADOS.BUSCANDO]: [e.pergunta, 'Lendo a Análise Geral'],
      [ESTADOS.DUVIDA]: [e.pergunta, e.mensagem],
      [ESTADOS.RECUSA]: ['', e.mensagem],
      [ESTADOS.FORA_ESCOPO]: [e.pergunta, e.mensagem],
      [ESTADOS.ERRO]: [e.pergunta, e.mensagem]
    }[e.nome] || ['', ''];
    if (textos[0]) nos.push(el('p', 'bv2Titulo', textos[0]));
    nos.push(el('h1', 'bv2Mensagem', textos[1]));
  }
  painel.replaceChildren(...nos);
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

/* opcoes: { aoFechar(), aoEncerrar(), rotaAtiva(), deps, hoje(), urlCarro } */
export function abrir(opcoes) {
  const op = opcoes || {};
  const dom = casca();
  const focoAntes = document.activeElement;
  let estado = estadoInicial();
  let palco = null, rotulos = [], medidas = null, fechado = false;

  function desenhar(antes) {
    dom.raiz.setAttribute('data-estado', estado.nome);
    dom.status.textContent = estado.status;
    dom.ouvir.setAttribute('aria-pressed', String(estado.ouvir));
    dom.ouvirTexto.textContent = estado.ouvir ? 'Ouvir: ligado' : 'Ouvir: desligado';
    // Ouvir e microfone mexem só no próprio botão e no status; a resposta fica como está.
    if (antes && antes.nome === estado.nome && antes.pedidoId === estado.pedidoId && antes.tela === estado.tela) return;

    desenharPainel(dom.painel, estado);
    dom.painel.setAttribute('aria-busy', String(estado.nome === ESTADOS.BUSCANDO));
    dom.sugestoes.replaceChildren(...estado.sugestoes.map((s) => el('button', 'bv2Sugestao', s.rotulo, { type: 'button', 'data-pergunta': s.pergunta })));
    rotulos = criarRotulos(dom.rotulos, estado.tela);
    if (!palco) return;
    if (estado.tela && estado.tela.forma !== 'carro') palco.grafico(estado.tela.forma, estado.tela.itens);
    else palco.carro();
  }

  function despachar(evento) {
    if (fechado) return estado;
    const antes = estado;
    estado = reduzir(estado, evento);
    if (estado !== antes) desenhar(antes);
    return estado;
  }

  async function perguntar(textoCru) {
    const texto = String(textoCru == null ? '' : textoCru).trim();
    if (fechado || !texto) { if (!fechado) dom.campo.focus(); return estado; }
    const pedidoId = despachar({ tipo: 'PERGUNTAR', texto }).pedidoId;
    try {
      const pedido = interpretar(texto, op.hoje ? op.hoje() : new Date(), { adapter: (op.deps && op.deps.adapter) || window.NX_DASHBI_ADAPTER });
      if (pedido.tipo === 'recusa') return despachar({ tipo: 'RECUSA', pedidoId, mensagem: pedido.mensagem });
      if (pedido.tipo === 'fora_escopo') return despachar({ tipo: 'FORA_ESCOPO', pedidoId, mensagem: pedido.mensagem });
      if (pedido.tipo === 'duvida') return despachar({ tipo: 'DUVIDA', pedidoId, mensagem: pedido.mensagem, sugestoes: pedido.opcoes });
      const dados = await consultar(pedido, op.deps);
      if (fechado || pedidoId !== estado.pedidoId) return estado;
      return despachar({ tipo: 'RESPOSTA', pedidoId, tela: montar(dados) });
    } catch (erro) {
      const sessao = erro && erro.state === 'SESSION_EXPIRED';
      return despachar({
        tipo: 'ERRO', pedidoId,
        mensagem: sessao ? 'Sua sessão expirou. Entre de novo no portal.' : 'Não consegui ler a Análise Geral agora.',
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
    if (palco) palco.destruir();
    palco = null;
    dom.raiz.remove();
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
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(true); return; }
    if (e.key !== 'Tab') return;
    const alvos = Array.from(dom.raiz.querySelectorAll('button, input'));
    const primeiro = alvos[0], ultimo = alvos[alvos.length - 1];
    if (!dom.raiz.contains(document.activeElement)) { e.preventDefault(); primeiro.focus(); }
    else if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }

  dom.form.addEventListener('submit', (e) => { e.preventDefault(); perguntar(dom.campo.value); });
  dom.sugestoes.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pergunta]');
    if (!b) return;
    dom.campo.value = b.getAttribute('data-pergunta');
    dom.campo.focus({ preventScroll: true }); // o botão clicado some; o foco fica no campo
    perguntar(dom.campo.value);
  });
  dom.ouvir.addEventListener('click', () => despachar({ tipo: 'ALTERNAR_OUVIR' }));
  dom.mic.addEventListener('click', () => despachar({ tipo: 'MICROFONE' }));
  dom.fechar.addEventListener('click', () => fechar(true));
  window.addEventListener('hashchange', aoTrocarRota);
  document.addEventListener('keydown', aoTeclar, true);
  document.addEventListener('focusin', aoFocar);

  document.body.appendChild(dom.raiz);
  document.body.classList.add('bv2Aberto');
  desenhar(null);
  dom.campo.focus({ preventScroll: true });
  try {
    palco = criarPalco(dom.canvas, {
      urlCarro: op.urlCarro,
      aoMedir: (m) => { medidas = m; posicionarRotulos(rotulos, medidas); }
    });
  } catch (erro) { palco = null; dom.raiz.classList.add('bv2SemPalco'); } // sem canvas, a resposta em texto continua valendo
  despachar({ tipo: 'PRONTO' });

  return {
    raiz: dom.raiz,
    despachar,
    perguntar,
    fechar,
    estado: () => estado,
    palco: () => palco
  };
}
