/* Brabus Resultados v2 — dados → UMA tela executiva.
   Função pura. Um herói com a variação, os KPIs, os três meses, o detalhamento do recorte e os alertas:
   tudo na mesma tela, sem clique. Os números chegam prontos de consultar.mjs; aqui só se escolhe e se escreve.
   O valor exato, no centavo, está sempre no painel; o rótulo do gráfico é que vem abreviado ("R$ 34,1 mil"). */
import { LIMITES, validarTela } from './contratos.mjs?v=20261231v15';
import { mesCurto, rotuloDatas, rotuloMes } from './interpretar.mjs?v=20261231v15';

export const cent = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const uma = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const duas = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v) => uma((Number(v) || 0) * 100) + '%';
const inteiro = (v) => Math.round(Number(v) || 0).toLocaleString('pt-BR');
const vezes = (v) => uma(v) + 'x';
const contar = (n, um, varios) => inteiro(n) + ' ' + (Math.round(n) === 1 ? um : varios);
const comSinal = (v, fmt) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v));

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
  prazo: { rotulo: 'Prazo médio', fmt: vezes },
  entrada: { rotulo: 'Entrada média', fmt: cent },
  participacao: { rotulo: 'Participação nos planos', fmt: pct }
};
const ROTULO_KPI = { share: 'Penetração (share)', receitaSPF: 'Seguro (SPF)' };
const TAXAS = new Set(['share', 'retorno', 'participacao']);                          // variam em pontos percentuais
const MEDIAS = new Set(['share', 'ticket', 'retorno', 'pmt', 'prazo', 'entrada']);    // não se somam entre meses

const PLANO_NOME = { SUBSIDIADO: 'Subsidiado', 'REVERSÃO': 'Reversão', COPARTICIPADO: 'Coparticipado', 'BALÃO': 'Balão', LINEAR: 'Linear' };
const PLANO_PRIORIDADE = ['SUBSIDIADO', 'REVERSÃO', 'COPARTICIPADO', 'BALÃO', 'LINEAR']; // desempate da Análise Geral
const MAX_LINHAS_RANKING = 10;

// ------------------------------------------------------------------ variação

/* Sem base anterior não existe percentual: "Novo" ou "—", nunca "+100%". */
export function sinalPct(atual, anterior) {
  if (anterior == null) return '—';
  if (!anterior) return atual ? 'Novo' : '—';
  return comSinal(Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10, uma) + '%';
}

/* Atual contra anterior, em % e na unidade da medida. null = não há o que comparar. */
export function variar(nome, atual, anterior, contra) {
  if (anterior == null) return null;
  const a = Number(atual) || 0, b = Number(anterior) || 0;
  if (!a && !b) return null;
  const taxa = TAXAS.has(nome), fmt = MEDIDAS[nome].fmt;
  const dif = taxa ? Math.round((a - b) * 1000) / 1000 : Math.round((a - b) * 100) / 100;
  const direcao = dif > 0 ? 'subindo' : dif < 0 ? 'caindo' : 'estavel';
  const periodo = contra ? ' contra ' + contra : '';
  if (!dif) return { direcao, valor: 'Estável', curto: 'estável', contra: contra ? 'vs. ' + contra : '', fala: 'Estável' + periodo + '.', cru: 0, pct: 0 };
  const verbo = dif > 0 ? 'Subiu ' : 'Caiu ';
  if (taxa) {
    const pontos = comSinal(dif * 100, uma) + ' p.p.';
    return { direcao, valor: pontos, curto: pontos, contra: contra ? 'vs. ' + contra : '', fala: verbo + uma(Math.abs(dif * 100)) + ' pontos percentuais' + periodo + '.', cru: dif, pct: null };
  }
  if (!b) {
    return { direcao, valor: comSinal(dif, fmt), curto: 'novo', contra: contra ? 'sem resultado em ' + contra : '', fala: contra ? 'Sem resultado em ' + contra + ' para comparar.' : '', cru: dif, pct: null };
  }
  const p = sinalPct(a, b);
  return {
    direcao, valor: p + ' (' + comSinal(dif, fmt) + ')', curto: p, contra: contra ? 'vs. ' + contra : '',
    fala: verbo + p.replace(/^[+−]/, '') + ', ou ' + fmt(Math.abs(dif)) + periodo + '.', cru: dif, pct: (a - b) / Math.abs(b)
  };
}

/* O valor que gerou a variação, escrito: "100", "R$ 1.234,56". Vazio quando ele não existe: sem o dado, ou média de um
   período sem nada para dividir (o zero ali é só falta de base). Zero de verdade sai como zero. */
const BASE_DA_MEDIA = { share: 'vendas', retorno: 'producao', participacao: 'totalFins', ticket: 'fins', pmt: 'fins', prazo: 'fins', entrada: 'entrada' };
function valorAnterior(nome, b) {
  if (b[nome] == null || (!b[nome] && b[BASE_DA_MEDIA[nome]] === 0)) return '';
  return MEDIDAS[nome].fmt(b[nome]);
}

/* A variação entre dois recortes, com o valor anterior junto. */
function variarDe(nome, n, b, contra) {
  const v = b ? variar(nome, n[nome], b[nome] == null ? 0 : b[nome], contra) : null;
  return v && Object.assign(v, { anterior: valorAnterior(nome, b) });
}
const camposDaVariacao = (v) => ({ variacao: v ? v.curto : '', direcao: v ? v.direcao : '', anterior: v ? v.anterior : '' });

/* De quando é o valor anterior, em poucas letras: "nov"; "dez/25" quando é de um ano antes ou mais; "1 a 5/12" dentro do mesmo mês. */
export function periodoCurto(p) {
  if (!p.comparacaoInicio) return '';
  const ini = p.comparacaoInicio, fim = p.comparacaoFim, mes = (d) => mesCurto(d).toLowerCase();
  const ordem = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)), meses = Math.abs(ordem(p.inicio) - ordem(ini));
  if (!meses && ini.slice(0, 7) === fim.slice(0, 7)) {
    const d1 = Number(ini.slice(8)), d2 = Number(fim.slice(8));
    return (d1 === d2 ? d1 : d1 + ' a ' + d2) + '/' + ini.slice(5, 7);
  }
  return (ini.slice(0, 7) === fim.slice(0, 7) ? '' : mes(ini) + ' a ') + mes(fim) + (meses >= 12 ? '/' + fim.slice(2, 4) : '');
}

const contraDe = (p) => (p.comparacaoInicio ? rotuloMes(p.comparacaoInicio, p.comparacaoFim, p.inicio.slice(0, 4)) : '');

// ------------------------------------------------------------------ nomes

export function nomeCarro(codigo) {
  return String(codigo || '').split(' ').map((p) => {
    if (/^\dX\d$/.test(p)) return p.toLowerCase();
    return p.length > 3 && !/[-\d]/.test(p) ? p.charAt(0) + p.slice(1).toLowerCase() : p;
  }).join(' ');
}
const nomeCurto = (familia) => (familia === 'ECLIPSE CROSS' ? 'Eclipse' : nomeCarro(familia));
const nomeVersao = (codigo, familia) => (codigo === familia ? 'Sem versão informada' : nomeCarro(codigo.replace(familia + ' ', '')));
function nomePessoa(nome) {
  const p = String(nome || '').trim().toLowerCase().split(/\s+/).filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
  return p.length > 2 ? p[0] + ' ' + p[p.length - 1] : p.join(' ');
}

/* O carro de pontos acompanha o modelo da pergunta. */
export const veiculoDe = (p) => (p.familia && p.familia !== 'TRITON' ? 'suv' : 'picape');

/* O recorte entendido, sempre por extenso: "Eclipse Cross · Novos · 01 a 30/12/2026". */
function titulo(assunto, p, dados) {
  const partes = [assunto];
  if (p.modelo) partes.push(nomeCarro(p.modelo)); else if (p.familia) partes.push(nomeCarro(p.familia));
  if (p.loja) partes.push(dados.nomesLojas[p.loja] || p.loja);
  partes.push(p.departamento === 'Grupo' ? (p.loja || assunto || p.lojas.length ? 'Novos e Seminovos' : 'Grupo') : p.departamento);
  partes.push(p.rotuloPeriodo);
  return partes.filter(Boolean).join(' · ');
}

/* De quem é a tendência, quando o herói é outro (no ranking, o herói é o primeiro e a tendência é do recorte todo). */
const recorte = (p, dados) => (p.familia ? nomeCarro(p.modelo || p.familia) : p.loja ? dados.nomesLojas[p.loja] || p.loja : p.departamento);

// ------------------------------------------------------------------ sugestões

const br = (iso) => iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);

function sugestoes(p, dados) {
  const quando = ' de ' + br(p.inicio) + ' a ' + br(p.fim);
  const s = (rotulo, pergunta) => ({ rotulo, pergunta: (pergunta || rotulo) + quando });
  const lojaNome = p.loja ? dados.nomesLojas[p.loja] || p.loja : '';
  const naLoja = p.loja ? ' na ' + lojaNome : '';
  const dept = p.departamento === 'Grupo' ? '' : ' de ' + p.departamento;
  const carro = p.modelo ? nomeCarro(p.modelo) : p.familia ? nomeCurto(p.familia) : '';
  // a comparação de três meses sugere o mesmo que a pergunta simples daquele recorte
  const intencao = p.intencao !== 'comparacao_3m' ? p.intencao : p.vendedor ? 'vendedor' : p.familia ? 'familia' : p.loja ? 'loja' : 'resumo';

  switch (intencao) {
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
      const conhecidas = ordenar(dados.ranking, p).map((l) => l.nome);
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
      return [s('Ranking de lojas', 'Ranking de lojas' + dept), intencao === 'vendedor' ? s('Ranking de vendedores', 'Ranking de vendedores' + dept) : s('Resultado do grupo', 'Resultado do grupo' + dept)];
    default:
      return [
        s('Ranking de lojas', 'Ranking de lojas' + dept),
        p.departamento === 'Seminovos' ? s('Ranking de vendedores', 'Ranking de vendedores de Seminovos') : s('Análise de modelos'),
        s('Receita do seguro', 'Receita do seguro' + dept)
      ];
  }
}

// ------------------------------------------------------------------ blocos da tela

const nomeMedida = (p) => (p.medida && MEDIDAS[p.medida] ? p.medida : 'receitaTotal');
const medida = (nome, n) => ({ rotulo: MEDIDAS[nome].rotulo, valor: MEDIDAS[nome].fmt(n[nome]), cru: n[nome] || 0 });

function ordenarPor(lista, nome, ordem) {
  const fator = ordem === 'asc' ? 1 : -1;
  return (lista || []).slice().sort((a, b) => fator * ((a.numeros[nome] || 0) - (b.numeros[nome] || 0)));
}
const ordenar = (lista, p) => ordenarPor(lista, p.plano ? 'fins' : nomeMedida(p), p.ordem);

function kpisDe(nomes, n, b) {
  return nomes.filter((nome) => n[nome] != null).map((nome) => {
    return Object.assign(medida(nome, n), { rotulo: ROTULO_KPI[nome] || MEDIDAS[nome].rotulo }, camposDaVariacao(variarDe(nome, n, b)));
  });
}

/* Vendas, financiamentos e penetração sempre; o quarto é o seguro ou, por modelo, o ticket.
   Se a pergunta já pôs um deles no herói, a receita total ocupa o lugar. */
function nomesDeKpi(p, heroi) {
  const doContrato = ['pmt', 'prazo', 'entrada'];
  if (doContrato.includes(heroi)) return doContrato.filter((m) => m !== heroi).concat('fins', 'share');
  return ['vendas', 'fins', 'share', p.familia ? 'ticket' : 'receitaSPF'].map((m) => (m === heroi ? 'receitaTotal' : m));
}

/* Uma linha do detalhamento: vendidos, financiados, share e receita, com o valor principal em destaque. */
function linhaDe(nome, n, b, op) {
  const o = op || {}, principal = o.medida || 'receitaTotal';
  const apoio = [contar(n.vendas, 'vendido', 'vendidos'), contar(n.fins, 'financiado', 'financiados'), pct(n.share) + ' de share'];
  const apoioAnterior = b ? ['vendas', 'fins', 'share'].map((m) => valorAnterior(m, b)) : [];
  if (principal !== 'receitaTotal') {
    apoio.push(cent(n.receitaTotal) + ' de receita');
    if (b) apoioAnterior.push(valorAnterior('receitaTotal', b));
  }
  return Object.assign({
    nome, valor: MEDIDAS[principal].fmt(n[principal]), cru: n[principal] || 0,
    vendidos: n.vendas || 0, financiados: n.fins || 0, share: n.share || 0, receita: n.receitaTotal || 0,
    apoio, apoioAnterior, destaque: !!o.destaque
  }, camposDaVariacao(variarDe(principal, n, b)));
}

function bloco(tituloDoBloco, linhas) {
  const maior = linhas.reduce((m, l) => Math.max(m, l.cru), 0);
  return { titulo: tituloDoBloco, linhas: linhas.map((l) => Object.assign({}, l, { parte: maior > 0 ? Math.max(0, l.cru) / maior : 0 })) };
}
const blocoDe = (tituloDoBloco, lista, op) => bloco(tituloDoBloco, lista.map((x) => linhaDe(x.nome, x.numeros, x.antes, {
  medida: op && op.medida, destaque: !!(op && op.destaque) && x.codigo === op.destaque
})));

const versoesDe = (p, dados) => dados.versoes.map((v) => Object.assign({}, v, { nome: nomeVersao(v.codigo, p.familia) }));
const familiasDe = (dados) => dados.familias.map((f) => Object.assign({}, f, { nome: nomeCarro(f.codigo) }));
const deptosDe = (dados) => dados.departamentos.map((x) => Object.assign({}, x, { nome: x.codigo }));

function blocoDePlanos(planos, antes, destaque) {
  const lista = planosEmOrdem(planos), total = lista.reduce((s, x) => s + x.qtd, 0);
  const totalAntes = antes && planosEmOrdem(antes).reduce((s, x) => s + x.qtd, 0);
  return bloco('Planos de Novos', lista.map((x) => {
    const v = antes && antes[x.k] != null ? variarDe('fins', { fins: x.qtd }, { fins: antes[x.k] }) : null;
    return Object.assign({
      nome: PLANO_NOME[x.k], valor: contar(x.qtd, 'contrato', 'contratos'), cru: x.qtd, vendidos: null, financiados: x.qtd, share: null, receita: null,
      apoioAnterior: v && totalAntes ? [pct(antes[x.k] / totalAntes)] : [],
      apoio: [pct(x.qtd / total) + ' dos financiamentos'], destaque: x.k === destaque
    }, camposDaVariacao(v));
  }));
}

/* Como ler os números de um recorte. Vendedor ausente num mês devolve null: os números da loja nunca passam por dele. */
function leitorDe(p, dados) {
  if (p.vendedor) {
    const nome = dados.atual.vendedor.nome;
    return (l) => (l.vendedor && l.vendedor.status === 'ok' && l.vendedor.nome === nome ? l.numeros : null);
  }
  return p.plano ? (l) => l.plano : (l) => l.numeros;
}

function tendenciaDe(lados, nome, ler, rotulo) {
  let anterior = null;
  const meses = lados.map((m, i) => {
    const n = m.lado ? ler(m.lado) : null;
    const base = { nome: mesCurto(m.inicio), periodo: rotuloDatas(m.inicio, m.fim), atual: i === lados.length - 1 };
    if (!n) { anterior = null; return Object.assign(base, { valor: '—', cru: null, vendas: null, fins: null, share: null, apoio: m.lado ? 'Sem registro' : 'Não carregou', direcao: '' }); }
    const v = variar(nome, n[nome], anterior);
    anterior = n[nome] || 0;
    const apoio = n.vendas != null ? [contar(n.vendas, 'venda', 'vendas'), contar(n.fins, 'financiado', 'financiados'), pct(n.share) + ' de share'].join(' · ')
      : n.participacao != null ? pct(n.participacao) + ' dos planos' : '';
    return Object.assign(base, {
      valor: MEDIDAS[nome].fmt(n[nome]), cru: n[nome] || 0, vendas: n.vendas == null ? null : n.vendas, fins: n.fins == null ? null : n.fins,
      share: n.share == null ? null : n.share, apoio, direcao: v ? v.direcao : ''
    });
  });
  return { rotulo: rotulo ? rotulo + ' · últimos 3 meses' : 'Últimos 3 meses', medida: MEDIDAS[nome].rotulo, meses };
}

// ------------------------------------------------------------------ gráfico

/* O rótulo da barra é curto para caber em cinco colunas no celular. O valor exato está no painel. */
function curto(nome, v) {
  if (MEDIDAS[nome].fmt !== cent) return MEDIDAS[nome].fmt(v);
  const n = Number(v) || 0;
  if (Math.abs(n) >= 999950) return 'R$ ' + duas(n / 1e6) + ' mi';
  return Math.abs(n) >= 1000 ? 'R$ ' + uma(n / 1000) + ' mil' : cent(n);
}

/* Sem nenhum valor positivo não há barra para mostrar: a cena fica no carro, que também se anima. */
function comGrafico(tela, forma, itens) {
  if (!itens.some((i) => i.valor > 0)) return tela;
  return Object.assign(tela, { forma, itens });
}

/* As primeiras da lista. `destaque` garante um item no gráfico mesmo fora das primeiras. */
function itensDaLista(lista, nome, op) {
  const o = op || {};
  const vivos = ordenarPor(o.ordem === 'asc' ? lista : lista.filter((x) => (x.numeros[nome] || 0) > 0), nome, o.ordem);
  const itens = vivos.slice(0, LIMITES.MAX_ITENS_GRAFICO);
  const fixo = o.destaque ? vivos.find((x) => x.codigo === o.destaque) : null;
  if (fixo && !itens.includes(fixo)) itens[itens.length - 1] = fixo;
  return itens.map((x, i) => ({ nome: x.nome, valor: x.numeros[nome] || 0, texto: curto(nome, x.numeros[nome]), heroi: o.destaque ? x === fixo : i === 0 }));
}

const itensDaTendencia = (t, nome) => t.meses.filter((m) => m.cru != null).map((m) => ({ nome: m.nome, valor: m.cru, texto: curto(nome, m.cru), heroi: m.atual }));

function itensDePeriodos(p, nome, antes, agora) {
  return [
    { nome: contraDe(p), valor: antes, texto: curto(nome, antes) },
    { nome: rotuloMes(p.inicio, p.fim), valor: agora, texto: curto(nome, agora), heroi: true }
  ];
}

// ------------------------------------------------------------------ alertas

/* Quem lidera, quem vende e financia pouco, quem mais caiu. `geral` é o total do mesmo recorte da lista. */
function alertasDe(lista, geral, contra, onde) {
  const saida = [];
  const lider = ordenarPor(lista.filter((x) => x.numeros.receitaTotal > 0), 'receitaTotal')[0];
  if (lider && lista.length > 1 && geral.receitaTotal > 0) {
    saida.push({ tipo: 'destaque', texto: lider.nome + ' lidera, com ' + pct(lider.numeros.receitaTotal / geral.receitaTotal) + ' da receita' + (onde || '') + '.' });
  }
  const falta = (x) => (geral.share - x.numeros.share) * x.numeros.vendas; // financiamentos que faltam para chegar à média
  const fraco = lista.filter((x) => x.numeros.vendas >= 2 && x.numeros.share <= geral.share - 0.05).sort((a, b) => falta(b) - falta(a))[0];
  if (fraco) {
    saida.push({ tipo: 'atencao', texto: fraco.nome + ': ' + contar(fraco.numeros.vendas, 'venda', 'vendas') + ' e só ' + pct(fraco.numeros.share) + ' de penetração, abaixo da média de ' + pct(geral.share) + '.' });
  }
  const queda = (x) => (x.antes ? x.numeros.receitaTotal - x.antes.receitaTotal : 0);
  const pior = lista.slice().sort((a, b) => queda(a) - queda(b))[0];
  if (pior && contra && queda(pior) <= -0.01) saida.push({ tipo: 'atencao', texto: pior.nome + ' caiu ' + cent(-queda(pior)) + ' contra ' + contra + '.' });
  return saida;
}

const limitarAlertas = (lista) => lista.slice(0, LIMITES.MAX_ALERTAS);

// ------------------------------------------------------------------ telas

function vazia(p, dados, assunto, rotulo, aviso) {
  return {
    titulo: titulo(assunto, p, dados), heroi: { rotulo, valor: '—', cru: null }, variacao: null, kpis: [], tendencia3m: null,
    detalhes: [], alertas: [], forma: 'carro', itens: [], frase: '', aviso
  };
}

/* A base de quase toda resposta: herói, variação, KPIs e três meses do mesmo recorte. */
function executiva(p, dados, assunto, nome) {
  const ler = leitorDe(p, dados);
  const n = ler(dados.atual), b = dados.anterior ? ler(dados.anterior) : null;
  return {
    titulo: titulo(assunto, p, dados), heroi: medida(nome, n), variacao: variarDe(nome, n, b, contraDe(p)),
    kpis: kpisDe(nomesDeKpi(p, nome), n, b), tendencia3m: tendenciaDe(dados.tendencia, nome, ler),
    detalhes: [], alertas: [], forma: 'carro', itens: [], frase: '', aviso: n.vendas || n.fins ? '' : 'Nenhuma venda neste recorte.'
  };
}

/* "dezembro contra novembro" põe os dois períodos lado a lado; sem isso, o gráfico é o da resposta. */
function graficoOuPeriodos(p, dados, tela, nome, forma, itens) {
  const antes = dados.anterior && leitorDe(p, dados)(dados.anterior);
  if (p.comparacaoExplicita && antes) return comGrafico(tela, 'comparacao', itensDePeriodos(p, nome, antes[nome] || 0, tela.heroi.cru));
  return comGrafico(tela, forma, itens);
}

/* As lojas ficam no gráfico, que é o protagonista, e nos alertas: repeti-las em lista no painel virava planilha. */
function telaGrupo(p, dados) {
  const nome = nomeMedida(p), tela = executiva(p, dados, '', nome);
  if (dados.departamentos) tela.detalhes.push(blocoDe('Novos e Seminovos', deptosDe(dados)));
  if (dados.familias) tela.detalhes.push(blocoDe('Modelos', familiasDe(dados)));
  tela.alertas = alertasDe(dados.lojas, dados.atual.numeros, contraDe(p)).slice(0, 2);
  return graficoOuPeriodos(p, dados, tela, nome, 'colunas', itensDaLista(dados.lojas, nome));
}

/* Quem pergunta "quantos vendemos" também quer saber contra quanto. Na tela, os números de agora já estão nos cartões e a
   frase traz só os do período anterior; a voz, que não lê cartão, diz os dois. */
function textosDoCarro(p, dados, heroi) {
  const ler = leitorDe(p, dados), n = ler(dados.atual), b = dados.anterior ? ler(dados.anterior) : null;
  const resumo = (x) => [
    ['receitaTotal', cent(x.receitaTotal) + ' de receita total'], ['vendas', contar(x.vendas, 'venda', 'vendas')],
    ['fins', contar(x.fins, 'financiamento', 'financiamentos')], ['share', pct(x.share) + ' de penetração']
  ].filter(([nome]) => nome !== heroi).map(([, texto]) => texto).join(', ');
  if (!n.vendas && !n.fins) return { frase: '', fala: '' };
  const contra = contraDe(p), frase = b ? contra.charAt(0).toUpperCase() + contra.slice(1) + ': ' + resumo(b) + '.' : '';
  return { frase, fala: (resumo(n) + '. ' + frase).trim() };
}

function telaFamilia(p, dados) {
  const nome = nomeMedida(p), tela = executiva(p, dados, '', nome), versoes = versoesDe(p, dados);
  Object.assign(tela, textosDoCarro(p, dados, nome));
  tela.detalhes.push(blocoDe('Mix por versão', versoes, { destaque: p.modelo }));
  const familia = dados.atual.familia.totais; // a média e o total são os da família, mesmo quando a pergunta é de uma versão
  tela.alertas = limitarAlertas(alertasDe(versoes, { receitaTotal: familia.receitaTotal, share: familia.penetracao }, contraDe(p)));
  const comVenda = versoes.filter((v) => v.numeros.vendas || v.numeros.fins);
  return comGrafico(tela, 'colunas', itensDaLista(comVenda, nome, { destaque: p.modelo }));
}

function telaLoja(p, dados) {
  const nome = nomeMedida(p), tela = executiva(p, dados, '', nome), contra = contraDe(p);
  const ordem = ordenarPor(dados.lojas, 'receitaTotal'), posicao = ordem.findIndex((l) => l.codigo === p.loja) + 1;
  const dept = p.departamento === 'Grupo' ? '' : ' em ' + p.departamento;
  if (posicao) tela.alertas.push({ tipo: 'destaque', texto: posicao + 'ª de ' + ordem.length + ' lojas do grupo em receita total' + dept + '.' });
  if (dados.departamentos) tela.detalhes.push(blocoDe('Novos e Seminovos', deptosDe(dados)));
  if (dados.familias) {
    const familias = familiasDe(dados);
    const novos = dados.departamentos ? dados.departamentos[0].numeros : dados.atual.numeros;
    tela.detalhes.push(blocoDe('Modelos de Novos', familias));
    tela.alertas = tela.alertas.concat(alertasDe(familias, novos, contra, ' de Novos'));
  }
  if (dados.atual.planos) tela.detalhes.push(blocoDePlanos(dados.atual.planos, dados.anterior && dados.anterior.planos));
  tela.alertas = limitarAlertas(tela.alertas);
  return graficoOuPeriodos(p, dados, tela, nome, 'colunas', itensDaTendencia(tela.tendencia3m, nome));
}

function telaTresMeses(p, dados) {
  const nome = nomeMedida(p), tela = executiva(p, dados, p.vendedor ? nomePessoa(dados.atual.vendedor.nome) : '', nome);
  const mes = rotuloMes(p.inicio, p.fim), carregados = tela.tendencia3m.meses.filter((m) => m.cru != null);
  tela.heroi.rotulo += ' · ' + mes;
  tela.tendencia3m.rotulo = 'Os 3 meses lado a lado';
  if (!MEDIAS.has(nome) && carregados.length === 3) {
    const soma = carregados.reduce((s, m) => s + m.cru, 0);
    tela.kpis = tela.kpis.slice(0, 3).concat({ rotulo: 'Soma dos 3 meses', valor: MEDIDAS[nome].fmt(soma), cru: soma, variacao: '', direcao: '' });
  }
  const melhor = carregados.slice().sort((a, b) => b.cru - a.cru)[0];
  if (melhor && melhor.cru > 0 && carregados.length > 1) tela.alertas.push({ tipo: 'destaque', texto: 'Melhor mês: ' + melhor.nome + ', com ' + melhor.valor + '.' });
  if (dados.departamentos) tela.detalhes.push(blocoDe('Novos e Seminovos · ' + mes, deptosDe(dados)));
  if (dados.versoes) {
    const versoes = versoesDe(p, dados), t = dados.atual.familia.totais;
    tela.detalhes.push(blocoDe('Mix por versão · ' + mes, versoes, { destaque: p.modelo }));
    tela.alertas = limitarAlertas(tela.alertas.concat(alertasDe(versoes, { receitaTotal: t.receitaTotal, share: t.penetracao }, contraDe(p))));
  }
  return comGrafico(tela, 'colunas', itensDaTendencia(tela.tendencia3m, nome));
}

function telaVendedor(p, dados) {
  const nome = nomeMedida(p), v = dados.atual.vendedor, tela = executiva(p, dados, nomePessoa(v.nome), nome);
  const ordem = ordenarPor(dados.vendedores, 'receitaTotal'), posicao = ordem.findIndex((x) => x.codigo === v.nome) + 1;
  const onde = p.loja ? ' da ' + (dados.nomesLojas[p.loja] || p.loja) : ' do grupo';
  if (posicao) tela.alertas.push({ tipo: 'destaque', texto: posicao + 'º de ' + ordem.length + ' vendedores' + onde + ' em receita total.' });
  const media = dados.vendedores.reduce((t, x) => ({ vendas: t.vendas + x.numeros.vendas, fins: t.fins + x.numeros.fins }), { vendas: 0, fins: 0 });
  const share = media.vendas ? media.fins / media.vendas : 0, n = dados.atual.numeros;
  if (n.vendas >= 2 && n.share <= share - 0.05) tela.alertas.push({ tipo: 'atencao', texto: 'Penetração de ' + pct(n.share) + ', abaixo da média de ' + pct(share) + ' dos vendedores' + onde + '.' });
  tela.detalhes.push(blocoDe('Primeiros vendedores' + onde, ordem.slice(0, 5).map((x) => Object.assign({}, x, { nome: nomePessoa(x.nome) })), { destaque: v.nome }));
  return graficoOuPeriodos(p, dados, tela, nome, 'colunas', itensDaTendencia(tela.tendencia3m, nome));
}

function telaSemVendedor(p, dados) {
  const varios = dados.atual.vendedor.status === 'varios';
  return vazia(p, dados, 'Vendedor', varios ? 'Qual vendedor?' : 'Vendedor não encontrado', varios
    ? 'Mais de um vendedor tem esse nome. Escreva o nome completo.'
    : 'Não encontrei esse vendedor neste período. Confira o nome ou veja o ranking.');
}

function telaSeguro(p, dados) {
  const nome = 'receitaSPF', tela = executiva(p, dados, 'Seguro', nome), s = dados.seguro;
  if (dados.departamentos) tela.detalhes.push(blocoDe('Seguro em Novos e Seminovos', deptosDe(dados), { medida: nome }));
  if (dados.lojas) tela.detalhes.push(blocoDe('Seguro por loja', ordenarPor(dados.lojas, nome), { medida: nome }));
  if (dados.versoes) tela.detalhes.push(blocoDe('Seguro por versão', versoesDe(p, dados), { medida: nome, destaque: p.modelo }));
  if (!s) return comGrafico(tela, 'colunas', itensDaTendencia(tela.tendencia3m, nome));
  tela.alertas.push({ tipo: 'destaque', texto: s.de100 + ' de cada 100 financiamentos têm seguro (' + inteiro(s.reais) + ' de ' + inteiro(s.fins) + ').' });
  return comGrafico(tela, 'proporcao', [
    { nome: 'Com seguro, de cada 100', valor: s.de100, texto: inteiro(s.de100), heroi: true },
    { nome: 'Sem seguro', valor: 100 - s.de100, texto: inteiro(100 - s.de100) }
  ]);
}

function linhaDoPlano(nome, n, b, destaque) {
  const producao = n.producao != null;
  return {
    nome, valor: contar(n.fins, 'contrato', 'contratos'), cru: n.fins, vendidos: null, financiados: n.fins, share: null, receita: null,
    apoio: producao ? [cent(n.producao) + ' de produção'] : [],
    apoioAnterior: producao && b ? [valorAnterior('producao', b)] : [],
    destaque, ...camposDaVariacao(variarDe('fins', n, b))
  };
}

function telaDuasLojas(p, dados) {
  const nome = p.plano ? 'fins' : nomeMedida(p), fmt = MEDIDAS[nome].fmt, contra = contraDe(p);
  const ler = p.plano ? (l) => l.plano : (l) => l.numeros;
  const lados = dados.lados.map((l) => ({ lado: l, codigo: l.loja, nome: dados.nomesLojas[l.loja] || l.loja, valor: ler(l)[nome] || 0 }));
  const [x, y] = lados, frente = y.valor > x.valor ? y : x, outra = frente === x ? y : x, dif = Math.abs(x.valor - y.valor);
  const rotulo = p.plano ? 'Contratos no ' + PLANO_NOME[p.plano] : MEDIDAS[nome].rotulo;
  const tela = {
    titulo: titulo(x.nome + ' contra ' + y.nome, p, dados),
    heroi: { rotulo: rotulo + ' · ' + frente.nome, valor: fmt(frente.valor), cru: frente.valor },
    variacao: variarDe(nome, ler(frente.lado), frente.lado.antes && ler(frente.lado.antes), contra),
    kpis: [{ rotulo: 'Diferença entre as lojas', valor: fmt(dif), cru: dif, variacao: '', direcao: '' }],
    tendencia3m: tendenciaDe(frente.lado.tendencia, nome, ler, frente.nome),
    detalhes: [bloco('Lado a lado', lados.map((l) => {
      const atual = ler(l.lado), antes = l.lado.antes && ler(l.lado.antes);
      return p.plano ? linhaDoPlano(l.nome, atual, antes, l === frente) : linhaDe(l.nome, atual, antes, { destaque: l === frente });
    }))],
    alertas: [], forma: 'carro', itens: [], aviso: '',
    frase: x.valor === y.valor ? 'As duas lojas empatam neste recorte.' : frente.nome + ' está à frente de ' + outra.nome + '.'
  };
  const daOutra = tendenciaDe(outra.lado.tendencia, nome, ler, outra.nome);
  tela.detalhes.push(bloco(daOutra.rotulo, daOutra.meses.map((m) => ({
    nome: m.nome + ' · ' + m.periodo, valor: m.valor, cru: m.cru, vendidos: m.vendas, financiados: m.fins, share: m.share, receita: null,
    apoio: m.apoio.split(' · '), variacao: '', direcao: m.direcao, destaque: false
  }))));
  if (x.valor <= 0 && y.valor <= 0) tela.aviso = 'Nenhuma das duas lojas tem resultado neste recorte.';
  return comGrafico(tela, 'comparacao', lados.map((l) => ({ nome: l.nome, valor: l.valor, texto: curto(nome, l.valor), heroi: l === frente })));
}

/* Lojas, vendedores ou modelos em ordem. O herói é o primeiro; a tendência é a do recorte inteiro. */
function telaRanking(p, dados, lista, assunto, tituloDaLista) {
  const ordenada = ordenar(lista, p);
  if (!ordenada.length) return vazia(p, dados, assunto, 'Sem dados no período', 'Nenhum resultado neste recorte.');
  const nome = p.plano ? 'fins' : nomeMedida(p), contra = contraDe(p), primeiro = ordenada[0];
  const rotulo = p.plano ? 'Contratos no ' + PLANO_NOME[p.plano] : MEDIDAS[nome].rotulo;
  const visiveis = ordenada.slice(0, MAX_LINHAS_RANKING);
  const tela = {
    titulo: titulo(assunto, p, dados),
    heroi: { rotulo: rotulo + ' · ' + primeiro.nome, valor: MEDIDAS[nome].fmt(primeiro.numeros[nome]), cru: primeiro.numeros[nome] || 0 },
    variacao: variarDe(nome, primeiro.numeros, primeiro.antes, contra),
    kpis: kpisDe(p.plano ? ['producao', 'ticket'] : nomesDeKpi(p, nome), primeiro.numeros, primeiro.antes),
    tendencia3m: tendenciaDe(dados.tendencia, nome, leitorDe(p, dados), recorte(p, dados)),
    detalhes: [], alertas: [], forma: 'carro', itens: [], aviso: '',
    frase: primeiro.nome + (p.ordem === 'asc' ? ' tem o menor resultado.' : ' está em primeiro.')
  };
  const quantos = visiveis.length < ordenada.length ? ' · ' + visiveis.length + ' de ' + ordenada.length : '';
  tela.detalhes.push(p.plano
    ? bloco(tituloDaLista + quantos, visiveis.map((x) => linhaDoPlano(x.nome, x.numeros, x.antes, x === primeiro)))
    : bloco(tituloDaLista + quantos, visiveis.map((x) => linhaDe(x.nome, x.numeros, x.antes, { medida: nome, destaque: x === primeiro }))));
  if (!p.plano) tela.alertas = limitarAlertas(alertasDe(ordenada, dados.atual.numeros, contra));
  comGrafico(tela, 'colunas', itensDaLista(ordenada, nome, { ordem: p.ordem }));
  if (!ordenada.some((x) => x.numeros[nome] > 0)) { tela.frase = ''; tela.aviso = 'Nenhum resultado neste recorte.'; }
  return tela;
}

function planosEmOrdem(planos) {
  return PLANO_PRIORIDADE.map((k) => ({ k, qtd: planos[k] || 0 })).filter((x) => x.qtd > 0)
    .sort((a, b) => b.qtd - a.qtd || PLANO_PRIORIDADE.indexOf(a.k) - PLANO_PRIORIDADE.indexOf(b.k));
}

function telaPlanos(p, dados) {
  const lista = planosEmOrdem(dados.atual.planos), antes = dados.anterior && dados.anterior.planos;
  if (!lista.length) return vazia(p, dados, 'Planos', 'Sem dados no período', 'Nenhum financiamento de Novos neste recorte.');
  const k = lista[0].k, nome = PLANO_NOME[k];
  const doPlano = (l) => {
    const total = planosEmOrdem(l.planos).reduce((s, x) => s + x.qtd, 0), fins = l.planos[k] || 0;
    return { fins, participacao: total ? fins / total : 0 };
  };
  return comGrafico({
    titulo: titulo('Planos', p, dados), heroi: { rotulo: 'Contratos no ' + nome, valor: inteiro(lista[0].qtd), cru: lista[0].qtd },
    variacao: antes ? variarDe('fins', { fins: lista[0].qtd }, { fins: antes[k] || 0 }, contraDe(p)) : null,
    kpis: kpisDe(['vendas', 'fins', 'share', 'producao'], dados.atual.numeros, dados.anterior && dados.anterior.numeros),
    tendencia3m: tendenciaDe(dados.tendencia, 'fins', doPlano, 'Plano ' + nome),
    detalhes: [blocoDePlanos(dados.atual.planos, antes, k)], alertas: [], forma: 'carro', itens: [], aviso: '',
    frase: nome + ' é o plano mais usado, com ' + pct(doPlano(dados.atual).participacao) + ' dos financiamentos.'
  }, 'proporcao', lista.map((x, i) => ({ nome: PLANO_NOME[x.k], valor: x.qtd, texto: inteiro(x.qtd), heroi: i === 0 })));
}

function telaPlano(p, dados) {
  const a = dados.atual.plano, b = dados.anterior && dados.anterior.plano, nome = PLANO_NOME[p.plano], outros = a.totalFins - a.fins;
  const tela = {
    titulo: titulo('Plano ' + nome, p, dados), heroi: { rotulo: 'Contratos no ' + nome, valor: inteiro(a.fins), cru: a.fins },
    variacao: variarDe('fins', a, b, contraDe(p)),
    kpis: kpisDe(['participacao', 'producao', 'receita', 'ticket'], a, b), // por modelo, a RPC só traz a contagem: os demais somem
    tendencia3m: tendenciaDe(dados.tendencia, 'fins', leitorDe(p, dados)),
    detalhes: [blocoDePlanos(dados.atual.planos, dados.anterior && dados.anterior.planos, p.plano)],
    alertas: [], forma: 'carro', itens: [], frase: '', aviso: a.fins ? '' : 'Nenhum contrato no ' + nome + ' neste recorte.'
  };
  if (!a.fins) return comGrafico(tela, 'colunas', itensDaTendencia(tela.tendencia3m, 'fins'));
  return comGrafico(tela, 'proporcao', [{ nome, valor: a.fins, texto: inteiro(a.fins), heroi: true }, { nome: 'Outros planos', valor: outros, texto: inteiro(outros) }]);
}

export const AVISO_SEGURO = 'A contagem de contratos com seguro ("de cada 100") só existe por grupo ou loja. Neste recorte aparece apenas a receita do seguro (SPF).';

/* Seguro pedido por modelo ou por vendedor: a auditoria não separa os contratos assim. */
const seguroSemContagem = (p, dados) => !dados.seguro && nomeMedida(p) === 'receitaSPF' && !!(p.familia || p.vendedor);

export function montar(dados) {
  const p = dados.pedido;
  const semVendedor = !!p.vendedor && dados.atual.vendedor.status !== 'ok';
  const noPlano = p.plano ? ' · ' + PLANO_NOME[p.plano] : '';
  let tela;
  if (semVendedor) tela = telaSemVendedor(p, dados);
  else {
    switch (p.intencao) {
      case 'comparacao_3m': tela = telaTresMeses(p, dados); break;
      case 'comparacao_lojas': tela = telaDuasLojas(p, dados); break;
      case 'ranking_lojas': tela = telaRanking(p, dados, dados.ranking, 'Ranking de lojas' + noPlano, 'Todas as lojas'); break;
      case 'ranking_vendedores':
        tela = telaRanking(p, dados, dados.ranking.map((l) => Object.assign({}, l, {
          nome: nomePessoa(l.nome) + (p.departamento === 'Grupo' && l.departamento ? ' · ' + l.departamento : '')
        })), 'Ranking de vendedores' + noPlano, 'Vendedores');
        break;
      case 'modelos':
        tela = telaRanking(p, dados, dados.modelos.map((m) => Object.assign({}, m, { nome: p.familia ? nomeVersao(m.codigo, p.familia) : nomeCarro(m.codigo) })),
          'Modelos', p.familia ? 'Versões' : 'Modelos');
        break;
      case 'planos': tela = telaPlanos(p, dados); break;
      case 'plano': tela = telaPlano(p, dados); break;
      case 'seguro': tela = telaSeguro(p, dados); break;
      case 'vendedor': tela = telaVendedor(p, dados); break;
      case 'loja': tela = telaLoja(p, dados); break;
      case 'familia':
      case 'modelo': tela = telaFamilia(p, dados); break;
      default: tela = telaGrupo(p, dados);
    }
  }
  const avisos = [tela.aviso];
  if (dados.comparacaoFalhou) avisos.push('A comparação com o período anterior não carregou.');
  else if (dados.tendencia.some((m) => !m.lado)) avisos.push('Um dos três meses não carregou.');
  if (!semVendedor && seguroSemContagem(p, dados)) avisos.push(AVISO_SEGURO);
  return validarTela(Object.assign(tela, {
    aviso: avisos.filter(Boolean).join(' '), intencao: p.intencao, veiculo: veiculoDe(p), periodoAnterior: periodoCurto(p), sugestoes: sugestoes(p, dados)
  }));
}
