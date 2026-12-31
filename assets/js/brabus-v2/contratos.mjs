/* Brabus Resultados v2 — contratos.
   Estados da tela, limites e validadores puros. Sem DOM e sem rede: o mesmo
   arquivo roda no navegador e no `node --test`.

   Pedido (saída de interpretar.mjs)
     { tipo: 'analise', intencao, inicio, fim, rotuloPeriodo, aberto,
       comparacaoInicio, comparacaoFim, comparacaoExplicita,
       loja, lojas, departamento, familia, modelo, plano, vendedor, medida, ordem, texto }
     { tipo: 'recusa', motivo, mensagem }
     { tipo: 'fora_escopo', assunto, mensagem }
     { tipo: 'duvida', mensagem, opcoes }

   Tela (saída de montar.mjs): UMA por pergunta, completa, sem nada escondido atrás de clique
     { intencao, titulo, veiculo: 'picape' | 'suv',
       periodoAnterior: de quando são os valores `anterior` ('nov'; vazio sem comparação),
       heroi: { rotulo, valor, cru },
       variacao: { direcao, valor, contra, anterior, fala, cru, pct } | null,
       kpis: [{ rotulo, valor, cru, variacao, direcao, anterior }],
       tendencia3m: { rotulo, medida, meses: [{ nome, periodo, valor, cru, vendas, fins, share, apoio, direcao, atual }] } | null,
       detalhes: [{ titulo, linhas: [{ nome, valor, cru, vendidos, financiados, share, receita, apoio, apoioAnterior, variacao, direcao, anterior, parte, destaque }] }],
       alertas: [{ tipo: 'destaque' | 'atencao', texto }],
       forma, itens: [{ nome, valor, texto, heroi }],
       frase, fala (opcional: o que a voz diz no lugar da frase), aviso, sugestoes: [{ rotulo, pergunta }] } */

export const ESTADOS = Object.freeze({
  ABRINDO: 'ABRINDO',
  PRONTO: 'PRONTO',
  OUVINDO: 'OUVINDO',
  TRANSCREVENDO: 'TRANSCREVENDO',
  BUSCANDO: 'BUSCANDO',
  RESPOSTA: 'RESPOSTA',
  DUVIDA: 'DUVIDA',
  ERRO: 'ERRO',
  RECUSA: 'RECUSA',
  FORA_ESCOPO: 'FORA_ESCOPO'
});

export const LIMITES = Object.freeze({
  MAX_KPIS: 4,
  MAX_ALERTAS: 3,
  MAX_SUGESTOES: 3,
  MAX_ITENS_GRAFICO: 5,
  CACHE_TTL_MS: 300000,
  MAX_DIAS_PERIODO: 731
});

export const FORMAS = Object.freeze(['carro', 'colunas', 'comparacao', 'proporcao']);
export const DIRECOES = Object.freeze(['subindo', 'caindo', 'estavel']);

export const INTENCOES = Object.freeze(['resumo', 'loja', 'comparacao_lojas', 'comparacao_3m', 'familia', 'modelo', 'modelos',
  'ranking_lojas', 'ranking_vendedores', 'vendedor', 'planos', 'plano', 'seguro']);

export const DEPARTAMENTOS = Object.freeze(['Grupo', 'Novos', 'Seminovos']);

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function texto(v) { return v == null ? '' : String(v).trim(); }

function numeroValido(v, onde) {
  if (v == null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(onde + ' com número inválido');
  return v;
}

function direcaoValida(v, onde) {
  const d = texto(v);
  if (d && !DIRECOES.includes(d)) throw new Error(onde + ' com direção desconhecida');
  return d;
}

function medidaValida(m, onde) {
  if (!m || typeof m !== 'object') throw new Error(onde + ' ausente');
  if (!texto(m.rotulo)) throw new Error(onde + ' sem rótulo');
  if (!texto(m.valor)) throw new Error(onde + ' sem valor');
  return { rotulo: texto(m.rotulo), valor: texto(m.valor), cru: numeroValido(m.cru, onde) };
}

function variacaoValida(v) {
  if (v == null) return null;
  if (!texto(v.valor) || !texto(v.direcao)) throw new Error('Variação incompleta');
  return {
    direcao: direcaoValida(v.direcao, 'Variação'), valor: texto(v.valor), contra: texto(v.contra), anterior: texto(v.anterior), fala: texto(v.fala),
    cru: numeroValido(v.cru, 'Variação'), pct: numeroValido(v.pct, 'Variação')
  };
}

function tendenciaValida(t) {
  if (t == null) return null;
  if (!Array.isArray(t.meses) || t.meses.length !== 3) throw new Error('A tendência tem três meses');
  return {
    rotulo: texto(t.rotulo), medida: texto(t.medida),
    meses: t.meses.map((m) => {
      if (!m || !texto(m.nome) || !texto(m.periodo) || !texto(m.valor)) throw new Error('Mês da tendência incompleto');
      return Object.assign({}, m, {
        cru: numeroValido(m.cru, 'Tendência'), vendas: numeroValido(m.vendas, 'Tendência'), fins: numeroValido(m.fins, 'Tendência'),
        share: numeroValido(m.share, 'Tendência'), apoio: texto(m.apoio), direcao: direcaoValida(m.direcao, 'Tendência'), atual: m.atual === true
      });
    })
  };
}

function linhaValida(l) {
  if (!l || !texto(l.nome) || !texto(l.valor)) throw new Error('Linha de detalhe inválida');
  const n = (v) => numeroValido(v, 'Detalhe');
  return {
    nome: texto(l.nome), valor: texto(l.valor), cru: n(l.cru),
    vendidos: n(l.vendidos), financiados: n(l.financiados), share: n(l.share), receita: n(l.receita),
    apoio: (l.apoio || []).map(texto).filter(Boolean), apoioAnterior: (l.apoioAnterior || []).map(texto),
    variacao: texto(l.variacao), direcao: direcaoValida(l.direcao, 'Detalhe'), anterior: texto(l.anterior),
    parte: Math.min(1, Math.max(0, n(l.parte) || 0)), destaque: l.destaque === true
  };
}

function detalheValido(b) {
  if (!b || !texto(b.titulo) || !Array.isArray(b.linhas)) throw new Error('Detalhe inválido');
  return { titulo: texto(b.titulo), linhas: b.linhas.map(linhaValida) };
}

/* Devolve uma cópia normalizada e pode ser aplicada de novo sobre o próprio resultado. Lança erro no que não dá
   para corrigir (sem herói, forma desconhecida, número inválido, itens demais): nada é cortado em silêncio,
   fora as sugestões, que são só próximos passos. */
export function validarTela(tela) {
  if (!tela || typeof tela !== 'object') throw new Error('Tela ausente');
  if (Array.isArray(tela.heroi)) throw new Error('A tela tem um só herói');
  const forma = tela.forma || 'carro';
  if (!FORMAS.includes(forma)) throw new Error('Forma desconhecida: ' + forma);
  if (!texto(tela.titulo)) throw new Error('Tela sem título');

  const itens = (tela.itens || []).map((i) => {
    if (!i || !texto(i.nome) || !texto(i.texto) || !Number.isFinite(i.valor)) throw new Error('Item do gráfico inválido');
    return { nome: texto(i.nome), valor: i.valor, texto: texto(i.texto), heroi: i.heroi === true };
  });
  if (itens.length > LIMITES.MAX_ITENS_GRAFICO) throw new Error('Gráfico com itens demais');
  if (itens.filter((i) => i.heroi).length > 1) throw new Error('O gráfico tem um só destaque');
  if (forma !== 'carro' && itens.length < 1) throw new Error('Gráfico sem itens');

  const kpis = (tela.kpis || []).map((k) => Object.assign(medidaValida(k, 'KPI'), {
    variacao: texto(k.variacao), direcao: direcaoValida(k.direcao, 'KPI'), anterior: texto(k.anterior)
  }));
  if (kpis.length > LIMITES.MAX_KPIS) throw new Error('KPIs demais na tela');

  const alertas = (tela.alertas || []).filter((a) => a && texto(a.texto))
    .map((a) => ({ tipo: a.tipo === 'atencao' ? 'atencao' : 'destaque', texto: texto(a.texto) }));
  if (alertas.length > LIMITES.MAX_ALERTAS) throw new Error('Alertas demais na tela');

  const sugestoes = (tela.sugestoes || [])
    .map((s) => (typeof s === 'string' ? { rotulo: s, pergunta: s } : { rotulo: texto(s && s.rotulo), pergunta: texto(s && (s.pergunta || s.rotulo)) }))
    .filter((s) => s.rotulo && s.pergunta)
    .slice(0, LIMITES.MAX_SUGESTOES);

  return Object.assign({}, tela, {
    forma, titulo: texto(tela.titulo), heroi: medidaValida(tela.heroi, 'Herói'), variacao: variacaoValida(tela.variacao),
    kpis, tendencia3m: tendenciaValida(tela.tendencia3m), detalhes: (tela.detalhes || []).map(detalheValido).filter((b) => b.linhas.length),
    alertas, itens, sugestoes, periodoAnterior: texto(tela.periodoAnterior), frase: texto(tela.frase), aviso: texto(tela.aviso)
  });
}

function dataReal(iso) {
  if (!ISO.test(iso || '')) return false;
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  return dt.getFullYear() === a && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function validarPedido(pedido) {
  if (!pedido || typeof pedido !== 'object') throw new Error('Pedido ausente');
  if (pedido.tipo === 'recusa' || pedido.tipo === 'fora_escopo' || pedido.tipo === 'duvida') {
    if (!texto(pedido.mensagem)) throw new Error('Pedido sem mensagem');
    return pedido;
  }
  if (pedido.tipo !== 'analise') throw new Error('Tipo de pedido desconhecido');
  if (!INTENCOES.includes(pedido.intencao)) throw new Error('Intenção desconhecida: ' + pedido.intencao);
  if (!DEPARTAMENTOS.includes(pedido.departamento)) throw new Error('Departamento desconhecido');
  if (!dataReal(pedido.inicio) || !dataReal(pedido.fim) || pedido.inicio > pedido.fim) throw new Error('Período inválido');
  const semComparacao = pedido.comparacaoInicio == null && pedido.comparacaoFim == null;
  if (!semComparacao && (!dataReal(pedido.comparacaoInicio) || !dataReal(pedido.comparacaoFim) || pedido.comparacaoInicio > pedido.comparacaoFim)) {
    throw new Error('Período de comparação inválido');
  }
  if (pedido.intencao === 'comparacao_lojas' && (!Array.isArray(pedido.lojas) || pedido.lojas.length !== 2 || pedido.lojas[0] === pedido.lojas[1])) {
    throw new Error('A comparação precisa de duas lojas');
  }
  if (pedido.intencao === 'comparacao_3m' && semComparacao) throw new Error('A comparação de três meses precisa do primeiro mês');
  if (pedido.intencao === 'loja' && !pedido.loja) throw new Error('Falta a loja');
  if (pedido.intencao === 'familia' && !pedido.familia) throw new Error('Falta a família');
  if (pedido.intencao === 'modelo' && !pedido.modelo) throw new Error('Falta o modelo');
  if (pedido.intencao === 'plano' && !pedido.plano) throw new Error('Falta o plano');
  if (pedido.intencao === 'vendedor' && !pedido.vendedor) throw new Error('Falta o vendedor');
  return pedido;
}
