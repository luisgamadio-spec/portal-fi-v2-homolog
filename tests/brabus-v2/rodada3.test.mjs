/* Rodada 3 da v2: um controlador vivo, uma guarda de áudio e pré-busca sem repetição. Sem rede e sem dado real.
   O navegador de verdade fica em e2e-vozes-rodada3.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { consultar, limparCache, prebuscar } from '../../assets/js/brabus-v2/consultar.mjs';
import { interpretar } from '../../assets/js/brabus-v2/interpretar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const ENTRADA = 'assets/js/brabus-v2/entrada.js';

test('cache: index.html e todos os módulos da v2 pedem a mesma versão', () => {
  const versao = ler(ENTRADA).match(/VERSAO = '(\w+)'/)[1];
  assert.ok(ler('index.html').includes('brabus-v2/entrada.js?v=' + versao + '"'));
  const pasta = 'assets/js/brabus-v2/';
  for (const f of fs.readdirSync(path.join(RAIZ, pasta))) {
    const outras = (ler(pasta + f).match(/20\d{6}v\d+/g) || []).filter((v) => v !== versao);
    assert.deepEqual(outras, [], f);
    assert.ok(!/from '\.\/[\w.]+'/.test(ler(pasta + f)), f + ': import sem versão');
  }
});

/* Página com raízes da v2, body e um HTMLMediaElement de mentira. */
function pagina() {
  const p = { raizes: [], classes: new Set() };
  class HTMLMediaElement extends EventTarget {
    constructor() { super(); this.paused = true; }
    play() { this.paused = false; return Promise.resolve('tocou'); }
    pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  }
  const janela = {
    HTMLMediaElement, URL, DOMException, location: { search: '?brv2=1', hash: '#/resultado-mes' },
    document: {
      body: { classList: { contains: (c) => p.classes.has(c), remove: (c) => p.classes.delete(c) } },
      querySelector: () => p.raizes[0] || null, querySelectorAll: (s) => (s.includes('bv2Raiz') ? p.raizes.slice() : [])
    }
  };
  janela.window = janela;
  vm.createContext(janela);
  p.janela = janela;
  p.raiz = () => { const r = { remove: () => p.raizes.splice(p.raizes.indexOf(r), 1) }; p.raizes.push(r); p.classes.add('bv2Aberto'); return r; };
  p.carregar = (versao) => vm.runInContext(versao ? ler(ENTRADA).replace(/VERSAO = '\w+'/, "VERSAO = '" + versao + "'") : ler(ENTRADA), janela);
  return p;
}

test('guarda: com a v2 aberta só o player dela toca; fechada, nada muda; carregar de novo não empilha', async () => {
  const p = pagina(); p.carregar();
  const play = p.janela.HTMLMediaElement.prototype.play, guarda = p.janela.__BRV2_GUARDA_AUDIO;
  p.carregar(); p.carregar('20991231v1');
  assert.equal(p.janela.HTMLMediaElement.prototype.play, play); assert.equal(p.janela.__BRV2_GUARDA_AUDIO, guarda);

  const novo = () => new p.janela.HTMLMediaElement(), a = novo(), b = novo(), v2 = novo();
  assert.equal(await a.play(), 'tocou'); assert.equal(await b.play(), 'tocou');
  assert.ok(!a.paused && !b.paused, 'fora da v2, dois áudios continuam podendo tocar');

  p.raiz(); p.janela.__BRV2_AUDIO_SINGLETON = { audio: v2, calar() {} };
  assert.equal(await v2.play(), 'tocou');
  assert.ok(a.paused && b.paused && !v2.paused, 'o play da v2 pausa os outros, mesmo fora do DOM');
  await assert.rejects(a.play(), { name: 'AbortError' });
  assert.ok(a.paused && !v2.paused);
  p.raizes.length = 0; p.classes.clear();
  assert.equal(await a.play(), 'tocou');
});

test('entrada: ao carregar, fecha a cópia anterior e tira a tela órfã; cópia antiga não toma o lugar', () => {
  const p = pagina(); let fechou = 0, controlador = 0;
  p.janela.NX_BRABUS_V2 = { fechar: () => { fechou += 1; } };
  p.janela.__BRV2_CONTROLADOR = { fechar: () => { controlador += 1; } };
  p.raiz(); p.raiz();
  p.carregar();
  assert.equal(fechou, 1); assert.equal(controlador, 1); assert.equal(p.raizes.length, 0); assert.equal(p.classes.size, 0);

  const primeira = p.janela.NX_BRABUS_V2;
  p.janela.NX_BRABUS_V2 = { abrir() {} };
  assert.equal(p.janela.NX_BRABUS_V2, primeira, 'sem versao, é anterior à regra do controlador único');
  p.carregar('20991231v9');
  const nova = p.janela.NX_BRABUS_V2;
  assert.notEqual(nova, primeira, 'uma cópia nova assume');
  p.carregar('20991231v10');
  assert.equal(p.janela.NX_BRABUS_V2.versao, '20991231v10', 'v10 é mais nova que v9');
});

test('entrada: a mesma versão, ou uma mais velha, carregada de novo não mexe em nada', () => {
  const p = pagina(); p.carregar();
  const primeira = p.janela.NX_BRABUS_V2; let fechou = 0;
  const vivo = p.janela.__BRV2_CONTROLADOR = { fechar: () => { fechou += 1; } }, raiz = p.raiz();
  p.carregar(); p.carregar('20261230v99');
  assert.equal(p.janela.NX_BRABUS_V2, primeira); assert.equal(p.janela.__BRV2_CONTROLADOR, vivo);
  assert.equal(fechou, 0); assert.deepEqual(p.raizes, [raiz]); assert.ok(p.classes.has('bv2Aberto'));
});

test('controlador: o segundo fecha o primeiro, que não pergunta nem muda mais', async (t) => {
  const no = () => {
    const n = {
      style: {}, classList: { add() {}, remove() {} }, removido: false, setAttribute() {}, append() {}, appendChild() {}, prepend() {}, replaceChildren() {},
      remove() { n.removido = true; }, focus() {}, querySelectorAll: () => [], getContext: () => null, getBoundingClientRect: () => ({ width: 800, height: 500 }),
      addEventListener() {}, removeEventListener() {}
    };
    return n;
  };
  const nomes = ['document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame'], antes = nomes.map((n) => globalThis[n]);
  t.after(() => nomes.forEach((n, i) => { globalThis[n] = antes[i]; }));
  Object.assign(globalThis, { document: Object.assign(no(), { body: no(), createElement: no, createElementNS: no }), window: no(), requestAnimationFrame: () => 1, cancelAnimationFrame() {} });

  const { abrir } = await import('../../assets/js/brabus-v2/controlador.mjs');
  const outra = await import('../../assets/js/brabus-v2/controlador.mjs?copia=2'); // o mesmo arquivo, outro módulo
  let encerrou = 0;
  const a = abrir({ urlCarro: null, aoEncerrar: () => { encerrou += 1; } }), b = outra.abrir({ urlCarro: null });
  assert.equal(encerrou, 1); assert.equal(a.raiz.removido, true); assert.equal(window.__BRV2_CONTROLADOR, b);
  const parado = a.estado();
  await a.perguntar('qual o salário'); a.despachar({ tipo: 'PERGUNTAR', texto: 'x' });
  assert.equal(a.estado(), parado);
  await b.perguntar('qual o salário'); assert.equal(b.estado().nome, 'RECUSA');
  a.fechar(false); assert.equal(window.__BRV2_CONTROLADOR, b, 'fechar o antigo não derruba o atual');
  b.fechar(false); assert.equal(window.__BRV2_CONTROLADOR, null);
});

test('pré-busca: três meses em paralelo, e as perguntas do mês não repetem chamada', async () => {
  limparCache();
  const caixa = { console }; caixa.window = caixa.self = caixa; vm.createContext(caixa);
  for (const f of ['dashbi.adapter.js', 'dashbi-real-view-model.js']) vm.runInContext(ler('assets/js/adapters/' + f), caixa);
  const rpcs = JSON.parse(ler('tests/brabus-v2/fixtures/kimi_fixture_sintetica.json')).rpcs, chamadas = [], soltar = [];
  const rpc = (nome) => (inicio, fim) => { chamadas.push(nome + ' ' + inicio + ' ' + fim); return new Promise((ok) => soltar.push(() => ok(rpcs[nome][inicio.startsWith('2026-12') ? 'atual' : 'anterior']))); };
  const deps = {
    provider: { loadMetrics: rpc('operational_metrics'), loadModels: rpc('operational_model_metrics') },
    viewModel: caixa.NX_DASHBI_REAL_VIEW_MODEL, adapter: caixa.NX_DASHBI_ADAPTER, chamarSpf: async () => null
  };
  const HOJE = '2026-12-30', busca = prebuscar(HOJE, deps);
  assert.deepEqual(chamadas.filter((c) => c.startsWith('operational_metrics')), ['2026-12-01 2026-12-30', '2026-11-01 2026-11-30', '2026-10-01 2026-10-30'].map((x) => 'operational_metrics ' + x), 'todas saem antes de qualquer resposta, o mês atual primeiro');
  assert.equal(chamadas.length, 6);
  const perguntas = ['Resultado do grupo neste mês', 'Análise de modelos neste mês', 'Resultado do Eclipse Cross de 01/12/2026 a 30/12/2026']
    .map((f) => consultar(interpretar(f, HOJE, { adapter: deps.adapter }), deps));
  soltar.forEach((f) => f());
  await busca; await Promise.all(perguntas);
  assert.equal(chamadas.length, 6, 'as perguntas esperam as mesmas chamadas');

  limparCache();
  await prebuscar(HOJE, { ...deps, provider: { loadMetrics: async () => { throw new Error('rede'); }, loadModels: async () => null } }); // não rejeita
  await prebuscar(HOJE, { provider: null });
});
