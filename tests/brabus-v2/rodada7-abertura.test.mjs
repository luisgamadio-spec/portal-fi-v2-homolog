/* Rodada 7 da v2: a abertura mostra uma forma abstrata viva, sem resposta e sem voz.
   Dados 100% fictícios, sem rede. Rodar: node --test tests/brabus-v2/rodada7-abertura.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { abrir } from '../../assets/js/brabus-v2/controlador.mjs';
import { criarGestorDePalco } from '../../assets/js/brabus-v2/modo.mjs';
import { criarPalco, projetarCarro } from '../../assets/js/brabus-v2/palco3d.mjs';
import {
  CARRO, PONTOS_CELULAR, TEXTO_ABERTURA, TOTAL_PONTOS, VERMELHO,
  corDaForma, criarPalco as criarPalcoLeve, nuvemDaForma, nuvemDoGrafico, medirGrafico, pontosDaForma, poseDaForma
} from '../../assets/js/brabus-v2/palco2d.mjs';

const avermelhado = (c, k) => c[k] > c[k + 1] + 30 && c[k] > c[k + 2] + 30;
const fracaoVermelha = (c) => {
  let n = 0;
  for (let k = 0; k < c.length; k += 4) if (avermelhado(c, k)) n += 1;
  return n / (c.length / 4);
};

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

test('a forma da abertura tem pontos finitos, vermelho só numa minoria, e a pose muda com o tempo', () => {
  const pts = pontosDaForma(800);
  assert.equal(pts.length, 800);
  assert.ok(pts.every((p) => p.every(Number.isFinite) && p[3] >= 0 && p[3] <= 7));
  const vermelhos = pts.filter((p) => p[3] >= 4).length / pts.length;
  assert.ok(vermelhos >= 0.1 && vermelhos <= 0.2, 'fração vermelha ' + vermelhos.toFixed(3));
  assert.ok(corDaForma(0)[0] > 200 && Math.max(...corDaForma(0).slice(0, 3)) - Math.min(...corDaForma(0).slice(0, 3)) <= 8, 'ponto claro em cinza do portal');
  assert.ok(corDaForma(4)[0] > corDaForma(4)[1] + 30, 'acento em vermelho Brabus');
  const a = poseDaForma(0, false), b = poseDaForma(1.2, false), quieta = poseDaForma(4, true);
  assert.notEqual(a.giro, b.giro);
  assert.notEqual(a.respiro, b.respiro);
  assert.equal(quieta.respiro, 1);
  const n1 = nuvemDaForma(pts, 1200, 700, a.giro, a.respiro, 800);
  const n2 = nuvemDaForma(pts, 1200, 700, b.giro, b.respiro, 800);
  let mexeu = 0;
  for (let i = 0; i < 800; i++) if (Math.hypot(n1.x[i] - n2.x[i], n1.y[i] - n2.y[i]) > 1) mexeu += 1;
  assert.ok(mexeu > 700, 'quase todos os pontos mudam de lugar');
  const naForma = fracaoVermelha(n1.c);
  assert.ok(naForma >= 0.1 && naForma <= 0.2, 'nuvem 2D com fração vermelha ' + naForma.toFixed(3));
  const grafico = nuvemDoGrafico(medirGrafico('colunas', [{ valor: 4, heroi: true }, { valor: 2 }], 1200, 700), 800);
  assert.equal(fracaoVermelha(grafico.c), 0, 'o gráfico volta ao cinza do portal');
  const deVolta = fracaoVermelha(nuvemDaForma(pts, 1200, 700, a.giro, a.respiro, 800).c);
  assert.ok(deVolta >= 0.1 && deVolta <= 0.2, 'a volta à abertura restaura a minoria vermelha');
  assert.deepEqual(VERMELHO.slice(0, 3), [0xff, 0x25, 0x3a]);
  assert.ok(CARRO.every((c) => c[0] > c[1] + 30 && c[0] > c[2] + 30));
  assert.equal(TEXTO_ABERTURA, 'Faça sua pergunta ou peça um relatório');
  assert.equal(PONTOS_CELULAR < TOTAL_PONTOS, true);
  const css = ler('assets/css/brabus-v2.css');
  assert.match(css, /#bv2Raiz \.bv2Convite\{[^}]*white-space:nowrap/);
  assert.match(css, /#bv2Raiz \.bv2Convite\{[^}]*font-size:clamp\(24px,1\.45vw,28px\)/);
  assert.doesNotMatch(css, /#bv2Raiz \.bv2Convite\{[^}]*28ch/);
});

test('cache da v2 continua em 20261231v15', () => {
  assert.match(ler('assets/js/brabus-v2/entrada.js'), /VERSAO = '20261231v15'/);
  assert.match(ler('assets/js/brabus-v2/controlador.mjs'), /VERSAO_3D = '20261231v15'/);
});

function telaDeMentira() {
  const quadros = [];
  return { quadros, ctx: { setTransform() {}, clearRect() { quadros.push([]); }, fillRect(x, y, w, h) { quadros.at(-1).push([x + w / 2, y + h / 2]); } } };
}

function ambiente(t, ctx2d) {
  const fila = new Map(); let id = 0;
  const antes = {
    raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, ro: globalThis.ResizeObserver,
    document: globalThis.document, window: globalThis.window, dpr: globalThis.devicePixelRatio
  };
  globalThis.requestAnimationFrame = (f) => { fila.set(++id, f); return id; };
  globalThis.cancelAnimationFrame = (n) => fila.delete(n);
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.devicePixelRatio = 2;
  const ouvintes = {};
  globalThis.document = {
    hidden: false,
    addEventListener(n, f) { ouvintes[n] = f; },
    removeEventListener(n) { delete ouvintes[n]; },
    createElement: () => ({
      getContext: (tipo) => (tipo === '2d' ? ctx2d : null),
      getBoundingClientRect: () => ({ width: 1200, height: 700 }),
      addEventListener() {}, removeEventListener() {}
    })
  };
  globalThis.window = globalThis;
  t.after(() => {
    globalThis.requestAnimationFrame = antes.raf; globalThis.cancelAnimationFrame = antes.caf;
    globalThis.ResizeObserver = antes.ro; globalThis.document = antes.document; globalThis.window = antes.window;
    globalThis.devicePixelRatio = antes.dpr;
  });
  return {
    fila, ouvintes,
    correr(ms) {
      let n = 0;
      for (let x = 0; x <= ms; x += 16) {
        const fs_ = [...fila.values()]; fila.clear();
        fs_.forEach((f) => { n += 1; f(1000 + x); });
      }
      return n;
    }
  };
}

test('palco leve: a forma da abertura se mexe e o gráfico em silêncio segue sutil', (t) => {
  const { quadros, ctx } = telaDeMentira(), amb = ambiente(t, ctx);
  const canvas = { getContext: () => ctx, getBoundingClientRect: () => ({ width: 1200, height: 700 }) };
  const palco = criarPalcoLeve(canvas, { urlCarro: null, urlLogo: null, cena: { tipo: 'forma' }, reduzido: false });
  assert.equal(palco.animando(), true);
  amb.correr(400);
  const a = quadros.at(-1);
  amb.correr(700);
  const b = quadros.at(-1);
  assert.equal(a.length, TOTAL_PONTOS);
  const media = a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1]), 0) / a.length;
  assert.ok(media > 2, 'deslocamento médio de ' + media.toFixed(2) + ' px');
  palco.grafico('colunas', [{ valor: 4, heroi: true }, { valor: 2 }]);
  amb.correr(1200);
  assert.equal(palco.animando(), true);
  const g1 = quadros.at(-1);
  amb.correr(700);
  const g2 = quadros.at(-1);
  const sutil = g1.reduce((s, p, i) => s + Math.hypot(p[0] - g2[i][0], p[1] - g2[i][1]), 0) / g1.length;
  assert.ok(sutil > 0.8 && sutil < 8, 'gráfico sutil: ' + sutil.toFixed(2) + ' px');
  palco.destruir();
  assert.equal(amb.fila.size, 0);
});

test('palco leve: movimento reduzido deixa a forma parada; aba oculta pausa', (t) => {
  const { ctx } = telaDeMentira(), amb = ambiente(t, ctx);
  const canvas = { getContext: () => ctx, getBoundingClientRect: () => ({ width: 1200, height: 700 }) };
  const quieto = criarPalcoLeve(canvas, { urlCarro: null, urlLogo: null, cena: { tipo: 'forma' }, reduzido: true });
  assert.equal(quieto.animando(), false);
  quieto.destruir();

  const palco = criarPalcoLeve(canvas, { urlCarro: null, urlLogo: null, cena: { tipo: 'forma' }, reduzido: false });
  assert.equal(palco.animando(), true);
  globalThis.document.hidden = true;
  amb.ouvintes.visibilitychange();
  assert.equal(palco.animando(), false);
  globalThis.document.hidden = false;
  amb.ouvintes.visibilitychange();
  assert.equal(palco.animando(), true);
  palco.destruir();
});

function tresFalso() {
  const c = { desenhos: 0 };
  class Vector2 { set(x, y) { this.x = x; this.y = y; } }
  return {
    c, THREE: {
      Vector2, DynamicDrawUsage: 1,
      BufferAttribute: class { constructor(array) { this.array = array; } setUsage() {} },
      BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } dispose() {} },
      ShaderMaterial: class { constructor(o) { Object.assign(this, o); c.u = o.uniforms; } dispose() {} },
      Scene: class { add(p) { c.pontos = p; } remove() {} }, Camera: class {}, Points: class { constructor(g) { this.geometry = g; } },
      WebGLRenderer: class { setClearColor() {} setPixelRatio(v) { c.dpr = v; } setSize() {} render() { c.desenhos += 1; } dispose() {} forceContextLoss() {} }
    }
  };
}

test('palco 3D: a forma da abertura gira só nos uniforms e o gráfico em silêncio segue sutil', (t) => {
  const amb = ambiente(t), { THREE, c } = tresFalso();
  const b = fs.readFileSync(path.join(RAIZ, 'assets/js/br-pontos/carros/picape-1.bin'));
  const picape = projetarCarro([b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)]);
  const canvas = { getBoundingClientRect: () => ({ width: 1200, height: 700 }), addEventListener() {}, removeEventListener() {}, remove() {} };
  const palco = criarPalco(canvas, { THREE, picape, total: 1200, baixar: () => new Promise(() => {}), cena: { tipo: 'forma' }, reduzido: false });
  assert.equal(c.dpr, 1.5);
  assert.equal(palco.animando(), true);
  const dados = Object.values(c.pontos.geometry.attributes);
  dados.forEach((a) => { a.needsUpdate = false; });
  amb.correr(800);
  assert.equal(c.u.uForma.value, 1);
  assert.ok(c.u.uGiroForma.value > 0.1);
  assert.ok(dados.every((a) => a.needsUpdate === false), 'a geometria da forma não é reenviada');
  const cores = c.pontos.geometry.attributes.corB.array;
  const naForma = fracaoVermelha(cores);
  assert.ok(naForma >= 0.1 && naForma <= 0.2, 'forma 3D com fração vermelha ' + naForma.toFixed(3));
  palco.grafico('colunas', [{ valor: 3, heroi: true }, { valor: 1 }]);
  amb.correr(1200);
  palco.definirFalando(false);
  amb.correr(400);
  assert.equal(palco.animando(), true);
  assert.ok(c.u.uOnda.value > 2 && c.u.uOnda.value < 5, 'onda sutil do gráfico: ' + c.u.uOnda.value);
  assert.equal(c.u.uForma.value, 0);
  assert.equal(fracaoVermelha(cores), 0, 'gráfico 3D sem vermelho');
  palco.forma();
  amb.correr(800);
  const deVolta = fracaoVermelha(cores);
  assert.ok(deVolta >= 0.1 && deVolta <= 0.2, 'volta 3D com fração vermelha ' + deVolta.toFixed(3));
  palco.destruir();
});

test('palco 3D: movimento reduzido deixa a forma parada', (t) => {
  ambiente(t);
  const { THREE } = tresFalso();
  const b = fs.readFileSync(path.join(RAIZ, 'assets/js/br-pontos/carros/picape-1.bin'));
  const picape = projetarCarro([b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)]);
  const canvas = { getBoundingClientRect: () => ({ width: 800, height: 500 }), addEventListener() {}, removeEventListener() {}, remove() {} };
  const palco = criarPalco(canvas, { THREE, picape, total: 800, baixar: () => new Promise(() => {}), cena: { tipo: 'forma' }, reduzido: true });
  assert.equal(palco.animando(), false);
  palco.destruir();
});

test('gestor nasce na forma da abertura', async () => {
  const cenas = [];
  const palcoFalso = (modo) => (canvas, op) => {
    cenas.push(op.cena.tipo);
    return { modo, forma() { cenas.push('forma'); }, carro() { cenas.push('carro'); }, grafico() { cenas.push('grafico'); }, destruir() {} };
  };
  const gestor = criarGestorDePalco({
    novoCanvas: () => ({}), criarLeve: palcoFalso('leve'), carregar3d: async () => palcoFalso('3d'),
    reduzido: () => true, sondar: () => ({ ok: false, software: false }), armazem: { getItem: () => null, setItem() {} }
  });
  await gestor.iniciar();
  assert.equal(cenas[0], 'forma');
  gestor.grafico('colunas', [{ valor: 1 }]);
  gestor.forma();
  assert.deepEqual(cenas.slice(-2), ['grafico', 'forma']);
  gestor.destruir();
});

test('abertura: texto de convite, sem resposta; some ao perguntar', async (t) => {
  const criados = [];
  const no = (tag) => {
    const n = {
      tag, className: '', textContent: '', value: '', hidden: false, style: {}, ouvintes: {}, atributos: {},
      classList: { add() {}, remove() {} }, filhos: [],
      setAttribute(k, v) { n.atributos[k] = v; }, append(...f) { n.filhos.push(...f); }, appendChild(f) { n.filhos.push(f); },
      prepend(f) { n.filhos.unshift(f); }, replaceChildren(...f) { n.filhos = f; }, remove() {}, focus() {}, contains: () => true,
      querySelectorAll: () => [], getContext: () => null, getBoundingClientRect: () => ({ width: 1200, height: 700 }),
      addEventListener(nome, f) { n.ouvintes[nome] = f; }, removeEventListener(nome) { delete n.ouvintes[nome]; }
    };
    criados.push(n);
    return n;
  };
  const antes = { document: globalThis.document, window: globalThis.window, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
  const documento = Object.assign(no('document'), { body: no('body'), activeElement: null, createElement: no, createElementNS: (ns, tag) => no(tag), hidden: false });
  globalThis.document = documento;
  globalThis.window = no('window');
  t.after(() => { globalThis.document = antes.document; globalThis.window = antes.window; globalThis.requestAnimationFrame = antes.raf; globalThis.cancelAnimationFrame = antes.caf; });

  const v2 = abrir({ urlCarro: null, depsVoz: { nav: {}, seguro: true, Audio: class {}, token: async () => 'x', config: () => ({}), agendar: () => 0, desagendar() {}, agora: () => 0, fetch: async () => ({ ok: true, json: async () => ({}) }) } });
  const convite = criados.find((n) => n.className === 'bv2Convite');
  assert.equal(convite.textContent, TEXTO_ABERTURA);
  assert.equal(convite.hidden, false);
  assert.equal(v2.estado().nome, 'PRONTO');
  assert.equal(v2.estado().tela, null);
  assert.equal(v2.estado().ouvir, false);
  await v2.perguntar('qual o salário do vendedor');
  assert.equal(convite.hidden, true);
  v2.fechar(false);
});
