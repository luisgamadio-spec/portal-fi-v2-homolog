/* Brabus Resultados v2 — palco 3D (three.js local, carregado só quando este modo abre).
   Os mesmos pontos são o carro e são o gráfico. A CPU monta o destino uma vez por
   transição; a viagem inteira roda no vertex shader. Mesma interface e mesma geometria
   do palco leve (medirGrafico), então os rótulos em DOM servem aos dois sem mudança.
   Toda resposta se anima e, enquanto a voz fala, a cena segue viva: só três uniforms mudam por quadro, sem mexer
   na geometria. Em repouso e em silêncio não existe requestAnimationFrame. Ao fechar, o contexto WebGL é devolvido. */
import { CARRO, TEMPO, criarVida, limitar, medirGrafico, nuvemDoGrafico, sorteio, suave } from './palco2d.mjs?v=20261231v13';
import { criarMedidorFps } from './modo.mjs?v=20261231v13';

const TRES = '../vendor/three-0.160.0/three.module.min.js';
const PONTOS_CELULAR = 24000;      // só o arquivo -1
const DPR_MAX = 1.5;
const DISTANCIA = 9;               // câmera, em unidades do carro
const FUNDO = 0x0a0a0a;            // o mesmo --fundo do CSS: canvas opaco compõe mais rápido
const FAROL = [255, 232, 228, 1];
const GIRO_SAIDA = 0.55, GIRO_CHEGADA = 0.7; // o carro gira enquanto se desfaz e enquanto se forma

// ------------------------------------------------------------------ carro

/* Formato dos .bin: 8 bytes por ponto. Três uint16 (posição em 12 bits; no primeiro, os 4 bits
   baixos são o material) e a normal octaédrica em dois int8. Devolve só os pontos virados para a
   câmera, já em 3/4: [x, y, profundidade, tom] por ponto. Tom 4 = farol. */
export function projetarCarro(buffers) {
  const giro = -0.5, alt = 0.17;
  const cg = Math.cos(giro), sg = Math.sin(giro), ca = Math.cos(alt), sa = Math.sin(alt);
  const total = buffers.reduce((n, b) => n + Math.floor(b.byteLength / 8), 0);
  const saida = new Float32Array(total * 4);
  let n = 0;
  buffers.forEach((buffer) => {
    const m = Math.floor(buffer.byteLength / 8);
    const u = new Uint16Array(buffer, 0, 3 * m), s = new Int8Array(buffer, 6 * m, 2 * m);
    for (let i = 0; i < m; i++) {
      let nx = s[2 * i] / 127, ny = s[2 * i + 1] / 127;
      const nz = 1 - Math.abs(nx) - Math.abs(ny);
      if (nz < 0) { const q = (1 - Math.abs(ny)) * (nx < 0 ? -1 : 1); ny = (1 - Math.abs(nx)) * (ny < 0 ? -1 : 1); nx = q; }
      const len = Math.hypot(nx, ny, nz) || 1;
      const nProf = (-nx * sg + nz * cg) / len;
      if (nProf * ca + (ny / len) * sa < -0.05) continue; // lado de trás
      const x = -3 + (u[3 * i] >> 4) * 6 / 4095, y = -0.92 + (u[3 * i + 1] >> 4) * 2.04 / 4095, z = -1.15 + (u[3 * i + 2] >> 4) * 2.3 / 4095;
      const prof = -x * sg + z * cg;
      const luz = 0.25 + 0.75 * Math.max(0, (nx * cg + nz * sg) / len * 0.35 + (ny / len) * 0.75 + nProf * 0.4);
      saida[n * 4] = x * cg + z * sg;
      saida[n * 4 + 1] = y * ca - prof * sa;
      saida[n * 4 + 2] = y * sa + prof * ca;
      saida[n * 4 + 3] = (u[3 * i] & 15) === 4 ? 4 : luz > 0.78 ? 3 : luz > 0.56 ? 2 : luz > 0.36 ? 1 : 0;
      n += 1;
    }
  });
  if (n < 200) throw new Error('Carro de pontos inválido');
  return saida.slice(0, n * 4);
}

async function baixarCarro(veiculo, partes, sinal) {
  const nome = veiculo === 'suv' ? 'suv' : 'picape';
  const buffers = await Promise.all(partes.map(async (k) => {
    const r = await fetch(new URL('../br-pontos/carros/' + nome + '-' + k + '.bin', import.meta.url).href, { signal: sinal });
    if (!r.ok) throw new Error('Carro de pontos indisponível');
    return r.arrayBuffer();
  }));
  return projetarCarro(buffers);
}

const bytes = (cor) => [cor[0], cor[1], cor[2], Math.round(cor[3] * 255)];

/* Nuvem no formato dos atributos: pos (px do palco + profundidade), cor RGBA em bytes e tamanho em px. */
function nuvemDoCarro(carro, total, w, h, unidade) {
  const m = carro.length / 4;
  // enquadra pelo que a perspectiva mostra, não pela medida crua
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < m; i++) {
    const e = DISTANCIA / (DISTANCIA - carro[i * 4 + 2]);
    const x = carro[i * 4] * e, y = carro[i * 4 + 1] * e;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const escala = Math.min(unidade, w * 0.84 / (x1 - x0), h * 0.72 / (y1 - y0));
  const cx = w / 2 - (x0 + x1) / 2 * escala, cy = h / 2 + (y0 + y1) / 2 * escala;
  const tom = CARRO.concat([FAROL]).map(bytes);
  const s = limitar(escala * 0.009, 1.1, 2.6);
  const nuvem = { pos: new Float32Array(total * 3), cor: new Uint8Array(total * 4), tam: new Float32Array(total).fill(s) };
  for (let i = 0; i < total; i++) {
    const k = (i % m) * 4; // sobra de pontos repete o carro: ninguém fica invisível
    nuvem.pos[i * 3] = cx + carro[k] * escala;
    nuvem.pos[i * 3 + 1] = cy - carro[k + 1] * escala;
    nuvem.pos[i * 3 + 2] = carro[k + 2] * escala;
    nuvem.cor.set(tom[carro[k + 3]], i * 4);
  }
  return nuvem;
}

function nuvemPlana(medidas, total) {
  const g = nuvemDoGrafico(medidas, total);
  const nuvem = { pos: new Float32Array(total * 3), cor: new Uint8Array(total * 4), tam: g.s };
  for (let i = 0; i < total; i++) {
    nuvem.pos[i * 3] = g.x[i]; nuvem.pos[i * 3 + 1] = g.y[i];
    for (let k = 0; k < 4; k++) nuvem.cor[i * 4 + k] = k === 3 ? Math.round(g.c[i * 4 + 3] * 255) : g.c[i * 4 + k];
  }
  return nuvem;
}

// ------------------------------------------------------------------ shader

/* `capturar`, mais abaixo, repete a conta da viagem na CPU: se mudar aqui, mude lá. A vida da fala (uOrbita, uOnda) vem
   depois da viagem e vale para a cena inteira; por isso não entra na captura e não salta quando a cena troca. */
const VERTICE = `
attribute vec3 posA; attribute vec4 corA; attribute vec4 corB;
attribute float tamA; attribute float tamB; attribute float atraso;
uniform float uT, uFoco, uDpr, uGiroA, uGiroB, uArco, uTempo, uOrbita, uOnda; uniform vec2 uCentro, uTela;
varying vec4 vCor; varying float vTam;
vec3 girar(vec3 p, float g) {
  float c = cos(g), s = sin(g), x = p.x - uCentro.x;
  return vec3(uCentro.x + x * c + p.z * s, p.y, p.z * c - x * s);
}
void main() {
  float k = clamp((uT - atraso) / 0.78, 0.0, 1.0);
  k = k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(max(2.0 - 2.0 * k, 0.0), 3.0) / 2.0;
  vec3 p = mix(girar(posA, uGiroA * k), girar(position, uGiroB * (1.0 - k)), k);
  p.z += uArco * (0.4 + 2.7 * atraso) * sin(3.14159265 * k);
  p = girar(p, uOrbita);
  float fase = atraso * 285.0;
  p.xy += uOnda * vec2(sin(uTempo * 1.9 + fase), cos(uTempo * 1.5 + fase * 1.3));
  float e = uFoco / max(uFoco - p.z, uFoco * 0.2);
  vec2 q = uCentro + (p.xy - uCentro) * e;
  gl_Position = vec4(q.x / uTela.x * 2.0 - 1.0, 1.0 - q.y / uTela.y * 2.0, 0.0, 1.0);
  vTam = max(mix(tamA, tamB, k) * e * uDpr, 1.0);
  gl_PointSize = vTam;
  vCor = mix(corA, corB, k);
}`;
const FRAGMENTO = `
varying vec4 vCor; varying float vTam;
void main() {
  float a = vTam < 3.0 ? 1.0 : 1.0 - smoothstep(0.38, 0.5, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(vCor.rgb, vCor.a * a);
}`;

// ------------------------------------------------------------------ palco

const contar = (d) => { globalThis.__BRV2_WEBGL_ATIVOS = Math.max(0, (globalThis.__BRV2_WEBGL_ATIVOS || 0) + d); };

/* Baixa three.js e a picape. Devolve a fábrica do palco, que é síncrona: a troca com o palco leve
   acontece no mesmo instante, sem quadro vazio. */
export async function carregar(sinal) {
  const celular = !!(globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse)').matches);
  const partes = celular ? [1] : [1, 2];
  const [THREE, picape] = await Promise.all([import(TRES), baixarCarro('picape', partes, sinal)]);
  return (canvas, opcoes) => criarPalco(canvas, Object.assign({
    THREE, picape, total: celular ? PONTOS_CELULAR : 64000, baixar: (v, s) => baixarCarro(v, partes, s)
  }, opcoes));
}

/* opcoes: { THREE, picape, total, baixar(veiculo, sinal), cena, falando, aoMedir(medidas | null), aoLento(), aoPerder(), reduzido } */
export function criarPalco(canvas, opcoes) {
  const op = opcoes, THREE = op.THREE, N = op.total;
  const g = globalThis;
  const midia = g.matchMedia ? g.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const semMovimento = () => (op.reduzido != null ? op.reduzido : !!(midia && midia.matches));
  const cancelar = new AbortController();
  const medidor = criarMedidorFps();

  let renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  contar(1);

  let geometria = new THREE.BufferGeometry();
  const atributo = (nome, tipo, tamanho, normal) => {
    const a = new THREE.BufferAttribute(new tipo(N * tamanho), tamanho, !!normal);
    a.setUsage(THREE.DynamicDrawUsage);
    geometria.setAttribute(nome, a);
    return a;
  };
  const A = { pos: atributo('posA', Float32Array, 3), cor: atributo('corA', Uint8Array, 4, true), tam: atributo('tamA', Float32Array, 1) };
  const B = { pos: atributo('position', Float32Array, 3), cor: atributo('corB', Uint8Array, 4, true), tam: atributo('tamB', Float32Array, 1) };
  const atraso = atributo('atraso', Float32Array, 1).array;
  const r = sorteio(3);
  for (let i = 0; i < N; i++) atraso[i] = r() * 0.22;

  const u = {
    uT: { value: 1 }, uFoco: { value: 1 }, uDpr: { value: 1 }, uGiroA: { value: 0 }, uGiroB: { value: 0 }, uArco: { value: 0 },
    uTempo: { value: 0 }, uOrbita: { value: 0 }, uOnda: { value: 0 },
    uCentro: { value: new THREE.Vector2() }, uTela: { value: new THREE.Vector2(1, 1) }
  };
  let material = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTICE, fragmentShader: FRAGMENTO, transparent: true, depthTest: false, depthWrite: false });
  let cenario = new THREE.Scene();
  const camera = new THREE.Camera();
  const pontos = new THREE.Points(geometria, material);
  pontos.frustumCulled = false;
  cenario.add(pontos);
  renderer.sortObjects = false; // um objeto só
  renderer.setClearColor(FUNDO, 1);

  const carros = { picape: op.picape }, baixando = new Set();
  let querido = 'picape', mostrado = 'picape';
  let cena = op.cena || { tipo: 'carro' };
  let w = 0, h = 0, dpr = 0, raf = 0, morto = false;
  let inicio = 0, duracao = 0, progresso = 1, noCarro = false;
  let falando = !!op.falando, transicoes = 0;
  const vida = criarVida();
  const viva = () => falando && !semMovimento();

  function medir() {
    const caixa = canvas.getBoundingClientRect();
    return { w: Math.max(1, Math.round(caixa.width)), h: Math.max(1, Math.round(caixa.height)), dpr: Math.min(g.devicePixelRatio || 1, DPR_MAX) };
  }
  const mudouTamanho = () => { const m = medir(); return m.w !== w || m.h !== h || m.dpr !== dpr; };
  // px por unidade do carro: define a perspectiva da cena inteira
  const unidade = () => Math.min(w / 6, h / 2.2);

  function tamanho() {
    const m = medir();
    w = m.w; h = m.h; dpr = m.dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false); // o CSS manda no tamanho em tela
    u.uDpr.value = dpr;
    u.uTela.value.set(w, h);
    u.uCentro.value.set(w / 2, h / 2);
    u.uFoco.value = DISTANCIA * unidade();
    u.uArco.value = unidade() * 1.6;
  }

  const desenhar = () => renderer.render(cenario, camera);

  function gravar(lado, nuvem) {
    lado.pos.array.set(nuvem.pos); lado.cor.array.set(nuvem.cor); lado.tam.array.set(nuvem.tam);
    lado.pos.needsUpdate = lado.cor.needsUpdate = lado.tam.needsUpdate = true;
  }

  /* Onde cada ponto está agora, para partir dali mesmo no meio de outro movimento. */
  function capturar() {
    if (progresso >= 1) return { pos: B.pos.array, cor: B.cor.array, tam: B.tam.array };
    const n = { pos: new Float32Array(N * 3), cor: new Uint8Array(N * 4), tam: new Float32Array(N) };
    const pa = A.pos.array, pb = B.pos.array, cx = w / 2;
    for (let i = 0; i < N; i++) {
      const j = i * 3, k = suave(limitar((progresso - atraso[i]) / 0.78, 0, 1));
      const ga = u.uGiroA.value * k, gb = u.uGiroB.value * (1 - k);
      const ca = Math.cos(ga), sa = Math.sin(ga), cb = Math.cos(gb), sb = Math.sin(gb);
      const xa = pa[j] - cx, za = pa[j + 2], xb = pb[j] - cx, zb = pb[j + 2];
      const ax = cx + xa * ca + za * sa, az = za * ca - xa * sa, bx = cx + xb * cb + zb * sb, bz = zb * cb - xb * sb;
      n.pos[j] = ax + (bx - ax) * k;
      n.pos[j + 1] = pa[j + 1] + (pb[j + 1] - pa[j + 1]) * k;
      n.pos[j + 2] = az + (bz - az) * k + u.uArco.value * (0.4 + 2.7 * atraso[i]) * Math.sin(Math.PI * k);
      for (let q = i * 4; q < i * 4 + 4; q++) n.cor[q] = Math.round(A.cor.array[q] + (B.cor.array[q] - A.cor.array[q]) * k);
      n.tam[i] = A.tam.array[i] + (B.tam.array[i] - A.tam.array[i]) * k;
    }
    return n;
  }

  function alvo() {
    if (cena.tipo === 'carro') return { nuvem: nuvemDoCarro(carros[mostrado], N, w, h, unidade()), medidas: null };
    const medidas = medirGrafico(cena.forma, cena.itens, w, h);
    return { nuvem: nuvemPlana(medidas, N), medidas };
  }

  const parar = () => { if (raf) g.cancelAnimationFrame(raf); raf = 0; };

  function quadro(agora) {
    raf = 0;
    if (morto) return;
    if (progresso < 1) {
      if (!inicio) inicio = agora;
      progresso = limitar((agora - inicio) / duracao, 0, 1);
      u.uT.value = progresso;
    }
    vida.avancar(agora, viva(), noCarro);
    u.uTempo.value = vida.tempo(); u.uOrbita.value = vida.orbita(); u.uOnda.value = vida.onda();
    desenhar();
    medidor.quadro(agora);
    seguir();
    if (op.aoLento && medidor.lento()) { medidor.zerar(); op.aoLento(); } // pode destruir este palco
  }

  /* Único lugar que pede quadro: transição em curso, voz falando ou o movimento da fala se desfazendo. */
  function seguir() {
    if (morto || raf) return;
    if (progresso < 1 || viva() || vida.ativa()) raf = g.requestAnimationFrame(quadro);
    else { vida.repousar(); medidor.zerar(); }
  }

  function irPara(ms) {
    if (morto) return;
    parar();
    const anima = ms > 0 && !semMovimento();
    const partida = anima ? capturar() : null; // antes de medir: a conta usa o tamanho antigo
    const inteiro = progresso >= 1;
    if (mudouTamanho()) tamanho();
    const a = alvo();
    if (op.aoMedir) op.aoMedir(a.medidas);
    if (partida) gravar(A, partida);
    gravar(B, a.nuvem);
    // só um carro inteiro gira ao se desfazer; nuvem pega no meio do caminho já vem girada
    u.uGiroA.value = anima && inteiro && noCarro ? GIRO_SAIDA : 0;
    noCarro = cena.tipo === 'carro';
    u.uGiroB.value = noCarro ? -GIRO_CHEGADA : 0;
    if (!anima) { progresso = 1; u.uT.value = 1; desenhar(); seguir(); return; }
    duracao = ms; inicio = 0; progresso = 0; u.uT.value = 0;
    transicoes += 1;
    medidor.zerar();
    seguir();
  }

  function aoRedimensionar() { if (!morto && mudouTamanho()) irPara(0); }

  /* O outro carro só é baixado quando a pergunta pede; até chegar, fica o que está na tela. */
  function escolher(veiculo) {
    querido = veiculo === 'suv' ? 'suv' : 'picape';
    if (carros[querido]) { mostrado = querido; return; }
    const nome = querido;
    if (baixando.has(nome)) return; // já está a caminho
    baixando.add(nome);
    op.baixar(nome, cancelar.signal).finally(() => baixando.delete(nome)).then((carro) => {
      if (morto) return;
      carros[nome] = carro;
      if (querido !== nome || mostrado === nome) return;
      mostrado = nome;
      if (cena.tipo === 'carro') irPara(TEMPO.VOLTAR);
    }).catch(() => {});
  }

  function aoPerderContexto(e) { e.preventDefault(); if (!morto && op.aoPerder) op.aoPerder(); }

  function destruir() {
    if (morto) return;
    morto = true;
    parar();
    cancelar.abort();
    if (observador) observador.disconnect();
    if (g.removeEventListener) g.removeEventListener('resize', aoRedimensionar);
    canvas.removeEventListener('webglcontextlost', aoPerderContexto);
    cenario.remove(pontos);
    geometria.dispose();
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    contar(-1);
    canvas.remove();
    renderer = geometria = material = cenario = null;
    carros.picape = carros.suv = null;
  }

  let observador = null;
  canvas.addEventListener('webglcontextlost', aoPerderContexto);
  try {
    if (cena.veiculo) escolher(cena.veiculo);
    irPara(0);
  } catch (erro) { destruir(); throw erro; } // nasceu quebrado: não deixa contexto para trás
  if (g.addEventListener) g.addEventListener('resize', aoRedimensionar);
  observador = typeof g.ResizeObserver === 'function' ? new g.ResizeObserver(aoRedimensionar) : null;
  if (observador) observador.observe(canvas);

  return {
    modo: '3d',
    /* Sempre anima, mesmo de carro para carro: os pontos giram, se abrem em profundidade e se refazem. */
    carro(veiculo) {
      if (veiculo) escolher(veiculo);
      cena = { tipo: 'carro' };
      irPara(TEMPO.VOLTAR);
    },
    grafico(forma, itens) {
      cena = { tipo: 'grafico', forma, itens: itens.slice() };
      irPara(TEMPO.GRAFICO);
    },
    /* true enquanto a voz toca: a cena segue viva até o fim da fala. Com movimento reduzido, não muda nada. */
    definirFalando(ativo) { falando = !!ativo; seguir(); },
    redimensionar: aoRedimensionar,
    progresso: () => progresso,
    parado: () => raf === 0,
    animando: () => raf !== 0,
    transicoes: () => transicoes,
    destruir
  };
}
