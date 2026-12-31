import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { interpretar } from '../../assets/js/brabus-v2/interpretar.mjs';
import { consultar, limparCache } from '../../assets/js/brabus-v2/consultar.mjs';
import { montar } from '../../assets/js/brabus-v2/montar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const RPC = JSON.parse(ler('tests/brabus-v2/fixtures/kimi_fixture_sintetica.json')).rpcs;
const caixa = { console };
caixa.window = caixa.self = caixa;
vm.createContext(caixa);
for (const f of ['dashbi.adapter.js', 'dashbi-real-view-model.js']) vm.runInContext(ler('assets/js/adapters/' + f), caixa, { filename: f });
const ADAPTER = caixa.NX_DASHBI_ADAPTER, VIEW = caixa.NX_DASHBI_REAL_VIEW_MODEL;

/* Dezembro é o "atual" da fixture; qualquer outro mês é o "anterior". `falha` derruba os períodos que começam assim. */
function dependencias(falha) {
  const ler = (nome) => async (inicio, fim) => {
    if (falha && inicio.startsWith(falha)) throw new Error('rede');
    return RPC[nome][inicio.startsWith('2026-12') ? 'atual' : 'anterior'];
  };
  return { provider: { loadMetrics: ler('operational_metrics'), loadModels: ler('operational_model_metrics') }, viewModel: VIEW, adapter: ADAPTER, chamarSpf: async () => null };
}
const pedir = (frase, hoje = '2026-12-31') => interpretar(frase, hoje, { adapter: ADAPTER });
async function responder(frase, op = {}) {
  limparCache();
  const dados = await consultar(pedir(frase, op.hoje), dependencias(op.falha));
  if (op.mexer) op.mexer(dados);
  return { dados, tela: montar(dados) };
}
const limpo = (s) => s.replace(/\s/g, ' ');
const reais = (v) => limpo(v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const pct = (v) => (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';

test('cada versão recebe as quantidades e o share da própria base anterior', async () => {
  const { dados, tela } = await responder('Eclipse em dezembro');
  tela.detalhes[0].linhas.forEach((l, i) => {
    const b = dados.versoes[i].antes;
    assert.deepEqual(l.apoioAnterior, [String(b.vendas), String(b.fins), b.vendas ? pct(b.share) : '']);
  });
});

test('distingue zero, share sem base e comparação indisponível', async () => {
  const { tela } = await responder('Eclipse em dezembro', { mexer(d) {
    Object.assign(d.versoes[0].antes, { vendas: 0, fins: 0, share: 0 });
    Object.assign(d.versoes[1].antes, { vendas: 7, fins: 0, share: 0 });
  } });
  assert.deepEqual(tela.detalhes[0].linhas[0].apoioAnterior, ['0', '0', '']);
  assert.deepEqual(tela.detalhes[0].linhas[1].apoioAnterior, ['7', '0', '0,0%']);
  for (const q of ['Eclipse', 'grupo', 'planos', 'ranking de lojas em balão']) {
    const sem = await responder(q + ' em dezembro', { falha: '2026-11' });
    assert.ok(sem.tela.detalhes.flatMap((b) => b.linhas).every((l) => !l.apoioAnterior.length && !l.anterior));
  }
});

test('participação usa o total anterior e o ranking usa a produção da mesma loja', async () => {
  const { dados, tela } = await responder('planos em dezembro');
  const total = Object.values(dados.anterior.planos).reduce((a, b) => a + b, 0);
  for (const l of tela.detalhes[0].linhas) {
    assert.equal(l.apoioAnterior[0], pct(Number(l.anterior) / total));
  }
  const r = await responder('ranking de lojas em balão em dezembro');
  for (const l of r.tela.detalhes[0].linhas) {
    const b = r.dados.ranking.find((x) => x.nome === l.nome).antes;
    assert.equal(l.anterior, String(b.fins));
    assert.equal(limpo(l.apoioAnterior[0]), reais(b.producao));
  }
});

test('lado a lado respeita o plano escolhido em cada loja nos dois períodos', async () => {
  const { dados, tela } = await responder('Europa contra ABC no plano balão em dezembro');
  tela.detalhes[0].linhas.forEach((l, i) => {
    const lado = dados.lados[i];
    assert.equal(l.financiados, lado.plano.fins);
    assert.equal(l.anterior, lado.plano.fins || lado.antes.plano.fins ? String(lado.antes.plano.fins) : '');
    assert.equal(limpo(l.apoioAnterior[0]), reais(lado.antes.plano.producao));
  });
});
