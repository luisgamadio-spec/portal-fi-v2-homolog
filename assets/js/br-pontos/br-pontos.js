// br-pontos.js — motor de pontos do Brabus Resultados: "o carro é feito dos resultados".
// Módulo ES sem dependência além do three.js do Portal (assets/js/vendor/three-0.160.0/three.module.min.js).
// Feito para ser copiado em assets/js/br-pontos/ junto com br-pontos-carros.js (nuvens de pontos dos carros).
// Toda a animação roda na placa de vídeo: atributos de origem e destino + progresso por uniform.
// A CPU só monta os alvos no começo de cada transição.
import * as THREE from '../vendor/three-0.160.0/three.module.min.js';
import { DADOS_CARROS } from './br-pontos-carros.js?v=9ee9c27895';

export const VERSAO = '1.0.0';

// ---------- utilidades ----------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const pct = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + '%';
const inteiro = v => Math.round(v).toLocaleString('pt-BR');
const shareDe = o => (o.v > 0 ? o.f / o.v * 100 : 0);
const pct1 = (f, v) => (v > 0 ? Math.round(f / v * 1000) / 10 : 0);   // o share com 1 casa, como aparece na tela
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function repartir(total, pesos) {        // divide um inteiro em partes inteiras proporcionais (soma exata)
  const s = pesos.reduce((a, b) => a + b, 0) || 1;
  const ex = pesos.map(p => p / s * total), base = ex.map(Math.floor);
  const falta = total - base.reduce((a, b) => a + b, 0);
  const ord = ex.map((e, i) => [e - base[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < falta; k++) base[ord[k % ord.length][1]]++;
  return base;
}
const R2 = (n, o = 0) => { const g = 1.32471795724474602596; return [((0.5 + (n + o) / g) % 1), ((0.5 + (n + o) / (g * g)) % 1)]; };
const mediana = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// ---------- nuvens dos carros (decodificadas uma vez, compartilhadas) ----------
const POOLS = {};
function pool(nome) {
  if (POOLS[nome]) return POOLS[nome];
  const M = DADOS_CARROS.M, bin = atob(DADOS_CARROS[nome]);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const P = new Int16Array(u8.buffer, 0, 3 * M), Nn = new Int8Array(u8.buffer, 6 * M, 3 * M), part = new Uint8Array(u8.buffer, 9 * M, M);
  const pos = new Float32Array(3 * M), nor = new Float32Array(3 * M);
  for (let i = 0; i < 3 * M; i++) { pos[i] = P[i] * 3 / 32767; nor[i] = Nn[i] / 127; }
  for (let i = 0; i < M; i++) pos[3 * i + 1] -= 0.88;      // centro vertical do carro na origem
  return (POOLS[nome] = { M, pos, nor, part: Uint8Array.from(part), rank: {} });
}
// ordem do vermelho: de baixo para cima, como o nível de um tanque (o share enche o carro); superfície levemente ondulada
function rankVermelho(pl, N) {
  if (pl.rank[N]) return pl.rank[N];
  const key = new Float32Array(N), idx = new Uint32Array(N);
  for (let i = 0; i < N; i++) { key[i] = pl.pos[3 * i + 1] + 0.035 * Math.sin(pl.pos[3 * i] * 2.2) + 0.02 * Math.sin(pl.pos[3 * i + 2] * 3.1); idx[i] = i; }
  idx.sort((a, b) => key[a] - key[b]);
  const r = new Float32Array(N), ks = new Float32Array(N);
  for (let k = 0; k < N; k++) { r[idx[k]] = k; ks[k] = key[idx[k]]; }
  (pl.chaves || (pl.chaves = {}))[N] = ks;   // chaves em ordem: para achar quantos pontos ficam abaixo de um nível
  return (pl.rank[N] = r);
}

const VERT = `
attribute vec3 aFrom; attribute vec3 aFromN; attribute vec3 aToN; attribute vec4 aFromP; attribute vec4 aToP; attribute vec4 aSeed; attribute float aKey;
uniform mat4 uFromM; uniform mat4 uToM;
uniform float uT, uStag, uSpread, uCurve, uTime, uPx, uSize, uRedKF, uRedKT, uHead, uScanX, uScanAmt, uLoose, uPass, uBias, uTouchAmt, uAspect, uDist, uFade, uEsc, uRefl, uFloor, uSurf, uN;
uniform vec2 uTouch; uniform vec3 uKey3; uniform float uDbg; uniform vec4 uRoda;
varying vec3 vCol; varying float vA;
uniform float uOut;
float ease(float t){ return uOut > 0.5 ? 1.0 - pow(1.0 - t, 3.0) : (t < 0.5 ? 4.0*t*t*t : 1.0 - pow(-2.0*t + 2.0, 3.0)*0.5); }
float brilho(float p){
  if (p < 0.5) return 0.70;  // lataria
  if (p < 1.5) return 0.30;  // vidro
  if (p < 2.5) return 0.50;  // pneu
  if (p < 3.5) return 1.05;  // aro
  if (p < 4.5) return 1.00;  // farol
  if (p < 5.5) return 0.80;  // lanterna
  if (p < 6.5) return 0.78;  // grade
  if (p < 7.5) return 1.30;  // vinco
  if (p < 8.5) return 0.17;  // caixa de roda / moldura
  if (p < 9.5) return 0.86;  // gráfico
  if (p < 10.5) return 0.30; // contexto
  return 1.0;                // destaque
}
float tam(float p){
  if (p < 0.5) return 1.0; if (p < 1.5) return 0.9; if (p < 2.5) return 1.05; if (p < 3.5) return 1.0;
  if (p < 4.5) return 1.0; if (p < 8.5) return 1.0; if (p < 9.5) return 1.0; if (p < 10.5) return 0.85; return 1.25;
}
void main(){
  float t = clamp(uT*(1.0 + uStag) - aKey*uStag, 0.0, 1.0);
  float e = ease(t);
  vec3 af = aFrom, at = position, nf0 = aFromN, nt0 = aToN;
  float altura = 0.0;
  if (uPass > 1.5 && uPass < 2.5) { // reflexo no chão: os mesmos pontos espelhados (só nas vistas do carro)
    if (uRefl < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
    altura = mix(aFrom.y, position.y, e) - uFloor;
    af.y = 2.0*uFloor - af.y; at.y = 2.0*uFloor - at.y; nf0.y = -nf0.y; nt0.y = -nt0.y;
  }
  vec3 pf = (uFromM*vec4(af, 1.0)).xyz;
  vec3 pt = (uToM*vec4(at, 1.0)).xyz;
  vec3 p = mix(pf, pt, e);
  float arc = sin(3.14159265*e);
  vec3 rnd = aSeed.yzw - 0.5;
  vec3 dd = pt - pf; float L = length(dd);
  p += rnd*uSpread*arc*(0.25*uEsc + 0.22*L);
  vec3 perp = vec3(-dd.y, dd.x, 0.0)/(length(dd.xy) + 1e-4);
  p += perp*uCurve*arc*L*0.28;
  p += rnd*uLoose*uEsc*(0.09 + 0.05*sin(uTime*1.7 + aSeed.x*40.0));
  float surf = 0.0;   // superfície do tanque: os pontos em volta do nível do share brilham e ondulam
  if (uSurf > 0.001 && uRedKT > 0.5 && uRedKT < uN - 0.5) { float dk = (aToP.z - uRedKT)/(uN*0.022 + 1.0); surf = exp(-dk*dk)*uSurf*e; }
  p.y += surf*uEsc*0.026*sin(uTime*2.4 + p.x*6.0/uEsc + aSeed.x*1.5);
  float band = 0.0;
  if (uScanAmt > 0.001) {
    float q = (p.x - uScanX)/(0.42*uEsc); band = exp(-q*q)*uScanAmt;
    p.x -= band*0.12*uEsc; p.y += band*0.025*uEsc*sin(uTime*9.0 + aSeed.x*60.0);
  }
  vec4 mv = viewMatrix*vec4(p, 1.0);
  if (uTouchAmt > 0.001) {
    vec4 c = projectionMatrix*mv; vec2 nd = c.xy/c.w;
    vec2 dv = (nd - uTouch)*vec2(uAspect, 1.0); float r2 = dot(dv, dv);
    float f = uTouchAmt*exp(-r2/0.016);
    vec2 dir = dv/(sqrt(r2) + 1e-4);
    mv.xy += dir*f*uEsc*0.5*(0.7 + 0.6*aSeed.x);
    mv.z += f*uEsc*(aSeed.y - 0.3)*0.6;
  }
  float pF = aFromP.y, pT = aToP.y;
  float cull = mix(step(pF, 8.5), step(pT, 8.5), e);
  vec3 nW = normalize(mix(mat3(uFromM)*nf0, mat3(uToM)*nt0, e) + vec3(1e-5));
  vec3 nV = normalize(mat3(viewMatrix)*nW);
  vec3 vd = normalize(-mv.xyz);
  float facing = dot(nV, vd);
  float alpha = mix(aFromP.x, aToP.x, e);
  alpha *= mix(1.0, smoothstep(-0.10, 0.30, facing), cull);
  float roda = mix(step(1.5, pF)*step(pF, 3.5), step(1.5, pT)*step(pT, 3.5), e);
  vec2 dArco = vec2(min(abs(at.x - uRoda.x), abs(at.x - uRoda.y)), at.y - uRoda.z);
  roda = max(roda, e*step(length(dArco), uRoda.w)*step(0.45, abs(at.z)));   // caixas de roda do lado de lá também
  if (roda > 0.01) { // rodas do lado de lá ficam escondidas atrás da carroceria
    vec3 lw = normalize(mix(mat3(uFromM)*vec3(0.0, 0.0, sign(af.z)), mat3(uToM)*vec3(0.0, 0.0, sign(at.z)), e));
    float fl = dot(normalize(mat3(viewMatrix)*lw), vd);
    alpha *= mix(1.0, smoothstep(-0.22, -0.02, fl), roda*cull);
  }
  float lam = max(dot(nW, uKey3), 0.0);
  float rim = pow(1.0 - clamp(abs(facing), 0.0, 1.0), 2.0);
  float up = max(nW.y, 0.0);
  float shade = mix(1.0, 0.56 + 0.42*lam + 0.55*rim + 0.95*rim*up + 0.28*up*up, cull);
  float pneu = mix(step(1.5, pF)*step(pF, 2.5), step(1.5, pT)*step(pT, 2.5), e);
  shade = mix(shade, max(shade, 0.85), pneu);
  float b = mix(brilho(pF), brilho(pT), e);
  float farol = mix(step(3.5, pF)*step(pF, 4.5), step(3.5, pT)*step(pT, 4.5), e);
  b = mix(b, mix(0.45, 1.75, uHead), farol);
  float red = mix(step(aFromP.z, uRedKF - 0.5), step(aToP.z, uRedKT - 0.5), e);
  float emph = mix(aFromP.w, aToP.w, e);
  vec3 col = mix(vec3(0.88, 0.90, 0.95), vec3(1.0, 0.07, 0.15), red);
  col = mix(col, vec3(1.0, 0.97, 0.90), farol*uHead*(1.0 - red));
  b = mix(b, max(b, 0.80), red);
  col = mix(col, vec3(1.0, 0.62, 0.58), surf*0.65);
  b += surf*(1.05 + 0.35*sin(uTime*3.1 + aSeed.y*20.0));
  b *= mix(1.0, mix(0.62, 1.25, red), uSurf);   // tanque: a parte cheia acende, a vazia recua
  b *= shade;
  b += band*1.1;
  b *= 1.0 + emph*0.9;
  float z = -mv.z; float dz = z - uDist;
  float fog = clamp((dz + 0.6)/5.5, 0.0, 1.0);
  float blur = 1.0 + abs(dz)*0.07;
  alpha *= (1.0 - 0.55*fog)/(blur*blur);
  alpha *= uFade;
  float sz = uSize*mix(tam(pF), tam(pT), e)*(uDist/z)*blur*(1.0 + farol*uHead*0.25 + emph*0.35 + band*0.6 + surf*0.55 + red*uSurf*0.22);
  vCol = col*b; vA = alpha;
  if (uDbg > 0.0 && abs(pT - uDbg) < 0.5) { vCol = vec3(3.0, 0.0, 0.0); vA = 1.0; }
  if (uPass > 2.5) { // bloom contido: só os pontos dos faróis, grandes e bem fracos
    if (farol < 0.5 || uHead < 0.02 || alpha < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
    vA = 0.016*uHead*alpha; vCol = vec3(1.0, 0.96, 0.90); sz = min(sz*5.5, 32.0);
  } else if (uPass > 1.5) { float rf = 1.0 - smoothstep(0.0, 0.28, altura); vA = alpha*uRefl*0.16*rf*rf; vCol = col*b*0.9; }
  if (uPass < 0.5) {
    if (alpha < 0.1 || cull < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
    mv.z -= uBias*uEsc; sz *= 5.0;
  }
  gl_Position = projectionMatrix*mv;
  gl_PointSize = max(sz*uPx, 1.0);
}`;
const FRAG = `
uniform float uPass; varying vec3 vCol; varying float vA;
void main(){
  vec2 c = gl_PointCoord - 0.5; float d = dot(c, c)*4.0;
  if (d > 1.0) discard;
  if (uPass < 0.5) { gl_FragColor = vec4(0.0); return; }
  float a = uPass > 2.5 ? vA*exp(-d*3.2) : vA*(1.0 - d)*(1.0 - d*0.35);
  gl_FragColor = vec4(vCol*a, 1.0);
}`;

const CSS = `
.brp{position:relative;overflow:hidden;touch-action:none;cursor:grab;-webkit-tap-highlight-color:transparent}
.brp.brp-arrastando{cursor:grabbing}
.brp-cena{position:absolute;inset:0;width:100%;height:100%;display:block}
.brp-2d{position:absolute;inset:0}
.brp-2d svg{width:100%;height:100%;display:block}
.brp-2d text{font-family:var(--fonte-rotulo,'Titillium Web',system-ui,sans-serif);fill:#f3f4f6}
.brp-rotulos{position:absolute;inset:0;pointer-events:none}
.brp-rot{position:absolute;font-family:var(--fonte-rotulo,'Titillium Web',system-ui,sans-serif);white-space:nowrap;transition:opacity .35s ease;line-height:1.15;color:#f3f4f6}
.brp-rot.brp-oculto{opacity:0}
.brp-rot .n{font-family:var(--fonte-numero,'Titillium Web',system-ui,sans-serif);font-variant-numeric:tabular-nums;font-weight:600}
.brp-rot .v{color:var(--brp-vermelho-texto,#ff4052)}
.brp-rot .c{color:var(--brp-cinza,#a9aeb6);font-weight:400}
.brp-rot.nome{font-size:15px;font-weight:600;text-align:center}
.brp-rot.valor{font-size:17px;text-align:center}
.brp-rot.grande{font-size:24px}
.brp-rot.centro{text-align:center}
.brp-rot.dica{font-size:14px;color:var(--brp-cinza,#a9aeb6)}
.brp-alvo{position:absolute;background:none;border:0;padding:0;cursor:pointer;pointer-events:auto;border-radius:8px}
.brp-alvo:focus-visible{outline:1px solid rgba(255,255,255,.5)}
.brp-alvo.sel{box-shadow:inset 0 0 0 1px rgba(255,64,82,.55)}
@media (min-width:900px){.brp-rot.nome{font-size:16px}.brp-rot.valor{font-size:19px}.brp-rot.grande{font-size:34px}.brp-rot.dica{font-size:15px}}
@media (max-width:899px){.brp-rot.nome{font-size:14px}.brp-rot.valor{font-size:15px}.brp-rot.small{font-size:13px}}
@media (prefers-reduced-motion:reduce){.brp-rot{transition:none}}
`;
function injetarCss() {
  if (document.getElementById('brp-css')) return;
  const s = document.createElement('style'); s.id = 'brp-css'; s.textContent = CSS; document.head.appendChild(s);
}

const FOV = 26, DIST = 12;
// eixos das rodas no espaço do carro (x1, x2, y do centro, raio da caixa) — para esconder as rodas do lado de lá
const RODAS = DADOS_CARROS.rodas || { picape: [1.68, -1.42, -0.435, 0.68], suv: [1.32, -1.38, -0.435, 0.68] };

/**
 * Cria o palco de pontos dentro de `container` (o container define o tamanho; os textos ficam fora dele).
 * opcoes: { perfil, reduzido, pontos, niveis, meta, celular, rotulos, onToque, onAviso, onQualidade }
 */
export function criarPalco(container, opcoes = {}) {
  injetarCss();
  // integração com a tela real: op.duracao (ms; ex. 900) vale para todas as transições, op.easing 'out' = ease-out,
  // op.fundo = canvas atrás do DOM (só recebe toque quando o carro está girando), op.rotulos false = a tela desenha os textos.
  const op = Object.assign({ perfil: 'gerente', rotulos: true }, opcoes);
  const REDUZ = op.reduzido ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CELULAR = op.celular ?? (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820);
  const NIVEIS = op.niveis || [64000, 40000, 24000, 12000];
  let nivel = CELULAR ? 2 : 0;
  const FIXO = op.pontos || 0;
  let N = FIXO || NIVEIS[nivel];
  const META = op.meta || (CELULAR ? 40 : 55);
  let dprMax = 2;
  const ouv = { toque: [], aviso: [], qualidade: [] };
  const emitir = (ev, x) => { for (const f of ouv[ev]) { try { f(x); } catch (e) { console.error(e); } } };
  if (op.onToque) ouv.toque.push(op.onToque);
  if (op.onAviso) ouv.aviso.push(op.onAviso);
  if (op.onQualidade) ouv.qualidade.push(op.onQualidade);

  // ---------- DOM ----------
  container.classList.add('brp');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const canvas = document.createElement('canvas'); canvas.className = 'brp-cena'; canvas.setAttribute('aria-hidden', 'true');
  const box2d = document.createElement('div'); box2d.className = 'brp-2d'; box2d.hidden = true;
  const camadaRot = document.createElement('div'); camadaRot.className = 'brp-rotulos';
  container.append(canvas, box2d, camadaRot);

  // ---------- three ----------
  let renderer = null;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false }); } catch (e) { renderer = null; }
  const cam = new THREE.PerspectiveCamera(FOV, 1, 1, 60);
  cam.position.set(0, 0, DIST); cam.lookAt(0, 0, 0);
  const scene = new THREE.Scene();
  const geo = new THREE.BufferGeometry();
  const A = {};
  const U = {
    uFromM: { value: new THREE.Matrix4() }, uToM: { value: new THREE.Matrix4() },
    uT: { value: 1 }, uStag: { value: 0.5 }, uSpread: { value: 0 }, uCurve: { value: 0 }, uTime: { value: 0 },
    uPx: { value: 1 }, uSize: { value: 2 }, uRedKF: { value: 0 }, uRedKT: { value: 0 }, uHead: { value: 0 },
    uScanX: { value: 0 }, uScanAmt: { value: 0 }, uLoose: { value: 0 }, uPass: { value: 1 }, uBias: { value: 0.13 },
    uTouch: { value: new THREE.Vector2(9, 9) }, uTouchAmt: { value: 0 }, uAspect: { value: 1 }, uDist: { value: DIST },
    uFade: { value: 1 }, uEsc: { value: 1 }, uRefl: { value: 0 }, uFloor: { value: -0.88 }, uSurf: { value: 0 }, uN: { value: N }, uDbg: { value: op.dbgParte || 0 },
    uKey3: { value: new THREE.Vector3(0.35, 0.82, 0.45).normalize() }, uRoda: { value: new THREE.Vector4(0, 0, 0, 0) }, uOut: { value: op.easing === 'out' ? 1 : 0 },
  };
  let ptsRef = null, ptsBloom = null;
  const mats = [];
  if (renderer) {
    const mk = (uPass, extra) => { const m = new THREE.ShaderMaterial(Object.assign({ vertexShader: VERT, fragmentShader: FRAG, uniforms: Object.assign({}, U, { uPass: { value: uPass } }) }, extra)); mats.push(m); return m; };
    const add = (m, ordem) => { const p = new THREE.Points(geo, m); p.frustumCulled = false; p.renderOrder = ordem; scene.add(p); return p; };
    add(mk(0, { colorWrite: false, depthWrite: true, depthTest: true }), 0);                                   // profundidade (esconde o lado de trás)
    add(mk(1, { transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending }), 1); // cor
    ptsRef = add(mk(2, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), 2);   // reflexo no chão
    ptsBloom = add(mk(3, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), 3); // brilho dos faróis
    if (op.semReflexo) ptsRef.visible = false;
    renderer.setClearColor(0x000000, 1);
  }
  const GPU = (() => { if (!renderer) return 'sem WebGL'; const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })();

  const cur = { pool: null, poolIdx: null, grp: null, layout: null, layoutAnterior: null, receita: null };
  function alocar() {
    const mk = (nome, k) => { A[nome] = new Float32Array(N * k); const at = new THREE.BufferAttribute(A[nome], k); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(nome, at); };
    mk('aFrom', 3); mk('position', 3); mk('aFromN', 3); mk('aToN', 3); mk('aFromP', 4); mk('aToP', 4); mk('aSeed', 4); mk('aKey', 1);
    for (let i = 0; i < N * 4; i++) A.aSeed[i] = Math.random();
    geo.attributes.aSeed.needsUpdate = true;
    cur.poolIdx = new Int32Array(N); cur.pool = null; cur.grp = new Int32Array(N);
  }
  const atualizarAtributos = () => { for (const k of ['aFrom', 'position', 'aFromN', 'aToN', 'aFromP', 'aToP', 'aKey']) geo.attributes[k].needsUpdate = true; };

  // ---------- tamanho e câmera ----------
  let W = 1, H = 1, ppw = 1;
  function medir() {
    const r = container.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    ppw = H / (2 * DIST * Math.tan(FOV * Math.PI / 360));
    if (!renderer) return;
    const dpr = Math.min(devicePixelRatio || 1, dprMax);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    U.uPx.value = dpr; U.uAspect.value = W / H;
    cam.aspect = W / H; cam.updateProjectionMatrix();
    U.uSize.value = tamanhoPonto();
    U.uEsc.value = W / ppw / 7;
    if (!enqAnim) Object.assign(enq, alvoQuadro());
  }
  // região do carro: o palco inteiro (padrão) ou a região pedida em enquadrar() (px do container)
  let regiao = null;
  function alvoQuadro() {
    if (!regiao) return { s: Math.min(0.80 * W / (5.6 * ppw), 0.50 * H / (1.95 * ppw)), cx: 0, cy: 0.06 * H / ppw };
    const q = regiao, mx = q.w * 0.06, my = q.h * 0.06;
    const s = Math.min((q.w - 2 * mx) / (5.6 * ppw), (q.h - 2 * my) / (2.25 * ppw));   // 2,25: altura + reflexo no chão
    const [cx, cy] = px2w(q.x + q.w / 2, q.y + q.h / 2);
    return { s, cx, cy: cy + 0.12 * s };
  }
  const enq = { s: 1, cx: 0, cy: 0 };
  let enqAnim = null;
  const escalaCarro = () => alvoQuadro().s;
  function tamanhoPonto() { const s = escalaCarro(), area = (5.3 * s * ppw) * (1.8 * s * ppw); return clamp(Math.sqrt(area * 1.2 / N), 1.3, 3.6); }
  const px2w = (x, y) => [(x - W / 2) / ppw, -(y - H / 2) / ppw];

  const vista = { yaw: -0.62, pitch: 0.16, pitchBase: 0.16, vy: 0, vp: 0 };
  function matrizCarro(yaw, pitch, s, cx = 0, cy = 0) {
    const m = new THREE.Matrix4(), r1 = new THREE.Matrix4().makeRotationY(yaw), r2 = new THREE.Matrix4().makeRotationX(pitch);
    m.makeTranslation(cx, cy, 0).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(r2).multiply(r1);
    return m;
  }

  // ---------- grupos (para só os pontos de um item se moverem) ----------
  const GRP = new Map();
  const gid = id => { if (id == null) return 0; if (!GRP.has(id)) GRP.set(id, GRP.size + 1); return GRP.get(id); };

  class Vagas {
    constructor() { this.pos = new Float32Array(3 * N); this.nor = new Float32Array(3 * N); this.prm = new Float32Array(4 * N); this.red = new Uint8Array(N); this.fill = new Float32Array(N); this.grp = new Int32Array(N); this.n = 0; }
    add(x, y, z, alpha, part, red, emph = 0, fill = 0, nx = 0, ny = 0, nz = 1, g = 0) {
      const i = this.n++;
      this.pos[3 * i] = x; this.pos[3 * i + 1] = y; this.pos[3 * i + 2] = z;
      this.nor[3 * i] = nx; this.nor[3 * i + 1] = ny; this.nor[3 * i + 2] = nz;
      this.prm[4 * i] = alpha; this.prm[4 * i + 1] = part; this.prm[4 * i + 3] = emph;
      this.red[i] = red ? 1 : 0; this.fill[i] = fill; this.grp[i] = g;
      return i;
    }
    fechar() {   // ranks do vermelho: vermelhos primeiro, na ordem de preenchimento
      if (this.n !== N) console.warn('br-pontos: vagas', this.n, 'de', N);
      while (this.n < N) this.add(0, 0, -30, 0, 10, false);   // nunca deixa ponto sem vaga
      const idx = []; let K = 0;
      for (let i = 0; i < this.n; i++) if (this.red[i]) { idx.push(i); K++; }
      const kk = new Float64Array(idx.length);
      for (let n = 0; n < idx.length; n++) kk[n] = Math.round(this.fill[idx[n]] * 1e4) * 131072 + idx[n];
      kk.sort();
      for (let k = 0; k < kk.length; k++) this.prm[4 * (kk[k] % 131072) + 2] = k;
      for (let i = 0; i < this.n; i++) if (!this.red[i]) this.prm[4 * i + 2] = 1e9;
      this.K = K;
      return this;
    }
  }

  // ---------- estado dos dados ----------
  const est = { carro: 'picape', sharePct: null, base: null, sel: [] };
  const kDe = (f, v) => Math.round(N * pct1(f, v) / 100);
  // carro-tanque: o nível do vermelho fica na ALTURA do share (44,8% = 44,8% da altura do carro, do chão ao teto); K = pontos abaixo do nível
  const Kcarro = () => {
    if (est.sharePct == null) return 0;
    const pl = pool(est.carro); rankVermelho(pl, N); const ks = pl.chaves[N], p = clamp(est.sharePct / 100, 0, 1);
    if (p <= 0) return 0; if (p >= 1) return N;
    const nivel = ks[0] + p * (ks[N - 1] - ks[0]); let a = 0, b = N;
    while (a < b) { const m = (a + b) >> 1; if (ks[m] < nivel) a = m + 1; else b = m; }
    return a;
  };
  function contasBase() {      // pontos e vermelhos por item da base (os mesmos em todas as vistas: identidade dos pontos)
    const b = est.base, totV = b.itens.reduce((a, i) => a + i.v, 0), totF = b.itens.reduce((a, i) => a + i.f, 0);
    const K = kDe(totF, totV), cont = repartir(N, b.itens.map(i => i.v)), reds = repartir(K, b.itens.map(i => i.f));
    for (let i = 0; i < cont.length; i++) if (reds[i] > cont[i]) reds[i] = cont[i];
    return { totV, totF, K, cont, reds, idx: id => b.itens.findIndex(i => i.id === id) };
  }
  const valorTxt = it => it.valorTxt ?? `<span class="n v">${pct(shareDe(it))}</span>`;
  const subTxt = (it, comF) => it.subTxt ?? (comF ? `${it.v} vendas · ${it.f} fin.` : `${it.v} vendas`);

  // ---------- formas ----------
  function layoutCarro(nome, K) {
    const pl = pool(nome), rk = rankVermelho(pl, N), v = new Vagas();
    // todos os pontos do carro têm ordem de vermelho (rank); o share só move o limite K (uRedKT) — sem refazer a forma
    for (let i = 0; i < N; i++) v.add(pl.pos[3 * i], pl.pos[3 * i + 1], pl.pos[3 * i + 2], 1, pl.part[i], true, 0, rk[i], pl.nor[3 * i], pl.nor[3 * i + 1], pl.nor[3 * i + 2]);
    v.fechar(); v.K = K;
    if (!enqAnim) Object.assign(enq, alvoQuadro());
    return { tipo: 'carro', carro: nome, vagas: v, pool: nome, rotativo: true, K: v.K, Kvis: v.K,
      mat: () => matrizCarro(vista.yaw, vista.pitch, enq.s, enq.cx, enq.cy), rotulos: [], alvos: [] };
  }
  function layoutNuvem() {
    const v = new Vagas(), hw = W / ppw / 2, hh = H / ppw / 2;
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      v.add(Math.cos(a) * r * hw * 0.98, Math.sin(a) * r * hh * 0.9, (Math.random() - 0.6) * 5, 0.35 + Math.random() * 0.3, 9, false);
    }
    return { tipo: 'nuvem', vagas: v.fechar(), K: 0, Kvis: 0, mat: null, rotulos: [], alvos: [] };
  }
  // barras: itens numa área em px; cont/reds já repartidos; grupo de cada barra = id do item (ou grupoFixo)
  function barras(v, itens, area, orient, cont, reds, { vmax, sel = [], dimOutros = false, grupoFixo } = {}) {
    vmax = vmax || Math.max(...itens.map(i => i.v));
    const out = [];
    itens.forEach((it, b) => {
      const n = cont[b], r = Math.min(reds[b], n);
      let x0, y0, bw, bh;
      if (orient === 'v') {
        const slot = area.w / itens.length; bw = Math.min(slot * 0.58, area.bwMax || 120); bh = Math.max(2, area.h * it.v / vmax);
        const cx = area.x + slot * (b + 0.5); x0 = cx - bw / 2; y0 = area.y + area.h - bh;
        out.push({ it, x: cx, topo: y0, base: area.y + area.h, bw, bh, rect: { x: area.x + slot * b, y: area.y, w: slot, h: area.h } });
      } else {
        const slot = area.h / itens.length; bh = Math.min(slot * 0.42, area.bhMax || 22); bw = Math.max(2, area.w * it.v / vmax);
        const cy = area.y + slot * (b + 0.5); x0 = area.x; y0 = cy - bh / 2;
        out.push({ it, y: cy, fim: area.x + bw, bw, bh, rect: { x: 0, y: area.y + slot * b, w: area.x + area.w, h: slot } });
      }
      const dep = Math.min(bw, bh) * 0.45 / ppw;
      const passo = Math.sqrt(bw * bh / Math.max(1, n)) * 1.2;
      const isSel = sel.includes(it.id), a = dimOutros && !isSel ? 0.45 : 1, em = isSel ? 0.6 : 0, g = gid(grupoFixo ?? it.id);
      for (let j = 0; j < n; j++) {
        const u = Math.random(), w2 = Math.random();   // aleatório na largura: sem faixas diagonais
        const f = (j + 0.15 + 0.7 * Math.random()) / n;
        const jx = (Math.random() - 0.5) * passo, jy = (Math.random() - 0.5) * passo;   // jitter do tamanho do espaçamento: sem hachura
        const px = clamp((orient === 'v' ? x0 + u * bw : x0 + f * bw) + jx, x0, x0 + bw), py = clamp((orient === 'v' ? y0 + bh - f * bh : y0 + u * bh) + jy, y0, y0 + bh);
        const [wx, wy] = px2w(px, py);
        v.add(wx, wy, (w2 - 0.5) * dep, a, 9, j < r, em, f + b * 1e-4, 0, 0, 1, g);
      }
    });
    return out;
  }
  // faixa de contexto (os outros itens), fina e apagada, sempre fora das áreas de texto
  function faixaContexto(v, itens, cont, reds, y, x0, x1) {
    const tot = cont.reduce((a, b) => a + b, 0) || 1, th = 7; let x = x0;
    itens.forEach((it, b) => {
      const n = cont[b], r = Math.min(reds[b], n), w = (x1 - x0) * n / tot, g = gid(it.id);
      for (let j = 0; j < n; j++) {
        const [u, w2] = R2(j, 3 + b * 17), f = (j + Math.random()) / n;
        const [wx, wy] = px2w(x + f * w, y - th / 2 + u * th);
        v.add(wx, wy, (w2 - 0.5) * 0.04, 0.55, 10, j < r, 0, f + b, 0, 0, 1, g);
      }
      x += w;
    });
    return { tot: itens.reduce((a, i) => a + i.v, 0) };
  }
  const largo = () => W >= 560;

  function formaBarras(d) {
    est.base = { itens: d.itens, rotulo: d.rotulo };
    const c = contasBase(), v = new Vagas(), sel = d.sel || [], rot = [], alvos = [];
    const aria = it => `${it.nome}: ${it.v} vendas, ${it.f} financiadas, share ${pct(shareDe(it))}`;
    if (largo() && !d.horizontal) {
      const area = { x: 12, y: 54, w: W - 24, h: H - 54 - 64, bwMax: 92 };
      for (const b of barras(v, d.itens, area, 'v', c.cont, c.reds, { sel, dimOutros: sel.length > 0 })) {
        rot.push({ id: b.it.id, tipo: 'valor', x: b.x, y: b.topo - 8, cls: 'valor', ax: 'c', ay: 'b', html: valorTxt(b.it) });
        rot.push({ id: b.it.id, tipo: 'nome', x: b.x, y: b.base + 10, cls: 'nome', ax: 'c', ay: 't', html: `${esc(b.it.nome)}<br><span class="c n">${subTxt(b.it)}</span>` });
        alvos.push({ id: b.it.id, ...b.rect, h: b.rect.h + 52, aria: aria(b.it) });
      }
      rot.push({ tipo: 'dica', x: 12, y: 8, cls: 'dica', ax: 'l', ay: 't', html: d.dica ?? 'Altura = vendas do mês · <span class="v">vermelho = financiadas</span>' });
    } else {
      const nomeW = 104, valW = 58, area = { x: nomeW, y: 8, w: W - nomeW - valW - 8, h: H - 16, bhMax: 20 };
      for (const b of barras(v, d.itens, area, 'h', c.cont, c.reds, { sel, dimOutros: sel.length > 0 })) {
        rot.push({ id: b.it.id, tipo: 'nome', x: nomeW - 10, y: b.y, cls: 'nome small', ax: 'r', ay: 'c', html: `${esc(b.it.nome)}<br><span class="c n">${subTxt(b.it)}</span>`, style: 'text-align:right;font-size:13px' });
        rot.push({ id: b.it.id, tipo: 'valor', x: b.fim + 8, y: b.y, cls: 'valor', ax: 'l', ay: 'c', html: valorTxt(b.it) });
        alvos.push({ id: b.it.id, ...b.rect, aria: aria(b.it) });
      }
    }
    return { tipo: 'barras', vagas: v.fechar(), K: c.K, Kvis: c.K, mat: null, rotulos: rot, alvos };
  }
  function formaTabela(d) { return Object.assign(formaBarras(Object.assign({}, d, { horizontal: true })), { tipo: 'tabela' }); }

  function formaDetalhe(id, d) {
    const c = contasBase(), i = c.idx(id), L = est.base.itens[i], v = new Vagas();
    const outrosI = est.base.itens.map((_, k) => k).filter(k => k !== i), outros = outrosI.map(k => est.base.itens[k]);
    const nL = c.cont[i], kL = c.reds[i], filhos = d.itens;
    const contF = repartir(nL, filhos.map(x => x.v)), redsF = repartir(kL, filhos.map(x => x.f));
    for (let k = 0; k < contF.length; k++) if (redsF[k] > contF[k]) { const sobra = redsF[k] - contF[k]; redsF[k] = contF[k]; redsF[(k + 1) % contF.length] += sobra; }
    const rot = [], rodape = 46;
    if (largo()) {
      const area = { x: 12, y: 54, w: W - 24, h: H - 54 - 62 - rodape, bwMax: 110 };
      for (const b of barras(v, filhos, area, 'v', contF, redsF, { grupoFixo: id })) {
        rot.push({ id: b.it.id, tipo: 'valor', x: b.x, y: b.topo - 8, cls: 'valor', ax: 'c', ay: 'b', html: valorTxt(b.it) });
        rot.push({ id: b.it.id, tipo: 'nome', x: b.x, y: b.base + 10, cls: 'nome', ax: 'c', ay: 't', html: `${esc(b.it.nome)}<br><span class="c n">${subTxt(b.it, true)}</span>` });
      }
    } else {
      const nomeW = 124, valW = 58, area = { x: nomeW, y: 8, w: W - nomeW - valW - 8, h: H - 16 - rodape, bhMax: 22 };
      for (const b of barras(v, filhos, area, 'h', contF, redsF, { grupoFixo: id })) {
        rot.push({ id: b.it.id, tipo: 'nome', x: nomeW - 10, y: b.y, cls: 'nome small', ax: 'r', ay: 'c', html: `${esc(b.it.nome)}<br><span class="c n">${subTxt(b.it)}</span>`, style: 'text-align:right;font-size:13px' });
        rot.push({ id: b.it.id, tipo: 'valor', x: b.fim + 8, y: b.y, cls: 'valor', ax: 'l', ay: 'c', html: valorTxt(b.it) });
      }
    }
    const yF = H - 14;
    const fx = faixaContexto(v, outros, outrosI.map(k => c.cont[k]), outrosI.map(k => c.reds[k]), yF, 12, W - 12);
    rot.push({ tipo: 'dica', x: 12, y: yF - 10, cls: 'dica', ax: 'l', ay: 'b', html: d.contexto ?? `Outras ${outros.length} lojas · <span class="n">${fx.tot}</span> vendas` });
    return { tipo: 'detalhe', item: id, vagas: v.fechar(), K: c.K, Kvis: c.K, mat: null, rotulos: rot, alvos: [] };
  }

  function formaComparativo(a, b, d = {}) {
    const c = contasBase(), ia = c.idx(a), ib = c.idx(b), itens = [est.base.itens[ia], est.base.itens[ib]], v = new Vagas();
    const outrosI = est.base.itens.map((_, k) => k).filter(k => k !== ia && k !== ib), outros = outrosI.map(k => est.base.itens[k]);
    const mob = W < 560, rodape = mob ? 58 : 46, topo = mob ? 46 : 62, baixo = mob ? 64 : 66;
    const area = { x: W * 0.08, y: topo, w: W * 0.84, h: H - topo - baixo - rodape, bwMax: mob ? 92 : 150 };
    const rot = [];
    for (const br of barras(v, itens, area, 'v', [c.cont[ia], c.cont[ib]], [c.reds[ia], c.reds[ib]])) {
      rot.push({ id: br.it.id, tipo: 'valor', x: br.x, y: br.topo - 8, cls: 'valor grande', ax: 'c', ay: 'b', html: valorTxt(br.it) });
      rot.push({ id: br.it.id, tipo: 'nome', x: br.x, y: br.base + 10, cls: 'nome', ax: 'c', ay: 't', html: `${esc(br.it.nome)}<br><span class="c n">${subTxt(br.it, true)}</span>` });
    }
    rot.push({ tipo: 'dica', x: W / 2, y: area.y + area.h * 0.55, cls: 'dica centro', ax: 'c', ay: 'c', html: '×', style: 'font-size:22px;color:#7d838c' });
    const yF = H - 14;
    const fx = faixaContexto(v, outros, outrosI.map(k => c.cont[k]), outrosI.map(k => c.reds[k]), yF, 12, W - 12);
    rot.push({ tipo: 'dica', x: 12, y: yF - 10, cls: 'dica', ax: 'l', ay: 'b', html: d.contexto ?? `Outras ${outros.length} lojas · <span class="n">${fx.tot}</span> vendas` });
    return { tipo: 'comparativo', itens: [a, b], vagas: v.fechar(), K: c.K, Kvis: c.K, mat: null, rotulos: rot, alvos: [] };
  }

  function formaPodio(d) {
    if (d && d.itens) est.base = { itens: d.itens };
    const c = contasBase(), todos = est.base.itens.map((it, k) => ({ it, k }));
    const ord = [...todos].sort((x, y) => shareDe(y.it) - shareDe(x.it)), top = ord.slice(0, 3), outros = ord.slice(3);
    const pos = [top[1], top[0], top[2]];
    const v = new Vagas(), mob = W < 560, rodape = 46, topo = mob ? 46 : 64, baixo = mob ? 50 : 58;
    const H0 = H - topo - baixo - rodape, smax = shareDe(top[0].it);
    const wRaw = pos.map(p => p.it.v / Math.max(shareDe(p.it), 1)), wTot = wRaw.reduce((a, b) => a + b, 0);   // largura ∝ vendas/share → mesma densidade
    const larg = Math.min(W * 0.8, mob ? 330 : 560);
    let x = (W - larg) / 2; const rot = [];
    pos.forEach((p, b) => {
      const L = p.it, w = larg * wRaw[b] / wTot - 4, h = H0 * shareDe(L) / smax, n = c.cont[p.k], r = Math.min(c.reds[p.k], n), g = gid(L.id);
      for (let j = 0; j < n; j++) {
        const [u, w2] = R2(j, b * 53), f = (j + Math.random()) / n;
        const [wx, wy] = px2w(x + 2 + u * w, topo + H0 - f * h);
        v.add(wx, wy, (w2 - 0.5) * 0.3, 0.95, 9, j < r, 0, f, 0, 0, 1, g);
      }
      const lugar = p === top[0] ? '1º' : p === top[1] ? '2º' : '3º';
      rot.push({ id: L.id, tipo: 'valor', x: x + 2 + w / 2, y: topo + H0 - h - 8, cls: 'valor', ax: 'c', ay: 'b', html: `<span class="c">${lugar}</span> ${valorTxt(L)}` });
      rot.push({ id: L.id, tipo: 'nome', x: x + 2 + w / 2, y: topo + H0 + 8, cls: 'nome', ax: 'c', ay: 't', html: `${esc(L.nome)}<br><span class="c n">${subTxt(L)}</span>` });
      x += w + 4;
    });
    const yF = H - 14;
    const fx = faixaContexto(v, outros.map(o => o.it), outros.map(o => c.cont[o.k]), outros.map(o => c.reds[o.k]), yF, 12, W - 12);
    rot.push({ tipo: 'dica', x: 12, y: yF - 10, cls: 'dica', ax: 'l', ay: 'b', html: `Outras ${outros.length} lojas · <span class="n">${fx.tot}</span> vendas` });
    return { tipo: 'podio', vagas: v.fechar(), K: c.K, Kvis: c.K, mat: null, rotulos: rot, alvos: [] };
  }

  function formaLinha(d) {     // linha do tempo: colunas com largura ∝ vendas e vermelho até a altura do share
    const itens = d.itens, tv = itens.reduce((a, m) => a + m.v, 0), tf = itens.reduce((a, m) => a + m.f, 0);
    const K = kDe(tf, tv), cont = repartir(N, itens.map(m => m.v)), reds = repartir(K, itens.map(m => m.f));
    const v = new Vagas(), mob = W < 560, topo = mob ? 40 : 56, baixo = mob ? 40 : 48, gap = mob ? 6 : 12;
    const larg = W - 24 - gap * (itens.length - 1), H0 = H - topo - baixo;
    let x = 12; const rot = [];
    itens.forEach((m, b) => {
      const w = larg * m.v / tv, n = cont[b], r = Math.min(reds[b], n), g = gid('t:' + m.id);
      for (let j = 0; j < n; j++) {
        const [u, w2] = R2(j, b * 101), f = (j + Math.random()) / n;
        const [wx, wy] = px2w(x + u * w, topo + H0 - f * H0);
        v.add(wx, wy, (w2 - 0.5) * 0.12, 0.9, 9, j < r, 0, f, 0, 0, 1, g);
      }
      rot.push({ id: m.id, tipo: 'valor', x: x + w / 2, y: topo + H0 * (1 - shareDe(m) / 100) - 6, cls: 'valor', ax: 'c', ay: 'b', html: valorTxt(m) });
      rot.push({ id: m.id, tipo: 'nome', x: x + w / 2, y: topo + H0 + 8, cls: 'nome', ax: 'c', ay: 't', html: `${esc(m.nome)}<br><span class="c n">${m.v}</span>`, style: mob ? 'font-size:13px' : '' });
      x += w + gap;
    });
    rot.push({ tipo: 'dica', x: 12, y: 6, cls: 'dica', ax: 'l', ay: 't', html: d.dica ?? 'Largura = vendas · <span class="v">vermelho = financiadas</span>' });
    return { tipo: 'linha', vagas: v.fechar(), K, Kvis: K, mat: null, rotulos: rot, alvos: [] };
  }

  function formaAnel(d) {
    const v = new Vagas(), K = kDe(d.f, d.v), R = Math.min(W, H) * 0.40, r0 = R * 0.80;
    for (let i = 0; i < N; i++) {
      const f = (i + 0.5) / N, [u, w2] = R2(i, 11);
      const ang = Math.PI / 2 - f * Math.PI * 2, rr = Math.sqrt(r0 * r0 + u * (R * R - r0 * r0));
      const [wx, wy] = px2w(W / 2 + Math.cos(ang) * rr, H / 2 - Math.sin(ang) * rr);
      v.add(wx, wy, (w2 - 0.5) * 0.12, 0.95, 9, i < K, 0, f);
    }
    return { tipo: 'anel', vagas: v.fechar(), K, Kvis: K, mat: null, alvos: [],
      rotulos: [{ id: 'centro', tipo: 'valor', x: W / 2, y: H / 2, cls: 'valor grande centro', ax: 'c', ay: 'c', html: `<span class="n v">${pct(pct1(d.f, d.v))}</span><br><span class="c n" style="font-size:15px">${d.f} de ${d.v}</span>` }] };
  }

  function formaNumero(d) {    // um número: barra de 100% com o vermelho = parte; o número fica em texto acima
    const v = new Vagas(), K = kDe(d.f, d.v), mob = W < 560;
    const x0 = W * 0.08, bw = W * 0.84, bh = Math.min(H * 0.22, mob ? 70 : 110), y0 = H * 0.58 - bh / 2;
    const rr = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const [u, w2] = R2(i, 5), f = (i + Math.random()) / N;
      const [wx, wy] = px2w(x0 + f * bw, y0 + u * bh);
      v.add(wx, wy, (w2 - 0.5) * 0.2, 0.95, 9, i < K, 0, f);
      rr[i] = 1;
    }
    return { tipo: 'numero', vagas: v.fechar(), K, Kvis: K, mat: null, alvos: [], rotulos: [
      { id: 'numero', tipo: 'valor', x: W / 2, y: y0 - 14, cls: 'valor grande centro', ax: 'c', ay: 'b', html: d.valorTxt ?? `<span class="n v">${pct(pct1(d.f, d.v))}</span>` },
      { id: 'legenda', tipo: 'nome', x: W / 2, y: y0 + bh + 12, cls: 'nome centro', ax: 'c', ay: 't', html: d.subTxt ?? `<span class="c n">${d.f} de ${d.v}</span>` }] };
  }

  // ---------- formas em coordenadas de TELA (px CSS do container), para a tela que já calcula a geometria ----------
  function formaBarrasTela(d) {   // cada retângulo preenchido exatamente; borda mais densa e topo nítido; altura na tela = h
    const itens = d.itens, v = new Vagas();
    const area = itens.map(r => Math.max(1, r.w * r.h) + 2 * (r.w + r.h) * 4);
    const cont = repartir(N, area);
    itens.forEach((r, b) => {
      const n = cont[b], red = r.cor === 'vermelho', alpha = r.cor === 'cinza' ? 0.42 : 1, part = r.cor === 'cinza' ? 10 : 9, em = r.destaque ? 0.6 : 0, g = gid(r.id);
      const per = 2 * (r.w + r.h), nBorda = Math.round(n * Math.min(0.45, (per * 4) / area[b] + 0.12));
      for (let j = 0; j < n; j++) {
        let px, py;
        if (j < nBorda) {     // borda (o topo com o dobro do peso: nítido)
          const [u] = R2(j, b * 131); let q = u * (per + r.w);
          if (q < 2 * r.w) { px = r.x + (q % r.w); py = r.y + Math.random() * 1.2; }
          else {
            q -= 2 * r.w;
            if (q < r.h) { px = r.x + Math.random() * 1.2; py = r.y + q; }
            else if (q < 2 * r.h) { px = r.x + r.w - Math.random() * 1.2; py = r.y + q - r.h; }
            else { px = r.x + Math.random() * r.w; py = r.y + r.h - Math.random() * 1.2; }
          }
        } else { const [u, w2] = R2(j, b * 7919); px = r.x + clamp(u * r.w + (Math.random() - 0.5) * 2.2, 0, r.w); py = r.y + clamp(w2 * r.h + (Math.random() - 0.5) * 2.2, 0, r.h); }   // jitter: sem hachura
        const [wx, wy] = px2w(px, py);
        v.add(wx, wy, 0, alpha, part, red, em, (py - r.y) / Math.max(1, r.h) + b, 0, 0, 1, g);
      }
    });
    v.fechar();
    return { tipo: 'barras', tela: true, vagas: v, K: v.K, Kvis: v.K, mat: null, rotulos: [],
      alvos: d.tocavel === false ? [] : itens.map(r => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h, aria: r.nome || String(r.id) })) };
  }
  function formaAnelTela(d) {     // anel atrás do mostrador HTML: pct% dos pontos em vermelho
    const v = new Vagas(), K = Math.round(N * d.pct / 100), R = d.r, r0 = d.r * (1 - (d.espessura || 0.16));
    for (let i = 0; i < N; i++) {
      const f = (i + 0.5) / N, [u, w2] = R2(i, 11);
      const ang = Math.PI / 2 - f * Math.PI * 2, rr = Math.sqrt(r0 * r0 + u * (R * R - r0 * r0));
      const [wx, wy] = px2w(d.cx + Math.cos(ang) * rr, d.cy - Math.sin(ang) * rr);
      v.add(wx, wy, (w2 - 0.5) * 0.02, i < K ? 0.95 : 0.7, i < K ? 9 : 10, i < K, 0, f);
    }
    return { tipo: 'anel', tela: true, vagas: v.fechar(), K, Kvis: K, mat: null, rotulos: [], alvos: [] };
  }
  function formaNuvemFundo() {    // fundo discreto para cenas só de texto
    const v = new Vagas(), hw = W / ppw / 2, hh = H / ppw / 2;
    for (let i = 0; i < N; i++) {
      const [u, w2] = R2(i, 77);
      v.add((u * 2 - 1) * hw * 1.02, (w2 * 2 - 1) * hh * 1.02, -1.5 - Math.random() * 4, 0.10 + Math.random() * 0.14, 10, false);
    }
    return { tipo: 'nuvem', vagas: v.fechar(), K: 0, Kvis: 0, mat: null, rotulos: [], alvos: [] };
  }

  function formaPerdas(lista, total) {
    const nome = est.carro, pl = pool(nome), rk = rankVermelho(pl, N), K = Kcarro();
    const R = regiao || { x: 0, y: 0, w: W, h: H }, mob = R.w < 560, pilhaH = mob ? 54 : 74, rotH = mob ? 50 : 56;
    const s = Math.min(escalaCarro() * 0.92, (R.h - pilhaH - rotH - 40) / (2.0 * ppw));
    const [cxC, cyW] = px2w(R.x + R.w / 2, R.y + (R.h - pilhaH - rotH - 20) / 2);
    const M = matrizCarro(vista.yaw, vista.pitch, s, cxC, cyW);
    const lojasP = lista.filter(l => l.p > 0), tmp = new THREE.Vector3(), nv = new THREE.Vector3(), v = new Vagas(), wx = new Float32Array(N);
    for (let i = 0; i < N; i++) {     // o carro, já no mundo
      tmp.set(pl.pos[3 * i], pl.pos[3 * i + 1], pl.pos[3 * i + 2]).applyMatrix4(M);
      nv.set(pl.nor[3 * i], pl.nor[3 * i + 1], pl.nor[3 * i + 2]).transformDirection(M);
      v.add(tmp.x, tmp.y, tmp.z, 1, pl.part[i], rk[i] < K, 0, rk[i], nv.x, nv.y, nv.z);
      wx[i] = tmp.x;
    }
    const yBase = R.y + R.h - rotH - 6, slot = R.w / Math.max(1, lojasP.length), rot = [], usado = new Uint8Array(N), maxP = Math.max(...lojasP.map(l => l.p), 1);
    const cand0 = []; for (let i = 0; i < N; i++) if (rk[i] >= K && pl.part[i] !== 8) cand0.push(i);
    lojasP.forEach((L, b) => {    // os perdidos saem do carro e caem embaixo, na loja de onde saíram
      const m = Math.round(N * L.p / total), cx = R.x + slot * (b + 0.5), larg = Math.min(slot * 0.7, mob ? 96 : 150), h = pilhaH * Math.sqrt(L.p / maxP);
      const [cxW] = px2w(cx, 0);
      const livres = cand0.filter(i => !usado[i]), kk = new Float64Array(livres.length);
      for (let n = 0; n < livres.length; n++) kk[n] = Math.floor(Math.abs(wx[livres[n]] - cxW) * 1e4) * 131072 + livres[n];
      kk.sort();
      const cand = Array.from(kk, x => x % 131072);
      for (let k = 0; k < m && k < cand.length; k++) {
        const ii = cand[k]; usado[ii] = 1;
        const [u, w2] = R2(k, b * 31), xx = u * 2 - 1, alt = h * (1 - xx * xx) * Math.sqrt(w2);
        const [px, py] = px2w(cx + xx * larg / 2, yBase - alt);
        const o = 3 * ii, o4 = 4 * ii;
        v.pos[o] = px; v.pos[o + 1] = py; v.pos[o + 2] = (Math.random() - 0.5) * 0.25;
        v.nor[o] = 0; v.nor[o + 1] = 0; v.nor[o + 2] = 1;
        v.prm[o4] = 1; v.prm[o4 + 1] = 11; v.prm[o4 + 3] = 0.5; v.red[ii] = 0; v.grp[ii] = gid('perda:' + L.id);
      }
      rot.push({ id: L.id, tipo: 'nome', x: cx, y: yBase + 10, cls: 'nome', ax: 'c', ay: 't', html: `${esc(L.nome)}<br><span class="c n">${L.p} ${L.p > 1 ? 'perdidos' : 'perdido'}</span>` });
    });
    v.fechar();
    return { tipo: 'perdas', carro: nome, vagas: v, pool: nome, K: v.K, Kvis: v.K, mat: null, rotulos: rot, alvos: [] };
  }

  // ---------- transições ----------
  let tr = null, relogio = 0;
  function posMundo(arr, mat) {
    const out = new Float32Array(3 * N), e = mat.elements;
    for (let i = 0; i < N; i++) {
      const x = arr[3 * i], y = arr[3 * i + 1], z = arr[3 * i + 2];
      out[3 * i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      out[3 * i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      out[3 * i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    return out;
  }
  function ordemEspacial(P, red, idx) {   // ordena um subconjunto: vermelhos primeiro, depois x, y, z
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const i of idx) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const sx = 47.99 / (x1 - x0 + 1e-6), sy = 23.99 / (y1 - y0 + 1e-6), sz = 98.99 / (z1 - z0 + 1e-6);
    // chave inteira com o índice embutido: ordenação numérica nativa (muito mais rápida que sort com comparador)
    const L = idx.length, k = new Float64Array(L), B = 131072;
    for (let n = 0; n < L; n++) {
      const i = idx[n];
      const c = (red[i] ? 0 : 1e6) + Math.floor((P[3 * i] - x0) * sx) * 2500 + Math.floor((P[3 * i + 1] - y0) * sy) * 100 + Math.floor((P[3 * i + 2] - z0) * sz);
      k[n] = c * B + i;
    }
    k.sort();
    const out = new Uint32Array(L);
    for (let n = 0; n < L; n++) out[n] = k[n] % B;
    return out;
  }
  function casar(P, redA, grpA, Pv, redB, grpB) {   // cada ponto vai para uma vaga; mesmo grupo primeiro (só o item tocado se abre)
    const perm = new Int32Array(N).fill(-1), livreB = new Uint8Array(N).fill(1);
    const porA = new Map(), porB = new Map();
    for (let i = 0; i < N; i++) { if (grpA[i]) (porA.get(grpA[i]) || porA.set(grpA[i], []).get(grpA[i])).push(i); if (grpB[i]) (porB.get(grpB[i]) || porB.set(grpB[i], []).get(grpB[i])).push(i); }
    for (const [g, ib] of porB) {
      const ia = porA.get(g); if (!ia) continue;
      const a = ordemEspacial(P, redA, ia), b = ordemEspacial(Pv, redB, ib), m = Math.min(a.length, b.length);
      for (let k = 0; k < m; k++) { perm[a[k]] = b[k]; livreB[b[k]] = 0; }
    }
    const restoA = [], restoB = [];
    for (let i = 0; i < N; i++) { if (perm[i] < 0) restoA.push(i); if (livreB[i]) restoB.push(i); }
    if (restoA.length) {
      const a = ordemEspacial(P, redA, restoA), b = ordemEspacial(Pv, redB, restoB);
      for (let k = 0; k < a.length; k++) perm[a[k]] = b[k];
    }
    return perm;
  }
  function congelarMeio() { // transição interrompida: grava a posição atual como origem
    const T = U.uT.value, st = U.uStag.value, F = posMundo(A.aFrom, U.uFromM.value), Tt = posMundo(A.position, U.uToM.value);
    const mf = U.uFromM.value, mt = U.uToM.value, nf = new THREE.Vector3(), nt = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const t = clamp(T * (1 + st) - A.aKey[i] * st, 0, 1), e = U.uOut.value > 0.5 ? 1 - Math.pow(1 - t, 3) : ease(t);
      for (let c = 0; c < 3; c++) A.aFrom[3 * i + c] = F[3 * i + c] + (Tt[3 * i + c] - F[3 * i + c]) * e;
      nf.set(A.aFromN[3 * i], A.aFromN[3 * i + 1], A.aFromN[3 * i + 2]).transformDirection(mf);
      nt.set(A.aToN[3 * i], A.aToN[3 * i + 1], A.aToN[3 * i + 2]).transformDirection(mt);
      nf.lerp(nt, e).normalize();
      A.aFromN[3 * i] = nf.x; A.aFromN[3 * i + 1] = nf.y; A.aFromN[3 * i + 2] = nf.z;
      const usaTo = e > 0.5, o = 4 * i;
      const red = usaTo ? A.aToP[o + 2] < U.uRedKT.value - 0.5 : A.aFromP[o + 2] < U.uRedKF.value - 0.5;
      for (let c = 0; c < 4; c++) A.aFromP[o + c] = usaTo ? A.aToP[o + c] : A.aFromP[o + c];
      A.aFromP[o + 2] = red ? -1 : 1e9;
    }
    U.uFromM.value.identity(); U.uRedKF.value = 0.5;
  }
  function transicao(L, { dur = 1500, stag = 0.55, spread = 0.22, curve = 0, diag = [0.8, -0.6], instant = false, fixa = false } = {}) {
    if (op.fundo) container.style.pointerEvents = L.rotativo ? 'auto' : 'none';   // atrás do DOM: só recebe toque quando o carro gira
    if (!renderer || modo2d) { cur.layout = L; if (modo2d) desenhar2D(); return Promise.resolve(); }
    if (op.duracao && !fixa) { dur = op.duracao; stag = Math.min(stag, 0.35); }
    if (REDUZ && !instant) { dur = Math.min(dur, 600); spread = 0; curve = 0; stag = 0.15; }
    if (tr) { congelarMeio(); tr.resolve(); tr = null; }
    else { A.aFrom.set(A.position); A.aFromN.set(A.aToN); A.aFromP.set(A.aToP); U.uFromM.value.copy(U.uToM.value); U.uRedKF.value = U.uRedKT.value; }
    const P = posMundo(A.aFrom, U.uFromM.value), vg = L.vagas;
    let perm;
    if (L.pool && cur.pool === L.pool) perm = cur.poolIdx;
    else {
      const redA = new Uint8Array(N); for (let i = 0; i < N; i++) redA[i] = A.aFromP[4 * i + 2] < U.uRedKF.value - 0.5 ? 1 : 0;
      const Pv = posMundo(vg.pos, L.mat ? L.mat() : new THREE.Matrix4());
      const redB = new Uint8Array(N); for (let i = 0; i < N; i++) redB[i] = vg.prm[4 * i + 2] < L.Kvis - 0.5 ? 1 : 0;
      perm = casar(P, redA, cur.grp, Pv, redB, vg.grp);
    }
    const grpNovo = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const j = perm[i];
      A.position[3 * i] = vg.pos[3 * j]; A.position[3 * i + 1] = vg.pos[3 * j + 1]; A.position[3 * i + 2] = vg.pos[3 * j + 2];
      A.aToN[3 * i] = vg.nor[3 * j]; A.aToN[3 * i + 1] = vg.nor[3 * j + 1]; A.aToN[3 * i + 2] = vg.nor[3 * j + 2];
      for (let c = 0; c < 4; c++) A.aToP[4 * i + c] = vg.prm[4 * j + c];
      grpNovo[i] = vg.grp[j];
    }
    cur.grp = grpNovo;
    if (L.pool) { cur.pool = L.pool; cur.poolIdx = Int32Array.from(perm); } else cur.pool = null;
    let d0 = 1e9, d1 = -1e9; const dk = new Float32Array(N);   // atraso: diagonal na tela (movimento) + um pouco de acaso
    for (let i = 0; i < N; i++) { const d = P[3 * i] * diag[0] + P[3 * i + 1] * diag[1]; dk[i] = d; if (d < d0) d0 = d; if (d > d1) d1 = d; }
    for (let i = 0; i < N; i++) A.aKey[i] = clamp(((dk[i] - d0) / (d1 - d0 + 1e-6)) * 0.72 + A.aSeed[4 * i] * 0.28, 0, 1);
    U.uToM.value.copy(L.mat ? L.mat() : new THREE.Matrix4());
    U.uRedKT.value = L.Kvis;
    const ro = L.tipo === 'carro' ? RODAS[L.carro] : null;
    if (ro) U.uRoda.value.set(ro[0], ro[1], ro[2], ro[3]); else U.uRoda.value.set(0, 0, 0, 0);
    U.uStag.value = stag; U.uSpread.value = spread; U.uCurve.value = curve;
    atualizarAtributos();
    cur.layoutAnterior = cur.layout?.tipo; cur.layout = L;
    limparRotulos();
    if (instant) { U.uT.value = 1; mostrarRotulos(L); return Promise.resolve(); }
    U.uT.value = 0;
    const deCarro = cur.layoutAnterior === 'carro';
    return new Promise(res => { tr = { t0: relogio, dur, resolve: res, L, rotOk: false, deCarro }; });
  }

  // ---------- rótulos e alvos (texto nítido em HTML, nunca feito de pontos) ----------
  function limparRotulos() {
    const velhos = [...camadaRot.children];
    velhos.forEach(e => { e.classList.add('brp-oculto'); e.style.pointerEvents = 'none'; });
    setTimeout(() => velhos.forEach(e => e.remove()), 260);
  }
  function mostrarRotulos(L) {
    if (op.rotulos) for (const r of L.rotulos) {
      const d = document.createElement('div');
      d.className = 'brp-rot brp-oculto ' + (r.cls || '');
      d.innerHTML = r.html;
      if (r.style) d.style.cssText = r.style;
      const tx = r.ax === 'c' ? '-50%' : r.ax === 'r' ? '-100%' : '0', ty = r.ay === 'c' ? '-50%' : r.ay === 'b' ? '-100%' : '0';
      d.style.left = r.x + 'px'; d.style.top = r.y + 'px'; d.style.transform = `translate(${tx},${ty})`;
      if (r.ax === 'c') d.style.textAlign = 'center';
      camadaRot.appendChild(d);
      requestAnimationFrame(() => d.classList.remove('brp-oculto'));
    }
    for (const a of L.alvos) {
      const b = document.createElement('button');
      b.className = 'brp-alvo' + (est.sel.includes(a.id) ? ' sel' : ''); b.type = 'button';
      b.style.cssText = `left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px`;
      b.setAttribute('aria-label', a.aria); b.dataset.id = a.id;
      b.addEventListener('click', ev => { ev.stopPropagation(); const it = est.base?.itens.find(i => i.id === a.id); emitir('toque', Object.assign({ id: a.id }, it || {})); });
      camadaRot.appendChild(b);
    }
  }

  // ---------- 2D (mesmos números, sem WebGL ou aparelho lento) ----------
  let modo2d = false;
  function entrar2D(msg) {
    modo2d = true; canvas.style.display = 'none'; box2d.hidden = false; camadaRot.innerHTML = '';
    if (msg) emitir('aviso', msg);
    emitir('qualidade', qualidade());
    desenhar2D();
  }
  function desenhar2D() {
    const w = W, h = H, s = [], r = cur.receita || { tipo: 'carro' }, t = r.tipo;
    s.push(`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Gráfico em 2D">`);
    const barrasH = itens => {
      const vmax = Math.max(...itens.map(i => i.v)), rowH = Math.min(44, (h - 20) / itens.length);
      itens.forEach((it, i) => {
        const y = 10 + i * rowH, bw = (w - 170) * it.v / vmax, fw = (w - 170) * it.f / vmax;
        s.push(`<text x="104" y="${y + rowH * 0.6}" text-anchor="end" font-size="13">${esc(it.nome)}</text>`);
        s.push(`<rect x="112" y="${y + rowH * 0.25}" width="${bw}" height="${rowH * 0.5}" fill="#c9ccd2"/><rect x="112" y="${y + rowH * 0.25}" width="${fw}" height="${rowH * 0.5}" fill="#e3001b"/>`);
        s.push(`<text x="${118 + bw}" y="${y + rowH * 0.6}" font-size="13" fill="#ff4052">${pct(shareDe(it))}</text>`);
      });
    };
    if (t === 'barrasTela') { for (const q of r.dados.itens) s.push(`<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="${q.cor === 'vermelho' ? '#e3001b' : q.cor === 'cinza' ? '#4a4d52' : '#c9ccd2'}"/>`); }
    else if (t === 'anelTela') { const d = r.dados, rm = d.r * 0.92, C = 2 * Math.PI * rm; s.push(`<circle cx="${d.cx}" cy="${d.cy}" r="${rm}" fill="none" stroke="#33363b" stroke-width="${d.r * 0.16}"/><circle cx="${d.cx}" cy="${d.cy}" r="${rm}" fill="none" stroke="#e3001b" stroke-width="${d.r * 0.16}" stroke-dasharray="${C * d.pct / 100} ${C}" transform="rotate(-90 ${d.cx} ${d.cy})"/>`); }
    else if (t === 'nuvem') { /* fundo vazio */ }
    else if (t === 'barras' || t === 'tabela' || t === 'podio') barrasH(est.base.itens);
    else if (t === 'detalhe') barrasH(r.dados.itens);
    else if (t === 'comparativo') barrasH(est.base.itens.filter(i => r.dados.includes(i.id)));
    else if (t === 'linha') {
      const it = r.dados.itens, bw = (w - 40) / it.length;
      it.forEach((m, i) => { const sh = m.f / m.v, hh = (h - 70) * sh; s.push(`<rect x="${20 + i * bw + 6}" y="${h - 40 - hh}" width="${bw - 12}" height="${hh}" fill="#e3001b"/><text x="${20 + i * bw + bw / 2}" y="${h - 20}" text-anchor="middle" font-size="13">${esc(m.nome)}</text><text x="${20 + i * bw + bw / 2}" y="${h - 46 - hh}" text-anchor="middle" font-size="13" fill="#ff4052">${pct(shareDe(m))}</text>`); });
    } else {
      const sh = t === 'anel' || t === 'numero' ? pct1(r.dados.f, r.dados.v) : (est.sharePct ?? 0);
      const R = Math.min(w, h) * 0.36, cx = w / 2, cy = h / 2, C = 2 * Math.PI * R;
      s.push(`<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#33363b" stroke-width="18"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#e3001b" stroke-width="18" stroke-dasharray="${C * sh / 100} ${C}" transform="rotate(-90 ${cx} ${cy})"/>`);
      s.push(`<text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="34" fill="#ff4052">${est.sharePct == null && t === 'carro' ? '' : pct(sh)}</text>`);
      if (t === 'perdas') s.push(`<text x="${cx}" y="${h - 16}" text-anchor="middle" font-size="14">${r.dados.lista.filter(l => l.p).map(l => esc(l.nome) + ' ' + l.p).join(' · ')}</text>`);
    }
    s.push('</svg>');
    box2d.innerHTML = s.join('');
  }

  // ---------- giro, toque e afastamento ----------
  const toque = { ativo: false, amt: 0 };
  let arrasto = null;
  function definirToque(cx, cy) { const r = container.getBoundingClientRect(); U.uTouch.value.set(((cx - r.left) / W) * 2 - 1, -((cy - r.top) / H) * 2 + 1); }
  const onDown = e => {
    if (e.target.closest('.brp-alvo')) return;
    try { container.setPointerCapture(e.pointerId); } catch (_) { /* nada */ }
    arrasto = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    vista.vy = 0; vista.vp = 0; toque.ativo = true; definirToque(e.clientX, e.clientY);
    container.classList.add('brp-arrastando');
  };
  const onMove = e => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    const dx = e.clientX - arrasto.x, dy = e.clientY - arrasto.y, now = performance.now(), dt = Math.max(1, now - arrasto.t);
    if (cur.layout?.rotativo) {
      vista.yaw += dx * 0.0085; vista.pitch = clamp(vista.pitch + dy * 0.004, -0.05, 0.5);
      vista.vy = dx * 0.0085 / dt * 16.7; vista.vp = dy * 0.004 / dt * 16.7;
    }
    arrasto.x = e.clientX; arrasto.y = e.clientY; arrasto.t = now;
    definirToque(e.clientX, e.clientY);
  };
  const onUp = () => { if (!arrasto) return; arrasto = null; toque.ativo = false; container.classList.remove('brp-arrastando'); };
  container.addEventListener('pointerdown', onDown); container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp); container.addEventListener('pointercancel', onUp);

  // ---------- medição e qualidade adaptativa ----------
  const quadros = [], longos = [];
  let janela = [], baixas = 0;
  function estat(desde = 0) {
    const q = quadros.filter(x => x[0] >= desde);
    if (q.length < 5) return null;
    const porSeg = new Map();
    for (const [t] of q) { const s = Math.floor((t - desde) / 1000); porSeg.set(s, (porSeg.get(s) || 0) + 1); }
    const segs = [...porSeg.entries()].sort((a, b) => a[0] - b[0]).slice(0, -1).map(x => x[1]);
    return { mediana: Math.round(1000 / mediana(q.map(x => x[1]))), minSeg: segs.length ? Math.min(...segs) : null, medSeg: segs.length ? mediana(segs) : null,
      pior: Math.round(Math.min(...q.map(x => 1000 / x[1]))), quadros: q.length, pontos: N, gpu: GPU, dpr: renderer ? renderer.getPixelRatio() : 0, modo: modo2d ? '2d' : '3d' };
  }
  function qualidade() {
    const ult = quadros.slice(-120).map(x => x[1]), now = performance.now();
    const segs = []; for (let k = 1; k <= 10; k++) segs.push(quadros.filter(x => x[0] >= now - (k + 1) * 1000 && x[0] < now - k * 1000).length);
    const ok = segs.filter(x => x > 0);
    return { fps: ult.length ? Math.round(1000 / mediana(ult)) : 0, minSeg10: ok.length ? Math.min(...ok) : null, pontos: N, modo: modo2d ? '2d' : '3d', dpr: renderer ? renderer.getPixelRatio() : 0, gpu: GPU };
  }
  function adaptar(dt) {
    if (FIXO || modo2d || document.hidden || op.semAdaptar) return;
    janela.push(dt);
    if (janela.length < 150) return;
    const fps = 1000 / mediana(janela); janela = [];
    baixas = fps < META ? baixas + 1 : 0;
    if (baixas < 2) return;
    baixas = 0;
    if (renderer.getPixelRatio() > 1.25) { dprMax = 1; medir(); emitir('aviso', 'Ajustei a nitidez para manter a fluidez.'); emitir('qualidade', qualidade()); return; }
    if (nivel < NIVEIS.length - 1) { nivel++; reconstruir(NIVEIS[nivel]); emitir('aviso', `Ajustei para ${inteiro(N)} pontos para manter a fluidez.`); emitir('qualidade', qualidade()); return; }
    entrar2D('Este aparelho ficou abaixo de ' + META + ' quadros por segundo. Mostrando a versão 2D com os mesmos números.');
  }
  function reconstruir(n) { N = n; U.uN.value = N; alocar(); medir(); refazer(); }
  function refazer() {   // refaz a forma atual (mudou o tamanho ou a quantidade de pontos), sem animação
    if (!cur.receita) return;
    if (modo2d) { desenhar2D(); return; }
    const L = construir(cur.receita);
    cur.pool = null; tr = null; A.aFrom.fill(0); cur.grp = new Int32Array(N);
    transicao(L, { instant: true });
    A.aFrom.set(A.position); A.aFromN.set(A.aToN); A.aFromP.set(A.aToP); U.uFromM.value.copy(U.uToM.value); U.uRedKF.value = U.uRedKT.value;
    atualizarAtributos();
  }
  function construir(r) {
    switch (r.tipo) {
      case 'carro': return layoutCarro(r.carro, r.mostrar ? Kcarro() : 0);
      case 'nuvem': return r.fundo ? formaNuvemFundo() : layoutNuvem();
      case 'barrasTela': return formaBarrasTela(r.dados);
      case 'anelTela': return formaAnelTela(r.dados);
      case 'barras': return formaBarras(r.dados);
      case 'tabela': return formaTabela(r.dados);
      case 'detalhe': return formaDetalhe(r.id, r.dados);
      case 'comparativo': return formaComparativo(r.dados[0], r.dados[1], r.extra);
      case 'podio': return formaPodio(r.dados);
      case 'linha': return formaLinha(r.dados);
      case 'anel': return formaAnel(r.dados);
      case 'numero': return formaNumero(r.dados);
      case 'perdas': return formaPerdas(r.dados.lista, r.dados.total);
      default: throw new Error('br-pontos: forma desconhecida ' + r.tipo);
    }
  }
  const tempos = [];
  function ir(receita, opTr) {
    cur.receita = receita;
    const t0 = performance.now(), L = construir(receita), t1 = performance.now(), p = transicao(L, opTr), t2 = performance.now();
    tempos.push([receita.tipo, Math.round(t1 - t0), Math.round(t2 - t1)]); if (tempos.length > 40) tempos.shift();
    return p;
  }

  // ---------- laço de animação ----------
  let rodando = false, ultimo = 0, scanX = 0, scanAlvo = 0, soltarAlvo = 0, kAnim = null, headAnim = null, fadeAnim = null, destruido = false;
  function quadro(now) {
    if (!rodando) return;
    requestAnimationFrame(quadro);
    const dtBruto = ultimo ? now - ultimo : 16.7, dt = Math.min(dtBruto, 100); ultimo = now;
    relogio += dt;
    quadros.push([now, dtBruto]);
    if (dtBruto > 50) { longos.push([Math.round(now), Math.round(dtBruto), cur.layout?.tipo || '-']); if (longos.length > 60) longos.shift(); } if (quadros.length > 20000) quadros.splice(0, 5000);
    if (modo2d || !renderer) return;
    adaptar(dt);
    U.uTime.value = relogio / 1000;
    if (tr) {
      const T = clamp((relogio - tr.t0) / tr.dur, 0, 1);
      U.uT.value = T;
      if (!tr.rotOk && T > 0.78) { tr.rotOk = true; mostrarRotulos(tr.L); }
      if (T >= 1) { const r = tr.resolve; tr = null; r(); }
    }
    if (kAnim) { const t = clamp((relogio - kAnim.t0) / kAnim.ms, 0, 1); U.uRedKT.value = Math.round(kAnim.de + (kAnim.ate - kAnim.de) * ease(t)); if (cur.layout) cur.layout.Kvis = U.uRedKT.value; if (t >= 1) { const r = kAnim.res; kAnim = null; r(); } }
    if (headAnim) { const t = clamp((relogio - headAnim.t0) / 900, 0, 1); U.uHead.value = t < 0.25 ? 1.6 * (t / 0.25) * (t / 0.25) : 1.0 + 0.6 * Math.exp(-(t - 0.25) * 7); if (t >= 1) { U.uHead.value = 1; const r = headAnim.res; headAnim = null; r(); } }
    if (enqAnim) {
      const t = clamp((relogio - enqAnim.t0) / 600, 0, 1), e = 1 - Math.pow(1 - t, 3), a = enqAnim.de, b = enqAnim.ate;
      enq.s = a.s + (b.s - a.s) * e; enq.cx = a.cx + (b.cx - a.cx) * e; enq.cy = a.cy + (b.cy - a.cy) * e;
      if (t >= 1) { const r = enqAnim.res; enqAnim = null; r(); }
    }
    if (fadeAnim) { const t = clamp((relogio - fadeAnim.t0) / 500, 0, 1); U.uFade.value = t; if (t >= 1) { const r = fadeAnim.res; fadeAnim = null; r(); } }
    if (cur.layout?.rotativo) {   // giro com inércia
      if (!arrasto && !REDUZ) { vista.yaw += vista.vy; vista.pitch = clamp(vista.pitch + vista.vp, -0.05, 0.5); const k = Math.pow(0.94, dt / 16.7); vista.vy *= k; vista.vp *= k; }
      if (!arrasto) vista.pitch += (vista.pitchBase - vista.pitch) * 0.02;
      U.uToM.value.copy(cur.layout.mat());
    }
    const alvoT = toque.ativo && !REDUZ ? 1 : 0;   // afastamento do toque, com volta suave
    toque.amt += (alvoT - toque.amt) * (alvoT ? 0.18 : 0.06) * dt / 16.7;
    U.uTouchAmt.value = toque.amt < 0.002 ? 0 : toque.amt;
    const sa = U.uScanAmt.value + ((scanAlvo ? 1 : 0) - U.uScanAmt.value) * 0.08 * dt / 16.7;   // túnel de vento
    U.uScanAmt.value = sa < 0.003 ? 0 : sa;
    if (U.uScanAmt.value > 0) { const span = W / ppw * 0.55; scanX -= dt / 1000 * span * (REDUZ ? 0.6 : 1.6); if (scanX < -span) scanX = span; U.uScanX.value = scanX; } else scanX = W / ppw * 0.55;
    U.uLoose.value += (soltarAlvo - U.uLoose.value) * 0.03;
    const surfAlvo = cur.layout?.tipo === 'carro' && est.sharePct != null && !tr && !REDUZ ? 1 : 0;   // superfície do tanque
    U.uSurf.value += (surfAlvo - U.uSurf.value) * (surfAlvo ? 0.05 : 0.3) * dt / 16.7; if (U.uSurf.value < 0.003) U.uSurf.value = 0;
    const refAlvo = cur.layout?.tipo === 'carro' && (!tr || tr.deCarro) ? 1 : 0;
    U.uRefl.value += (refAlvo - U.uRefl.value) * (refAlvo ? 0.04 : 0.25) * dt / 16.7;
    if (ptsRef) ptsRef.visible = U.uRefl.value > 0.01 && !op.semReflexo;
    if (ptsBloom) ptsBloom.visible = U.uHead.value > 0.02 && !!cur.layout && ['carro', 'perdas'].includes(cur.layout.tipo);
    renderer.render(scene, cam);
  }
  const iniciarLaco = () => { if (rodando || destruido) return; rodando = true; ultimo = 0; requestAnimationFrame(quadro); };
  const pararLaco = () => { rodando = false; };
  const onVis = () => { if (document.hidden) pararLaco(); else iniciarLaco(); };   // aba escondida: pausa
  document.addEventListener('visibilitychange', onVis);
  let tRes = 0;
  const ro = new ResizeObserver(() => { clearTimeout(tRes); tRes = setTimeout(() => { const w0 = W, h0 = H; medir(); if (Math.abs(W - w0) > 1 || Math.abs(H - h0) > 1) { if (modo2d) desenhar2D(); else if (!tr) refazer(); } }, 150); });
  ro.observe(container);

  // ---------- início ----------
  alocar(); medir();
  if (!renderer || op.modo === '2d') entrar2D(renderer ? '' : 'Sem WebGL neste navegador: versão 2D com os mesmos números.');
  iniciarLaco();
  document.fonts?.ready?.then(() => medir());

  // ---------- API pública ----------
  const palco = {
    VERSAO,
    get pontos() { return N; },
    get gpu() { return GPU; },
    get forma() { return cur.layout?.tipo || null; },
    get carroAtual() { return est.carro; },
    reduzido: REDUZ,

    /** Abertura: pontos dispersos se juntam no carro (≤ 2,5 s) e os faróis acendem. */
    async abrir({ carro = 'picape', instantaneo = false } = {}) {
      est.carro = carro;
      if (modo2d) { cur.receita = { tipo: 'carro', carro, mostrar: est.sharePct != null }; desenhar2D(); return; }
      if (instantaneo) { await ir({ tipo: 'carro', carro, mostrar: est.sharePct != null }, { instant: true }); U.uHead.value = 1; return; }
      if (REDUZ) {
        U.uFade.value = 0; await ir({ tipo: 'carro', carro, mostrar: false }, { instant: true }); U.uHead.value = 1;
        await new Promise(res => { fadeAnim = { t0: relogio, res }; });
        return;
      }
      U.uHead.value = 0;
      await ir({ tipo: 'nuvem' }, { instant: true });
      await ir({ tipo: 'carro', carro, mostrar: est.sharePct != null }, { dur: 2300, stag: 0.45, spread: 0.35, diag: [0.8, -0.5], fixa: true });
      await new Promise(res => { headAnim = { t0: relogio, res }; });
    },
    /** Mostra o carro ('picape' | 'suv'). Troca de carro = os mesmos pontos se refazem. */
    carro(nome = est.carro) {
      const deCarro = ['carro', 'perdas'].includes(cur.layout?.tipo), outro = deCarro && cur.layout.carro !== nome;
      est.carro = nome;
      if (cur.layout?.tipo === 'carro' && !outro) return Promise.resolve();
      return ir({ tipo: 'carro', carro: nome, mostrar: est.sharePct != null }, outro ? { dur: 1900, stag: 0.6, spread: 0.28, diag: [0.8, -0.6] } : { dur: 1600, curve: 0.6, spread: 0.14 });
    },
    /** Share: exatamente round(N × pct/100) pontos do carro ficam vermelhos, de baixo para cima (o carro enche como um tanque). Share caindo: os pontos se soltam. */
    share(p, { anterior = null, animar = true } = {}) {
      const kDeAgora = cur.layout?.tipo === 'carro' ? U.uRedKT.value : 0;
      est.sharePct = p;
      const K = Kcarro();
      soltarAlvo = (!REDUZ && anterior != null && p < anterior) ? 0.55 : 0;
      if (cur.layout?.tipo !== 'carro' || modo2d || !renderer) { if (cur.receita) cur.receita.mostrar = true; if (modo2d) desenhar2D(); return Promise.resolve({ K, N }); }
      cur.receita.mostrar = true;
      if (!animar) { U.uRedKT.value = K; cur.layout.Kvis = K; return Promise.resolve({ K, N }); }
      return new Promise(res => { kAnim = { de: kDeAgora, ate: K, t0: relogio, ms: REDUZ ? 300 : 1600, res: () => res({ K, N }) }; });
    },
    /** Quantos pontos estão vermelhos agora. */
    contagem() { return { K: Math.round(U.uRedKT.value), N }; },
    /** "Buscando os números": a luz percorre o carro, como num túnel de vento. */
    buscando(sim) { scanAlvo = sim ? 1 : 0; },
    /** Os mesmos pontos formam: numero | anel | linha | barras | comparativo | podio | tabela. */
    formar(tipo, dados = {}, opTr = {}) {
      soltarAlvo = 0; est.sel = dados?.sel || [];
      if (tipo === 'nuvem') return ir({ tipo: 'nuvem', fundo: true }, Object.assign({ dur: 1200, spread: 0.1 }, opTr));
      if (tipo === 'barras' && dados.itens?.length && dados.itens[0].w != null) {   // retângulos já calculados pela tela
        est.base = { itens: dados.itens.map(r => Object.assign({ v: 1, f: r.cor === 'vermelho' ? 1 : 0, nome: String(r.id) }, r)) };
        return ir({ tipo: 'barrasTela', dados }, Object.assign({ dur: 1500 }, opTr));
      }
      if (tipo === 'anel' && dados.cx != null) return ir({ tipo: 'anelTela', dados }, Object.assign({ dur: 1500, curve: 0.6 }, opTr));
      if (tipo === 'comparativo') { const ids = dados.ids || dados.itens.map(i => i.id); if (dados.itens && !dados.ids) est.base = { itens: dados.itens }; return ir({ tipo, dados: ids, extra: dados }, Object.assign({ dur: 1500, diag: [1, 0] }, opTr)); }
      const curva = tipo === 'anel' ? { curve: 0.6 } : {};
      return ir({ tipo, dados }, Object.assign({ dur: 1500 }, curva, opTr));
    },
    /** Só os pontos do item tocado se abrem no nível seguinte (dados.itens = os filhos que o perfil pode ver). */
    detalhar(id, dados) { soltarAlvo = 0; est.sel = []; return ir({ tipo: 'detalhe', id, dados }, { dur: 1500, stag: 0.4, diag: [0, 1] }); },
    /** Marca itens das barras (antes de comparar). */
    selecionar(ids) {
      est.sel = ids.slice();
      camadaRot.querySelectorAll('.brp-alvo').forEach(b => b.classList.toggle('sel', est.sel.includes(b.dataset.id)));
      if (cur.receita?.tipo !== 'barras') return Promise.resolve();
      return ir({ tipo: 'barras', dados: Object.assign({}, cur.receita.dados, { sel: est.sel }) }, { dur: 450, stag: 0.1, spread: 0 });
    },
    /** Dois itens frente a frente, com os pontos divididos entre eles. */
    comparar(a, b) { soltarAlvo = 0; est.sel = []; return ir({ tipo: 'comparativo', dados: [a, b] }, { dur: 1500, diag: [1, 0] }); },
    /** Perdas: lista [{id, nome, p}] e total de vendas que o carro representa. Os perdidos se soltam e caem na loja. */
    async perdas(lista, total) {
      soltarAlvo = 0;
      if (cur.layout?.tipo !== 'carro') await ir({ tipo: 'carro', carro: est.carro, mostrar: est.sharePct != null }, { dur: 1300, curve: 0.45, spread: 0.15 });
      return ir({ tipo: 'perdas', dados: { lista, total } }, { dur: 2000, stag: 0.35, spread: 0.05, diag: [0, 1] });
    },
    /** Tudo volta a ser carro (curvas no retorno: acolhimento). */
    voltar({ carro = 'picape' } = {}) { soltarAlvo = 0; est.sel = []; est.carro = carro; return ir({ tipo: 'carro', carro, mostrar: est.sharePct != null }, { dur: 1700, curve: 0.65, spread: 0.12 }); },
    /** Âncoras dos textos (px dentro do container): [{id, tipo, x, y, html}] e alvos de toque [{id, tipo:'alvo', x, y, w, h}]. */
    ancoras() {
      const L = cur.layout; if (!L) return [];
      return L.rotulos.map(r => ({ id: r.id ?? null, tipo: r.tipo, x: r.x, y: r.y, html: r.html }))
        .concat(L.alvos.map(a => ({ id: a.id, tipo: 'alvo', x: a.x + a.w / 2, y: a.y + a.h / 2, w: a.w, h: a.h })));
    },
    /** {fps, minSeg10, pontos, modo:'3d'|'2d', dpr, gpu} */
    qualidade,
    estatisticas: estat,
    longos: () => longos.slice(),
    porSegundo: (desde = 0) => { const m = new Map(); for (const [t] of quadros) if (t >= desde) { const k = Math.floor((t - desde) / 1000); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => a[0] - b[0]).slice(0, -1).map(x => x[1]); },
    tempos: () => tempos.slice(),
    on(ev, fn) { (ouv[ev] || (ouv[ev] = [])).push(fn); return () => { ouv[ev] = ouv[ev].filter(f => f !== fn); }; },
    onToque(fn) { return palco.on('toque', fn); },
    /** Vista fixa do carro: 'frente' | 'lado' | '34' | 'tras34' | 'tras'. */
    vista(v) {
      vista.yaw = v === 'frente' ? -Math.PI / 2 + 0.30 : v === 'lado' ? 0 : v === 'tras' ? Math.PI * 0.75 : v === 'tras34' ? 0.66 : -0.62;
      vista.pitch = vista.pitchBase = v === 'lado' ? 0.05 : v === 'frente' ? 0.58 : 0.20; vista.vy = vista.vp = 0;
    },
    /** Região do carro em px do container ({x, y, w, h}); sem argumento = palco inteiro. Reenquadra em ~600 ms se o carro já está na tela. */
    enquadrar(r) {
      regiao = r && r.w > 0 && r.h > 0 ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
      U.uSize.value = tamanhoPonto();
      const ate = alvoQuadro();
      if (cur.layout?.tipo === 'carro' && !modo2d && renderer && !REDUZ) return new Promise(res => { enqAnim = { de: { s: enq.s, cx: enq.cx, cy: enq.cy }, ate, t0: relogio, res }; });
      Object.assign(enq, ate);
      if (cur.layout?.tipo === 'perdas' && !tr) refazer();
      return Promise.resolve();
    },
    /** Avise quando o container mudar de tamanho (o motor também observa sozinho). */
    tamanho() { medir(); if (modo2d) desenhar2D(); else if (!tr) refazer(); },
    girar(dYaw, dPitch = 0) { vista.yaw += dYaw; vista.pitch = clamp(vista.pitch + dPitch, -0.05, 0.5); vista.vy = dYaw; },
    tocar(x, y) { const r = container.getBoundingClientRect(); toque.ativo = true; definirToque(r.left + x, r.top + y); },
    soltarToque() { toque.ativo = false; },
    pronto() { return !tr && !kAnim; },
    entrar2D,
    destruir() {
      destruido = true; pararLaco(); ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      container.removeEventListener('pointerdown', onDown); container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerup', onUp); container.removeEventListener('pointercancel', onUp);
      geo.dispose(); mats.forEach(m => m.dispose());
      if (renderer) { renderer.dispose(); renderer.forceContextLoss?.(); }
      canvas.remove(); box2d.remove(); camadaRot.remove(); container.classList.remove('brp', 'brp-arrastando');
    },
  };
  if (op.debug) palco._dbg = { U, A, cam, POOLS, get N() { return N; } };
  return palco;
}
