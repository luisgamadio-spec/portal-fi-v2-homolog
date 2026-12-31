/* Rodada 8 da v2: forma viva sem gráfico, logo Brabus em ciclo e gráfico sutil.
   Dados 100% fictícios, sem rede. Rodar: node --test tests/brabus-v2/rodada8.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CICLO_LOGO, CODIGO_DIAMANTE, DESLOC_LOGO_2D, GIRO_LOGO, ONDA_GRAFICO_REPOUSO, VERMELHO_DIAMANTE,
  amostrarLogo, corDaForma, criarPalco as criarPalcoLeve, faseDoLogo, misturarNuvens, nuvemDoLogo, pontosDaForma, nuvemDaForma
} from '../../assets/js/brabus-v2/palco2d.mjs';
import { criarPalco } from '../../assets/js/brabus-v2/palco3d.mjs';
import { criarMedidorFps } from '../../assets/js/brabus-v2/modo.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

function pngFalso() {
  const w = 40, h = 12, dados = new Uint8ClampedArray(w * h * 4);
  for (let y = 2; y < 10; y++) {
    for (let x = 2; x < 12; x++) {
      const i = (y * w + x) * 4;
      dados[i] = 220; dados[i + 1] = 30; dados[i + 2] = 40; dados[i + 3] = 255;
    }
    for (let x = 16; x < 38; x++) {
      const i = (y * w + x) * 4;
      dados[i] = 240; dados[i + 1] = 241; dados[i + 2] = 242; dados[i + 3] = 255;
    }
  }
  return { dados, w, h };
}

test('cache da v2 sobe para 20261231v15 em toda a cadeia', () => {
  const cadeia = [
    'assets/js/brabus-v2/entrada.js', 'assets/js/brabus-v2/controlador.mjs', 'assets/js/brabus-v2/palco3d.mjs',
    'assets/js/brabus-v2/consultar.mjs', 'assets/js/brabus-v2/interpretar.mjs', 'assets/js/brabus-v2/montar.mjs',
    'index.html'
  ];
  cadeia.forEach((f) => {
    assert.match(ler(f), /20261231v15/, f);
    assert.doesNotMatch(ler(f), /20261231v14/, f);
  });
});

test('o controlador usa a forma em todo estado sem gráfico', () => {
  const src = ler('assets/js/brabus-v2/controlador.mjs');
  assert.match(src, /temGrafico/);
  assert.match(src, /else gestor\.forma\(\)/);
  assert.doesNotMatch(src, /gestor\.carro\(/);
});

test('a amostra do logo guarda o contorno, o vermelho do símbolo e o texto claro', () => {
  const { dados, w, h } = pngFalso();
  const pts = amostrarLogo(dados, w, h, 400);
  assert.equal(pts.length, 400);
  assert.ok(pts.every((p) => p.every(Number.isFinite)));
  const vermelhos = pts.filter((p) => p[2] >= 4).length / pts.length;
  assert.ok(vermelhos > 0.15 && vermelhos < 0.75, 'fração vermelha ' + vermelhos.toFixed(3));
  assert.ok(pts.filter((p) => p[2] >= 4).every((p) => p[2] === CODIGO_DIAMANTE));
  assert.deepEqual(corDaForma(CODIGO_DIAMANTE).slice(0, 3), VERMELHO_DIAMANTE.slice(0, 3));
  const nuvem = nuvemDoLogo(pts, 390, 844, 0, 1, 400);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < 400; i++) {
    x0 = Math.min(x0, nuvem.x[i]); x1 = Math.max(x1, nuvem.x[i]);
    y0 = Math.min(y0, nuvem.y[i]); y1 = Math.max(y1, nuvem.y[i]);
  }
  assert.ok(x1 - x0 > 280, 'logo largo no celular: ' + (x1 - x0).toFixed(1));
  assert.ok(y1 - y0 > 40, 'logo alto o bastante: ' + (y1 - y0).toFixed(1));
  const mesa = nuvemDoLogo(pts, 3440, 1440, 0, 1, 400);
  let mx0 = Infinity, mx1 = -Infinity;
  for (let i = 0; i < 400; i++) { mx0 = Math.min(mx0, mesa.x[i]); mx1 = Math.max(mx1, mesa.x[i]); }
  assert.ok(mx1 - mx0 > 900, 'logo largo no desktop: ' + (mx1 - mx0).toFixed(1));
});

test('o ciclo junta no logo, oscila sem volta completa e dissolve', () => {
  const nuvem = faseDoLogo(0.4, false), junta = faseDoLogo(2.1, false), segura = faseDoLogo(4.5, false), volta = faseDoLogo(9.2, false);
  assert.equal(nuvem.logo, 0);
  assert.ok(junta.logo > 0.2 && junta.logo < 0.9);
  assert.equal(segura.logo, 1);
  assert.equal(volta.logo, 0);
  assert.ok(Math.abs(segura.giro) <= GIRO_LOGO + 1e-9);
  assert.ok(GIRO_LOGO < 0.4, 'oscilação curta, texto legível');
  const quieto = faseDoLogo(3, true);
  assert.equal(quieto.logo, 1); assert.equal(quieto.giro, 0); assert.equal(quieto.respiro, 1);
  assert.ok(Math.abs(faseDoLogo(4.2, false).desloc) <= DESLOC_LOGO_2D + 1e-9);
  assert.notEqual(faseDoLogo(4.2, false).desloc, faseDoLogo(5.1, false).desloc);
  const a = faseDoLogo(4.2, false), b = faseDoLogo(5.1, false);
  assert.notEqual(a.giro, b.giro);
  assert.ok(CICLO_LOGO >= 9);
});

test('misturar a nuvem com o logo desloca os pontos e preserva o tamanho', () => {
  const forma = pontosDaForma(200);
  const a = nuvemDaForma(forma, 800, 500, 0.4, 1, 200);
  const { dados, w, h } = pngFalso();
  const b = nuvemDoLogo(amostrarLogo(dados, w, h, 200), 800, 500, 0, 1, 200);
  const m = misturarNuvens(a, b, 0.5);
  let mexeu = 0;
  for (let i = 0; i < 200; i++) if (Math.hypot(m.x[i] - a.x[i], m.y[i] - a.y[i]) > 2) mexeu += 1;
  assert.ok(mexeu > 150, 'quase todos os pontos viajam até o logo');
});

test('sem o PNG, a forma abstrata continua sendo o alvo', () => {
  assert.equal(amostrarLogo(new Uint8ClampedArray(16), 2, 2, 20), null);
  const palco = ler('assets/js/brabus-v2/palco2d.mjs') + ler('assets/js/brabus-v2/palco3d.mjs');
  assert.match(palco, /carregarPontosDoLogo/);
  assert.match(palco, /brabus-logo\.png/);
  assert.doesNotMatch(ler('assets/js/brabus-v2/controlador.mjs'), /brabus-logo\.png/);
});

test('a amostra tira o texto miúdo, reforça os diamantes e pinta #ee4b57', () => {
  const w = 80, h = 40, dados = new Uint8ClampedArray(w * h * 4);
  const pintar = (x0, y0, x1, y1, rgb) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      dados[i] = rgb[0]; dados[i + 1] = rgb[1]; dados[i + 2] = rgb[2]; dados[i + 3] = 255;
    }
  };
  pintar(8, 2, 22, 16, [220, 30, 40]);
  pintar(6, 20, 24, 24, [240, 241, 242]);
  pintar(30, 4, 74, 34, [240, 241, 242]);
  const pts = amostrarLogo(dados, w, h, 500);
  assert.ok(pts && pts.length === 500);
  const diamantes = pts.filter((p) => p[2] === CODIGO_DIAMANTE);
  assert.ok(diamantes.length / pts.length > 0.2, 'diamantes bem amostrados');
  const esquerdaBaixa = pts.filter((p) => p[0] < -0.22 && p[1] < -0.12);
  assert.ok(esquerdaBaixa.length < pts.length * 0.03, 'texto miúdo fora da amostra: ' + esquerdaBaixa.length);
  const nuvem = nuvemDoLogo(pts, 390, 844, 0, 1, 500);
  let vermelhos = 0;
  for (let i = 0; i < 500; i++) if (nuvem.c[i * 4] === 238 && nuvem.c[i * 4 + 1] === 75 && nuvem.c[i * 4 + 2] === 87) vermelhos += 1;
  assert.ok(vermelhos > 80, 'diamantes em #ee4b57');
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < 500; i++) { y0 = Math.min(y0, nuvem.y[i]); y1 = Math.max(y1, nuvem.y[i]); }
  const inclinada = nuvemDoLogo(pts, 390, 844, 0.16, 1, 500);
  let iy0 = Infinity, iy1 = -Infinity;
  for (let i = 0; i < 500; i++) { iy0 = Math.min(iy0, inclinada.y[i]); iy1 = Math.max(iy1, inclinada.y[i]); }
  assert.ok(y1 - y0 < iy1 - iy0, 'sem giro o logo fica mais baixo e horizontal');
  assert.ok(ONDA_GRAFICO_REPOUSO >= 2.5 && ONDA_GRAFICO_REPOUSO <= 5);
});

test('o controlador e o 3D não baixam o carro na abertura', () => {
  assert.match(ler('assets/js/brabus-v2/controlador.mjs'), /urlCarro: null/);
  assert.doesNotMatch(ler('assets/js/brabus-v2/palco3d.mjs'), /baixarCarro\('picape'/);
  assert.match(ler('assets/js/brabus-v2/palco2d.mjs'), /typeof op\.urlCarro === 'string'/);
});

test('medidor recente acusa 20 fps depois de 30 s a 60 fps', () => {
  const m = criarMedidorFps();
  for (let t = 1; t <= 30000; t += 16) m.quadro(t);
  assert.equal(m.lento(), false);
  for (let t = 30050; t <= 33000; t += 50) m.quadro(t);
  assert.equal(m.lento(), true);
});

function ambientePalco(t) {
  const fila = new Map(); let id = 0;
  const antes = {
    raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, ro: globalThis.ResizeObserver,
    document: globalThis.document, window: globalThis.window, dpr: globalThis.devicePixelRatio, mm: globalThis.matchMedia
  };
  globalThis.requestAnimationFrame = (f) => { fila.set(++id, f); return id; };
  globalThis.cancelAnimationFrame = (n) => fila.delete(n);
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.devicePixelRatio = 1;
  const ouvintes = {};
  globalThis.document = {
    hidden: false,
    addEventListener(n, f) { ouvintes[n] = f; },
    removeEventListener(n) { delete ouvintes[n]; },
    createElement: () => ({ getContext: () => null, getBoundingClientRect: () => ({ width: 800, height: 500 }), addEventListener() {}, removeEventListener() {} })
  };
  globalThis.window = globalThis;
  t.after(() => {
    globalThis.requestAnimationFrame = antes.raf; globalThis.cancelAnimationFrame = antes.caf;
    globalThis.ResizeObserver = antes.ro; globalThis.document = antes.document; globalThis.window = antes.window;
    globalThis.devicePixelRatio = antes.dpr; globalThis.matchMedia = antes.mm;
  });
  let agora = 1000;
  return {
    fila, ouvintes,
    correr(ms) {
      const fim = agora + ms;
      for (; agora <= fim; agora += 16) {
        const fs_ = [...fila.values()]; fila.clear();
        fs_.forEach((f) => f(agora));
      }
    }
  };
}

function midiaFalsa(inicial) {
  const lista = [];
  return {
    matches: inicial,
    addEventListener(_, f) { lista.push(f); },
    removeEventListener(_, f) { const i = lista.indexOf(f); if (i >= 0) lista.splice(i, 1); },
    ouvintes: () => lista.length,
    mudar(v) { this.matches = v; lista.slice().forEach((f) => f()); }
  };
}

function tela2d() {
  const quadros = [];
  return { quadros, ctx: { setTransform() {}, clearRect() { quadros.push([]); }, fillRect(x, y, w, h) { quadros.at(-1).push([x + w / 2, y + h / 2]); } } };
}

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
      WebGLRenderer: class { setClearColor() {} setPixelRatio() {} setSize() {} render() { c.desenhos += 1; } dispose() {} forceContextLoss() {} }
    }
  };
}

const logoFalso = Array.from({ length: 80 }, (_, i) => [(i % 20) / 20 - 0.5, Math.floor(i / 20) / 10 - 0.15, i < 16 ? 8 : 0]);

test('2D e 3D ouvem prefers-reduced-motion com a tela aberta e soltam o listener', (t) => {
  const amb = ambientePalco(t);
  const media = midiaFalsa(false);
  globalThis.matchMedia = (q) => (q === '(prefers-reduced-motion: reduce)' ? media : { matches: false });
  const { ctx } = tela2d();
  const canvas2 = { getContext: () => ctx, getBoundingClientRect: () => ({ width: 800, height: 500 }) };
  const leve = criarPalcoLeve(canvas2, { urlCarro: null, urlLogo: null, logo: logoFalso, cena: { tipo: 'forma' } });
  assert.equal(leve.animando(), true);
  assert.equal(media.ouvintes(), 1);
  media.mudar(true);
  assert.equal(leve.animando(), false);
  media.mudar(false);
  assert.equal(leve.animando(), true);
  leve.destruir();
  assert.equal(media.ouvintes(), 0);

  const { THREE } = tresFalso();
  const canvas3 = { getBoundingClientRect: () => ({ width: 800, height: 500 }), addEventListener() {}, removeEventListener() {}, remove() {} };
  const palco = criarPalco(canvas3, { THREE, total: 400, logo: logoFalso, cena: { tipo: 'forma' }, urlLogo: null });
  assert.equal(palco.animando(), true);
  assert.equal(media.ouvintes(), 1);
  media.mudar(true);
  assert.equal(palco.animando(), false);
  media.mudar(false);
  assert.equal(palco.animando(), true);
  palco.destruir();
  assert.equal(media.ouvintes(), 0);
  amb.correr(0);
});

function visual3d(c, n) {
  const pos = c.pontos.geometry.attributes.position.array;
  const logo = c.pontos.geometry.attributes.posLogo.array;
  const mistura = c.u.uForma.value * c.u.uLogo.value;
  const giro = c.u.uGiroForma.value * c.u.uForma.value;
  const respiro = c.u.uForma.value ? c.u.uRespiro.value : 1;
  const cx = 400, cy = 250, co = Math.cos(giro), si = Math.sin(giro);
  return Array.from({ length: n }, (_, i) => {
    const j = i * 3;
    const px = pos[j] + (logo[j] - pos[j]) * mistura;
    const py = pos[j + 1] + (logo[j + 1] - pos[j + 1]) * mistura;
    const pz = pos[j + 2] + (logo[j + 2] - pos[j + 2]) * mistura;
    let x = cx + (px - cx) * respiro, y = cy + (py - cy) * respiro, z = pz * respiro;
    const dx = x - cx;
    return [cx + dx * co + z * si, y];
  });
}

test('3D: a volta ao logo não salta no último quadro', (t) => {
  const amb = ambientePalco(t);
  const { THREE, c } = tresFalso();
  const canvas = { getBoundingClientRect: () => ({ width: 800, height: 500 }), addEventListener() {}, removeEventListener() {}, remove() {} };
  const palco = criarPalco(canvas, { THREE, total: 400, logo: logoFalso, cena: { tipo: 'forma' }, urlLogo: null, reduzido: false });
  amb.correr(4200);
  palco.grafico('colunas', [{ valor: 3, heroi: true }, { valor: 1 }]);
  amb.correr(1000);
  palco.forma();
  let anterior = visual3d(c, 400), pousou = false, salto = 0;
  for (let i = 0; i < 50; i++) {
    amb.correr(16);
    const atual = visual3d(c, 400);
    if (palco.progresso() >= 1) {
      salto = atual.reduce((m, p, k) => Math.max(m, Math.hypot(p[0] - anterior[k][0], p[1] - anterior[k][1])), 0);
      pousou = true;
      break;
    }
    anterior = atual;
  }
  assert.equal(pousou, true);
  assert.ok(salto < 6, 'salto no fim da volta: ' + salto.toFixed(2) + ' px');
  const noLogo = visual3d(c, 400);
  palco.grafico('colunas', [{ valor: 4, heroi: true }, { valor: 2 }]);
  const partidaPts = c.pontos.geometry.attributes.posA.array;
  const partida = noLogo.reduce((m, p, k) => Math.max(m, Math.hypot(partidaPts[k * 3] - p[0], partidaPts[k * 3 + 1] - p[1])), 0);
  assert.ok(partida < 8, 'a saída da forma parte do desenho atual: ' + partida.toFixed(2));
  palco.destruir();
});

test('2D: o logo da forma permanece quase horizontal e a volta não salta', (t) => {
  const amb = ambientePalco(t);
  const { quadros, ctx } = tela2d();
  const canvas = { getContext: () => ctx, getBoundingClientRect: () => ({ width: 390, height: 844 }) };
  const palco = criarPalcoLeve(canvas, { urlCarro: null, urlLogo: null, logo: logoFalso, cena: { tipo: 'forma' }, reduzido: false });
  amb.correr(4200);
  const a = quadros.at(-1);
  amb.correr(400);
  const b = quadros.at(-1);
  const ysA = a.map((p) => p[1]), ysB = b.map((p) => p[1]);
  const faixa = (ys) => Math.max(...ys) - Math.min(...ys);
  assert.ok(Math.abs(faixa(ysA) - faixa(ysB)) < 18, 'a faixa vertical do logo quase não muda');
  const meio = (pts) => pts.reduce((s, p) => s + p[1], 0) / pts.length;
  assert.ok(Math.abs(meio(a) - meio(b)) < 12, 'o logo não tomba');
  palco.grafico('colunas', [{ valor: 3, heroi: true }, { valor: 1 }]);
  amb.correr(1000);
  palco.forma();
  let anterior = quadros.at(-1), pousou = false, salto = 0;
  for (let i = 0; i < 50; i++) {
    amb.correr(16);
    if (palco.progresso() >= 1) {
      const atual = quadros.at(-1);
      salto = atual.reduce((m, p, k) => Math.max(m, Math.hypot(p[0] - anterior[k][0], p[1] - anterior[k][1])), 0);
      pousou = true;
      break;
    }
    anterior = quadros.at(-1);
  }
  assert.equal(pousou, true);
  assert.ok(salto < 8, 'salto 2D no fim da volta: ' + salto.toFixed(2) + ' px');
  palco.destruir();
});
