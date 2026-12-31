/* Rodada 6 da v2: junto de cada variação, o valor do período anterior que a gerou. Dados sintéticos, sem rede.
   Rodar: node --test tests/brabus-v2/rodada6.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { interpretar } from '../../assets/js/brabus-v2/interpretar.mjs';
import { consultar, limparCache } from '../../assets/js/brabus-v2/consultar.mjs';
import { montar, periodoCurto } from '../../assets/js/brabus-v2/montar.mjs';
import { textoParaFalar } from '../../assets/js/brabus-v2/voz.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const RPC = JSON.parse(ler('tests/brabus-v2/fixtures/kimi_fixture_sintetica.json')).rpcs;
const caixa = { console };
caixa.window = caixa.self = caixa;
vm.createContext(caixa);
for (const f of ['dashbi.adapter.js', 'dashbi-real-view-model.js']) vm.runInContext(ler('assets/js/adapters/' + f), caixa, { filename: f });
const ADAPTER = caixa.NX_DASHBI_ADAPTER, VIEW = caixa.NX_DASHBI_REAL_VIEW_MODEL;

/* Dezembro é o "atual" da fixture; qualquer outro mês é o "anterior". `falha` derruba os períodos que começam assim. */
const chamadas = [];
function dependencias(falha) {
  const ler = (nome) => async (inicio, fim) => {
    chamadas.push(inicio + '|' + fim);
    if (falha && inicio.startsWith(falha)) throw new Error('rede');
    return RPC[nome][inicio.startsWith('2026-12') ? 'atual' : 'anterior'];
  };
  return { provider: { loadMetrics: ler('operational_metrics'), loadModels: ler('operational_model_metrics') }, viewModel: VIEW, adapter: ADAPTER, chamarSpf: async () => null };
}
const pedir = (frase, hoje = '2026-12-31') => interpretar(frase, hoje, { adapter: ADAPTER });
async function responder(frase, op = {}) {
  limparCache(); chamadas.length = 0;
  const dados = await consultar(pedir(frase, op.hoje), dependencias(op.falha));
  if (op.mexer) op.mexer(dados);
  return { dados, tela: montar(dados) };
}
const limpo = (s) => s.replace(/\s/g, ' ');
const reais = (v) => limpo(v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const pct = (v) => (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';

test('Eclipse: herói, cartões e versões trazem o valor de novembro da Análise Geral', async () => {
  const { dados, tela } = await responder('como está o Eclipse em dezembro');
  const nov = VIEW.modelRowsForFamily(VIEW.buildRealOut(RPC.operational_metrics.anterior, RPC.operational_model_metrics.anterior), 'ECLIPSE CROSS');
  const soma = (k) => nov.reduce((s, m) => s + m[k], 0);
  assert.equal(tela.periodoAnterior, 'nov');
  assert.equal(tela.variacao.contra, 'vs. novembro');
  assert.equal(limpo(tela.variacao.anterior), reais(soma('receitaTotal')));
  assert.deepEqual(tela.kpis.map((k) => [k.rotulo, limpo(k.anterior)]), [
    ['Vendas', String(soma('volume'))], ['Financiamentos', String(soma('financiada'))],
    ['Penetração (share)', pct(soma('financiada') / soma('volume'))], ['Ticket médio', reais(soma('producao') / soma('financiada'))]
  ]);
  const mix = tela.detalhes[0].linhas, comVariacao = mix.filter((l) => l.variacao);
  assert.ok(comVariacao.length >= 2);
  mix.forEach((l, i) => assert.equal(limpo(l.anterior), l.variacao ? reais(dados.versoes[i].antes.receitaTotal) : '', l.nome));
});

test('todas as telas: quem mostra variação mostra o valor que, com o atual, refaz a diferença', async () => {
  const frases = ['como está o grupo em dezembro', 'Seguro do grupo em dezembro', 'ranking de lojas em dezembro', 'ranking de vendedores em dezembro', 'análise de modelos em dezembro',
    'loja Jardim Europa em dezembro', 'Europa contra Alphaville em dezembro', 'planos de Novos em dezembro', 'plano subsidiado em dezembro', 'últimos 3 meses'];
  const numero = (s) => Number(s.replace(/[^\d,-]/g, '').replace(',', '.'));
  let vistos = 0;
  for (const f of frases) {
    const { tela } = await responder(f);
    assert.ok(tela.variacao.anterior, f + ': herói sem o anterior');
    assert.ok(Math.abs(tela.heroi.cru - numero(tela.variacao.anterior) - tela.variacao.cru) < 0.011, f + ': ' + tela.variacao.anterior);
    [...tela.kpis, ...tela.detalhes.flatMap((d) => d.linhas)].forEach((x) => {
      const onde = f + ' / ' + (x.rotulo || x.nome);
      if (!x.variacao) return assert.equal(x.anterior, '', onde);
      if (!/^[+−].*%$/.test(x.variacao)) return;
      vistos += 1;
      const antes = numero(x.anterior), p = numero(x.variacao) * (x.variacao[0] === '−' ? -1 : 1);
      assert.ok(Math.abs((x.cru - antes) / antes * 100 - p) < 0.06, onde + ': ' + x.anterior + ' não gera ' + x.variacao);
    });
  }
  assert.ok(vistos > 20, 'poucas variações conferidas: ' + vistos);
});

test('nome do período: mês anterior, virada de ano, ano passado e trimestre', () => {
  const casos = [['Eclipse em novembro', '2026-12-31', 'out'], ['Eclipse em dezembro', '2026-12-31', 'nov'], ['Eclipse em janeiro', '2027-01-31', 'dez'],
    ['dezembro contra dezembro do ano passado', '2026-12-31', 'dez/25'], ['dezembro contra setembro', '2026-12-31', 'set'], ['últimos 3 meses', '2026-12-31', 'out'], ['resultado deste ano', '2026-12-31', '']];
  for (const [frase, hoje, esperado] of casos) assert.equal(periodoCurto(pedir(frase, hoje)), esperado, frase);
  assert.equal(periodoCurto({ inicio: '2026-12-10', comparacaoInicio: '2026-12-01', comparacaoFim: '2026-12-05' }), '1 a 5/12');
  assert.equal(periodoCurto({ inicio: '2026-12-28', comparacaoInicio: '2026-11-28', comparacaoFim: '2026-12-03' }), 'nov a dez');
});

test('período parcial: o anterior é o dos mesmos dias, o mesmo que gerou a variação', async () => {
  const { dados, tela } = await responder('Eclipse em dezembro', { hoje: '2026-12-15' });
  assert.ok(chamadas.includes('2026-11-01|2026-11-15') && !chamadas.includes('2026-11-01|2026-11-30'));
  assert.equal(tela.variacao.contra, 'vs. 1 a 15 de novembro');
  assert.equal(limpo(tela.variacao.anterior), reais(dados.anterior.numeros.receitaTotal));
  assert.equal(tela.periodoAnterior, 'nov');
});

test('sem o anterior não há valor; zero de verdade é zero; média sem base não vira zero', async () => {
  const { tela: sem } = await responder('como está o Eclipse em dezembro', { falha: '2026-11' });
  assert.equal(sem.variacao, null);
  [...sem.kpis, ...sem.detalhes[0].linhas].forEach((x) => assert.equal(x.variacao + x.anterior, ''));

  const { tela: ano } = await responder('resultado deste ano');
  assert.equal(ano.variacao, null); assert.equal(ano.periodoAnterior, ''); assert.ok(ano.kpis.every((k) => !k.anterior));

  const com = async (campos) => (await responder('como está o Eclipse em dezembro', { mexer: (d) => { d.anterior.numeros = Object.assign({}, d.anterior.numeros, campos); } })).tela.kpis.map((k) => k.anterior);
  assert.deepEqual(await com({ vendas: 0, fins: 0, share: 0, ticket: 0 }), ['0', '0', '', ''], 'sem venda não existe penetração nem ticket');
  assert.deepEqual((await com({ vendas: 7, fins: 0, share: 0, ticket: 0 })).slice(0, 3), ['7', '0', '0,0%'], 'vendeu e não financiou: zero real');
  assert.equal((await com({ vendas: null }))[0], '', 'dado que não veio não vira zero');
});

test('voz: a fala não ganha o valor anterior', async () => {
  const { tela } = await responder('como está o grupo em dezembro');
  const sem = structuredClone(tela);
  sem.periodoAnterior = ''; sem.variacao.anterior = ''; sem.kpis.forEach((k) => { k.anterior = ''; });
  assert.equal(textoParaFalar({ tela }), textoParaFalar({ tela: sem }));
  assert.ok(!textoParaFalar({ tela }).includes('nov:'));
});
