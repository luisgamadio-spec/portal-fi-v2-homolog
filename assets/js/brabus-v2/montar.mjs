/* Brabus Resultados v2 — dados → UMA tela.
   Função pura. Um herói, até 3 apoios e no máximo 4 medidas contando o gráfico.
   Os números chegam prontos de consultar.mjs; aqui só se escolhe e se escreve. */
import { LIMITES, validarTela } from './contratos.mjs?v=20261230v3';
import { rotuloDatas } from './interpretar.mjs?v=20261230v3';

export const cent = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const uma = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (v) => uma((Number(v) || 0) * 100) + '%';
const inteiro = (v) => Math.round(Number(v) || 0).toLocaleString('pt-BR');

/* Sem base anterior não existe percentual: "Novo" ou "—", nunca "+100%". */
export function sinalPct(atual, anterior) {
  if (anterior == null) return '—';
  if (!anterior) return atual ? 'Novo' : '—';
  const r = Math.round(((atual - anterior) / Math.abs(anterior)) * 100);
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toLocaleString('pt-BR') + '%';
}
const variacaoCrua = (a, b) => (b ? (a - b) / Math.abs(b) : null);

const MEDIDAS = {
  receitaTotal: { rotulo: 'Receita total', fmt: cent },
  receita: { rotulo: 'Retorno', fmt: cent },
  receitaSPF: { rotulo: 'Receita do seguro', fmt: cent },
  producao: { rotulo: 'Produção', fmt: cent },
  vendas: { rotulo: 'Vendas', fmt: inteiro },
  fins: { rotulo: 'Financiamentos', fmt: inteiro },
  share: { rotulo: 'Share', fmt: pct },
  ticket: { rotulo: 'Ticket médio', fmt: cent },
  retorno: { rotulo: 'Retorno médio', fmt: pct },
  pmt: { rotulo: 'Parcela média', fmt: cent },
  prazo: { rotulo: 'Prazo médio', fmt: (v) => uma(v) + 'x' },
  entrada: { rotulo: 'Entrada média', fmt: cent }
};
const COMPANHIA = {
  receitaTotal: ['vendas', 'fins', 'share'], receita: ['fins', 'producao', 'retorno'], receitaSPF: ['fins', 'receitaTotal'],
  producao: ['fins', 'ticket', 'vendas'], vendas: ['fins', 'share', 'receitaTotal'], fins: ['vendas', 'share', 'producao'],
  share: ['vendas', 'fins'], ticket: ['fins', 'producao'], retorno: ['receitaTotal', 'producao'],
  pmt: ['prazo', 'entrada', 'fins'], prazo: ['pmt', 'entrada', 'fins'], entrada: ['pmt', 'prazo', 'fins']
};

const medida = (nome, n) => ({ rotulo: MEDIDAS[nome].rotulo, valor: MEDIDAS[nome].fmt(n[nome]), cru: n[nome] || 0 });
const PLANO_NOME = { SUBSIDIADO: 'Subsidiado', 'REVERSÃO': 'Reversão', COPARTICIPADO: 'Coparticipado', 'BALÃO': 'Balão', LINEAR: 'Linear' };
const PLANO_PRIORIDADE = ['SUBSIDIADO', 'REVERSÃO', 'COPARTICIPADO', 'BALÃO', 'LINEAR']; // desempate da Análise Geral

export function nomeCarro(codigo) {
  return String(codigo || '').split(' ').map((p) => {
    if (/^\dX\d$/.test(p)) return p.toLowerCase();
    return p.length > 3 && !/[-\d]/.test(p) ? p.charAt(0) + p.slice(1).toLowerCase() : p;
  }).join(' ');
}
const nomeCurto = (familia) => (familia === 'ECLIPSE CROSS' ? 'Eclipse' : nomeCarro(familia));
function nomePessoa(nome) {
  const p = String(nome || '').trim().toLowerCase().split(/\s+/).filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
  return p.length > 2 ? p[0] + ' ' + p[p.length - 1] : p.join(' ');
}

/* O recorte entendido, sempre por extenso: "Eclipse Cross · Novos · 01 a 30/12/2026". */
function titulo(assunto, p, dados) {
  const partes = [assunto];
  if (p.modelo) partes.push(nomeCarro(p.modelo)); else if (p.familia) partes.push(nomeCarro(p.familia));
  if (p.loja) partes.push(dados.nomesLojas[p.loja] || p.loja);
  partes.push(p.departamento === 'Grupo' ? (p.loja || assunto || p.lojas.length ? 'Novos e Seminovos' : 'Grupo') : p.departamento);
  partes.push(p.rotuloPeriodo);
  return partes.filter(Boolean).join(' · ');
}

// ------------------------------------------------------------------ sugestões

const br = (iso) => iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);

function sugestoes(p, dados) {
  const quando = ' de ' + br(p.inicio) + ' a ' + br(p.fim);
  const s = (rotulo, pergunta) => ({ rotulo, pergunta: (pergunta || rotulo) + quando });
  const lojaNome = p.loja ? dados.nomesLojas[p.loja] || p.loja : '';
  const naLoja = p.loja ? ' na ' + lojaNome : '';
  const dept = p.departamento === 'Grupo' ? '' : ' de ' + p.departamento;
  const carro = p.modelo ? nomeCarro(p.modelo) : p.familia ? nomeCurto(p.familia) : '';
  const lista = (dados.ranking || []);

  switch (p.intencao) {
    case 'familia':
    case 'modelo':
      return [
        s('Planos do ' + carro, 'Planos do ' + carro + naLoja),
        p.medida === 'pmt' ? s('Resultado do ' + carro, 'Resultado do ' + carro + naLoja) : s('Parcela média do ' + carro, 'Parcela média do ' + carro + naLoja),
        s('Lojas com ' + carro, 'Ranking de lojas do ' + carro)
      ];
    case 'modelos':
      return ordenar(dados.modelos, p).slice(0, 2).map((m) => s(nomeCarro(m.codigo), 'Resultado do ' + nomeCarro(m.codigo) + naLoja))
        .concat(s('Planos de Novos', 'Planos de Novos' + naLoja));
    case 'loja':
      return [
        p.departamento === 'Seminovos' ? s(lojaNome + ' em Novos', 'Resultado da ' + lojaNome + ' em Novos') : s('Planos da ' + lojaNome),
        s('Vendedores da ' + lojaNome, 'Ranking de vendedores da ' + lojaNome + dept),
        s('Ranking de lojas', 'Ranking de lojas' + dept)
      ];
    case 'comparacao_lojas':
      return p.lojas.map((l) => s(dados.nomesLojas[l] || l, 'Resultado da ' + (dados.nomesLojas[l] || l) + dept)).concat(s('Ranking de lojas', 'Ranking de lojas' + dept));
    case 'ranking_lojas': {
      const conhecidas = ordenar(lista, p).map((l) => l.nome);
      return [
        conhecidas[0] && s(conhecidas[0], 'Resultado da ' + conhecidas[0] + dept),
        conhecidas[1] && s(conhecidas[0] + ' contra ' + conhecidas[1], conhecidas[0] + ' contra ' + conhecidas[1] + dept),
        s('Ranking de vendedores', 'Ranking de vendedores' + dept)
      ].filter(Boolean);
    }
    case 'planos':
    case 'plano':
      return [
        p.plano ? s('Todos os planos', 'Planos de Novos' + (carro ? ' do ' + carro : '') + naLoja) : null,
        carro ? s('Resultado do ' + carro, 'Resultado do ' + carro + naLoja) : s('Análise de modelos', 'Análise de modelos' + naLoja),
        s('Ranking de lojas', 'Ranking de lojas de Novos')
      ].filter(Boolean);
    case 'seguro':
      return [s('Resultado geral', p.loja ? 'Resultado da ' + lojaNome + dept : 'Resultado do grupo' + dept), s('Ranking de lojas', 'Ranking de lojas' + dept), s('Análise de modelos')];
    case 'vendedor':
    case 'ranking_vendedores':
      return [s('Ranking de lojas', 'Ranking de lojas' + dept), p.intencao === 'vendedor' ? s('Ranking de vendedores', 'Ranking de vendedores' + dept) : s('Resultado do grupo', 'Resultado do grupo' + dept)];
    default:
      return [
        s('Ranking de lojas', 'Ranking de lojas' + dept),
        p.departamento === 'Seminovos' ? s('Ranking de vendedores', 'Ranking de vendedores de Seminovos') : s('Análise de modelos'),
        s('Receita do seguro', 'Receita do seguro' + dept)
      ];
  }
}

// ------------------------------------------------------------------ telas

const nomeMedida = (p, padrao) => (p.medida && MEDIDAS[p.medida] ? p.medida : padrao || 'receitaTotal');

function ordenar(lista, p) {
  const m = p.plano ? 'fins' : nomeMedida(p);
  const fator = p.ordem === 'asc' ? 1 : -1;
  return (lista || []).slice().sort((a, b) => fator * ((a.numeros[m] || 0) - (b.numeros[m] || 0)));
}

/* Quantos apoios cabem junto destes itens. Quem monta a tela escolhe quais ficam;
   o corte de validarTela é só a última rede e nunca deve descartar nada em silêncio. */
const vagasDeApoio = (itens) => Math.min(LIMITES.MAX_APOIOS, LIMITES.MAX_MEDIDAS_TELA - 1 - itens.filter((i) => !i.heroi).length);

function vazia(p, dados, assunto, aviso) {
  return { forma: 'carro', titulo: titulo(assunto, p, dados), heroi: { rotulo: 'Sem dados no período', valor: '—', cru: null }, apoios: [], itens: [], aviso };
}

function comparada(p, dados, assunto, nome) {
  const a = dados.atual.numeros, b = dados.anterior && dados.anterior.numeros;
  const heroi = medida(nome, a);
  const apoios = COMPANHIA[nome].map((m) => medida(m, a));
  const contra = p.comparacaoInicio ? rotuloDatas(p.comparacaoInicio, p.comparacaoFim) : '';
  const tela = { titulo: titulo(assunto, p, dados), heroi, itens: [], forma: 'carro', apoios };
  if (!a.vendas && !a.fins) tela.aviso = 'Nenhuma venda neste recorte.';
  if (!b) return tela;

  const antes = b[nome] || 0, agora = heroi.cru;
  tela.frase = antes === agora ? 'Igual ao período de ' + contra + '.'
    : !antes ? 'Sem base em ' + contra + ' para comparar.'
      : (agora > antes ? 'Acima' : 'Abaixo') + ' do período de ' + contra + '.';

  // O resumo simples fica no carro, com a variação como apoio. Os demais comparam os dois períodos no gráfico.
  if (p.intencao === 'resumo' && !p.comparacaoExplicita) {
    tela.apoios = apoios.slice(0, 2).concat({ rotulo: 'Contra ' + contra, valor: sinalPct(agora, antes), cru: variacaoCrua(agora, antes) });
    return tela;
  }
  if (agora <= 0 && antes <= 0) return tela;
  tela.forma = 'comparacao';
  tela.itens = [
    { nome: contra, valor: antes, texto: MEDIDAS[nome].fmt(antes) },
    { nome: p.rotuloPeriodo, valor: agora, texto: heroi.valor, heroi: true }
  ];
  tela.apoios = apoios.slice(0, vagasDeApoio(tela.itens)); // COMPANHIA vem em ordem de importância
  return tela;
}

function duasLojas(p, dados) {
  const nome = p.plano ? 'fins' : nomeMedida(p);
  const valor = (l) => (p.plano ? l.plano.fins : l.numeros[nome] || 0);
  const lados = dados.lados.map((l) => ({ nome: dados.nomesLojas[l.loja] || l.loja, valor: valor(l) }));
  const [x, y] = lados;
  const frente = y.valor > x.valor ? y : x;
  const fmt = MEDIDAS[nome].fmt;
  const rotulo = p.plano ? 'Contratos no ' + PLANO_NOME[p.plano] : MEDIDAS[nome].rotulo;
  const tela = {
    titulo: titulo(x.nome + ' contra ' + y.nome, p, dados),
    heroi: { rotulo: rotulo + ' · ' + frente.nome, valor: fmt(frente.valor), cru: frente.valor },
    apoios: [{ rotulo: 'Diferença', valor: fmt(Math.abs(x.valor - y.valor)), cru: Math.abs(x.valor - y.valor) }],
    forma: 'comparacao',
    itens: lados.map((l) => ({ nome: l.nome, valor: l.valor, texto: fmt(l.valor), heroi: l === frente })),
    frase: x.valor === y.valor ? 'As duas lojas empatam neste recorte.' : frente.nome + ' está à frente.'
  };
  if (x.valor <= 0 && y.valor <= 0) tela.aviso = 'Nenhuma das duas lojas tem resultado neste recorte.';
  return tela;
}

/* Lista ordenada → 1º no herói, até 4 itens no gráfico. "Demais" só para medidas que se somam.
   Quem for acrescentar apoios informa quantos, e o gráfico cede o lugar deles no teto de medidas. */
function classificada(p, dados, lista, assunto, comDemais, nomear, apoiosPrevistos) {
  const ordenada = ordenar(lista, p);
  if (!ordenada.length) return vazia(p, dados, assunto, 'Nenhum resultado neste recorte.');
  const nome = p.plano ? 'fins' : nomeMedida(p);
  const fmt = MEDIDAS[nome].fmt;
  const max = Math.min(LIMITES.MAX_ITENS_GRAFICO, LIMITES.MAX_MEDIDAS_TELA - (apoiosPrevistos || 0));
  const soma = ['share', 'ticket', 'retorno', 'pmt', 'prazo', 'entrada'].indexOf(nome) < 0;
  const agrupa = comDemais && soma && p.ordem !== 'asc' && ordenada.length > max;
  const visiveis = ordenada.slice(0, agrupa ? max - 1 : max);
  const itens = visiveis.map((l, i) => ({ nome: nomear(l), valor: l.numeros[nome] || 0, texto: fmt(l.numeros[nome]), heroi: i === 0 }));
  if (agrupa) {
    const resto = ordenada.slice(max - 1).reduce((t, l) => t + (l.numeros[nome] || 0), 0);
    itens.push({ nome: 'Demais (' + (ordenada.length - max + 1) + ')', valor: resto, texto: fmt(resto) });
  }
  const rotulo = p.plano ? 'Contratos no ' + PLANO_NOME[p.plano] : MEDIDAS[nome].rotulo;
  const tela = {
    titulo: titulo(assunto, p, dados), forma: 'colunas', itens,
    heroi: { rotulo: rotulo + ' · ' + itens[0].nome, valor: itens[0].texto, cru: itens[0].valor },
    apoios: [],
    frase: itens[0].nome + (p.ordem === 'asc' ? ' tem o menor resultado.' : ' está em primeiro.')
  };
  if (itens.every((i) => i.valor <= 0)) { tela.forma = 'carro'; tela.itens = []; tela.frase = ''; tela.aviso = 'Nenhum resultado neste recorte.'; }
  return tela;
}

function telaPlanos(p, dados) {
  const c = dados.atual.planos;
  const lista = PLANO_PRIORIDADE.map((k) => ({ k, qtd: c[k] || 0 })).filter((x) => x.qtd > 0)
    .sort((a, b) => b.qtd - a.qtd || PLANO_PRIORIDADE.indexOf(a.k) - PLANO_PRIORIDADE.indexOf(b.k));
  if (!lista.length) return vazia(p, dados, 'Planos', 'Nenhum financiamento de Novos neste recorte.');
  const max = LIMITES.MAX_ITENS_GRAFICO;
  const junta = lista.length > max;
  const itens = lista.slice(0, junta ? max - 1 : max).map((x, i) => ({ nome: PLANO_NOME[x.k], valor: x.qtd, texto: inteiro(x.qtd), heroi: i === 0 }));
  if (junta) {
    const resto = lista.slice(max - 1).reduce((s, x) => s + x.qtd, 0);
    itens.push({ nome: 'Demais', valor: resto, texto: inteiro(resto) });
  }
  return {
    titulo: titulo('Planos', p, dados), forma: 'proporcao', itens, apoios: [],
    heroi: { rotulo: 'Contratos no ' + itens[0].nome, valor: itens[0].texto, cru: itens[0].valor },
    frase: itens[0].nome + ' é o plano mais usado.'
  };
}

function telaPlano(p, dados) {
  const a = dados.atual.plano, b = dados.anterior && dados.anterior.plano;
  const nome = PLANO_NOME[p.plano];
  const outros = a.totalFins - a.fins;
  const apoios = [];
  if (a.producao != null) apoios.push({ rotulo: 'Produção', valor: cent(a.producao), cru: a.producao });
  if (b) apoios.push({ rotulo: 'Contratos em ' + rotuloDatas(p.comparacaoInicio, p.comparacaoFim), valor: inteiro(b.fins), cru: b.fins });
  if (a.receita != null) apoios.push({ rotulo: 'Retorno', valor: cent(a.receita), cru: a.receita });
  const tela = {
    titulo: titulo('Plano ' + nome, p, dados), forma: 'carro', itens: [], apoios,
    heroi: { rotulo: 'Contratos no ' + nome, valor: inteiro(a.fins), cru: a.fins }
  };
  if (!a.fins) { tela.aviso = 'Nenhum contrato no ' + nome + ' neste recorte.'; return tela; }
  tela.forma = 'proporcao';
  tela.itens = [{ nome, valor: a.fins, texto: inteiro(a.fins), heroi: true }, { nome: 'Outros planos', valor: outros, texto: inteiro(outros) }];
  // Com o gráfico cabem dois: produção e o período anterior. O retorno só entra quando falta um deles.
  tela.apoios = apoios.slice(0, vagasDeApoio(tela.itens));
  return tela;
}

function telaSeguro(p, dados) {
  const tela = comparada(p, dados, 'Seguro', 'receitaSPF');
  const s = dados.seguro;
  if (!s) return tela;
  const a = dados.atual.numeros.receitaSPF, b = dados.anterior && dados.anterior.numeros.receitaSPF;
  tela.forma = 'proporcao';
  tela.itens = [
    { nome: 'Com seguro, de cada 100', valor: s.de100, texto: inteiro(s.de100) },
    { nome: 'Sem seguro', valor: 100 - s.de100, texto: inteiro(100 - s.de100) }
  ];
  tela.apoios = b == null ? [] : [{ rotulo: 'Contra ' + rotuloDatas(p.comparacaoInicio, p.comparacaoFim), valor: sinalPct(a, b), cru: variacaoCrua(a, b) }];
  return tela;
}

function telaVendedor(p, dados) {
  const v = dados.atual.vendedor;
  if (v.status === 'ok') {
    // Sem o mesmo vendedor no período anterior não há comparação honesta.
    const temAntes = dados.anterior && dados.anterior.vendedor && dados.anterior.vendedor.status === 'ok' && dados.anterior.vendedor.nome === v.nome;
    return comparada(p, temAntes ? dados : Object.assign({}, dados, { anterior: null }), nomePessoa(v.nome), nomeMedida(p));
  }
  const tela = vazia(p, dados, 'Vendedor', v.status === 'varios'
    ? 'Mais de um vendedor tem esse nome. Escreva o nome completo.'
    : 'Não encontrei esse vendedor neste período. Confira o nome ou veja o ranking.');
  tela.heroi.rotulo = v.status === 'varios' ? 'Qual vendedor?' : 'Vendedor não encontrado';
  return tela;
}

export const AVISO_SEGURO = 'A contagem de contratos com seguro ("de cada 100") só existe por grupo ou loja. Neste recorte aparece apenas a receita do seguro (SPF).';

/* Seguro pedido por modelo ou por vendedor: a auditoria não separa os contratos assim. */
function seguroSemContagem(p, dados) {
  if (dados.seguro) return false;
  if (p.intencao === 'seguro') return !!(p.familia || p.modelo || p.vendedor);
  // "seguro do vendedor Fulano" chega como intenção vendedor com a medida do seguro
  return p.intencao === 'vendedor' && p.medida === 'receitaSPF' && dados.atual.vendedor.status === 'ok';
}

export function montar(dados) {
  const p = dados.pedido;
  let tela;
  switch (p.intencao) {
    case 'comparacao_lojas': tela = duasLojas(p, dados); break;
    case 'ranking_lojas': tela = classificada(p, dados, dados.ranking, 'Ranking de lojas' + (p.plano ? ' · ' + PLANO_NOME[p.plano] : ''), true, (l) => l.nome); break;
    case 'ranking_vendedores':
      tela = classificada(p, dados, dados.ranking, 'Ranking de vendedores' + (p.plano ? ' · ' + PLANO_NOME[p.plano] : ''), false,
        (l) => nomePessoa(l.nome) + (p.departamento === 'Grupo' && l.departamento ? ' · ' + l.departamento : ''));
      break;
    case 'modelos': {
      const comVendas = nomeMedida(p) !== 'vendas';
      tela = classificada(p, dados, dados.modelos, 'Modelos', true, (m) => (p.familia ? nomeCarro(m.codigo.replace(p.familia + ' ', '')) : nomeCarro(m.codigo)), comVendas ? 1 : 0);
      const primeiro = ordenar(dados.modelos, p)[0];
      if (tela.forma === 'colunas' && primeiro && comVendas) tela.apoios = [medida('vendas', primeiro.numeros)];
      if (tela.apoios.length) tela.apoios[0].rotulo = 'Vendas · ' + tela.itens[0].nome;
      break;
    }
    case 'planos': tela = telaPlanos(p, dados); break;
    case 'plano': tela = telaPlano(p, dados); break;
    case 'seguro': tela = telaSeguro(p, dados); break;
    case 'vendedor': tela = telaVendedor(p, dados); break;
    default: tela = comparada(p, dados, '', nomeMedida(p));
  }
  if (dados.comparacaoFalhou) tela.aviso = [tela.aviso, 'A comparação com o período anterior não carregou.'].filter(Boolean).join(' ');
  if (seguroSemContagem(p, dados)) tela.aviso = [tela.aviso, AVISO_SEGURO].filter(Boolean).join(' ');
  tela.intencao = p.intencao;
  tela.veiculo = p.familia && p.familia !== 'TRITON' ? 'suv' : 'picape'; // o carro de pontos acompanha o modelo da pergunta
  tela.sugestoes = sugestoes(p, dados);
  return validarTela(tela);
}
