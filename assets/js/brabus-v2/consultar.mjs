/* Brabus Resultados v2 — números da Análise Geral.
   Mesmas RPCs (loadMetrics/loadModels), mesmo view-model (buildRealOut,
   modelRowsForFamily) e mesmas funções de agregação da tela. Aqui só se filtra,
   se escolhe e se soma o que a Análise Geral já devolve.
   `deps` permite injetar tudo nos testes: { provider, viewModel, adapter, display, chamarSpf, agora }. */
import { LIMITES, validarPedido } from './contratos.mjs?v=20261231v13';
import { diaIso, norm, tresMeses } from './interpretar.mjs?v=20261231v13';

export const FAMILIAS_NOVOS = ['ECLIPSE CROSS', 'TRITON', 'OUTLANDER'];
const PLANO_QTD = { SUBSIDIADO: 'subsidiadoQtd', 'REVERSÃO': 'reversaoQtd', COPARTICIPADO: 'coparticipadoQtd', 'BALÃO': 'balaoQtd', LINEAR: 'linearQtd' };

let caches = new WeakMap();
export function limparCache() { caches = new WeakMap(); }

function resolver(deps) {
  const g = globalThis;
  const d = Object.assign({
    provider: g.NX_DASHBI_REAL_PROVIDER, viewModel: g.NX_DASHBI_REAL_VIEW_MODEL, adapter: g.NX_DASHBI_ADAPTER,
    display: g.NX_STORE_DISPLAY, chamarSpf: auditoriaSpf, agora: Date.now
  }, deps || {});
  if (!d.provider || !d.viewModel || !d.adapter) throw new Error('A Análise Geral não está disponível nesta tela.');
  return d;
}

function carregarPeriodo(inicio, fim, d) {
  let cache = caches.get(d.provider);
  if (!cache) { cache = new Map(); caches.set(d.provider, cache); }
  const chave = inicio + '|' + fim;
  const guardado = cache.get(chave);
  if (guardado && d.agora() - guardado.em < LIMITES.CACHE_TTL_MS) return guardado.promessa;
  const entrada = { em: d.agora(), promessa: null };
  entrada.promessa = Promise.all([d.provider.loadMetrics(inicio, fim), d.provider.loadModels(inicio, fim)])
    .then((par) => d.viewModel.buildRealOut(par[0], par[1]))
    .catch((erro) => { if (cache.get(chave) === entrada) cache.delete(chave); throw erro; });
  cache.set(chave, entrada);
  return entrada.promessa;
}

/* Os três meses até `hoje`: o que as perguntas do mês, a comparação com o anterior e a tendência leem. Vai para o mesmo
   cache de consultar(), então a pergunta que chegar no meio espera estas chamadas em vez de repetir. Nunca falha: um mês
   que não veio é buscado de novo pela pergunta. */
export function prebuscar(hoje, deps) {
  let d;
  try { d = resolver(deps); } catch (erro) { return Promise.resolve(); }
  const dia = diaIso(hoje);
  return Promise.all(tresMeses(dia.slice(0, 8) + '01', dia).reverse().map((m) => carregarPeriodo(m.inicio, m.fim, d).catch(() => null))).then(() => {});
}

/* Igual ao applyStoreFilter da Análise Geral (dashbi.js). */
export function filtrarLoja(out, loja, adapter) {
  if (!out || !loja) return out;
  const sales = (out.sales || []).filter((x) => x.loja === loja);
  const fins = (out.fins || []).filter((x) => x.loja === loja);
  const filtrado = Object.assign({}, out, { sales, fins, aggs: adapter.aggregate({ sales, fins }) });
  if (out.modelMetricsRows) filtrado.modelMetricsRows = out.modelMetricsRows.filter((r) => r.store === loja);
  return filtrado;
}

const doDept = (lista, dept) => (dept === 'Grupo' ? lista || [] : (lista || []).filter((x) => x.dept === dept));

export function modeloZerado(modelo) {
  return {
    Modelo: modelo, volume: 0, financiada: 0, penetracao: 0, producao: 0, receita: 0, receitaSPF: 0, receitaTotal: 0,
    ticket: 0, pmtMed: 0, prazoMedio: 0, retornoMedio: 0, entradaMed: 0, entradaPct: 0, entradaTotal: 0, entradaQtd: 0, valorVendaTotal: 0,
    subsidiadoQtd: 0, reversaoQtd: 0, coparticipadoQtd: 0, balaoQtd: 0, linearQtd: 0, balaoMed: 0
  };
}

function somarModelos(rows) {
  const t = modeloZerado('');
  let prazo = 0, pmt = 0, balao = 0;
  rows.forEach((r) => {
    ['volume', 'financiada', 'producao', 'receita', 'receitaSPF', 'receitaTotal', 'entradaTotal', 'entradaQtd', 'valorVendaTotal',
      'subsidiadoQtd', 'reversaoQtd', 'coparticipadoQtd', 'balaoQtd', 'linearQtd'].forEach((k) => { t[k] += r[k] || 0; });
    prazo += (r.prazoMedio || 0) * (r.financiada || 0);
    pmt += (r.pmtMed || 0) * (r.financiada || 0);
    balao += (r.balaoMed || 0) * (r.balaoQtd || 0);
  });
  delete t.Modelo;
  t.penetracao = t.volume ? t.financiada / t.volume : 0;
  t.ticket = t.financiada ? t.producao / t.financiada : 0;
  t.retornoMedio = t.producao ? t.receitaTotal / t.producao : 0;
  t.prazoMedio = t.financiada ? prazo / t.financiada : 0;
  t.pmtMed = t.financiada ? pmt / t.financiada : 0;
  t.entradaMed = t.entradaQtd ? t.entradaTotal / t.entradaQtd : 0;
  t.entradaPct = t.valorVendaTotal ? t.entradaTotal / t.valorVendaTotal : 0;
  t.balaoMed = t.balaoQtd ? balao / t.balaoQtd : 0;
  return t;
}

export function familiaDe(out, familia, viewModel) {
  const modelos = viewModel.modelRowsForFamily(out, familia);
  return { nome: familia, totais: somarModelos(modelos), modelos };
}

// Um só formato para KPI de grupo/loja/vendedor e para família/modelo.
const numerosDeKpi = (k) => ({
  vendas: k.vendas, fins: k.fins, share: k.share, producao: k.producao, receita: k.receita, receitaSPF: k.receitaSPF,
  receitaTotal: k.receitaTotal, ticket: k.fins ? k.producao / k.fins : 0, retorno: k.retorno
});
const numerosDeModelo = (m) => ({
  vendas: m.volume, fins: m.financiada, share: m.penetracao, producao: m.producao, receita: m.receita, receitaSPF: m.receitaSPF,
  receitaTotal: m.receitaTotal, ticket: m.ticket, retorno: m.retornoMedio, pmt: m.pmtMed, prazo: m.prazoMedio, entrada: m.entradaMed
});

const ZERADO = Object.freeze({ vendas: 0, fins: 0, share: 0, producao: 0, receita: 0, receitaSPF: 0, receitaTotal: 0, ticket: 0, retorno: 0 });

function vendedorDe(out, pedido, adapter) {
  const partes = norm(pedido.vendedor).split(' ').filter((p) => p.length > 2);
  const bate = (nome) => { const n = norm(nome).split(' '); return partes.length > 0 && partes.every((p) => n.includes(p)); };
  const sales = doDept(out.sales, pedido.departamento).filter((x) => !x.agregadoLoja && bate(x.vendedor));
  const fins = doDept(out.fins, pedido.departamento).filter((x) => !x.agregadoLoja && bate(x.vendedor));
  const nomes = Array.from(new Set(sales.concat(fins).map((x) => x.vendedor)));
  if (nomes.length !== 1) return { status: nomes.length ? 'varios' : 'nenhum', nomes };
  return { status: 'ok', nomes, nome: nomes[0], numeros: numerosDeKpi(adapter.kpiMetricsFor({ sales, fins }, 'Grupo')) };
}

function montarLado(out, pedido, loja, d) {
  const A = d.adapter;
  const base = filtrarLoja(out, loja, A);
  const kpi = A.kpiMetricsFor(base, pedido.departamento);
  const lado = { loja: loja || null, kpi, numeros: numerosDeKpi(kpi), familia: null, modelo: null, planos: null, plano: null };

  if (pedido.familia) {
    lado.familia = familiaDe(base, pedido.familia, d.viewModel);
    lado.numeros = numerosDeModelo(lado.familia.totais);
    if (pedido.modelo) {
      // Modelo sem venda é zero, nunca o total da família.
      lado.modelo = lado.familia.modelos.find((m) => m.Modelo === pedido.modelo) || modeloZerado(pedido.modelo);
      lado.numeros = numerosDeModelo(lado.modelo);
    }
  }

  if (pedido.intencao === 'planos' || pedido.plano || (pedido.intencao === 'loja' && pedido.departamento !== 'Seminovos')) {
    const recorte = lado.modelo || (lado.familia && lado.familia.totais);
    const finsNovos = doDept(base.fins, 'Novos');
    if (recorte) {
      lado.planos = {};
      Object.keys(PLANO_QTD).forEach((p) => { lado.planos[p] = recorte[PLANO_QTD[p]] || 0; });
    } else lado.planos = A.planoCounts(finsNovos);
    if (pedido.plano) {
      const total = Object.keys(lado.planos).reduce((s, p) => s + lado.planos[p], 0);
      const fins = lado.planos[pedido.plano] || 0;
      lado.plano = { nome: pedido.plano, fins, totalFins: total, participacao: total ? fins / total : 0, producao: null, receita: null, ticket: null };
      if (!recorte) {
        // Produção e retorno vêm por plano da RPC. O seguro não: ele é da linha
        // inteira, então receita SPF e receita total por plano seriam estimativa.
        const doPlano = finsNovos.filter((f) => A.planoKeyOperacao(f) === pedido.plano);
        lado.plano.producao = doPlano.reduce((s, f) => s + (f.producao || 0), 0);
        lado.plano.receita = doPlano.reduce((s, f) => s + (f.receita || 0), 0);
        lado.plano.ticket = fins ? lado.plano.producao / fins : 0;
      }
    }
  }
  if (pedido.vendedor) {
    lado.vendedor = vendedorDe(base, pedido, A);
    if (lado.vendedor.status === 'ok') lado.numeros = lado.vendedor.numeros;
  }
  return lado;
}

function nomeLoja(codigo, d) { return d.display && d.display.storeDisplayName ? d.display.storeDisplayName(codigo) : String(codigo); }

function ranking(out, pedido, d) {
  const A = d.adapter;
  const porVendedor = pedido.intencao === 'ranking_vendedores';
  const base = filtrarLoja(out, pedido.loja, A);
  if (pedido.familia) {
    const codigos = Array.from(new Set((base.modelMetricsRows || []).map((r) => r.store).filter(Boolean)));
    return codigos.map((codigo) => {
      const fam = familiaDe(filtrarLoja(base, codigo, A), pedido.familia, d.viewModel);
      const m = pedido.modelo ? fam.modelos.find((x) => x.Modelo === pedido.modelo) || modeloZerado(pedido.modelo) : fam.totais;
      return { codigo, nome: nomeLoja(codigo, d), numeros: numerosDeModelo(m) };
    }).filter((l) => l.numeros.vendas || l.numeros.fins);
  }
  let sales = doDept(base.sales, pedido.departamento);
  let fins = doDept(base.fins, pedido.departamento);
  if (pedido.plano) { sales = []; fins = fins.filter((f) => A.planoKeyOperacao(f) === pedido.plano); }
  return A.rankingFromViews(sales, fins, porVendedor ? 'vendedor' : 'loja').map((r) => {
    const partes = String(r.Nome).split(' | ');
    return {
      codigo: partes[0],
      nome: porVendedor ? partes[0] : nomeLoja(partes[0], d),
      departamento: porVendedor ? partes[1] : null,
      loja: porVendedor ? partes[2] : partes[0],
      numeros: {
        vendas: r.vendas, fins: r.fin, share: r.penetracao, producao: r.producao, receita: r.receita, receitaSPF: r.receitaSPF,
        receitaTotal: r.receitaTotal, ticket: r.fin ? r.producao / r.fin : 0, retorno: r.retorno
      }
    };
  });
}

function modelosDe(out, pedido, d) {
  const base = filtrarLoja(out, pedido.loja, d.adapter);
  if (pedido.familia) {
    return familiaDe(base, pedido.familia, d.viewModel).modelos
      .filter((m) => m.volume || m.financiada).map((m) => ({ codigo: m.Modelo, numeros: numerosDeModelo(m) }));
  }
  return FAMILIAS_NOVOS.map((f) => ({ codigo: f, numeros: numerosDeModelo(familiaDe(base, f, d.viewModel).totais) }));
}

/* Todas as versões da família que a Análise Geral devolve, inclusive as sem venda. */
function versoesDe(out, pedido, d) {
  return familiaDe(filtrarLoja(out, pedido.loja, d.adapter), pedido.familia, d.viewModel).modelos
    .map((m) => ({ codigo: m.Modelo, numeros: numerosDeModelo(m) }));
}

function departamentosDe(out, pedido, d) {
  const base = filtrarLoja(out, pedido.loja, d.adapter);
  return ['Novos', 'Seminovos'].map((dept) => ({ codigo: dept, numeros: numerosDeKpi(d.adapter.kpiMetricsFor(base, dept)) }));
}

/* A mesma lista nos dois períodos: cada item leva em `antes` os números dele no período anterior.
   Sem o período anterior, `antes` é null; item que não existia nele vale zero. */
function comAntes(listar, out, antes) {
  const chave = (x) => [x.codigo, x.departamento || '', x.loja || ''].join('|');
  const anteriores = antes ? new Map(listar(antes).map((x) => [chave(x), x.numeros])) : null;
  return listar(out).map((x) => Object.assign(x, { antes: anteriores ? anteriores.get(chave(x)) || ZERADO : null }));
}

// ------------------------------------------------------------------ seguro

/* Auditoria do SPF (só MASTER). Falha aqui nunca derruba a resposta: some apenas o "de cada 100". */
function auditoriaSpf(inicio, fim) {
  const cfg = globalThis.NX_INTELLIGENCE_CONFIG || {};
  if (!cfg.supabaseUrl || !globalThis.NX_AUTH) return Promise.resolve(null);
  return globalThis.NX_AUTH.getAccessToken().then((token) => {
    if (!token) return null;
    return fetch(cfg.supabaseUrl + '/rest/v1/rpc/master_operational_spf_audit_period', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.supabasePublishableKey, Authorization: 'Bearer ' + token },
      body: JSON.stringify({ p_start: inicio, p_end: fim })
    }).then((r) => (r.ok ? r.json() : null));
  });
}

/* Conta os contratos com seguro real NO MESMO recorte dos financiamentos.
   Se a auditoria não trouxer as colunas para filtrar, devolve null em vez de misturar loja com Grupo. */
export function seguroNoRecorte(corpo, pedido, fins) {
  if (!corpo || !Array.isArray(corpo.rows) || pedido.familia || pedido.plano || pedido.vendedor) return null;
  let rows = corpo.rows;
  if (pedido.loja) {
    if (!rows.length || !rows.every((r) => typeof r.store === 'string') || !rows.some((r) => r.store === pedido.loja)) return null;
    rows = rows.filter((r) => r.store === pedido.loja);
  }
  if (pedido.departamento !== 'Grupo') {
    const alvo = pedido.departamento.toUpperCase();
    if (!rows.length || !rows.every((r) => typeof r.department === 'string')) return null;
    rows = rows.filter((r) => r.department.toUpperCase() === alvo);
  }
  let reais = 0, simbolicos = 0;
  rows.forEach((r) => {
    const bruto = Number(r.spf_bruto || 0);
    if (bruto === 1) simbolicos += 1; else if (bruto > 1) reais += 1;
  });
  if (!fins || reais > fins) return null;
  return { reais, simbolicos, fins, de100: Math.round((reais / fins) * 100) };
}

// ------------------------------------------------------------------ entrada

export async function consultar(pedido, deps) {
  validarPedido(pedido);
  if (pedido.tipo !== 'analise') throw new Error('Este pedido não consulta números.');
  const d = resolver(deps);
  const { intencao, departamento, familia, vendedor, plano, loja } = pedido;
  const spf = intencao === 'seguro' && !familia
    ? Promise.resolve().then(() => d.chamarSpf(pedido.inicio, pedido.fim)).catch(() => null) : Promise.resolve(null);

  // Como na Análise Geral: o período pedido é o principal; se só a comparação ou um mês da tendência falhar, a
  // resposta sai sem ele. Tudo em paralelo; meses repetidos saem do cache e não viram nova chamada.
  const opcional = (inicio, fim) => carregarPeriodo(inicio, fim, d).catch(() => null);
  const meses = tresMeses(pedido.inicio, pedido.fim);
  const [out, antes, trio, corpoSpf] = await Promise.all([
    carregarPeriodo(pedido.inicio, pedido.fim, d),
    pedido.comparacaoInicio ? opcional(pedido.comparacaoInicio, pedido.comparacaoFim) : null,
    Promise.all(meses.map((m) => opcional(m.inicio, m.fim))),
    spf
  ]);

  const nomes = {};
  [loja].concat(pedido.lojas || []).filter(Boolean).forEach((c) => { nomes[c] = nomeLoja(c, d); });

  // O mesmo mês pode ser o pedido, o anterior e parte da tendência: cada recorte é montado uma vez só.
  const prontos = new Map();
  const lado = (periodo, l) => {
    if (!periodo) return null;
    if (!prontos.has(periodo)) prontos.set(periodo, new Map());
    const daqui = prontos.get(periodo);
    if (!daqui.has(l)) daqui.set(l, montarLado(periodo, pedido, l, d));
    return daqui.get(l);
  };
  const tendencia = (l) => meses.map((m, i) => ({ inicio: m.inicio, fim: m.fim, lado: lado(trio[i], l) }));

  const dados = {
    pedido, nomesLojas: nomes, comparacaoFalhou: !!pedido.comparacaoInicio && !antes,
    atual: lado(out, loja), anterior: lado(antes, loja), tendencia: tendencia(loja),
    lados: null, ranking: null, modelos: null, versoes: null, departamentos: null, familias: null, lojas: null, vendedores: null, seguro: null
  };

  // O contexto de cada resposta, sempre com o período anterior de cada item.
  const lista = (funcao, variante) => comAntes((o) => funcao(o, Object.assign({}, pedido, variante), d), out, antes);
  const geral = !familia && !vendedor && !plano;
  if (intencao === 'comparacao_lojas') {
    dados.lados = pedido.lojas.map((l) => Object.assign({}, lado(out, l), { antes: lado(antes, l), tendencia: tendencia(l) }));
  }
  if (intencao === 'ranking_lojas' || intencao === 'ranking_vendedores') dados.ranking = lista(ranking);
  if (intencao === 'modelos') dados.modelos = lista(modelosDe);
  if (familia) dados.versoes = lista(versoesDe);
  if (geral && departamento === 'Grupo' && ['resumo', 'loja', 'comparacao_3m', 'seguro'].includes(intencao)) dados.departamentos = lista(departamentosDe);
  if (geral && departamento !== 'Seminovos' && (intencao === 'loja' || (intencao === 'resumo' && departamento === 'Novos'))) dados.familias = lista(modelosDe);
  if (geral && (intencao === 'resumo' || intencao === 'loja' || (intencao === 'seguro' && !loja))) dados.lojas = lista(ranking, { intencao: 'ranking_lojas', loja: null });
  if (intencao === 'vendedor') dados.vendedores = lista(ranking, { intencao: 'ranking_vendedores', vendedor: null });
  if (intencao === 'seguro') dados.seguro = seguroNoRecorte(corpoSpf, pedido, dados.atual.numeros.fins);
  return dados;
}
