/* Brabus Resultados v2 — palco 3D (three.js local, carregado só quando este modo abre).
   Os mesmos pontos são a forma da abertura, o carro e o gráfico. A CPU monta o destino uma vez por
   transição; a viagem inteira roda no vertex shader. Mesma interface e mesma geometria
   do palco leve (medirGrafico), então os rótulos em DOM servem aos dois sem mudança.
   Toda resposta se anima e, enquanto a voz fala, a cena segue viva: só uniforms mudam por quadro, sem mexer
   na geometria. Sem gráfico, a forma fica viva e, com o logo carregado, os pontos se juntam no contorno,
   oscilam e se dissolvem. Depois da entrada, o gráfico segue com um movimento sutil.
   Ao fechar, o contexto WebGL é devolvido. */
import { CARRO, ONDA_CARRO_REPOUSO, ONDA_GRAFICO_REPOUSO, TEMPO, carregarPontosDoLogo, corDaForma, criarVida, faseDoLogo, limitar, medirGrafico, nuvemDoGrafico, poseDaForma, pontosDaForma, sorteio, suave, urlDoLogo } from './palco2d.mjs?v=20261231v15';
import { criarMedidorFps } from './modo.mjs?v=20261231v15';

const TRES = '../vendor/three-0.160.0/three.module.min.js';
const PONTOS_CELULAR = 12000;      // menos pontos no celular: a forma da abertura precisa caber no orçamento
const PONTOS_MESA = 48000;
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

/* A mesma nuvem abstrata do palco leve, com profundidade para o giro e a respiração. */
function nuvemDaForma3d(total, w, h, unidade) {
  const pts = pontosDaForma(total);
  const pose = poseDaForma(0, true);
  const tilt = 0.38, cg = Math.cos(pose.giro), sg = Math.sin(pose.giro), ct = Math.cos(tilt), st = Math.sin(tilt);
  const projetar = (p) => {
    const x = p[0] * cg + p[2] * sg, z = -p[0] * sg + p[2] * cg;
    return [x, p[1] * ct - z * st, p[1] * st + z * ct, p[3]];
  };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const vistos = pts.map(projetar);
  vistos.forEach((q) => { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; });
  const escala = Math.min(unidade * 1.15, w * 0.62 / Math.max(x1 - x0, 0.01), h * 0.58 / Math.max(y1 - y0, 0.01));
  const cx = w / 2, cy = h * 0.5;
  const s = limitar(escala * 0.012, 1.1, 2.8);
  const nuvem = { pos: new Float32Array(total * 3), cor: new Uint8Array(total * 4), tam: new Float32Array(total).fill(s) };
  for (let i = 0; i < total; i++) {
    const q = vistos[i];
    nuvem.pos[i * 3] = cx + q[0] * escala;
    nuvem.pos[i * 3 + 1] = cy - q[1] * escala;
    nuvem.pos[i * 3 + 2] = q[2] * escala;
    nuvem.cor.set(bytes(corDaForma(q[3])), i * 4);
  }
  return nuvem;
}

/* Logo plano no palco, com um pouco de profundidade para a oscilação. */
function nuvemDoLogo3d(logoPts, total, w, h) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  logoPts.forEach((p) => { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; });
  const escala = Math.min(w * 0.88 / Math.max(x1 - x0, 0.01), h * 0.46 / Math.max(y1 - y0, 0.01));
  const cx = w / 2, cy = h * 0.48;
  const s = limitar(escala * 0.012, 1.2, 3.1);
  const nuvem = { pos: new Float32Array(total * 3), cor: new Uint8Array(total * 4), tam: new Float32Array(total) };
  for (let i = 0; i < total; i++) {
    const p = logoPts[i % logoPts.length];
    nuvem.pos[i * 3] = cx + p[0] * escala;
    nuvem.pos[i * 3 + 1] = cy - p[1] * escala;
    nuvem.pos[i * 3 + 2] = ((i % 7) - 3) * escala * 0.012;
    nuvem.tam[i] = p[2] >= 4 ? s * 1.4 : s;
    nuvem.cor.set(bytes(corDaForma(p[2])), i * 4);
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
attribute vec3 posA; attribute vec4 corA; attribute vec4 corB; attribute vec3 posLogo; attribute vec4 corLogo;
attribute float tamA; attribute float tamB; attribute float atraso;
uniform float uT, uFoco, uDpr, uGiroA, uGiroB, uArco, uTempo, uOrbita, uOnda, uForma, uGiroForma, uRespiro, uLogo; uniform vec2 uCentro, uTela;
varying vec4 vCor; varying float vTam;
vec3 girar(vec3 p, float g) {
  float c = cos(g), s = sin(g), x = p.x - uCentro.x;
  return vec3(uCentro.x + x * c + p.z * s, p.y, p.z * c - x * s);
}
void main() {
  float k = clamp((uT - atraso) / 0.78, 0.0, 1.0);
  k = k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(max(2.0 - 2.0 * k, 0.0), 3.0) / 2.0;
  float viva = uForma * step(0.999, uT);
  vec3 dest = mix(position, posLogo, viva * uLogo);
  vec3 p = mix(girar(posA, uGiroA * k), girar(dest, uGiroB * (1.0 - k)), k);
  p.z += uArco * (0.4 + 2.7 * atraso) * sin(3.14159265 * k);
  p.xy = mix(p.xy, uCentro + (p.xy - uCentro) * uRespiro, viva);
  p.z *= mix(1.0, uRespiro, viva);
  p = girar(p, uGiroForma * viva);
  p = girar(p, uOrbita);
  float fase = atraso * 285.0;
  p.xy += uOnda * vec2(sin(uTempo * 1.9 + fase), cos(uTempo * 1.5 + fase * 1.3));
  float e = uFoco / max(uFoco - p.z, uFoco * 0.2);
  vec2 q = uCentro + (p.xy - uCentro) * e;
  gl_Position = vec4(q.x / uTela.x * 2.0 - 1.0, 1.0 - q.y / uTela.y * 2.0, 0.0, 1.0);
  vTam = max(mix(tamA, tamB, k) * e * uDpr, 1.0);
  gl_PointSize = vTam;
  vCor = mix(mix(corA, corB, k), corLogo, viva * uLogo);
}`;
const FRAGMENTO = `
varying vec4 vCor; varying float vTam;
void main() {
  float a = vTam < 3.0 ? 1.0 : 1.0 - smoothstep(0.38, 0.5, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(vCor.rgb, vCor.a * a);
}`;

// ------------------------------------------------------------------ palco

const contar = (d) => { globalThis.__BRV2_WEBGL_ATIVOS = Math.max(0, (globalThis.__BRV2_WEBGL_ATIVOS || 0) + d); };

/* Baixa three.js e o logo. O carro só entra se alguém ainda pedir essa cena.
   Devolve a fábrica do palco, que é síncrona: a troca com o palco leve acontece no mesmo instante, sem quadro vazio. */
export async function carregar(sinal) {
  const celular = !!(globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse)').matches);
  const partes = celular ? [1] : [1, 2];
  const total = celular ? PONTOS_CELULAR : PONTOS_MESA;
  const [THREE, logo] = await Promise.all([
    import(TRES),
    carregarPontosDoLogo(urlDoLogo(), sinal, total).catch(() => null)
  ]);
  return (canvas, opcoes) => criarPalco(canvas, Object.assign({
    THREE, picape: null, logo, total, baixar: (v, s) => baixarCarro(v, partes, s)
  }, opcoes));
}

/* opcoes: { THREE, picape, total, baixar(veiculo, sinal), cena, falando, aoMedir(medidas | null), aoLento(), aoPerder(), reduzido } */
export function criarPalco(canvas, opcoes) {
  const op = opcoes, THREE = op.THREE, N = op.total;
  const g = globalThis;
  const midia = g.matchMedia ? g.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const semMovimento = () => (op.reduzido != null ? op.reduzido : !!(midia && midia.matches));
  let soltarMovimento = () => {};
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
  const logoA = { pos: atributo('posLogo', Float32Array, 3), cor: atributo('corLogo', Uint8Array, 4, true) };
  const atraso = atributo('atraso', Float32Array, 1).array;
  const r = sorteio(3);
  for (let i = 0; i < N; i++) atraso[i] = r() * 0.22;

  const u = {
    uT: { value: 1 }, uFoco: { value: 1 }, uDpr: { value: 1 }, uGiroA: { value: 0 }, uGiroB: { value: 0 }, uArco: { value: 0 },
    uTempo: { value: 0 }, uOrbita: { value: 0 }, uOnda: { value: 0 },
    uForma: { value: 0 }, uGiroForma: { value: 0 }, uRespiro: { value: 1 }, uLogo: { value: 0 },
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

  const carros = {}, baixando = new Set();
  if (op.picape) carros.picape = op.picape;
  let querido = 'picape', mostrado = 'picape';
  let logoPts = op.logo || null;
  let cena = op.cena || { tipo: 'carro' };
  let w = 0, h = 0, dpr = 0, raf = 0, morto = false;
  let inicio = 0, duracao = 0, progresso = 1, noCarro = false, naForma = false, formaPousada = false;
  let falando = !!op.falando, transicoes = 0;
  let tempoForma = 0, ultimoForma = 0, tempoCena = 0, ultimoCena = 0;
  const vida = criarVida();
  const viva = () => falando && !semMovimento();
  const oculta = () => !!(g.document && g.document.hidden);
  const formaViva = () => naForma && progresso >= 1 && !semMovimento() && !oculta();
  const graficoVivo = () => cena.tipo === 'grafico' && progresso >= 1 && !semMovimento() && !oculta();
  const carroVivo = () => noCarro && progresso >= 1 && !semMovimento() && !oculta();
  const cenaViva = () => formaViva() || graficoVivo() || carroVivo();
  const temLogo = () => !!(logoPts && logoPts.length);

  function poseAlvoForma() {
    if (temLogo()) {
      if (semMovimento()) return { giro: 0, respiro: 1, logo: 1 };
      return faseDoLogo(tempoForma, false);
    }
    const pose = poseDaForma(tempoForma, semMovimento());
    return { giro: pose.giro, respiro: pose.respiro, logo: 0 };
  }

  function poseAtual() {
    if (!formaViva()) {
      if (temLogo() && naForma) return { giro: 0, respiro: 1, logo: 1 };
      const pose = poseDaForma(tempoForma, true);
      return { giro: pose.giro, respiro: pose.respiro, logo: 0 };
    }
    return poseAlvoForma();
  }

  function uniformsDaForma() {
    const pose = poseAtual();
    const ativa = naForma && progresso >= 1;
    u.uForma.value = ativa ? 1 : 0;
    u.uLogo.value = ativa && temLogo() ? pose.logo : 0;
    u.uGiroForma.value = ativa ? (temLogo() ? pose.giro : pose.giro - poseDaForma(0, true).giro) : 0;
    u.uRespiro.value = ativa ? pose.respiro : 1;
  }

  function gravarLogo() {
    if (!temLogo() || !w) return;
    const n = nuvemDoLogo3d(logoPts, N, w, h);
    logoA.pos.array.set(n.pos); logoA.cor.array.set(n.cor);
    logoA.pos.needsUpdate = logoA.cor.needsUpdate = true;
  }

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
    gravarLogo();
  }

  const desenhar = () => renderer.render(cenario, camera);

  function gravar(lado, nuvem) {
    lado.pos.array.set(nuvem.pos); lado.cor.array.set(nuvem.cor); lado.tam.array.set(nuvem.tam);
    lado.pos.needsUpdate = lado.cor.needsUpdate = lado.tam.needsUpdate = true;
  }

  function aplicarForma(pos, cor, posePedida) {
    const n = { pos: new Float32Array(N * 3), cor: new Uint8Array(N * 4), tam: B.tam.array };
    const pose = posePedida || poseAtual();
    const giro = temLogo() ? pose.giro : pose.giro - poseDaForma(0, true).giro;
    const respiro = pose.respiro, mistura = temLogo() ? pose.logo : 0;
    const logo = logoA.pos.array, corLogo = logoA.cor.array;
    const c = Math.cos(giro), s = Math.sin(giro), cx = w / 2, cy = h / 2;
    for (let i = 0; i < N; i++) {
      const j = i * 3, k = i * 4;
      const px = pos[j] + (logo[j] - pos[j]) * mistura;
      const py = pos[j + 1] + (logo[j + 1] - pos[j + 1]) * mistura;
      const pz = pos[j + 2] + (logo[j + 2] - pos[j + 2]) * mistura;
      let x = cx + (px - cx) * respiro, y = cy + (py - cy) * respiro, z = pz * respiro;
      const dx = x - cx;
      n.pos[j] = cx + dx * c + z * s;
      n.pos[j + 1] = y;
      n.pos[j + 2] = z * c - dx * s;
      for (let q = 0; q < 4; q++) n.cor[k + q] = Math.round(cor[k + q] + (corLogo[k + q] - cor[k + q]) * mistura);
    }
    return n;
  }

  /* Onde cada ponto está agora, para partir dali mesmo no meio de outro movimento. */
  function capturar() {
    if (progresso >= 1) return naForma && !semMovimento() ? aplicarForma(B.pos.array, B.cor.array) : { pos: B.pos.array, cor: B.cor.array, tam: B.tam.array };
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

  function nuvemForma3d() {
    const n = nuvemDaForma3d(N, w, h, unidade());
    if (temLogo() && w) n.tam.set(nuvemDoLogo3d(logoPts, N, w, h).tam);
    return n;
  }

  function alvo() {
    if (cena.tipo === 'forma' || (cena.tipo === 'carro' && !carros[mostrado])) return { nuvem: nuvemForma3d(), medidas: null };
    if (cena.tipo === 'carro') return { nuvem: nuvemDoCarro(carros[mostrado], N, w, h, unidade()), medidas: null };
    const medidas = medirGrafico(cena.forma, cena.itens, w, h);
    return { nuvem: nuvemPlana(medidas, N), medidas };
  }

  function pousarForma() {
    if (!naForma || !w) return;
    gravar(B, nuvemForma3d());
    gravarLogo();
    formaPousada = false;
  }

  const parar = () => { if (raf) g.cancelAnimationFrame(raf); raf = 0; };

  function avancarForma(agora) {
    if (!formaViva()) { ultimoForma = 0; return; }
    const passo = ultimoForma ? Math.min(Math.max(agora - ultimoForma, 0), 64) / 1000 : 0;
    ultimoForma = agora;
    tempoForma += passo;
  }

  function avancarCena(agora) {
    if (!graficoVivo() && !carroVivo()) { ultimoCena = 0; return; }
    const passo = ultimoCena ? Math.min(Math.max(agora - ultimoCena, 0), 64) / 1000 : 0;
    ultimoCena = agora;
    tempoCena += passo;
  }

  function uniformsDaCena(agora) {
    vida.avancar(agora || 0, viva(), noCarro || naForma);
    const ondaRepo = graficoVivo() ? ONDA_GRAFICO_REPOUSO : carroVivo() ? ONDA_CARRO_REPOUSO : 0;
    const tempo = vida.ativa() ? vida.tempo() : (formaViva() ? tempoForma : tempoCena);
    u.uTempo.value = tempo;
    u.uOrbita.value = vida.orbita() + (carroVivo() ? 0.1 * Math.sin(tempoCena * 0.7) : 0);
    u.uOnda.value = Math.max(vida.onda(), ondaRepo);
  }

  function quadro(agora) {
    raf = 0;
    if (morto) return;
    if (oculta()) { vida.repousar(); ultimoForma = 0; ultimoCena = 0; medidor.zerar(); return; }
    if (progresso < 1) {
      if (!inicio) inicio = agora;
      progresso = limitar((agora - inicio) / duracao, 0, 1);
      u.uT.value = progresso;
    }
    if (progresso >= 1 && formaPousada) pousarForma();
    avancarForma(agora);
    avancarCena(agora);
    uniformsDaForma();
    uniformsDaCena(agora);
    desenhar();
    medidor.quadro(agora);
    seguir();
    if (op.aoLento && medidor.lento()) { medidor.zerar(); op.aoLento(); } // pode destruir este palco
  }

  /* Pede quadro na transição, na fala, no desfazer da fala, na forma viva, no gráfico em repouso ou no carro. */
  function seguir() {
    if (morto || raf) return;
    if (oculta()) { vida.repousar(); ultimoForma = 0; ultimoCena = 0; medidor.zerar(); return; }
    if (progresso < 1 || viva() || vida.ativa() || cenaViva()) raf = g.requestAnimationFrame(quadro);
    else { vida.repousar(); medidor.zerar(); uniformsDaForma(); uniformsDaCena(0); }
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
    noCarro = cena.tipo === 'carro' && !!carros[mostrado];
    naForma = cena.tipo === 'forma' || (cena.tipo === 'carro' && !carros[mostrado]);
    uniformsDaForma();
    u.uGiroB.value = noCarro ? -GIRO_CHEGADA : 0;
    if (!anima) { progresso = 1; u.uT.value = 1; formaPousada = false; uniformsDaForma(); desenhar(); seguir(); return; }
    if (naForma) {
      gravarLogo();
      gravar(B, aplicarForma(B.pos.array, B.cor.array, poseAlvoForma()));
      formaPousada = true;
    } else formaPousada = false;
    duracao = ms; inicio = 0; progresso = 0; u.uT.value = 0;
    uniformsDaForma();
    transicoes += 1;
    medidor.zerar();
    seguir();
  }

  function aoRedimensionar() { if (!morto && mudouTamanho()) irPara(0); }

  function aoVisibilidade() {
    if (morto) return;
    if (oculta()) { parar(); vida.repousar(); ultimoForma = 0; ultimoCena = 0; medidor.zerar(); }
    else seguir();
  }

  function aoMovimento() {
    if (morto) return;
    if (semMovimento()) {
      parar();
      if (progresso < 1) { progresso = 1; u.uT.value = 1; }
      if (formaPousada) pousarForma();
      vida.repousar(); ultimoForma = 0; ultimoCena = 0; medidor.zerar();
      uniformsDaForma(); uniformsDaCena(0); desenhar();
    } else {
      ultimoForma = 0; ultimoCena = 0;
      seguir();
    }
  }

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
    if (g.document && g.document.removeEventListener) g.document.removeEventListener('visibilitychange', aoVisibilidade);
    soltarMovimento();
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
    if (op.urlLogo !== null && !logoPts) {
      carregarPontosDoLogo(op.urlLogo || urlDoLogo(), cancelar.signal, N).then((amostra) => {
        if (!amostra || morto) return;
        logoPts = amostra;
        gravarLogo();
        if (naForma && progresso < 1 && formaPousada) {
          gravar(B, nuvemForma3d());
          gravar(B, aplicarForma(B.pos.array, B.cor.array, poseAlvoForma()));
        } else if (naForma && progresso >= 1) gravar(B, nuvemForma3d());
        uniformsDaForma();
        if (naForma) { desenhar(); seguir(); }
      });
    }
  } catch (erro) { destruir(); throw erro; } // nasceu quebrado: não deixa contexto para trás
  if (g.addEventListener) g.addEventListener('resize', aoRedimensionar);
  if (g.document && g.document.addEventListener) g.document.addEventListener('visibilitychange', aoVisibilidade);
  if (midia) {
    if (midia.addEventListener) { midia.addEventListener('change', aoMovimento); soltarMovimento = () => midia.removeEventListener('change', aoMovimento); }
    else if (midia.addListener) { midia.addListener(aoMovimento); soltarMovimento = () => midia.removeListener(aoMovimento); }
  }
  observador = typeof g.ResizeObserver === 'function' ? new g.ResizeObserver(aoRedimensionar) : null;
  if (observador) observador.observe(canvas);

  return {
    modo: '3d',
    forma() {
      cena = { tipo: 'forma' };
      irPara(TEMPO.VOLTAR);
    },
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
