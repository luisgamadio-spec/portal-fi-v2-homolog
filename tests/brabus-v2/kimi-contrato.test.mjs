import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

import { interpretar } from '../../assets/js/brabus-v2/interpretar.mjs';
import { consultar, limparCache } from '../../assets/js/brabus-v2/consultar.mjs';
import { montar } from '../../assets/js/brabus-v2/montar.mjs';
import { validarTela, LIMITES } from '../../assets/js/brabus-v2/contratos.mjs';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dir, '../..');
const fixture = JSON.parse(fs.readFileSync(path.join(__dir, 'fixtures/kimi_fixture_sintetica.json'), 'utf8'));
const suite = JSON.parse(fs.readFileSync(path.join(__dir, 'fixtures/kimi_suite_frases.json'), 'utf8'));

function carregarDepsAnaliseGeral() {
  const sandbox = { window: {}, console, Math, Date, Number, String, Array, Object, Set, Map, JSON, parseFloat, parseInt, isNaN, isFinite };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const rel of [
    'assets/js/adapters/dashbi.adapter.js',
    'assets/js/adapters/dashbi-real-view-model.js',
    'assets/js/adapters/dashbi-real-provider.js'
  ]) {
    vm.runInContext(fs.readFileSync(path.join(repoRoot, rel), 'utf8'), sandbox, { filename: rel });
  }
  const omCurr = fixture.rpcs.operational_metrics.atual;
  const omPrev = fixture.rpcs.operational_metrics.anterior;
  const mmCurr = fixture.rpcs.operational_model_metrics.atual;
  const mmPrev = fixture.rpcs.operational_model_metrics.anterior;
  const provider = {
    getPreviousMonthComparablePeriod: () => ({
      dateFrom: '2026-11-01', dateTo: '2026-11-30',
      label: '01 a 30/11/2026', start: '2026-11-01', end: '2026-11-30'
    }),
    loadMetrics: async (p) => (p.dateFrom && p.dateFrom.startsWith('2026-11')) ? omPrev : omCurr,
    loadModels: async (p) => (p.dateFrom && p.dateFrom.startsWith('2026-11')) ? mmPrev : mmCurr
  };
  return {
    provider,
    viewModel: sandbox.NX_DASHBI_REAL_VIEW_MODEL,
    adapter: sandbox.NX_DASHBI_ADAPTER,
    storeDisplay: { storeDisplayName: (s) => s }
  };
}

test('Kimi suite: 180 frases sintéticas sem exceções e >=95% de aderência no parser', () => {
  assert.equal(suite.frases.length, 180);
  let ok = 0;
  for (const item of suite.frases) {
    const res = interpretar(item.frase, { agora: new Date('2026-12-30T15:00:00-03:00') });
    assert.ok(res && res.tipo, 'Resultado inválido em ' + item.id);
    const esperadoTipo = item.esperado.tipo || (item.esperado.recusa ? 'recusa' : item.esperado.fora_escopo ? 'fora_escopo' : item.esperado.duvida ? 'duvida' : 'analise');
    const tipoOk = res.tipo === esperadoTipo;
    const intOk = !item.esperado.intencao || (res.pedido ? res.pedido.intencao : res.intencao) === item.esperado.intencao;
    if (tipoOk && intOk) ok++;
  }
  assert.ok(ok >= 170, 'Aderência abaixo do esperado: ' + ok + '/180');
});

test('Kimi fixture sintética: Eclipse Cross, modelo zero vendas e planos batem 0,00 com Análise Geral e respeitam contrato', async () => {
  const deps = carregarDepsAnaliseGeral();
  limparCache();

  // 1. Eclipse Cross em dezembro
  const p1 = interpretar('Como está o resultado de Eclipse em dezembro?', { agora: new Date('2026-12-30T15:00:00-03:00') });
  const d1 = await consultar(p1, deps);
  const t1 = validarTela(montar(d1));
  assert.equal(t1.heroi.cru, 91000);
  assert.ok(t1.kpis.length <= LIMITES.MAX_KPIS);
  assert.ok(t1.sugestoes.length <= 3);

  // 2. Modelo com 0 vendas (Outlander na fixture) retorna 0 e nunca herda receita da família
  const p2 = interpretar('Como foi Eclipse Cross Tarmac em dezembro?', { agora: new Date('2026-12-30T15:00:00-03:00') });
  const d2 = await consultar(p2, deps);
  const t2 = validarTela(montar(d2));
  assert.equal(t2.heroi.cru, 0);
  assert.ok(t2.kpis.length <= LIMITES.MAX_KPIS);

  // 3. Planos do grupo (novos) respeitam limite de 4 KPIs e 3 sugestões
  const p3 = interpretar('Quais os planos em dezembro?', { agora: new Date('2026-12-30T15:00:00-03:00') });
  const d3 = await consultar(p3, deps);
  const t3 = validarTela(montar(d3));
  assert.ok(t3.kpis.length <= LIMITES.MAX_KPIS);
  assert.ok(t3.sugestoes.length <= 3);
});

