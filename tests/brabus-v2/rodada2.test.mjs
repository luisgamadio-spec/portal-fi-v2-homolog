/* Rodada 2 da v2: uma voz só, cena sempre viva e resposta executiva completa.
   Tudo sobre a fixture sintética, sem rede e sem dado real. Rodar: node --test tests/brabus-v2/rodada2.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { abrir } from '../../assets/js/brabus-v2/controlador.mjs';
import { interpretar } from '../../assets/js/brabus-v2/interpretar.mjs';
import { consultar, limparCache } from '../../assets/js/brabus-v2/consultar.mjs';
import { montar } from '../../assets/js/brabus-v2/montar.mjs';
import { criarVoz, CHAVE_PLAYER } from '../../assets/js/brabus-v2/voz.mjs';
import { criarPalco, projetarCarro } from '../../assets/js/brabus-v2/palco3d.mjs';
import { TOTAL_PONTOS, criarPalco as criarPalcoLeve } from '../../assets/js/brabus-v2/palco2d.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const passar = async (n = 60) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const HOJE = '2026-12-30';

// ------------------------------------------------------------------ Análise Geral de mentira

const RPC = JSON.parse(ler('tests/brabus-v2/fixtures/kimi_fixture_sintetica.json')).rpcs;

/* Outubro não existe na fixture: é novembro com os valores em dinheiro a 90%, para os três meses serem diferentes. */
function outubro(v) {
  if (Array.isArray(v)) return v.map(outubro);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /^(return_value|spf_net_value|production_value)$/.test(k) ? Math.round(x * 90) / 100 : outubro(x)]));
}
const POR_MES = {
  '2026-12': [RPC.operational_metrics.atual, RPC.operational_model_metrics.atual],
  '2026-11': [RPC.operational_metrics.anterior, RPC.operational_model_metrics.anterior],
  '2026-10': [outubro(RPC.operational_metrics.anterior), outubro(RPC.operational_model_metrics.anterior)]
};

const caixa = { console };
caixa.window = caixa.self = caixa;
vm.createContext(caixa);
for (const f of ['dashbi.adapter.js', 'dashbi-real-view-model.js']) vm.runInContext(ler('assets/js/adapters/' + f), caixa, { filename: f });
const ADAPTER = caixa.NX_DASHBI_ADAPTER, VIEW = caixa.NX_DASHBI_REAL_VIEW_MODEL;

const doMes = (inicio, i) => { const par = POR_MES[inicio.slice(0, 7)]; if (!par) throw new Error('mês fora da fixture: ' + inicio); return par[i]; };
const dependencias = () => ({
  provider: { loadMetrics: async (inicio) => doMes(inicio, 0), loadModels: async (inicio) => doMes(inicio, 1) },
  viewModel: VIEW, adapter: ADAPTER, chamarSpf: async () => null
});
const analise = (mes) => VIEW.buildRealOut(...POR_MES[mes]);
const tela = async (frase) => montar(await consultar(interpretar(frase, HOJE, { adapter: ADAPTER }), dependencias()));
const centavos = (a, b, onde) => assert.equal(Math.round(a * 100), Math.round(b * 100), onde);

// ------------------------------------------------------------------ navegador de mentira

/* DOM mínimo, relógio e fila de quadros. Sem `ctx2d`, os canvas não têm contexto: o palco leve roda toda a lógica, só não pinta. */
function navegador(t, ctx2d = null) {
  const criados = [], fila = new Map();
  let id = 0, relogio = 1000;
  const no = (tag) => {
    const n = {
      tag, className: '', textContent: '', value: '', style: {}, ouvintes: {}, atributos: {}, classList: { add() {}, remove() {} }, filhos: [],
      setAttribute(k, v) { n.atributos[k] = v; }, append(...f) { n.filhos.push(...f); }, appendChild(f) { n.filhos.push(f); }, prepend(f) { n.filhos.unshift(f); },
      replaceChildren(...f) { n.filhos = f; }, remove() {}, focus() {}, contains: () => true,
      querySelectorAll: () => [], getContext: (tipo) => (tipo === '2d' ? ctx2d : null), getBoundingClientRect: () => ({ width: 1200, height: 700 }),
      addEventListener(nome, f) { (n.ouvintes[nome] = n.ouvintes[nome] || new Set()).add(f); },
      removeEventListener(nome, f) { if (n.ouvintes[nome]) n.ouvintes[nome].delete(f); }
    };
    criados.push(n);
    return n;
  };
  const nomes = ['document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame'];
  const antes = nomes.map((n) => globalThis[n]);
  const documento = Object.assign(no('document'), { body: no('body'), activeElement: null, createElement: no, createElementNS: (ns, tag) => no(tag) });
  const janela = no('window');
  globalThis.document = documento;
  globalThis.window = janela;
  globalThis.requestAnimationFrame = (f) => { fila.set(++id, f); return id; };
  globalThis.cancelAnimationFrame = (n) => fila.delete(n);
  delete globalThis[CHAVE_PLAYER];
  t.after(() => { nomes.forEach((n, i) => { globalThis[n] = antes[i]; }); delete globalThis[CHAVE_PLAYER]; });
  const contar = (n) => Object.values(n.ouvintes).reduce((s, x) => s + x.size, 0);
  return {
    fila,
    ouvintesGlobais: () => contar(documento) + contar(janela),
    clicar: (classe) => criados.findLast((n) => n.className.split(' ').includes(classe)).ouvintes.click.forEach((f) => f({})),
    /* roda `ms` de quadros a 60 fps; devolve quantos quadros foram pedidos */
    correr(ms) {
      let quadros = 0;
      for (const fim = relogio + ms; relogio < fim; relogio += 16) {
        const agora = [...fila.values()]; fila.clear();
        agora.forEach((f) => { quadros += 1; f(relogio); });
      }
      return quadros;
    }
  };
}

/* Alto-falante de mentira: conta quantos áudios soam ao mesmo tempo. A busca só responde quando o teste manda e IGNORA o
   abort, que é o pior caso: a resposta cancelada chega mesmo assim. */
function somDeMentira(automatico) {
  const s = { audios: [], pedidos: [], maximo: 0, erros: [] };
  s.soando = () => s.audios.filter((a) => !a.paused);
  class Audio {
    constructor() { this.paused = true; this.src = ''; this.currentTime = 0; s.audios.push(this); }
    play() {
      if (this.src.startsWith('data:audio/wav')) return Promise.resolve(); // o silêncio do destravar
      this.paused = false; this.currentTime = 1;
      s.maximo = Math.max(s.maximo, s.soando().length);
      if (this.onplaying) this.onplaying();
      return Promise.resolve();
    }
    pause() { if (this.paused) return; this.paused = true; if (this.onpause) this.onpause(); }
    acabar() { this.paused = true; if (this.onended) this.onended(); }
  }
  s.deps = {
    nav: {}, seguro: true, Audio, token: async () => 'token-ficticio', config: () => ({ supabaseUrl: 'https://exemplo.invalid', supabasePublishableKey: 'chave-ficticia' }),
    agendar: () => 0, desagendar() {}, agora: () => 0,
    fetch: (url, o) => new Promise((ok) => {
      const n = s.pedidos.length, som = btoa('audio ' + n);
      const p = { texto: JSON.parse(o.body).texto, sinal: o.signal, som, responder: () => ok({ ok: true, status: 200, json: async () => ({ audio_base64: som, mime: 'audio/mpeg' }) }) };
      s.pedidos.push(p);
      if (automatico) p.responder();
    })
  };
  return s;
}

const abrirV2 = (som) => abrir({ urlCarro: null, hoje: () => HOJE, deps: dependencias(), depsVoz: som.deps });

// ------------------------------------------------------------------ 1. uma voz só

const CINCO = ['como está o grupo', 'Europa em dezembro', 'Eclipse em dezembro', 'ranking de lojas em dezembro', 'planos em dezembro'];

test('voz: 5 perguntas disparadas de uma vez narram só a última', async (t) => {
  const nav = navegador(t), som = somDeMentira(), v2 = abrirV2(som);
  nav.clicar('bv2Ouvir');
  await Promise.all(CINCO.map((f) => v2.perguntar(f)));
  await passar();
  assert.equal(v2.estado().tela.intencao, 'planos');
  assert.equal(som.pedidos.length, 1, 'resposta de pergunta antiga nem chega a pedir áudio');
  som.pedidos[0].responder(); await passar();
  assert.equal(som.soando().length, 1); assert.equal(som.maximo, 1); assert.equal(v2.falando(), true);
  v2.fechar(false);
  assert.equal(som.soando().length, 0, 'fechou, calou');
});

test('voz: áudios atrasados e fora de ordem são descartados; só soa o da pergunta atual', async (t) => {
  const nav = navegador(t);
  for (const ordem of [[4, 3, 2, 1, 0], [0, 1, 2, 3, 4], [2, 4, 0, 3, 1]]) {
    delete globalThis[CHAVE_PLAYER]; // página nova a cada ordem
    const som = somDeMentira(), v2 = abrirV2(som);
    nav.clicar('bv2Ouvir');
    for (const f of CINCO) { await v2.perguntar(f); await passar(); }
    assert.equal(som.pedidos.length, 5);
    assert.deepEqual(som.pedidos.map((p) => p.sinal.aborted), [true, true, true, true, false], 'cada pergunta aborta a busca anterior');
    for (const i of ordem) {
      som.pedidos[i].responder(); await passar();
      som.soando().forEach((a) => assert.ok(a.src.endsWith(som.pedidos[4].som), 'só a última resposta pode soar'));
    }
    assert.equal(som.soando().length, 1); assert.equal(som.maximo, 1); assert.equal(som.audios.length, 1, 'um só elemento de áudio');
    v2.fechar(false);
  }
});

test('voz: pergunta nova cala a resposta anterior antes de a nova chegar', async (t) => {
  const nav = navegador(t), som = somDeMentira(true), v2 = abrirV2(som);
  nav.clicar('bv2Ouvir');
  await v2.perguntar('como está o grupo'); await passar();
  assert.equal(som.soando().length, 1);
  const nova = v2.perguntar('Europa em dezembro');
  const [audio] = som.audios;
  assert.equal(audio.paused, true); assert.equal(audio.src, ''); assert.equal(audio.currentTime, 0); assert.equal(v2.falando(), false);
  await nova; await passar();
  assert.equal(som.soando().length, 1); assert.equal(som.maximo, 1);
  v2.fechar(false);
});

test('voz: 5 ciclos rápidos de abrir e fechar não deixam som, ouvinte nem quadro para trás', async (t) => {
  const nav = navegador(t), som = somDeMentira(), limpo = nav.ouvintesGlobais();
  for (let i = 0; i < 5; i++) {
    const v2 = abrirV2(som);
    nav.clicar('bv2Ouvir');
    await v2.perguntar(CINCO[i]); await passar();
    v2.fechar(false);
    assert.equal(nav.ouvintesGlobais(), limpo, 'ciclo ' + i); assert.equal(nav.fila.size, 0, 'ciclo ' + i);
  }
  assert.equal(som.pedidos.length, 5); assert.ok(som.pedidos.every((p) => p.sinal.aborted));
  som.pedidos.slice().reverse().forEach((p) => p.responder()); await passar();
  assert.equal(som.maximo, 0, 'nenhuma resposta de tela fechada toca'); assert.equal(som.audios.length, 1);

  const v2 = abrirV2(som); // e a próxima abertura funciona
  nav.clicar('bv2Ouvir'); await v2.perguntar('como está o grupo'); await passar();
  som.pedidos.at(-1).responder(); await passar();
  assert.equal(som.soando().length, 1); assert.equal(som.maximo, 1);
  v2.fechar(false);
});

test('voz: duas instâncias dividem o mesmo player, e a fala de uma cala a outra', async (t) => {
  navegador(t);
  const som = somDeMentira(true), avisos = { a: [], b: [] };
  const criar = (k) => criarVoz({ aoMicrofone() {}, aoTexto() {}, aoErro: (m, c) => som.erros.push(c), aoFalando: (x) => avisos[k].push(x) }, som.deps);
  const a = criar('a'), b = criar('b');
  await a.falar('Primeira.', 1); await b.falar('Segunda.', 1);
  assert.equal(som.maximo, 1); assert.equal(som.audios.length, 1);
  assert.deepEqual(avisos, { a: [true, false], b: [true] }, 'quem perdeu a vez fica sabendo');
  som.audios[0].acabar();
  assert.deepEqual(avisos.b, [true, false]); assert.deepEqual(som.erros, []);
  assert.equal(globalThis[CHAVE_PLAYER].falaId, 2, 'o contador é da página, não da instância');
});

test('voz: áudio de pedido que já mudou é descartado mesmo sem outra fala', async (t) => {
  navegador(t);
  const som = somDeMentira(); let pedido = 1;
  const voz = criarVoz({ aoMicrofone() {}, aoTexto() {}, aoErro: (m, c) => som.erros.push(c), pedidoAtual: () => pedido }, som.deps);
  const fala = voz.falar('Antiga.', 1); await passar();
  pedido = 2; som.pedidos[0].responder(); await fala;
  assert.equal(som.maximo, 0); assert.deepEqual(som.erros, []);
});

test('Eclipse: receita, vendas, financiamentos e penetração na tela, com o mês anterior ao lado e na voz', async () => {
  for (const [frase, heroi] of [['quantos Eclipse vendemos em dezembro', 'Vendas'], ['como está o Eclipse em dezembro', 'Receita total']]) {
    const t = await tela(frase), nov = t.tendencia3m.meses[1];
    assert.equal(t.heroi.rotulo, heroi);
    const naTela = [t.heroi.rotulo].concat(t.kpis.map((k) => k.rotulo));
    for (const r of ['Receita total', 'Vendas', 'Financiamentos', 'Penetração (share)']) assert.ok(naTela.includes(r), frase + ': falta ' + r);
    assert.match(t.frase, /^Novembro: /);
    assert.ok(t.frase.includes(nov.fins + ' financiamento'), t.frase); // o mesmo número da tendência, que vem da Análise Geral
    assert.ok(t.fala.endsWith(t.frase) && t.fala.includes(t.kpis.find((k) => k.rotulo === 'Financiamentos').valor + ' financiamento'), t.fala);
  }
});

// ------------------------------------------------------------------ porta de entrada

function portaDeEntrada() {
  const p = { links: [], importados: [], abertos: 0, vivos: 0, calou: 0, agenteFechou: 0 };
  const janela = {
    location: { search: '?brv2=1', hash: '#/resultado-mes' }, URL,
    document: {
      baseURI: 'http://127.0.0.1/portal/', head: { appendChild: (l) => p.links.push(l) },
      createElement: () => { const l = { remove: () => p.links.splice(p.links.indexOf(l), 1) }; return l; },
      body: { classList: { contains: () => false, remove() {} } }, querySelector: () => null, querySelectorAll: () => []
    },
    NX_AUTH_CORE: { getContext: () => ({ isMaster: true }) }, NX_ENVIRONMENT: { name: 'LOCAL_DEV' },
    NX_BRABUS_AGENTE: { fechar: () => { p.agenteFechou += 1; } }, __BRV2_AUDIO_SINGLETON: { calar: () => { p.calou += 1; } },
    importar: () => new Promise((ok) => p.importados.push(() => ok({
      abrir: (op) => { p.abertos += 1; p.vivos += 1; return { fechar() { p.vivos -= 1; op.aoEncerrar(); } }; }
    })))
  };
  janela.window = janela;
  const fonte = ler('assets/js/brabus-v2/entrada.js');
  assert.ok(fonte.includes('import(url)'));
  vm.runInNewContext(fonte.replace('import(url)', 'importar(url)'), janela); // o vm não resolve import()
  p.v2 = janela.NX_BRABUS_V2;
  return p;
}

test('entrada: aberturas simultâneas viram uma só, e a versão original se cala', async () => {
  const p = portaDeEntrada(), pedidos = [p.v2.abrir(), p.v2.abrir(), p.v2.abrir()];
  assert.equal(p.importados.length, 1); assert.equal(p.links.length, 1);
  assert.ok(p.calou >= 1 && p.agenteFechou >= 1, 'cala tudo já no pedido');
  const antes = p.agenteFechou;
  p.importados[0](); p.links[0].onload();
  const telas = await Promise.all(pedidos);
  assert.equal(p.abertos, 1); assert.ok(telas.every((x) => x && x === telas[0]));
  assert.equal(p.agenteFechou, antes + 1, 'cala de novo logo antes de abrir');
  assert.equal(await p.v2.abrir(), telas[0]); assert.equal(p.abertos, 1);
  const calou = p.calou; p.v2.fechar();
  assert.ok(p.calou > calou); assert.equal(p.vivos, 0); assert.equal(p.links.length, 0);
});

test('entrada: 5 ciclos de abrir e fechar durante o carregamento não abrem nada atrasado', async () => {
  const p = portaDeEntrada(), pedidos = [];
  for (let i = 0; i < 5; i++) { pedidos.push(p.v2.abrir()); p.v2.fechar(); }
  p.importados.forEach((f) => f());
  assert.deepEqual(await Promise.all(pedidos), [null, null, null, null, null]);
  assert.equal(p.abertos, 0); assert.equal(p.links.length, 0);
  const boa = p.v2.abrir(); p.importados.at(-1)(); p.links[0].onload();
  assert.ok(await boa); assert.equal(p.vivos, 1);
});

// ------------------------------------------------------------------ 2. a cena sempre se mexe

const PERGUNTAS = [
  ['como está o grupo', 'resumo'],
  ['como está a loja Jardim Europa em zero km em dezembro', 'loja'],
  ['ranking de lojas em dezembro', 'ranking_lojas'],
  ['como está o Eclipse em dezembro', 'familia'],
  ['Eclipse Rush em dezembro', 'modelo'],
  ['vendedor Theta em dezembro', 'vendedor'],
  ['planos em dezembro', 'planos'],
  ['seguro em dezembro', 'seguro'],
  ['compara outubro, novembro e dezembro', 'comparacao_3m']
];

test('cena: toda pergunta vira gráfico animado, segue viva durante a fala e para quando ela acaba', async (t) => {
  const nav = navegador(t), som = somDeMentira(true), v2 = abrirV2(som);
  nav.clicar('bv2Ouvir');
  nav.correr(2000);
  for (const [frase, intencao] of PERGUNTAS.concat([PERGUNTAS[0], PERGUNTAS[0]])) { // repetir a mesma pergunta também anima
    const antes = v2.transicoes();
    const pergunta = v2.perguntar(frase);
    assert.equal(v2.transicoes(), antes + 1, frase + ': anima já ao perguntar'); assert.equal(v2.animando(), true, frase);
    await pergunta; await passar();
    const { tela: resposta } = v2.estado();
    assert.equal(resposta.intencao, intencao, frase);
    assert.notEqual(resposta.forma, 'carro', frase + ': resposta com gráfico');
    assert.equal(v2.transicoes(), antes + 2, frase + ': anima de novo ao responder');
    assert.equal(v2.falando(), true, frase);
    nav.correr(1500); // o morph (900 ms) já acabou
    assert.equal(v2.palco().progresso(), 1, frase);
    const quadros = nav.correr(5000);
    assert.ok(quadros > 300, frase + ': ' + quadros + ' quadros em 5 s de fala');
    assert.equal(v2.animando(), true, frase);
    som.audios[0].acabar();
    assert.equal(v2.falando(), false, frase);
    nav.correr(1000);
    assert.equal(v2.animando(), false, frase + ': em silêncio, não gasta GPU'); assert.equal(nav.fila.size, 0, frase);
  }
  v2.fechar(false);
});

test('cena: sem voz, anima a resposta e para; recusa volta ao carro animando', async (t) => {
  const nav = navegador(t), v2 = abrirV2(somDeMentira());
  await v2.perguntar('como está o grupo'); nav.correr(1500);
  assert.equal(v2.animando(), false);
  const antes = v2.transicoes();
  await v2.perguntar('qual o salário do vendedor');
  assert.equal(v2.estado().nome, 'RECUSA'); assert.ok(v2.transicoes() > antes); assert.equal(v2.animando(), true);
  nav.correr(1500); assert.equal(v2.animando(), false);
  v2.fechar(false);
});

/* Contexto 2D de mentira: guarda, quadro a quadro, o centro de cada ponto que foi de fato pintado. */
function telaDeMentira() {
  const quadros = [];
  return { quadros, ctx: { setTransform() {}, clearRect() { quadros.push([]); }, fillRect(x, y, w, h) { quadros.at(-1).push([x + w / 2, y + h / 2]); } } };
}
const distancias = (a, b) => a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]));
const media = (v) => v.reduce((s, x) => s + x, 0) / v.length;

test('cena leve: pergunta repetida, em cache e sem voz, desloca de verdade os pontos na tela', async (t) => {
  limparCache();
  const { quadros, ctx } = telaDeMentira(), nav = navegador(t, ctx);
  let consultas = 0;
  const deps = dependencias(), { loadMetrics, loadModels } = deps.provider;
  deps.provider = { loadMetrics: (i) => { consultas += 1; return loadMetrics(i); }, loadModels: (i) => { consultas += 1; return loadModels(i); } };
  const v2 = abrir({ urlCarro: null, hoje: () => HOJE, deps, depsVoz: somDeMentira().deps });
  for (const frase of ['como está o grupo', 'planos em dezembro']) {
    await v2.perguntar(frase); await passar(); nav.correr(2000);
    assert.equal(v2.animando(), false, frase); assert.equal(v2.falando(), false, frase);
    const repouso = quadros.at(-1), feitas = consultas;
    assert.equal(repouso.length, TOTAL_PONTOS); assert.ok(feitas > 0);
    for (let vez = 0; vez < 2; vez++) {
      quadros.length = 0;
      await v2.perguntar(frase); await passar(); // nenhum quadro roda entre perguntar e responder: o pior caso
      assert.equal(consultas, feitas, frase + ': veio do cache');
      nav.correr(2000);
      const porQuadro = quadros.map((q) => distancias(q, repouso));
      const pico = porQuadro.reduce((m, d) => (media(d) > media(m) ? d : m));
      assert.ok(media(pico) > 10, frase + ': deslocamento médio de ' + media(pico).toFixed(2) + ' px no pico');
      assert.ok(pico.filter((d) => d > 1).length > TOTAL_PONTOS * 0.9, frase + ': quase todos os pontos se mexem');
      assert.ok(porQuadro.filter((d) => media(d) > 1).length > 20, frase + ': o movimento dura, não é um salto');
      assert.ok(Math.max(...porQuadro.at(-1)) < 0.01, frase + ': e o gráfico se refaz no mesmo lugar');
      assert.equal(v2.animando(), false, frase); assert.equal(nav.fila.size, 0, frase);
    }
  }
  v2.fechar(false);
});

test('cena leve: com prefers-reduced-motion, a repetição não desloca nada', (t) => {
  const { quadros, ctx } = telaDeMentira(), nav = navegador(t, ctx), antes = globalThis.matchMedia;
  globalThis.matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
  t.after(() => { globalThis.matchMedia = antes; });
  const palco = criarPalcoLeve(globalThis.document.createElement('canvas'), { urlCarro: null });
  const itens = [{ valor: 3, heroi: true }, { valor: 2 }];
  palco.grafico('colunas', itens);
  const repouso = quadros.at(-1);
  quadros.length = 0;
  palco.grafico('colunas', itens);
  assert.equal(palco.animando(), false); assert.equal(nav.fila.size, 0);
  assert.equal(quadros.length, 1); assert.equal(Math.max(...distancias(quadros[0], repouso)), 0);
  palco.destruir();
});

/* three.js de mentira: guarda os uniforms e conta desenhos. */
function tresDeMentira() {
  const c = { desenhos: 0 };
  class Vector2 { set(x, y) { this.x = x; this.y = y; } }
  return {
    c, THREE: {
      Vector2, DynamicDrawUsage: 1,
      BufferAttribute: class { constructor(array) { this.array = array; } setUsage() {} },
      BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } dispose() {} },
      ShaderMaterial: class { constructor(o) { Object.assign(this, o); c.u = o.uniforms; } dispose() {} },
      Scene: class { add(p) { c.pontos = p; } remove() {} }, Camera: class {}, Points: class { constructor(g) { this.geometry = g; } },
      WebGLRenderer: class { setClearColor() {} setPixelRatio() {} setSize() {} render() { c.desenhos += 1; } dispose() {} forceContextLoss() {} }
    }
  };
}

test('cena 3D: durante a fala só os uniforms mudam, sem refazer a geometria; movimento reduzido fica parado', (t) => {
  const nav = navegador(t), { THREE, c } = tresDeMentira();
  const b = fs.readFileSync(path.join(RAIZ, 'assets/js/br-pontos/carros/picape-1.bin'));
  const picape = projetarCarro([b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)]);
  const canvas = () => ({ getBoundingClientRect: () => ({ width: 1200, height: 700 }), addEventListener() {}, removeEventListener() {}, remove() {} });
  const base = { THREE, picape, total: 3000, baixar: () => new Promise(() => {}) };
  const palco = criarPalco(canvas(), { ...base, reduzido: false });
  const dados = Object.values(c.pontos.geometry.attributes);

  for (const cena of [() => palco.carro(), () => palco.carro(), () => palco.grafico('colunas', [{ valor: 3, heroi: true }, { valor: 2 }])]) {
    const antes = palco.transicoes(); cena();
    assert.equal(palco.transicoes(), antes + 1); assert.equal(palco.animando(), true);
    palco.definirFalando(true); nav.correr(1500);
    assert.equal(palco.progresso(), 1); assert.equal(palco.animando(), true);
    dados.forEach((a) => { a.needsUpdate = false; });
    const tempo = c.u.uTempo.value, desenhos = c.desenhos;
    nav.correr(3000);
    assert.ok(c.u.uTempo.value > tempo + 2.5); assert.ok(c.desenhos > desenhos + 180); assert.ok(c.u.uOnda.value > 0);
    assert.ok(dados.every((a) => a.needsUpdate === false), 'nenhum atributo reenviado à GPU');
    palco.definirFalando(false); nav.correr(1000);
    assert.equal(palco.animando(), false); assert.equal(c.u.uOnda.value, 0); assert.equal(nav.fila.size, 0);
  }
  palco.destruir();

  const quieto = criarPalco(canvas(), { ...base, reduzido: true });
  quieto.definirFalando(true); assert.equal(quieto.animando(), false); quieto.destruir();
});

test('cena 3D: repetir o mesmo gráfico também desloca os pontos na tela', (t) => {
  const nav = navegador(t), { THREE, c } = tresDeMentira(), N = 3000;
  const b = fs.readFileSync(path.join(RAIZ, 'assets/js/br-pontos/carros/picape-1.bin'));
  const picape = projetarCarro([b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)]);
  const canvas = { getBoundingClientRect: () => ({ width: 1200, height: 700 }), addEventListener() {}, removeEventListener() {}, remove() {} };
  const palco = criarPalco(canvas, { THREE, picape, total: N, baixar: () => new Promise(() => {}), reduzido: false });
  const itens = [{ valor: 3, heroi: true }, { valor: 2 }], attr = c.pontos.geometry.attributes;
  // a mesma perspectiva do vertex shader
  const naTela = (pos) => Array.from({ length: N }, (_, i) => {
    const e = c.u.uFoco.value / (c.u.uFoco.value - pos[i * 3 + 2]);
    return [600 + (pos[i * 3] - 600) * e, 350 + (pos[i * 3 + 1] - 350) * e];
  });
  palco.grafico('colunas', itens); nav.correr(1500);
  assert.equal(palco.animando(), false);
  const repouso = naTela(attr.position.array);
  palco.carro(); palco.grafico('colunas', itens); // como na resposta em cache: sem quadro entre as duas
  assert.ok(Math.max(...distancias(naTela(attr.posA.array), repouso)) < 0.01, 'parte exatamente do destino');
  nav.correr(450);
  assert.ok(palco.progresso() > 0.4 && palco.progresso() < 0.6);
  palco.grafico('colunas', itens); // interromper no meio grava em posA onde cada ponto estava
  const d = distancias(naTela(attr.posA.array), repouso);
  assert.ok(media(d) > 10, 'deslocamento médio de ' + media(d).toFixed(2) + ' px');
  palco.destruir();
});

// ------------------------------------------------------------------ 3. a resposta completa

test('Eclipse em dezembro: todas as versões, variação e três meses, com 0,00 de diferença para a Análise Geral', async () => {
  limparCache();
  const r = await tela('como está o Eclipse em dezembro');
  assert.equal(r.veiculo, 'suv');
  assert.equal(r.heroi.cru, 91000);
  assert.equal(r.variacao.direcao, 'subindo'); assert.equal(r.variacao.cru, 13400);
  assert.match(r.variacao.valor, /^\+17,3% \(\+R\$\s13\.400,00\)$/); assert.equal(r.variacao.contra, 'vs. novembro');

  const oficiais = Array.from(VIEW.modelRowsForFamily(analise('2026-12'), 'ECLIPSE CROSS')); // as listas do vm têm outro protótipo
  const mix = r.detalhes.find((d) => d.titulo === 'Mix por versão').linhas;
  assert.equal(mix.length, oficiais.length, 'nenhuma versão escondida'); assert.ok(oficiais.length >= 6);
  oficiais.forEach((m, i) => {
    assert.deepEqual([mix[i].vendidos, mix[i].financiados, mix[i].share], [m.volume, m.financiada, m.penetracao], m.Modelo);
    centavos(mix[i].receita, m.receitaTotal, m.Modelo);
    assert.equal(mix[i].apoio.length, 3, 'vendidos, financiados e share escritos na linha');
  });
  centavos(mix.reduce((s, l) => s + l.receita, 0), r.heroi.cru, 'as versões fecham com o herói');

  assert.deepEqual(r.tendencia3m.meses.map((m) => m.nome), ['Out', 'Nov', 'Dez']);
  ['2026-10', '2026-11', '2026-12'].forEach((mes, i) => {
    const linhas = VIEW.modelRowsForFamily(analise(mes), 'ECLIPSE CROSS'), m = r.tendencia3m.meses[i];
    centavos(m.cru, linhas.reduce((s, x) => s + x.receitaTotal, 0), mes);
    assert.equal(m.vendas, linhas.reduce((s, x) => s + x.volume, 0), mes);
  });
  assert.deepEqual(r.tendencia3m.meses.map((m) => m.direcao), ['', 'subindo', 'subindo']);

  assert.deepEqual(r.kpis.map((k) => k.rotulo), ['Vendas', 'Financiamentos', 'Penetração (share)', 'Ticket médio']);
  assert.deepEqual(r.kpis.slice(0, 2).map((k) => k.cru), [35, 21]);
  assert.ok(r.alertas.length >= 1);
  const vivas = oficiais.filter((m) => m.receitaTotal > 0).map((m) => m.receitaTotal).sort((a, b) => b - a).slice(0, 5);
  assert.equal(r.forma, 'colunas'); assert.deepEqual(Array.from(r.itens, (i) => i.valor), vivas, 'uma barra por versão');
});

test('grupo e loja: KPIs, três meses, Novos e Seminovos e ranking batem com a Análise Geral', async () => {
  limparCache();
  const kpi = (mes, dept) => ADAPTER.kpiMetricsFor(analise(mes), dept);
  const g = await tela('como está o grupo');
  assert.equal(Math.round(g.heroi.cru * 100), 19545000); assert.equal(Math.round(g.variacao.cru * 100), 4405000);
  ['2026-10', '2026-11', '2026-12'].forEach((mes, i) => centavos(g.tendencia3m.meses[i].cru, kpi(mes, 'Grupo').receitaTotal, mes));
  assert.deepEqual(g.detalhes.map((d) => d.titulo), ['Novos e Seminovos'], 'sem lista de lojas no painel: o ranking é o gráfico');
  const [deptos] = g.detalhes;
  assert.deepEqual(deptos.linhas.map((l) => l.nome), ['Novos', 'Seminovos']);
  deptos.linhas.forEach((l) => centavos(l.receita, kpi('2026-12', l.nome).receitaTotal, l.nome));
  assert.ok(g.alertas.length >= 1 && g.alertas.length <= 2);
  const r = await tela('ranking de lojas em dezembro'), lojas = r.detalhes[0].linhas;
  assert.equal(r.intencao, 'ranking_lojas'); assert.equal(lojas.length, 8, 'a lista completa fica na pergunta de ranking');
  centavos(lojas.reduce((s, l) => s + l.receita, 0), g.heroi.cru, 'as lojas fecham com o grupo');
  assert.equal(g.forma, 'colunas'); assert.equal(g.itens.length, 5); assert.equal(g.itens[0].heroi, true);
  g.itens.forEach((i, k) => { assert.equal(i.nome, lojas[k].nome); centavos(i.valor, lojas[k].cru, i.nome); });

  const e = await tela('como está a loja Jardim Europa em zero km em dezembro');
  assert.equal(e.heroi.cru, 26200); assert.equal(e.variacao.cru, 4400); assert.equal(e.itens.length, 3);
  assert.deepEqual(e.kpis.map((k) => k.rotulo), ['Vendas', 'Financiamentos', 'Penetração (share)', 'Seguro (SPF)']);
  assert.match(e.alertas[0].texto, /ª de 8 lojas do grupo/);
  assert.deepEqual(e.detalhes.map((d) => d.titulo), ['Modelos de Novos', 'Planos de Novos']);
});

test('três meses lado a lado: três colunas, evolução do trimestre e valores da Análise Geral', async () => {
  limparCache();
  for (const frase of ['compara outubro, novembro e dezembro', 'últimos 3 meses', 'evolução de outubro a dezembro']) {
    const r = await tela(frase);
    assert.equal(r.intencao, 'comparacao_3m', frase); assert.equal(r.forma, 'colunas'); assert.equal(r.itens.length, 3, frase);
    const total = ['2026-10', '2026-11', '2026-12'].map((m) => ADAPTER.kpiMetricsFor(analise(m), 'Grupo').receitaTotal);
    r.itens.forEach((i, k) => centavos(i.valor, total[k], frase));
    centavos(r.heroi.cru, total[2], frase); centavos(r.variacao.cru, total[2] - total[0], frase + ': evolução desde outubro');
    r.tendencia3m.meses.forEach((m) => assert.ok(m.vendas != null && m.fins != null && m.share != null));
  }
});

test('salário e comissão: recusados antes de qualquer consulta', async (t) => {
  navegador(t);
  let consultas = 0;
  const deps = dependencias(); deps.provider = { loadMetrics: async () => { consultas += 1; }, loadModels: async () => { consultas += 1; } };
  const v2 = abrir({ urlCarro: null, hoje: () => HOJE, deps, depsVoz: somDeMentira().deps });
  await passar(); consultas = 0; // a pré-busca da abertura não é da pergunta
  for (const f of ['salário da Europa', 'comissão dos vendedores nos últimos 3 meses']) { await v2.perguntar(f); assert.equal(v2.estado().nome, 'RECUSA', f); }
  assert.equal(consultas, 0);
  v2.fechar(false);
});

