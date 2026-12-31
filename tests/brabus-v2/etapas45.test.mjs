/* Etapas 4 e 5 da v2: carregamento do CSS, modo leve, palco 3D e voz. Dados 100% fictícios, sem rede. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as modulo from 'node:module';
import { fileURLToPath } from 'node:url';

import { criarMedidorFps, criarGestorDePalco, decidirModo, ehSoftware, sondarWebGL, CHAVE_MODO } from '../../assets/js/brabus-v2/modo.mjs';
import { criarPalco, projetarCarro } from '../../assets/js/brabus-v2/palco3d.mjs';
import { criarVoz, erroDoMicrofone, erroDoServico, textoParaFalar, MENSAGENS, MAX_GRAVACAO_MS, MAX_TEXTO_FALA } from '../../assets/js/brabus-v2/voz.mjs';
import { CARRO, TONS_CSS, VERMELHO, medirGrafico, nuvemDoGrafico } from '../../assets/js/brabus-v2/palco2d.mjs';
import { abrir, estadoInicial, reduzir } from '../../assets/js/brabus-v2/controlador.mjs';
import { ESTADOS } from '../../assets/js/brabus-v2/contratos.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const V2 = 'assets/js/brabus-v2/';
const passar = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// ------------------------------------------------------------------ CSS e porta de entrada

test('CSS da v2: sem !important, sem backdrop-filter e tudo sob #bv2Raiz', () => {
  const css = ler('assets/css/brabus-v2.css');
  assert.ok(!css.includes('!important'));
  assert.ok(!css.includes('backdrop-filter'));
  assert.ok(ler(V2 + 'controlador.mjs').includes("id: 'bv2Raiz'"));
});

/* Toda cor da folha passa por aqui: hexadecimal, rgb(), hsl() e as vermelhas com nome. Notação que o teste não sabe ler reprova. */
function ehVermelho(cor) {
  if (!/^(#|rgb|hsl)/.test(cor)) return true; // as com nome só entram na busca quando são vermelhas
  let r, g, b;
  if (cor[0] === '#') {
    const h = cor.length < 6 ? [...cor.slice(1)].map((d) => d + d).join('') : cor.slice(1);
    [r, g, b] = [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
  } else {
    const n = (cor.match(/-?[\d.]+/g) || []).map(Number);
    assert.ok(n.length >= 3 && !/var\(/.test(cor), 'cor que o teste não sabe ler: ' + cor);
    if (/^hsl/.test(cor)) return n[1] > 20 && n[2] > 10 && n[2] < 95 && ((n[0] % 360 + 360) % 360 <= 20 || (n[0] % 360 + 360) % 360 >= 335);
    [r, g, b] = n;
  }
  return r > g * 1.5 && r > b * 1.5 && r - Math.max(g, b) > 40 && g - b < (r - b) / 3; // o âmbar tem verde demais para passar
}
const CORES = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\([^)]*\)|(?<![\w-])(?:red|darkred|crimson|firebrick|tomato|orangered|indianred|maroon)(?![\w-])/gi;

/* Cada declaração que pinta de vermelho, direto ou por variável (inclusive variável que aponta para outra). */
function usosDeVermelho(css) {
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\b(?:hwb|lab|lch|oklab|oklch|color|color-mix)\(/i.test(limpo), 'notação de cor que o teste não sabe ler');
  const declaracoes = [...limpo.matchAll(/([^{};]+)\{([^{}]*)\}/g)].flatMap(([, seletor, corpo]) => corpo.split(';').filter((d) => d.includes(':')).map((d) => {
    const k = d.indexOf(':');
    return { seletor: seletor.trim(), nome: d.slice(0, k).trim(), valor: d.slice(k + 1).trim() };
  }));
  const variaveis = new Set();
  const vermelha = ({ valor }) => (valor.match(CORES) || []).some((c) => ehVermelho(c.toLowerCase()))
    || [...valor.matchAll(/var\(\s*(--[\w-]+)/g)].some((m) => variaveis.has(m[1]));
  for (let antes = -1; antes !== variaveis.size;) {
    antes = variaveis.size;
    declaracoes.filter((d) => d.nome.startsWith('--') && vermelha(d)).forEach((d) => variaveis.add(d.nome));
  }
  return declaracoes.filter(vermelha).map((d) => d.seletor + ' | ' + d.nome);
}

test('CSS da v2: vermelho só na definição de --acao e no fundo do Perguntar, contando cada uso', () => {
  const css = ler('assets/css/brabus-v2.css');
  const esperado = ['#bv2Raiz | --acao', '#bv2Raiz .bv2Enviar | background'];
  assert.deepEqual(usosDeVermelho(css), esperado);
  assert.match(css, /#bv2Raiz :focus-visible\{outline:2px solid var\(--foco\);outline-offset:2px\}/, 'o foco continua visível');

  // o próprio teste pega as recaídas, mesmo na mesma linha ou por outra variável
  const foco = '--foco:var(--texto);';
  assert.ok(css.includes(foco));
  for (const cor of ['#ee4b57', '#EE4B57', '#e33', 'var(--acao)', 'rgb(238,75,87)', 'hsl(356 83% 61%)', 'crimson']) {
    assert.ok(usosDeVermelho(css.replace(foco, '--foco:' + cor + ';')).includes('#bv2Raiz | --foco'), cor);
  }
  for (const regra of ['#bv2Raiz .bv2Mic:hover{color:var(--acao)}', '#bv2Raiz :is(.bv2Enviar,.bv2Sugestao){color:#ff253a}', '@media (max-width:9px){#bv2Raiz .bv2Campo{border:1px solid var(--acao)}}']) {
    assert.equal(usosDeVermelho(css + regra).length, esperado.length + 1, regra);
  }
});

test('index.html não carrega o CSS, o three.js nem outro arquivo da v2 além da entrada', () => {
  const html = ler('index.html');
  assert.ok(!html.includes('brabus-v2.css'));
  assert.ok(!html.includes('three.module'));
  assert.equal((html.match(/brabus-v2\//g) || []).length, 1);
  ['controlador.mjs', 'modo.mjs', 'voz.mjs', 'palco2d.mjs', 'palco3d.mjs'].forEach((f) => {
    const estaticos = ler(V2 + f).split('\n').filter((l) => /^import /.test(l)).join('\n');
    assert.ok(!estaticos.includes('three'), f);
    if (f === 'controlador.mjs') assert.ok(!estaticos.includes('palco3d'));
  });
});

/* ambiente: o objeto NX_ENVIRONMENT inteiro; null = o guard não carregou. */
function abrirEntrada({ busca = '', master = true, ambiente = { name: 'AUTHORIZED_HOMOLOGATION' } }) {
  const links = [];
  const janela = {
    location: { search: busca, hash: '#/resultado-mes' }, URL, Promise, Object, Error,
    document: {
      baseURI: 'http://127.0.0.1/portal/', createElement: () => ({ remove() { links.splice(links.indexOf(this), 1); } }),
      head: { appendChild: (l) => links.push(l) }, body: { classList: { contains: () => false, remove() {} } }, querySelector: () => null, querySelectorAll: () => []
    },
    NX_AUTH_CORE: { getContext: () => ({ isMaster: master }) }, NX_ENVIRONMENT: ambiente || undefined
  };
  janela.window = janela;
  vm.runInNewContext(ler(V2 + 'entrada.js'), janela);
  return { v2: janela.NX_BRABUS_V2, links };
}

test('entrada: só abre em homologação ou desenvolvimento local; qualquer outro ambiente fica bloqueado', async () => {
  const guard = ler('assets/js/environment-guard.js');
  for (const name of ['AUTHORIZED_HOMOLOGATION', 'LOCAL_DEV']) {
    assert.ok(guard.includes("'" + name + "'"), name + ' existe no environment-guard');
    for (const busca of ['', '?brv2=1', '?v2=1']) assert.equal(abrirEntrada({ busca, ambiente: { name } }).v2.ativo(), true, name + ' ' + busca);
    assert.equal(abrirEntrada({ ambiente: { name }, master: false }).v2.ativo(), false, name + ' sem MASTER');
  }
  const bloqueados = [null, {}, { name: undefined }, { name: '' }, { name: 'UNKNOWN_HOST' }, { name: 'HOMOLOG' }, { name: 'local_dev' }, { name: 'AUTHORIZED_PRODUCTION' }];
  for (const ambiente of bloqueados) {
    const { v2, links } = abrirEntrada({ ambiente });
    assert.equal(v2.ativo(), false, JSON.stringify(ambiente));
    await assert.rejects(v2.abrir());
    assert.equal(links.length, 0);
  }
});

test('entrada: o CSS só entra com a v2 ativa e sai quando ela fecha', async () => {
  for (const caso of [{ master: false }, { busca: '?v2=1', master: false }, { busca: '?v2=1', ambiente: { name: 'AUTHORIZED_PRODUCTION' } }, { ambiente: { name: 'AUTHORIZED_PRODUCTION' } }]) {
    const { v2, links } = abrirEntrada(caso);
    assert.equal(links.length, 0);
    await assert.rejects(v2.abrir());
    assert.equal(links.length, 0, JSON.stringify(caso));
  }
  const { v2, links } = abrirEntrada({});
  assert.equal(links.length, 0, 'carregar o portal não puxa o CSS');
  v2.abrir().catch(() => {}); // o import() não existe neste contexto de teste
  assert.equal(links.length, 1);
  assert.match(links[0].href, /assets\/css\/brabus-v2\.css\?v=/);
  v2.fechar();
  assert.equal(links.length, 0);
});

// ------------------------------------------------------------------ modo leve

const memoria = (v) => { const m = new Map(v == null ? [] : [[CHAVE_MODO, v]]); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, x) => m.set(k, x) }; };
const gpu = () => ({ ok: true, software: false });

test('modo leve: quando liga sozinho', () => {
  const caso = (x) => decidirModo(Object.assign({ preferencia: null, reduzido: false, lento: false, sondar: gpu }, x));
  assert.deepEqual(caso({}), { leve: false, motivo: '' });
  assert.equal(caso({ sondar: () => ({ ok: false, software: false }) }).motivo, 'sem-webgl');
  assert.equal(caso({ preferencia: '0', sondar: () => ({ ok: false, software: false }) }).motivo, 'sem-webgl');
  assert.equal(caso({ sondar: () => ({ ok: true, software: true }) }).motivo, 'software');
  assert.equal(caso({ reduzido: true }).motivo, 'movimento-reduzido');
  assert.equal(caso({ lento: true }).motivo, 'lento');
  assert.equal(caso({ preferencia: '1', sondar: () => { throw new Error('não deveria tocar em WebGL'); } }).motivo, 'escolha');
  assert.equal(caso({ preferencia: '0', reduzido: true }).leve, false);
  ['Google SwiftShader', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)'].forEach((n) => assert.ok(ehSoftware(n), n));
  ['ANGLE (NVIDIA, GeForce RTX 3060 Direct3D11)', 'Apple GPU', 'Mali-G78'].forEach((n) => assert.ok(!ehSoftware(n), n));
});

test('sonda de WebGL devolve o contexto que abriu', () => {
  let soltos = 0;
  const gl = { RENDERER: 1, getParameter: () => 'Google SwiftShader', getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext: () => { soltos += 1; } } : null) };
  assert.deepEqual(sondarWebGL(() => ({ getContext: () => gl })), { ok: true, software: true });
  assert.equal(soltos, 1);
  assert.deepEqual(sondarWebGL(() => ({ getContext: () => null })), { ok: false, software: false });
  assert.deepEqual(sondarWebGL(() => { throw new Error('bloqueado'); }), { ok: false, software: false });
});

test('medidor de fps: só acusa lentidão sustentada', () => {
  const correr = (passo, ms) => { const m = criarMedidorFps(); for (let t = 1; t <= ms; t += passo) m.quadro(t); return m; };
  assert.equal(correr(16, 900).lento(), false);
  assert.equal(correr(50, 3000).lento(), true);
  assert.equal(correr(50, 1200).lento(), false, 'uma janela lenta não basta');
  assert.equal(correr(50, 300).lento(), false, 'janela curta não conta');
  const aba = criarMedidorFps(); [1, 17, 33, 49, 5000, 5016, 5032, 5048].forEach((t) => aba.quadro(t));
  assert.equal(aba.lento(), false, 'aba parada não é lentidão');
  const recente = criarMedidorFps();
  for (let t = 1; t <= 30000; t += 16) recente.quadro(t);
  assert.equal(recente.lento(), false, 'começo rápido não pode mascarar a janela');
  for (let t = 30016; t <= 40000; t += 50) recente.quadro(t);
  assert.equal(recente.lento(), true, 'queda sustentada depois de 30 s rápidos');
  const tranco = criarMedidorFps();
  for (let t = 1; t <= 2000; t += 16) tranco.quadro(t);
  tranco.quadro(2080);
  for (let t = 2096; t <= 2800; t += 16) tranco.quadro(t);
  assert.equal(tranco.lento(), false, 'um tranco isolado não troca o modo');
  const oscila = criarMedidorFps();
  let t = 1;
  for (let i = 0; i < 80; i++) { t += 32; oscila.quadro(t); }
  assert.equal(oscila.lento(), false);
  t += 80; oscila.quadro(t);
  assert.ok(oscila.fps() < 30, 'o tranco derruba a janela: ' + oscila.fps().toFixed(2));
  assert.equal(oscila.lento(), false, 'oscilação isolada a 31,25 fps não troca o modo');
  for (let i = 0; i < 40; i++) { t += 32; oscila.quadro(t); }
  assert.equal(oscila.lento(), false, 'depois de recuperar, a oscilação isolada continua sem troca');
  const recupera = criarMedidorFps();
  for (let u = 1; u <= 1600; u += 50) recupera.quadro(u);
  assert.equal(recupera.lento(), false, '1,6 s a 20 fps ainda não confirma');
  for (let u = 1616; u <= 2800; u += 16) recupera.quadro(u);
  assert.equal(recupera.lento(), false, 'recuperar o fps zera a contagem');
  for (let u = 2850; u <= 4400; u += 50) recupera.quadro(u);
  assert.equal(recupera.lento(), false, 'nova queda curta depois da recuperação não conta a anterior');
  for (let u = 4450; u <= 5600; u += 50) recupera.quadro(u);
  assert.equal(recupera.lento(), true, 'queda sustentada para 20 fps troca o modo');
});

/* Bancada do gestor: conta canvas e palcos vivos. */
function bancada(extra) {
  const b = { vivos: 0, maxVivos: 0, canvas: 0, modos: [], cenas: [], extras3d: null };
  const palcoFalso = (modo) => (canvas, op) => {
    b.vivos += 1; b.maxVivos = Math.max(b.maxVivos, b.vivos); b.cenas.push(modo + ':' + op.cena.tipo);
    if (modo === '3d') b.extras3d = op;
    let morto = false;
    return { modo, carro() {}, grafico() {}, destruir() { if (!morto) { morto = true; b.vivos -= 1; } } };
  };
  b.armazem = memoria(extra && extra.preferencia);
  b.gestor = criarGestorDePalco(Object.assign({
    novoCanvas: () => { b.canvas += 1; return {}; }, criarLeve: palcoFalso('leve'), carregar3d: async () => palcoFalso('3d'),
    reduzido: () => false, sondar: gpu, armazem: b.armazem, aoMedir() {}, aoModo: (m) => b.modos.push(m)
  }, extra));
  return b;
}

test('gestor: abre em 3D, alterna, salva a escolha e nunca tem dois palcos', async () => {
  const b = bancada();
  const carga = b.gestor.iniciar();
  assert.equal(b.gestor.palco().modo, 'leve', 'o carro já está na tela enquanto o 3D carrega');
  b.gestor.grafico('colunas', [{ valor: 1 }]);
  await carga;
  assert.equal(b.gestor.palco().modo, '3d');
  assert.equal(b.cenas.at(-1), '3d:grafico', 'o 3D nasce no gráfico que estava na tela');
  await b.gestor.alternar();
  assert.equal(b.gestor.palco().modo, 'leve'); assert.equal(b.armazem.getItem(CHAVE_MODO), '1');
  await b.gestor.alternar();
  assert.equal(b.gestor.palco().modo, '3d'); assert.equal(b.armazem.getItem(CHAVE_MODO), '0');
  assert.equal(b.maxVivos, 1);
  b.gestor.destruir();
  assert.equal(b.vivos, 0);
});

test('gestor: sem WebGL ou com falha no 3D, fica no modo leve', async () => {
  const sem = bancada({ sondar: () => ({ ok: false, software: false }), carregar3d: () => { throw new Error('não deveria baixar o three.js'); } });
  await sem.gestor.iniciar();
  assert.equal(sem.gestor.palco().modo, 'leve'); assert.equal(sem.modos.at(-1).motivo, 'sem-webgl');
  const falha = bancada({ carregar3d: async () => { throw new Error('rede'); } });
  await falha.gestor.iniciar();
  assert.equal(falha.gestor.palco().modo, 'leve'); assert.deepEqual(falha.modos.at(-1), { leve: true, motivo: 'falha-3d' });
  const quebra = bancada({ carregar3d: async () => () => { throw new Error('contexto'); } });
  await quebra.gestor.iniciar();
  assert.equal(quebra.gestor.palco().modo, 'leve'); assert.equal(quebra.vivos, 1);
});

test('gestor: fechar ou voltar ao leve durante o download não deixa 3D para trás', async () => {
  let soltar; const b = bancada({ carregar3d: () => new Promise((ok) => { soltar = () => ok(() => { throw new Error('não deveria criar'); }); }) });
  const carga = b.gestor.iniciar();
  b.gestor.destruir(); soltar(); await carga;
  assert.equal(b.vivos, 0); assert.equal(b.gestor.palco(), null);
});

test('gestor: perda de contexto e fps baixo devolvem ao modo leve', async () => {
  const p = bancada(); await p.gestor.iniciar(); p.extras3d.aoPerder();
  assert.equal(p.gestor.palco().modo, 'leve'); assert.equal(p.vivos, 1);
  const insiste = bancada({ preferencia: '1' }); await insiste.gestor.iniciar(); await insiste.gestor.alternar();
  insiste.extras3d.aoLento();
  assert.equal(insiste.gestor.palco().modo, '3d', 'quem acabou de ligar o 3D fica com ele');
  const l = bancada(); await l.gestor.iniciar(); l.extras3d.aoLento(); // por último: a página lembra
  assert.deepEqual(l.modos.at(-1), { leve: true, motivo: 'lento' }); assert.equal(l.vivos, 1);
  const depois = bancada(); await depois.gestor.iniciar();
  assert.equal(depois.modos.at(-1).motivo, 'lento');
});

// ------------------------------------------------------------------ palco 3D

const lerBin = (f) => { const b = fs.readFileSync(path.join(RAIZ, 'assets/js/br-pontos/carros', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

test('os quatro arquivos de carro são lidos no formato real', () => {
  for (const nome of ['picape', 'suv']) {
    const carro = projetarCarro([lerBin(nome + '-1.bin'), lerBin(nome + '-2.bin')]);
    const n = carro.length / 4;
    assert.ok(n > 15000 && n <= 64000, nome + ' ' + n);
    assert.ok(carro.every(Number.isFinite));
    for (let i = 3; i < carro.length; i += 4) assert.ok(carro[i] >= 0 && carro[i] <= 4);
  }
});

/* three.js de mentira: só o que o palco usa, com contagem do que foi criado e descartado. */
function tresFalso() {
  const c = { contextos: 0, descartes: [], desenhos: 0 };
  class Vector2 { constructor(x = 0, y = 0) { this.set(x, y); } set(x, y) { this.x = x; this.y = y; } }
  const THREE = {
    Vector2, DynamicDrawUsage: 1,
    BufferAttribute: class { constructor(array) { this.array = array; } setUsage() {} },
    BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } dispose() { c.descartes.push('geometria'); } },
    ShaderMaterial: class { constructor(o) { Object.assign(this, o); } dispose() { c.descartes.push('material'); } },
    Scene: class { add(p) { c.pontos = p; } remove() {} }, Camera: class {}, Points: class { constructor(g, m) { this.geometry = g; this.material = m; } },
    WebGLRenderer: class {
      constructor() { c.contextos += 1; }
      setClearColor() {} setPixelRatio(v) { c.dpr = v; } setSize() {} render() { c.desenhos += 1; }
      dispose() { c.descartes.push('renderer'); } forceContextLoss() { c.contextos -= 1; c.descartes.push('contexto'); }
    }
  };
  return { THREE, c };
}

function ambiente3d(t, devicePixelRatio) {
  const fila = new Map(); let id = 0;
  const antes = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, ro: globalThis.ResizeObserver, dpr: globalThis.devicePixelRatio };
  const observadores = { vivos: 0 };
  globalThis.requestAnimationFrame = (f) => { fila.set(++id, f); return id; };
  globalThis.cancelAnimationFrame = (n) => fila.delete(n);
  globalThis.ResizeObserver = class { observe() { observadores.vivos += 1; } disconnect() { observadores.vivos -= 1; } };
  globalThis.devicePixelRatio = devicePixelRatio;
  t.after(() => { globalThis.requestAnimationFrame = antes.raf; globalThis.cancelAnimationFrame = antes.caf; globalThis.ResizeObserver = antes.ro; globalThis.devicePixelRatio = antes.dpr; });
  return { fila, observadores, correr(ms, passo) { for (let x = 0; x <= ms; x += passo) { const fs_ = [...fila.values()]; fila.clear(); fs_.forEach((f) => f(1000 + x)); } } };
}

function canvasFalso() {
  const ouvintes = {};
  return { ouvintes, removido: false, getBoundingClientRect: () => ({ width: 1200, height: 700 }), addEventListener: (n, f) => { ouvintes[n] = f; }, removeEventListener: (n) => { delete ouvintes[n]; }, remove() { this.removido = true; } };
}
const TOTAL = 3000;
const ITENS = [{ valor: 10, heroi: true }, { valor: 6 }, { valor: 3 }];

test('palco 3D: anima, segue vivo e os pontos continuam na tela', (t) => {
  const amb = ambiente3d(t, 3), { THREE, c } = tresFalso(), medidas = [];
  const palco = criarPalco(canvasFalso(), { THREE, picape: projetarCarro([lerBin('picape-1.bin')]), total: TOTAL, baixar: () => new Promise(() => {}), urlLogo: null, aoMedir: (m) => medidas.push(m), reduzido: false });
  assert.equal(c.dpr, 1.5, 'densidade limitada');
  assert.equal(palco.parado(), false); assert.ok(c.desenhos >= 1);
  palco.grafico('colunas', ITENS);
  assert.equal(palco.parado(), false); assert.equal(medidas.at(-1).barras.length, 3);
  const g = c.pontos.geometry.attributes;
  const dentro = () => { for (let i = 0; i < TOTAL; i++) { const x = g.position.array[i * 3], y = g.position.array[i * 3 + 1]; if (!(x > -20 && x < 1220 && y > -20 && y < 720 && g.corB.array[i * 4 + 3] > 0 && g.tamB.array[i] > 0)) return i; } return -1; };
  assert.equal(dentro(), -1);
  amb.correr(400, 16);
  palco.carro(); // interrompe no meio: a partida é onde os pontos estavam
  assert.ok(Array.from(g.posA.array).every(Number.isFinite));
  amb.correr(1500, 16);
  assert.equal(palco.progresso(), 1); assert.equal(palco.parado(), false); assert.ok(amb.fila.size > 0);
  assert.equal(dentro(), -1, 'o carro cabe no palco');
  const vivos = c.desenhos; amb.correr(500, 16);
  assert.ok(c.desenhos > vivos, 'o carro segue em movimento');
  palco.destruir();
});

test('palco 3D: 10 aberturas seguidas nunca passam de um contexto e fecham em zero', (t) => {
  const amb = ambiente3d(t, 1), { THREE, c } = tresFalso();
  const picape = projetarCarro([lerBin('picape-1.bin')]);
  for (let i = 0; i < 10; i++) {
    let sinal; const canvas = canvasFalso();
    const palco = criarPalco(canvas, { THREE, picape, total: TOTAL, baixar: (v, s) => { sinal = s; return new Promise(() => {}); }, cena: { tipo: 'carro', veiculo: 'suv' }, reduzido: false });
    palco.grafico('proporcao', ITENS);
    assert.equal(c.contextos, 1); assert.equal(globalThis.__BRV2_WEBGL_ATIVOS, 1);
    palco.destruir(); palco.destruir();
    assert.equal(c.contextos, 0); assert.equal(globalThis.__BRV2_WEBGL_ATIVOS, 0);
    assert.equal(sinal.aborted, true); assert.equal(canvas.removido, true); assert.deepEqual(Object.keys(canvas.ouvintes), []);
    assert.equal(amb.fila.size, 0); assert.equal(amb.observadores.vivos, 0);
  }
  assert.deepEqual(c.descartes.slice(0, 4), ['geometria', 'material', 'renderer', 'contexto']);
  assert.equal(c.descartes.length, 40);
});

test('palco 3D: fps baixo avisa; movimento reduzido troca sem animar; perda de contexto avisa', (t) => {
  const amb = ambiente3d(t, 1), { THREE } = tresFalso(), picape = projetarCarro([lerBin('picape-1.bin')]);
  let lentos = 0, perdas = 0; const canvas = canvasFalso();
  const base = { THREE, picape, total: TOTAL, baixar: () => new Promise(() => {}) };
  const palco = criarPalco(canvas, { ...base, reduzido: false, aoLento: () => { lentos += 1; }, aoPerder: () => { perdas += 1; } });
  palco.grafico('colunas', ITENS); amb.correr(1000, 16); assert.equal(lentos, 0);
  palco.carro(); palco.grafico('colunas', ITENS); amb.correr(3000, 60); assert.equal(lentos, 1);
  canvas.ouvintes.webglcontextlost({ preventDefault() {} }); assert.equal(perdas, 1);
  palco.destruir();
  const quieto = criarPalco(canvasFalso(), { ...base, reduzido: true });
  quieto.grafico('colunas', ITENS); assert.equal(quieto.parado(), true); assert.equal(quieto.progresso(), 1); quieto.destruir();
});

test('vermelho Brabus só no carro: nenhum ponto do gráfico é vermelho, no palco leve nem no 3D', (t) => {
  const avermelhado = (c, k) => c[k] > c[k + 1] + 30 && c[k] > c[k + 2] + 30;
  const vermelhos = (c) => { let n = 0; for (let k = 0; k < c.length; k += 4) if (avermelhado(c, k)) n += 1; return n; };
  assert.deepEqual(VERMELHO.slice(0, 3), [0xff, 0x25, 0x3a]);
  assert.equal(vermelhos(CARRO.flat()), CARRO.length, 'o carro continua vermelho');

  for (const forma of ['colunas', 'comparacao', 'proporcao']) {
    for (const total of [3200, 64000]) {
      const medidas = medirGrafico(forma, ITENS, 1200, 700), nuvem = nuvemDoGrafico(medidas, total);
      assert.equal(vermelhos(nuvem.c), 0, forma + ' ' + total);
      assert.ok(nuvem.s.every((s) => s > 0), 'todos os pontos têm lugar no gráfico');
      const cores = medidas.barras.map((b) => TONS_CSS[b.tom].match(/\d+/g).map(Number));
      assert.ok(Math.min(...cores[0]) >= 240, 'herói em prata claro');
      cores.slice(1).forEach(([r, g, b]) => assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 8 && r < 200, 'demais em cinza neutro'));
    }
  }

  ambiente3d(t, 1);
  const { THREE, c } = tresFalso();
  const palco = criarPalco(canvasFalso(), { THREE, picape: projetarCarro([lerBin('picape-1.bin')]), total: TOTAL, baixar: () => new Promise(() => {}), reduzido: true });
  const destino = c.pontos.geometry.attributes.corB.array;
  assert.ok(vermelhos(destino) > TOTAL / 2, 'carro 3D vermelho');
  palco.grafico('colunas', ITENS);
  assert.equal(vermelhos(destino), 0, 'gráfico 3D sem vermelho');
  palco.destruir();
});

// ------------------------------------------------------------------ voz

test('cada falha do microfone tem uma mensagem própria', () => {
  const casos = { NotAllowedError: 'PERMISSAO', SecurityError: 'PERMISSAO', NotFoundError: 'SEM_MICROFONE', NotReadableError: 'EM_USO', NotSupportedError: 'SEM_SUPORTE', Qualquer: 'FALHA_MICROFONE' };
  for (const [name, codigo] of Object.entries(casos)) assert.equal(erroDoMicrofone({ name }), codigo, name);
  assert.equal(erroDoMicrofone(null), 'FALHA_MICROFONE');
  assert.deepEqual([400, 401, 403, 413, 502, 503].map((s) => erroDoServico(s, 'transcrever')), ['VAZIO', 'SESSAO', 'SEM_ACESSO', 'GRANDE', 'SERVICO', 'SERVICO']);
  const textos = Object.values(MENSAGENS);
  assert.equal(new Set(textos).size, textos.length, 'mensagens não se repetem');
});

function estudio(extra) {
  delete globalThis.__BRV2_AUDIO_SINGLETON; // o player é único na página: cada estúdio é uma página nova
  const e = { chamadas: [], fases: [], textos: [], erros: [], trilhas: 0, audios: [], hora: 0, prazos: new Map(), n: 0, som: 'audio-ficticio' };
  class Gravador {
    static isTypeSupported(m) { return m === 'audio/mp4'; }
    constructor(stream, op) { this.state = 'inactive'; this.mimeType = op ? op.mimeType : ''; e.gravador = this; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; if (e.som) this.ondataavailable({ data: new Blob([e.som]) }); this.onstop(); }
  }
  class Audio { constructor() { this.src = ''; this.pausas = 0; e.audios.push(this); } play() { this.tocou = this.src; return Promise.resolve(); } pause() { this.pausas += 1; } }
  const deps = Object.assign({
    nav: { mediaDevices: { getUserMedia: async () => { e.trilhas += 1; return { getTracks: () => [{ stop: () => { e.trilhas -= 1; } }] }; } } },
    seguro: true, Gravador, Audio, token: async () => 'token-ficticio', config: () => ({ supabaseUrl: 'https://exemplo.invalid', supabasePublishableKey: 'chave-publica-ficticia' }),
    agendar: (f, ms) => { e.prazos.set(++e.n, { f, ms }); return e.n; }, desagendar: (id) => e.prazos.delete(id), agora: () => e.hora,
    fetch: async (url, o) => {
      const corpo = JSON.parse(o.body); e.chamadas.push({ url, corpo, o });
      const r = corpo.acao === 'transcrever' ? { texto: 'resultado da Europa' } : { audio_base64: 'QUJD', mime: 'audio/mpeg' };
      return { ok: true, status: 200, json: async () => r };
    }
  }, extra);
  e.deps = deps;
  e.voz = criarVoz({ aoMicrofone: (f) => e.fases.push(f), aoTexto: (x) => e.textos.push(x), aoErro: (m, c) => e.erros.push(c) }, deps);
  return e;
}

test('microfone: um toque grava, o outro envia, e o texto chega sem passar pela narração', async () => {
  const e = estudio();
  await e.voz.alternarMicrofone();
  assert.equal(e.voz.microfone(), 'gravando'); assert.equal(e.trilhas, 1);
  assert.deepEqual([...e.prazos.values()].map((p) => p.ms), [MAX_GRAVACAO_MS]); assert.equal(MAX_GRAVACAO_MS, 30000);
  e.hora = 2000; await e.voz.alternarMicrofone(); await passar();
  assert.deepEqual(e.textos, ['resultado da Europa']); assert.deepEqual(e.fases, ['gravando', 'transcrevendo', null]); assert.deepEqual(e.erros, []);
  assert.equal(e.trilhas, 0, 'microfone solto'); assert.equal(e.prazos.size, 0);
  assert.equal(e.chamadas.length, 1);
  const { url, corpo, o } = e.chamadas[0];
  assert.equal(url, 'https://exemplo.invalid/functions/v1/brabus-v2-voz-2'); assert.equal(o.headers.Authorization, 'Bearer token-ficticio');
  assert.deepEqual(corpo, { acao: 'transcrever', audio_base64: btoa('audio-ficticio'), audio_mime: 'audio/mp4' });
});

test('microfone: aos 30 segundos a gravação é enviada sozinha', async () => {
  const e = estudio(); await e.voz.alternarMicrofone();
  e.hora = MAX_GRAVACAO_MS; [...e.prazos.values()][0].f(); await passar();
  assert.deepEqual(e.textos, ['resultado da Europa']);
});

test('microfone: cada falha chega com o código certo e solta tudo', async () => {
  const nega = (name) => ({ nav: { mediaDevices: { getUserMedia: () => Promise.reject(Object.assign(new Error('x'), { name })) } } });
  const http = (status, corpo) => ({ fetch: async () => ({ ok: status === 200, status, json: async () => corpo }) });
  const casos = [
    [{ seguro: false }, 'INSEGURO'], [{ Gravador: undefined }, 'SEM_SUPORTE'], [{ nav: {} }, 'SEM_SUPORTE'],
    [nega('NotAllowedError'), 'PERMISSAO'], [nega('NotFoundError'), 'SEM_MICROFONE'], [nega('NotReadableError'), 'EM_USO'],
    [{ token: async () => null }, 'SESSAO'], [http(403), 'SEM_ACESSO'], [http(503), 'SERVICO'], [http(200, { texto: ' ' }), 'NAO_ENTENDI'],
    [http(404), 'SERVICO'], [{ fetch: () => Promise.reject(new TypeError('Failed to fetch')) }, 'SERVICO'] // função não publicada: o CORS falha antes
  ];
  for (const [extra, codigo] of casos) {
    const e = estudio(extra);
    await e.voz.alternarMicrofone(); e.hora = 2000;
    if (e.voz.microfone()) await e.voz.alternarMicrofone();
    await passar();
    assert.deepEqual(e.erros, [codigo]); assert.equal(e.voz.microfone(), null); assert.equal(e.trilhas, 0); assert.deepEqual(e.textos, []);
  }
  const semRede = estudio({ fetch: () => Promise.reject(new TypeError('Failed to fetch')) }); semRede.deps.nav.onLine = false;
  await semRede.voz.falar('Oi.'); assert.deepEqual(semRede.erros, ['REDE']);
  for (const extra of [http(404), { fetch: () => Promise.reject(new TypeError('Failed to fetch')) }]) {
    const fala = estudio(extra); await fala.voz.falar('Oi.'); assert.deepEqual(fala.erros, ['FALA_INDISPONIVEL']);
  }
  const curto = estudio(); await curto.voz.alternarMicrofone(); curto.hora = 100; await curto.voz.alternarMicrofone(); await passar();
  assert.deepEqual(curto.erros, ['CURTO']); assert.equal(curto.chamadas.length, 0);
  const vazio = estudio(); vazio.som = ''; await vazio.voz.alternarMicrofone(); vazio.hora = 2000; await vazio.voz.alternarMicrofone(); await passar();
  assert.deepEqual(vazio.erros, ['VAZIO']); assert.equal(vazio.chamadas.length, 0);
});

test('microfone: cancelar durante a permissão, a gravação ou a transcrição não pergunta nada', async () => {
  const g = estudio(); await g.voz.alternarMicrofone(); g.voz.cancelarMicrofone(); await passar();
  assert.equal(g.trilhas, 0); assert.equal(g.chamadas.length, 0);
  let liberar; let soltas = 0;
  const p = estudio({ nav: { mediaDevices: { getUserMedia: () => new Promise((ok) => { liberar = () => ok({ getTracks: () => [{ stop: () => { soltas += 1; } }] }); }) } } });
  const abrindo = p.voz.alternarMicrofone(); p.voz.destruir(); liberar(); await abrindo;
  assert.equal(soltas, 1, 'permissão concedida depois de fechar solta o microfone');
  let responder; const t = estudio({ fetch: () => new Promise((ok) => { responder = () => ok({ ok: true, status: 200, json: async () => ({ texto: 'atrasado' }) }); }) });
  await t.voz.alternarMicrofone(); t.hora = 2000; t.voz.alternarMicrofone(); await passar();
  t.voz.cancelarMicrofone(); responder(); await passar();
  assert.deepEqual(t.textos, []); assert.deepEqual(t.erros, []);
});

test('Ouvir: abre calado, liga e desliga sem mexer na resposta', () => {
  let e = reduzir(estadoInicial(), { tipo: 'PRONTO' });
  assert.equal(e.ouvir, false);
  for (const f of ['controlador.mjs', 'voz.mjs']) assert.doesNotMatch(ler(V2 + f).replace(/\/\*[\s\S]*?\*\//g, ''), /desligad/i, f + ': nada de aviso de voz desligada');
  e = reduzir(reduzir(e, { tipo: 'PERGUNTAR', texto: 'a' }), { tipo: 'RESPOSTA', pedidoId: 1, tela: { sugestoes: [] } });
  const tela = e.tela;
  e = reduzir(e, { tipo: 'ALTERNAR_OUVIR' }); assert.equal(e.ouvir, true); assert.equal(e.tela, tela);
  e = reduzir(e, { tipo: 'MICROFONE', fase: ESTADOS.OUVINDO }); assert.equal(e.tela, tela); assert.match(e.status, /Gravando/);
  e = reduzir(e, { tipo: 'MODO', leve: true, motivo: 'lento' }); assert.equal(e.leve, true); assert.equal(e.tela, tela);
  assert.equal(reduzir(e, { tipo: 'ALTERNAR_OUVIR' }).ouvir, false);
  const falhou = reduzir(e, { tipo: 'FALA_FALHOU', mensagem: 'motivo' });
  assert.equal(falhou.ouvir, false, 'sem voz, o botão não fica como se estivesse ouvindo'); assert.equal(falhou.status, 'motivo'); assert.equal(falhou.tela, tela);
});

test('Ouvir: envia só o texto, e a fala nova interrompe a anterior', async () => {
  const e = estudio();
  await e.voz.falar('Primeira resposta.');
  assert.deepEqual(e.chamadas[0].corpo, { acao: 'falar', texto: 'Primeira resposta.' });
  const audio = e.audios[0]; assert.equal(audio.tocou, 'data:audio/mpeg;base64,QUJD');
  const pausas = audio.pausas; const segunda = e.voz.falar('Segunda.');
  assert.equal(audio.pausas, pausas + 1); assert.equal(audio.src, '', 'calou antes de buscar a próxima');
  assert.equal(e.chamadas[0].o.signal.aborted, true);
  await segunda; assert.equal(e.audios.length, 1, 'um só elemento de áudio');
  e.voz.calar(); assert.equal(audio.src, '');

  const respostas = []; const lento = estudio({ fetch: (u, o) => new Promise((ok) => respostas.push({ o, ok: () => ok({ ok: true, status: 200, json: async () => ({ audio_base64: 'QUJD' }) }) })) });
  const fala = lento.voz.falar('Demorada.'); await passar(); lento.voz.destruir();
  assert.equal(respostas[0].o.signal.aborted, true); respostas[0].ok(); await fala;
  assert.equal(lento.audios.length, 0, 'resposta atrasada não toca'); assert.deepEqual(lento.erros, []);
});

/* DOM mínimo: só o que o controlador toca. Os canvas não têm contexto, então o palco não desenha. */
function domFalso(t) {
  const criados = [];
  const no = (tag) => {
    const n = {
      tag, className: '', textContent: '', value: '', style: {}, ouvintes: {}, classList: { add() {}, remove() {} },
      setAttribute() {}, append() {}, appendChild() {}, prepend() {}, replaceChildren() {}, remove() {}, focus() {},
      querySelectorAll: () => [], getContext: () => null, getBoundingClientRect: () => ({ width: 800, height: 500 }),
      addEventListener(nome, f) { n.ouvintes[nome] = f; }, removeEventListener(nome) { delete n.ouvintes[nome]; }
    };
    criados.push(n);
    return n;
  };
  const antes = { document: globalThis.document, window: globalThis.window, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {}; // a cena pede quadros, mas aqui nenhum roda
  const documento = Object.assign(no('document'), { body: no('body'), activeElement: null, createElement: no, createElementNS: (ns, tag) => no(tag) });
  globalThis.document = documento;
  globalThis.window = no('window');
  t.after(() => { globalThis.document = antes.document; globalThis.window = antes.window; globalThis.requestAnimationFrame = antes.raf; globalThis.cancelAnimationFrame = antes.caf; });
  return {
    clicar: (classe) => criados.find((n) => n.className.split(' ').includes(classe)).ouvintes.click({}),
    teclar: (key) => documento.ouvintes.keydown({ key, preventDefault() {}, stopPropagation() {} })
  };
}

test('Ouvir: não narra a resposta que chega com o microfone gravando', async (t) => {
  const dom = domFalso(t), e = estudio();
  const v2 = abrir({ urlCarro: null, depsVoz: e.deps });
  const tela = (frase) => ({ forma: 'carro', titulo: 'Grupo', heroi: { rotulo: 'Receita', valor: 'R$ 10,00', cru: 10 }, variacao: null, kpis: [], tendencia3m: null, detalhes: [], alertas: [], itens: [], sugestoes: [], frase, aviso: '' });
  const perguntar = () => v2.despachar({ tipo: 'PERGUNTAR', texto: 'grupo' }).pedidoId;
  const responder = async (pedidoId, frase) => { v2.despachar({ tipo: 'RESPOSTA', pedidoId, tela: tela(frase) }); await passar(); };
  const narradas = () => e.chamadas.filter((c) => c.corpo.acao === 'falar').map((c) => c.corpo.texto);

  dom.clicar('bv2Ouvir');
  await responder(perguntar(), 'Primeira.');
  assert.deepEqual(narradas(), ['Receita: R$ 10,00. Primeira.'], 'sem microfone, narra');

  const pendente = perguntar();
  dom.clicar('bv2Mic'); await passar();
  assert.equal(v2.estado().microfone, ESTADOS.OUVINDO);
  await responder(pendente, 'Segunda.');
  assert.equal(v2.estado().tela.frase, 'Segunda.', 'a resposta aparece na tela');
  assert.equal(narradas().length, 1, 'gravando, não narra');
  assert.equal(v2.estado().microfone, ESTADOS.OUVINDO, 'a gravação continua'); assert.equal(e.trilhas, 1);
  dom.clicar('bv2Ouvir'); dom.clicar('bv2Ouvir'); await passar();
  assert.equal(narradas().length, 1, 'religar o Ouvir durante a gravação também não narra');

  dom.teclar('Escape'); // desiste da gravação
  assert.equal(v2.estado().microfone, null); assert.equal(e.trilhas, 0);
  await responder(perguntar(), 'Terceira.');
  assert.deepEqual(narradas().slice(1), ['Receita: R$ 10,00. Terceira.'], 'microfone solto, volta a narrar');
  v2.fechar(false);
});

test('leitura que nunca volta vira erro em 60 s, e a próxima pergunta lê de novo', async (t) => {
  domFalso(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let leituras = 0;
  const preso = () => { leituras += 1; return new Promise(() => {}); };
  const v2 = abrir({ urlCarro: null, depsVoz: estudio().deps, deps: { provider: { loadMetrics: preso, loadModels: preso }, viewModel: {}, adapter: {} } });
  const pergunta = v2.perguntar('como está o grupo'); await passar();
  assert.equal(v2.estado().nome, ESTADOS.BUSCANDO);
  t.mock.timers.tick(59999); await passar(); assert.equal(v2.estado().nome, ESTADOS.BUSCANDO);
  t.mock.timers.tick(1); await pergunta;
  assert.equal(v2.estado().nome, ESTADOS.ERRO); assert.match(v2.estado().mensagem, /demorou demais/);
  const antes = leituras; v2.perguntar('como está o grupo'); await passar();
  assert.ok(leituras > antes, 'não reaproveita a leitura presa');
  v2.fechar(false);
});

test('texto narrado: herói, variação, frase, alertas e aviso, dentro do limite', () => {
  const rica = { heroi: { rotulo: 'Receita total', valor: 'R$ 10,00', cru: 10 }, variacao: { fala: 'Subiu 5,0%, ou R$ 0,50 contra novembro.' }, frase: '', alertas: [{ tipo: 'destaque', texto: 'Rush lidera.' }], aviso: '' };
  assert.equal(textoParaFalar({ tela: rica }), 'Receita total: R$ 10,00. Subiu 5,0%, ou R$ 0,50 contra novembro. Rush lidera.');
  const tela = { heroi: { rotulo: 'Receita total · Europa', valor: 'R$ 10,00', cru: 10 }, frase: 'Europa está em primeiro.', aviso: '' };
  assert.equal(textoParaFalar({ tela }), 'Receita total, Europa: R$ 10,00. Europa está em primeiro.');
  assert.equal(textoParaFalar({ tela: null, mensagem: 'Qual loja?' }), 'Qual loja?');
  assert.equal(textoParaFalar({ tela: null, mensagem: '' }), '');
  assert.ok(textoParaFalar({ tela: null, mensagem: 'Frase longa. '.repeat(200) }).length <= MAX_TEXTO_FALA);
});

// ------------------------------------------------------------------ Edge Function

// A função publicada continua igual e a nova, que a v2 usa, cumpre o mesmo contrato.
for (const nome of ['brabus-v2-voz', 'brabus-v2-voz-2']) {
const EDGE = 'supabase/functions/' + nome + '/index.ts';

test(nome + ': voz e modelos fixos, chave só no segredo', () => {
  const ts = ler(EDGE);
  assert.ok(ts.includes('"zNEsdgTUa3ndwKry8Xcq"')); assert.ok(ts.includes('"eleven_v4"')); assert.ok(ts.includes('"scribe_v1"'));
  assert.ok(ts.includes('Deno.env.get("ELEVENLABS_API_KEY")')); assert.ok(!/SERVICE_ROLE|sk_[a-z0-9]{8}/i.test(ts));
});

const semTipos = typeof modulo.stripTypeScriptTypes === 'function';
const ORIGEM_HOMOLOG = 'https://luisgamadio-spec.github.io';

test(nome + ': só responde a origens de homologação e desenvolvimento local', { skip: semTipos ? false : 'este Node não remove tipos do TypeScript' }, async () => {
  const ts = ler(EDGE);
  assert.ok(!/Allow-Origin"?[,:]\s*"\*"/.test(ts), 'sem curinga');
  assert.ok(ler('assets/js/intelligence-runtime-config.homolog.js').includes("authorizedHomologationHostnames: ['" + new URL(ORIGEM_HOMOLOG).hostname + "']"));
  assert.ok(ler('assets/js/intelligence-runtime-config.production.js').includes("authorizedHostnames: ['brabus.blistiq.com.br']"));

  let atender, externas = 0;
  const Deno = { env: { get: (k) => (k === 'SUPABASE_URL' ? 'https://exemplo.invalid' : 'ficticia') }, serve: (f) => { atender = f; } };
  const buscar = async (url) => {
    externas += 1;
    return url.includes('/rpc/operational_metrics') ? Response.json({ scope: { is_master: true } }) : new Response(new Uint8Array([65, 66, 67]));
  };
  new Function('Deno', 'fetch', modulo.stripTypeScriptTypes(ts))(Deno, buscar);
  const pedir = (method, origem) => atender(new Request('https://exemplo.invalid/f', {
    method, headers: Object.assign({ Authorization: 'Bearer x' }, origem == null ? {} : { Origin: origem }),
    body: method === 'POST' ? JSON.stringify({ acao: 'falar', texto: 'a' }) : undefined
  }));

  const recusadas = [
    'https://brabus.blistiq.com.br', 'https://desconhecido.invalid', null, 'null', 'http://luisgamadio-spec.github.io',
    'https://outro.github.io', 'https://luisgamadio-spec.github.io.invasor.invalid', 'http://localhost.invasor.invalid', 'http://localhost:8000@invasor.invalid'
  ];
  for (const origem of recusadas) for (const metodo of ['OPTIONS', 'POST']) {
    const r = await pedir(metodo, origem);
    assert.equal(r.status, 403, metodo + ' ' + origem);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
    assert.equal(r.headers.get('Vary'), 'Origin');
  }
  assert.equal(externas, 0, 'origem recusada não chega ao banco nem à voz');

  for (const origem of [ORIGEM_HOMOLOG, 'http://localhost', 'http://localhost:8000', 'http://127.0.0.1:8000']) for (const metodo of ['OPTIONS', 'POST']) {
    const r = await pedir(metodo, origem);
    assert.equal(r.status, 200, metodo + ' ' + origem);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), origem);
    assert.equal(r.headers.get('Vary'), 'Origin');
    assert.match(r.headers.get('Access-Control-Allow-Headers'), /authorization/);
  }
});

test(nome + ': método, sessão, MASTER, validação e respostas', { skip: semTipos ? false : 'este Node não remove tipos do TypeScript' }, async () => {
  const js = modulo.stripTypeScriptTypes(ler(EDGE));
  let master = true, fornecedor = 200, chave = 'chave-ficticia', atender; const externas = [];
  const env = { SUPABASE_URL: 'https://exemplo.invalid', SUPABASE_ANON_KEY: 'anon-ficticia' };
  const Deno = { env: { get: (k) => (k === 'ELEVENLABS_API_KEY' ? chave : env[k]) }, serve: (f) => { atender = f; } };
  const buscar = async (url, o) => {
    if (url.includes('/rpc/operational_metrics')) return Response.json({ scope: { is_master: master } });
    externas.push({ url, o });
    if (fornecedor !== 200) return new Response('', { status: fornecedor });
    return url.includes('speech-to-text') ? Response.json({ text: ' resultado da Europa ' }) : new Response(new Uint8Array([65, 66, 67]));
  };
  new Function('Deno', 'fetch', js)(Deno, buscar);
  const pedir = async (corpo, op) => {
    const r = await atender(new Request('https://exemplo.invalid/f', Object.assign({ method: 'POST', headers: { Origin: ORIGEM_HOMOLOG, Authorization: 'Bearer x' }, body: JSON.stringify(corpo) }, op)));
    return { status: r.status, corpo: r.status === 200 && r.headers.get('Content-Type') !== 'application/json' ? null : await r.json() };
  };
  assert.equal((await atender(new Request('https://exemplo.invalid/f', { method: 'OPTIONS', headers: { Origin: ORIGEM_HOMOLOG } }))).status, 200);
  assert.equal((await pedir(null, { method: 'GET', body: undefined })).status, 405);
  assert.equal((await pedir({}, { headers: { Origin: ORIGEM_HOMOLOG } })).status, 401);
  assert.equal((await pedir({ acao: 'outra' })).status, 400);
  assert.equal((await pedir({ acao: 'transcrever', audio_base64: '' })).status, 400);
  assert.equal((await pedir({ acao: 'transcrever', audio_base64: 'QUJD', audio_mime: 'text/html' })).status, 400);
  assert.equal((await pedir({ acao: 'transcrever', audio_base64: 'A'.repeat(8388612) })).status, 413);
  assert.equal((await pedir({ acao: 'falar', texto: 'a'.repeat(901) })).status, 400);
  assert.equal(externas.length, 0, 'pedido inválido não gasta a voz');

  assert.deepEqual(await pedir({ acao: 'transcrever', audio_base64: 'QUJD', audio_mime: 'audio/webm;codecs=opus' }), { status: 200, corpo: { texto: 'resultado da Europa' } });
  const form = externas[0].o.body; assert.equal(form.get('model_id'), 'scribe_v1'); assert.equal(form.get('language_code'), 'por'); assert.equal(form.get('file').size, 3);
  assert.deepEqual(await pedir({ acao: 'falar', frases: ['Um.', 'Dois.'] }), { status: 200, corpo: { audio_base64: 'QUJD', mime: 'audio/mpeg' } });
  assert.match(externas[1].url, /text-to-speech\/zNEsdgTUa3ndwKry8Xcq\?output_format=mp3_44100_128$/);
  assert.deepEqual(JSON.parse(externas[1].o.body), { text: 'Um. Dois.', model_id: 'eleven_v4' });

  fornecedor = 500; assert.equal((await pedir({ acao: 'falar', texto: 'a' })).status, 502);
  fornecedor = 401; assert.equal((await pedir({ acao: 'falar', texto: 'a' })).status, 503);
  chave = ''; assert.equal((await pedir({ acao: 'falar', texto: 'a' })).status, 503);
  const antes = externas.length; master = false;
  assert.equal((await pedir({ acao: 'falar', texto: 'a' })).status, 403); assert.equal(externas.length, antes);
});
}
