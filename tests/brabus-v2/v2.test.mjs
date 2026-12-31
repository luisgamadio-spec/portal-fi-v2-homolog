/* Verificação da v2 com dados 100% fictícios. Rodar: node --test v2.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const REPO = 'C:/Users/luis9/orca/portal-fi-v2-homolog/assets/js/';
globalThis.window = globalThis;
for (const f of ['adapters/dashbi.adapter.js', 'adapters/dashbi-real-view-model.js', 'lookups/store-display.js']) vm.runInThisContext(fs.readFileSync(REPO + f, 'utf8'));
const imp = (f) => import(pathToFileURL(REPO + 'brabus-v2/' + f).href);
const { interpretar } = await imp('interpretar.mjs');
const { consultar, limparCache, seguroNoRecorte } = await imp('consultar.mjs');
const { montar, sinalPct, AVISO_SEGURO } = await imp('montar.mjs');
const { ESTADOS } = await imp('contratos.mjs');
const { reduzir, estadoInicial } = await imp('controlador.mjs');
const { medirGrafico, amostrarCarro } = await imp('palco2d.mjs');
const HOJE = '2026-12-30';
const A = globalThis.NX_DASHBI_ADAPTER;
const q = (t) => interpretar(t, HOJE, { adapter: A });

const LOJAS = ['EUROPA', 'ALPHAVILLE', 'ANALIA FRANCO', 'BANDEIRANTES', 'BARRA FUNDA', 'GASTAO', 'NACOES', 'ABC'];
function payload(f) {
  const rows = [], modelos = [];
  LOJAS.forEach((store, i) => {
    ['NOVOS', 'SEMINOVOS'].forEach((department, j) => {
      const fin = 2 + i % 3;
      const pb = [{ plan_type: 'SUBSIDIADO', financed_count: 1, production_value: 50000.11 * f, return_value: 1000.37 * f, average_balloon_value: 0 },
        { plan_type: 'BALÃO', financed_count: fin - 1, production_value: 40000.23 * f, return_value: 700.01 * (i + 1) * f, average_balloon_value: 900 }];
      rows.push({ store, department, seller_name: 'FICTICIO TESTE ' + 'ABCDEFGH'[i] + (j ? 'X' : 'Y'), sold_count: 5 + i, sales_value: 1e5, financed_count: fin, plan_breakdown: pb,
        spf_net_value: 123.45 * (i + 1), return_value: pb[0].return_value + pb[1].return_value });
    });
    modelos.push({ store, department: 'NOVOS', model: i % 2 ? 'ECLIPSE CROSS RUSH' : 'TRITON KATANA', sold_count: 3 + i, financed_count: 2, production_value: 90000.5, return_value: 1500.25 * f, spf_net_value: 200.1,
      average_installments: 36, average_installment_value: 2000, entry_total: 50000, entry_sales_value_total: 200000, valid_entry_count: 2,
      plan_breakdown: [{ plan_type: 'LINEAR', financed_count: 2, average_balloon_value: 0 }] });
  });
  return [{ rows }, { rows: modelos }];
}
function deps(extra) {
  const chamadas = [];
  const par = (ini) => payload(ini.startsWith('2026-12') ? 1 : 0.8);
  return Object.assign({ chamadas, agora: () => 1, provider: { loadMetrics: async (a, b) => { chamadas.push(a + '|' + b); return par(a)[0]; }, loadModels: async (a) => par(a)[1] }, chamarSpf: async () => null }, extra);
}
const tela = async (t, d) => montar(await consultar(q(t), d || deps()));

test('frases', () => {
  const casos = [
    ['Resultado da Europa.', { loja: 'EUROPA', intencao: 'loja', departamento: 'Grupo' }],
    ['Brabus Resultados, como é que está o resultado de Eclipse dentro do mês de dezembro?', { familia: 'ECLIPSE CROSS', intencao: 'familia', departamento: 'Novos', inicio: '2026-12-01', fim: '2026-12-30' }],
    ['Brabus Resultados: Europa, zero km, dezembro!', { loja: 'EUROPA', departamento: 'Novos' }],
    ['jd europa', { loja: 'EUROPA' }], ['Nações Unidas em nov', { loja: 'NACOES', inicio: '2026-11-01', fim: '2026-11-30' }], ['gastão vidigal', { loja: 'GASTAO' }],
    ['barra em dezembro', { loja: 'BARRA FUNDA' }], ['como foi a Anália Franco em out', { loja: 'ANALIA FRANCO', inicio: '2026-10-01' }],
    ['Europa contra Alphaville', { intencao: 'comparacao_lojas', lojas: ['EUROPA', 'ALPHAVILLE'], loja: null }],
    ['Barra Funda vs ABC', { intencao: 'comparacao_lojas', lojas: ['BARRA FUNDA', 'ABC'] }],
    ['comparar Bandeirantes com Gastão em novembro', { lojas: ['BANDEIRANTES', 'GASTAO'], inicio: '2026-11-01' }],
    ['dezembro do ano passado', { inicio: '2025-12-01', fim: '2025-12-31', intencao: 'resumo' }],
    ['novembro', { inicio: '2026-11-01', fim: '2026-11-30' }], ['mês passado', { inicio: '2026-11-01' }], ['resultado deste mês', { fim: '2026-12-30' }],
    ['01/12 a 15/12', { inicio: '2026-12-01', fim: '2026-12-15' }], ['Eclipse de 01/12/2026 a 30/12/2026', { inicio: '2026-12-01', fim: '2026-12-30', familia: 'ECLIPSE CROSS' }],
    ['01/12 - 15/12 Europa', { inicio: '2026-12-01', fim: '2026-12-15', loja: 'EUROPA' }], ['de 1 a 15 de dezembro', { inicio: '2026-12-01', fim: '2026-12-15' }],
    ['dezembro contra novembro', { inicio: '2026-12-01', comparacaoInicio: '2026-11-01', comparacaoFim: '2026-11-30', comparacaoExplicita: true }],
    ['novembro contra outubro', { inicio: '2026-11-01', comparacaoInicio: '2026-10-01', comparacaoFim: '2026-10-31' }],
    ['dezembro contra dezembro do ano passado', { inicio: '2026-12-01', comparacaoInicio: '2025-12-01', comparacaoFim: '2025-12-30' }],
    ['Europa contra novembro', { loja: 'EUROPA', inicio: '2026-12-01', comparacaoInicio: '2026-11-01' }],
    ['resultado de hoje', { inicio: '2026-12-30', fim: '2026-12-30' }], ['como foi ontem no grupo', { inicio: '2026-12-29', fim: '2026-12-29' }],
    ['resultado deste ano', { inicio: '2026-01-01', fim: '2026-12-30', comparacaoInicio: null }], ['resultado desta semana', { inicio: '2026-12-28' }], ['vendas em 2025', { inicio: '2025-01-01', fim: '2025-12-31', medida: 'vendas' }],
    ['análise de modelos', { intencao: 'modelos', departamento: 'Novos' }], ['Eclipse Cross Tarmac', { modelo: 'ECLIPSE CROSS TARMAC', intencao: 'modelo' }],
    ['outlander signature em dezembro', { modelo: 'OUTLANDER SIGNATURE' }], ['Eclipse HPE-S 4x4', { modelo: 'ECLIPSE CROSS HPE-S 4X4' }], ['triton hpe s', { modelo: 'TRITON HPE-S' }], ['eclipse hpe', { modelo: 'ECLIPSE CROSS HPE' }],
    ['Katana', { modelo: 'TRITON KATANA', familia: 'TRITON' }], ['L200 em dezembro', { familia: 'TRITON' }],
    ['ranking de lojas em dezembro', { intencao: 'ranking_lojas' }], ['qual loja vendeu mais', { intencao: 'ranking_lojas', medida: 'vendas' }], ['Ranking de vendedores de novos', { intencao: 'ranking_vendedores', departamento: 'Novos' }], ['quem vendeu mais em dezembro', { intencao: 'ranking_vendedores' }],
    ['vendedor Fulano Ficticio em dezembro', { intencao: 'vendedor', vendedor: 'fulano ficticio' }],
    ['planos do Eclipse', { intencao: 'planos', familia: 'ECLIPSE CROSS' }], ['plano balão em dezembro', { intencao: 'plano', plano: 'BALÃO' }], ['planos da Europa', { intencao: 'planos', loja: 'EUROPA' }], ['subsidiados', { plano: 'SUBSIDIADO' }],
    ['seguro da Europa', { intencao: 'seguro', loja: 'EUROPA' }], ['usados em dezembro', { departamento: 'Seminovos', intencao: 'resumo' }], ['semi-novos', { departamento: 'Seminovos' }],
    ['parcela média do Eclipse', { medida: 'pmt', familia: 'ECLIPSE CROSS' }], ['produção de Novos', { medida: 'producao', departamento: 'Novos' }]
  ];
  const erros = [];
  for (const [t, e] of casos) {
    const r = q(t);
    if (r.tipo !== 'analise') { erros.push(t + ' => ' + JSON.stringify(r)); continue; }
    for (const k of Object.keys(e)) if (JSON.stringify(r[k]) !== JSON.stringify(e[k])) erros.push(t + ' ' + k + '=' + JSON.stringify(r[k]) + ' esperado ' + JSON.stringify(e[k]));
    assert.deepEqual(interpretar(t, HOJE), r, 'fallback sem adaptador: ' + t);
  }
  const tipo = (lista, esperado) => lista.forEach((t) => { const r = q(t); if (r.tipo !== esperado) erros.push(t + ' => ' + r.tipo + '/' + (r.intencao || r.mensagem) + ' esperado ' + esperado); });
  tipo(['Europa e Alphaville', 'loja Moema', 'resultado da Moema em dezembro', 'Europa contra Moema', 'barra da tijuca', 'novos e seminovos', 'Eclipse seminovos', 'planos de seminovos', '15/12 a 01/12', '31/02 a 05/03', '',
    '   ', 'oi', 'jimny em dezembro', 'resultado do Jimny', 'eclipse hpe-s', 'tarmac', 'resultado da loja', 'novembro e dezembro', 'parcela média', 'Eclipse contra janeiro de 2027', 'meta do mês', 'eclipse e triton', 'Triton signature'], 'duvida');
  tipo(['salário', 'Salários da Europa', 'comissão do vendedor', 'comissoes', 'holerite', 'contracheque', 'contra-cheque', 'folha de pagamento', 'remuneração', 'quanto ganha o vendedor', 'quanto o vendedor recebe', 'quanto ganha Fulano', 'faturamento e salário', 'comissão do banco', 'bônus'], 'recusa');
  tipo(['banco', 'quais bancos', 'propostas recusadas', 'recusada', 'faturamento da Europa', 'score', 'simulador', 'simuladores', 'prospecção'], 'fora_escopo');
  assert.equal(erros.length, 0, '\n' + erros.join('\n'));
});

test('números iguais aos da Análise Geral', async () => {
  const [m, mm] = payload(1);
  const out = globalThis.NX_DASHBI_REAL_VIEW_MODEL.buildRealOut(m, mm);
  assert.equal((await tela('resultado do grupo em dezembro')).heroi.cru, A.kpiMetricsFor(out, 'Grupo').receitaTotal);
  const soma = m.rows.reduce((s, r) => s + r.return_value + r.spf_net_value, 0);
  assert.ok(Math.abs(A.kpiMetricsFor(out, 'Grupo').receitaTotal - soma) < 0.005);
  const rk = await tela('ranking de lojas em dezembro');
  assert.equal(rk.detalhes[0].linhas.length, LOJAS.length, 'todas as lojas na tela, sem clique');
  assert.ok(Math.abs(rk.detalhes[0].linhas.reduce((s, l) => s + l.cru, 0) - soma) < 0.005);
  assert.equal(rk.itens.length, 5);
});

test('telas: limites, título e ida e volta das sugestões', async () => {
  const frases = ['resultado do grupo', 'Europa em dezembro', 'Europa contra Alphaville', 'Eclipse em dezembro', 'eclipse rush', 'eclipse tarmac', 'análise de modelos', 'modelos do eclipse', 'ranking de lojas', 'pior loja em dezembro',
    'ranking de lojas do Eclipse', 'ranking de vendedores', 'vendedor ficticio', 'vendedor inexistente', 'planos', 'planos do eclipse', 'plano balão', 'plano balão do eclipse', 'plano linear', 'seguro', 'seguro da Europa', 'dezembro contra novembro', 'resultado deste ano',
    'parcela média do eclipse', 'share de seminovos', 'ranking de lojas em balão', 'Europa contra ABC no plano balão', 'outlander',
    'últimos 3 meses', 'compara outubro, novembro e dezembro', 'evolução da Europa', 'últimos 3 meses do Eclipse'];
  // nestas, a barra em destaque é o próprio herói; nas outras (grupo, família) ela é o primeiro do detalhamento
  const mesmoHeroi = ['loja', 'vendedor', 'modelo', 'modelos', 'ranking_lojas', 'ranking_vendedores', 'planos', 'plano', 'comparacao_lojas', 'comparacao_3m'];
  for (const f of frases) {
    const t = await tela(f);
    console.log(f.padEnd(34), '|', t.forma, '|', t.titulo, '|', t.heroi.rotulo, t.heroi.valor, '|', t.variacao ? t.variacao.valor + ' ' + t.variacao.contra : '-', '|', t.kpis.map((a) => a.rotulo + ' ' + a.valor).join('; '), '|', t.itens.map((i) => i.nome + '=' + i.texto).join('; '), '|', t.alertas.map((a) => a.texto).join(' '), '|', t.frase, t.aviso);
    assert.ok(t.kpis.length <= 4, f); assert.ok(t.alertas.length <= 3, f); assert.ok(t.itens.length <= 5, f); assert.ok(t.sugestoes.length <= 3);
    assert.match(t.titulo, /\d{4}$/);
    const h = t.itens.find((i) => i.heroi); if (h && mesmoHeroi.includes(t.intencao)) assert.equal(h.valor, t.heroi.cru, f);
    // resumo só de Seminovos não tem Novos vs. Seminovos nem modelos: o detalhamento é o gráfico das lojas
    const soGrafico = t.intencao === 'comparacao_3m' || (f === 'share de seminovos' && t.forma === 'colunas');
    if (t.heroi.cru) { assert.equal(t.tendencia3m.meses.length, 3, f); assert.ok(t.detalhes.length || soGrafico, f + ' sem detalhamento'); }
    for (const s of t.sugestoes) { const r = q(s.pergunta); assert.equal(r.tipo, 'analise', f + ' → ' + s.pergunta + ' ' + r.mensagem); await tela(s.pergunta); }
  }
});

test('modelos: todos aparecem no detalhamento, mesmo além das cinco barras do gráfico', async () => {
  const lista = ['TRITON KATANA', 'TRITON HPE', 'OUTLANDER SIGNATURE', 'ECLIPSE CROSS RUSH', 'ECLIPSE CROSS HPE', 'TRITON GLX']
    .map((codigo, i) => ({ codigo, numeros: { receitaTotal: 600 - i * 100, vendas: 10 + i } }));
  const base = await consultar(q('análise de modelos'), deps());
  for (let n = 1; n <= lista.length; n++) {
    const modelos = lista.slice(0, n);
    const t = montar({ ...base, modelos });
    assert.deepEqual(t.kpis.map((a) => [a.rotulo, a.cru]), [['Vendas', 10]], n + ' modelos');
    assert.equal(t.itens.length, Math.min(n, 5)); assert.equal(t.detalhes[0].linhas.length, n);
    assert.equal(t.detalhes[0].linhas.reduce((s, l) => s + l.cru, 0), modelos.reduce((s, m) => s + m.numeros.receitaTotal, 0), 'nenhum modelo some');
  }
  const v = montar({ ...base, pedido: q('vendas por modelo'), modelos: lista });
  assert.equal(v.heroi.cru, 15); assert.equal(v.itens.length, 5); assert.equal(v.detalhes[0].linhas.length, 6);
});

test('plano e comparação entre períodos: herói, variação e KPIs do recorte', async () => {
  const c = await tela('dezembro contra novembro');
  assert.equal(c.forma, 'comparacao'); assert.equal(c.itens.length, 2);
  assert.equal(c.variacao.direcao, 'subindo'); assert.equal(c.variacao.contra, 'vs. novembro');
  assert.deepEqual(c.kpis.map((a) => a.rotulo), ['Vendas', 'Financiamentos', 'Penetração (share)', 'Seguro (SPF)']);
  const p = await tela('plano balão');
  assert.equal(p.forma, 'proporcao');
  assert.deepEqual(p.kpis.map((a) => a.rotulo), ['Participação nos planos', 'Produção', 'Retorno', 'Ticket médio']);
  assert.ok(p.variacao);
  const ano = await tela('plano balão neste ano');
  assert.equal(ano.variacao, null, 'ano inteiro não tem mês anterior comparável');
});

test('seguro por modelo ou vendedor avisa que o "de cada 100" não existe no recorte', async () => {
  for (const f of ['seguro do Eclipse', 'seguro do Eclipse Rush', 'seguro do vendedor Ficticio TesteAY']) {
    const d = await consultar(q(f), deps());
    if (d.pedido.vendedor) d.atual.vendedor = { status: 'ok', nome: 'FICTICIO TESTE AY', nomes: ['FICTICIO TESTE AY'], numeros: d.atual.numeros };
    const t = montar(d);
    assert.ok(t.aviso.includes(AVISO_SEGURO), f + ' → ' + t.aviso);
    assert.match(t.heroi.rotulo, /^Receita do seguro/, f);
  }
  for (const f of ['seguro', 'seguro da Europa', 'Eclipse em dezembro', 'ranking de lojas']) assert.ok(!(await tela(f)).aviso.includes('de cada 100'), f);
  const semNome = await tela('seguro do vendedor Inexistente'); // não achou a pessoa: a tela não fala de seguro
  assert.ok(!semNome.aviso.includes('de cada 100'));
});

test('o carro de pontos acompanha o modelo da pergunta', async () => {
  assert.equal((await tela('Eclipse em dezembro')).veiculo, 'suv');
  assert.equal((await tela('Triton em dezembro')).veiculo, 'picape');
  assert.equal((await tela('resultado do grupo')).veiculo, 'picape');
});

test('modelo sem venda é zero; anterior também', async () => {
  const d = await consultar(q('eclipse tarmac'), deps());
  assert.equal(d.atual.modelo.volume, 0); assert.equal(d.atual.numeros.receitaTotal, 0); assert.equal(d.anterior.numeros.receitaTotal, 0);
  assert.ok(d.atual.familia.totais.volume > 0);
});

test('seguro nunca mistura loja com grupo', () => {
  const p = q('seguro da Europa'), g = q('seguro');
  const semLoja = { rows: [{ spf_bruto: 500 }, { spf_bruto: 1 }] };
  assert.equal(seguroNoRecorte(semLoja, p, 4), null);
  assert.deepEqual(seguroNoRecorte(semLoja, g, 4), { reais: 1, simbolicos: 1, fins: 4, de100: 25 });
  const comLoja = { rows: [{ spf_bruto: 500, store: 'EUROPA', department: 'NOVOS' }, { spf_bruto: 700, store: 'ABC', department: 'NOVOS' }] };
  assert.equal(seguroNoRecorte(comLoja, p, 4).reais, 1);
});

test('cache de 5 minutos, limpeza e falha só da comparação', async () => {
  let agora = 0; const d = deps({ agora: () => agora });
  await consultar(q('grupo'), d); await consultar(q('ranking de lojas'), d);
  assert.deepEqual(d.chamadas.slice().sort(), ['2026-10-01|2026-10-30', '2026-11-01|2026-11-30', '2026-12-01|2026-12-30'], 'três meses, uma chamada cada');
  agora = 300001; await consultar(q('ranking de lojas'), d); assert.equal(d.chamadas.length, 6);
  limparCache(); await consultar(q('ranking de lojas'), d); assert.equal(d.chamadas.length, 9);
  const x = deps(); const lm = x.provider.loadMetrics; x.provider.loadMetrics = (a, b) => (a.startsWith('2026-11') ? Promise.reject(new Error('x')) : lm(a, b));
  const t = await tela('Europa em dezembro', x); assert.equal(t.variacao, null); assert.equal(t.itens.length, 2, 'os dois meses que carregaram'); assert.match(t.aviso, /comparação/);
});

test('sinalPct', () => { assert.equal(sinalPct(5, 0), 'Novo'); assert.equal(sinalPct(0, 0), '—'); assert.equal(sinalPct(5, null), '—'); assert.equal(sinalPct(12, 10), '+20,0%'); assert.equal(sinalPct(8, 10), '−20,0%'); });

test('estado: pedido antigo é descartado', () => {
  let e = reduzir(estadoInicial(), { tipo: 'PRONTO' }); assert.equal(e.nome, ESTADOS.PRONTO); assert.equal(e.ouvir, false);
  e = reduzir(e, { tipo: 'PERGUNTAR', texto: 'a' }); e = reduzir(e, { tipo: 'PERGUNTAR', texto: 'b' });
  assert.equal(reduzir(e, { tipo: 'RESPOSTA', pedidoId: 1, tela: { sugestoes: [] } }), e);
  assert.equal(reduzir(e, { tipo: 'RESPOSTA', pedidoId: 2, tela: { sugestoes: [] } }).nome, ESTADOS.RESPOSTA);
});

test('palco: medidas e carro', () => {
  const m = medirGrafico('colunas', [{ valor: 10, heroi: true }, { valor: 5 }, { valor: 0 }], 900, 600);
  assert.ok(Math.abs(m.barras[0].h - 2 * m.barras[1].h) < 0.01); assert.equal(m.barras[2].h, 0);
  const b = fs.readFileSync(REPO + 'br-pontos/carros/picape-1.bin');
  assert.equal(amostrarCarro(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)).length, 3200);
});

