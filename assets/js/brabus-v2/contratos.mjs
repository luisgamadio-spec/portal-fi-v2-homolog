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

   Tela (saída de montar.mjs): UMA por pergunta
     { intencao, forma, titulo, heroi: { rotulo, valor, cru },
       apoios: [{ rotulo, valor, cru }], itens: [{ nome, valor, texto, heroi }],
       frase, aviso, veiculo: 'picape' | 'suv', sugestoes: [{ rotulo, pergunta }] } */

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
  MAX_APOIOS: 3,
  MAX_MEDIDAS_TELA: 4,
  MAX_SUGESTOES: 3,
  MAX_ITENS_GRAFICO: 4,
  CACHE_TTL_MS: 300000,
  MAX_DIAS_PERIODO: 731
});

export const FORMAS = Object.freeze(['carro', 'colunas', 'comparacao', 'proporcao']);

export const INTENCOES = Object.freeze(['resumo', 'loja', 'comparacao_lojas', 'familia', 'modelo', 'modelos',
  'ranking_lojas', 'ranking_vendedores', 'vendedor', 'planos', 'plano', 'seguro']);

export const DEPARTAMENTOS = Object.freeze(['Grupo', 'Novos', 'Seminovos']);

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function texto(v) { return v == null ? '' : String(v).trim(); }

function medidaValida(m, onde) {
  if (!m || typeof m !== 'object') throw new Error(onde + ' ausente');
  if (!texto(m.rotulo)) throw new Error(onde + ' sem rótulo');
  if (!texto(m.valor)) throw new Error(onde + ' sem valor');
  if (typeof m.cru === 'number' && !Number.isFinite(m.cru)) throw new Error(onde + ' com número inválido');
  return { rotulo: texto(m.rotulo), valor: texto(m.valor), cru: m.cru === undefined ? null : m.cru };
}

/* Quantas medidas a pessoa lê na tela: o herói, os apoios e os itens do
   gráfico que não são o próprio herói. */
export function contarMedidas(tela) {
  return 1 + tela.apoios.length + tela.itens.filter((i) => !i.heroi).length;
}

/* Devolve uma cópia normalizada. Lança erro no que não dá para corrigir (sem
   herói, forma desconhecida, número inválido); corta o excesso de apoios e sugestões. */
export function validarTela(tela) {
  if (!tela || typeof tela !== 'object') throw new Error('Tela ausente');
  if (Array.isArray(tela.heroi)) throw new Error('A tela tem um só herói');
  const forma = tela.forma || 'carro';
  if (!FORMAS.includes(forma)) throw new Error('Forma desconhecida: ' + forma);
  if (!texto(tela.titulo)) throw new Error('Tela sem título');
  const heroi = medidaValida(tela.heroi, 'Herói');

  const itens = (tela.itens || []).map((i) => {
    if (!i || !texto(i.nome) || !texto(i.texto) || !Number.isFinite(i.valor)) throw new Error('Item do gráfico inválido');
    return { nome: texto(i.nome), valor: i.valor, texto: texto(i.texto), heroi: i.heroi === true };
  });
  if (itens.length > LIMITES.MAX_ITENS_GRAFICO) throw new Error('Gráfico com itens demais');
  if (itens.filter((i) => i.heroi).length > 1) throw new Error('O gráfico tem um só destaque');
  if (forma !== 'carro' && itens.length < 1) throw new Error('Gráfico sem itens');

  const base = 1 + itens.filter((i) => !i.heroi).length;
  if (base > LIMITES.MAX_MEDIDAS_TELA) throw new Error('Medidas demais na tela');
  const vagas = Math.min(LIMITES.MAX_APOIOS, LIMITES.MAX_MEDIDAS_TELA - base);
  const apoios = (tela.apoios || []).slice(0, vagas).map((a) => medidaValida(a, 'Apoio'));

  const sugestoes = (tela.sugestoes || [])
    .map((s) => (typeof s === 'string' ? { rotulo: s, pergunta: s } : { rotulo: texto(s && s.rotulo), pergunta: texto(s && (s.pergunta || s.rotulo)) }))
    .filter((s) => s.rotulo && s.pergunta)
    .slice(0, LIMITES.MAX_SUGESTOES);

  return Object.assign({}, tela, {
    forma, titulo: texto(tela.titulo), heroi, apoios, itens, sugestoes,
    frase: texto(tela.frase), aviso: texto(tela.aviso)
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
  if (pedido.intencao === 'loja' && !pedido.loja) throw new Error('Falta a loja');
  if (pedido.intencao === 'familia' && !pedido.familia) throw new Error('Falta a família');
  if (pedido.intencao === 'modelo' && !pedido.modelo) throw new Error('Falta o modelo');
  if (pedido.intencao === 'plano' && !pedido.plano) throw new Error('Falta o plano');
  if (pedido.intencao === 'vendedor' && !pedido.vendedor) throw new Error('Falta o vendedor');
  return pedido;
}
