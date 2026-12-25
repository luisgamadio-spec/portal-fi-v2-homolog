// br-pontos.js — motor de pontos do Brabus Resultados: "o carro é feito dos resultados".
// Módulo ES sem dependência além do three.js do Portal (assets/js/vendor/three-0.160.0/three.module.min.js).
// Feito para ser copiado em assets/js/br-pontos/ junto com br-pontos-carros.js (nuvens de pontos dos carros).
// Toda a animação roda na placa de vídeo: atributos de origem e destino + progresso por uniform.
// A CPU só monta os alvos no começo de cada transição.
import * as THREE from '../vendor/three-0.160.0/three.module.min.js';
import { DADOS_CARROS } from './br-pontos-carros.js?v=04ee492bce';

export const VERSAO = '1.0.0';

// ---------- utilidades ----------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const pct = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + '%';
const NF_INT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const inteiro = v => NF_INT.format(Math.round(v));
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

// ---------- nuvens dos carros: arquivos binários compactos (carros/<nome>-1.bin e -2.bin), lidos sob demanda ----------
// 8 bytes por ponto: 3 x uint16 (posição de 12 bits << 4 | material no 1º; tamanho nos bits 2-3 do 2º) + 2 x int8 (normal octaédrica).
// A ordem é progressiva: qualquer começo da lista é uma boa amostra do carro (o -1.bin basta até 24 mil pontos).
// Materiais: 0 pintura, 1 vidro, 2 pneu, 3 aro, 4 farol/barra de luz, 5 lanterna, 6 grade, 7 vinco/filete, 8 escuro.
// No atributo, part = material + 0,1 × tamanho (0 pequeno, 1 médio, 2 grande): os limiares do shader ficam em x,5.
const POOLS = {}, CARGAS = {};
const metaCarro = nome => DADOS_CARROS.carros[nome] || DADOS_CARROS.carros.picape;
function pool(nome) { return POOLS[nome] || null; }
function decodificar(buf, caixa, pos, nor, part, o0, limite) {
  const n = Math.min(buf.byteLength / 8, limite - o0), m = buf.byteLength / 8;
  const u = new Uint16Array(buf, 0, 3 * m), s = new Int8Array(buf, 6 * m, 2 * m), [X0, X1, Y0, Y1, Z0, Z1] = caixa;
  const kx = (X1 - X0) / 4095, ky = (Y1 - Y0) / 4095, kz = (Z1 - Z0) / 4095;
  for (let i = 0; i < n; i++) {
    const a = u[3 * i], b = u[3 * i + 1], c = u[3 * i + 2], o = o0 + i;
    pos[3 * o] = X0 + (a >> 4) * kx; pos[3 * o + 1] = Y0 + (b >> 4) * ky; pos[3 * o + 2] = Z0 + (c >> 4) * kz;
    part[o] = (a & 15) + 0.1 * ((b >> 2) & 3);
    let x = s[2 * i] / 127, y = s[2 * i + 1] / 127; const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const px = (1 - Math.abs(y)) * (x < 0 ? -1 : 1), py = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = px; y = py; }
    const l = Math.hypot(x, y, z) || 1; nor[3 * o] = x / l; nor[3 * o + 1] = y / l; nor[3 * o + 2] = z / l;
  }
  return n;
}
/** Carrega o carro com pelo menos n pontos (só o -1.bin se bastar). Devolve o pool; nunca baixa o mesmo arquivo duas vezes. */
function carregar(nome, n) {
  const meta = metaCarro(nome), partes = n > meta.partes[0] ? 2 : 1, pl = POOLS[nome];
  if (pl && pl.partes >= partes) return Promise.resolve(pl);
  const chave = nome + ':' + partes;
  if (!CARGAS[chave]) CARGAS[chave] = (async () => {
    const ks = partes === 2 ? [1, 2] : [1];
    const bufs = await Promise.all(ks.map(async k => {
      const r = await fetch(new URL(`./carros/${meta.arquivo || nome}-${k}.bin?v=${meta.v || ''}`, import.meta.url));
      if (!r.ok) throw new Error(`br-pontos: carro ${nome}-${k}.bin (${r.status})`);
      return r.arrayBuffer();
    }));
    const M = meta.partes[partes - 1], pos = new Float32Array(3 * M), nor = new Float32Array(3 * M), part = new Float32Array(M);
    let o = 0; for (const b of bufs) o += decodificar(b, meta.caixa, pos, nor, part, o, M);
    if (!POOLS[nome] || POOLS[nome].partes < partes) POOLS[nome] = { nome, M: o, pos, nor, part, rank: {}, chaves: {}, partes, cache: {} };
    return POOLS[nome];
  })().catch(e => { delete CARGAS[chave]; throw e; });
  return CARGAS[chave];
}
// a picape (o carro da abertura) começa a baixar junto com o módulo; no celular basta o -1.bin
try { if (typeof fetch === 'function') carregar('picape', matchMedia('(pointer: coarse)').matches ? 24000 : 64000).catch(() => {}); } catch (e) { /* nada */ }
// ordem do vermelho: de baixo para cima, como o nível de um tanque (o share enche o carro); superfície levemente ondulada
// 22/12 (pedido do Luis): o tanque é só a LATARIA (pintura e vincos). Vidros, rodas, pneus, faróis, lanternas, grade e
// frisos escuros nunca ficam vermelhos e não entram na área do nível. (O nome ehRoda ficou: "não é lataria".)
function ehRoda(pl, i) {
  const m = Math.floor(pl.part[i] + 0.01);
  return m !== 0 && m !== 7;
}
const alturaChave = (pl, i) => pl.pos[3 * i + 1] + 0.035 * Math.sin(pl.pos[3 * i] * 2.2) + 0.02 * Math.sin(pl.pos[3 * i + 2] * 3.1);
function rankVermelho(pl, N) {
  if (pl.rank[N]) return pl.rank[N];
  const n = Math.min(N, pl.M), key = new Float64Array(n), roda = new Uint8Array(n);
  let nCorpo = 0;
  for (let i = 0; i < n; i++) {
    roda[i] = ehRoda(pl, i) ? 1 : 0; if (!roda[i]) nCorpo++;
    const k = alturaChave(pl, i) + (roda[i] ? 100 : 0);     // rodas vão para o fim da fila: nunca entram no tanque
    key[i] = Math.round((k + 4) * 1e5) * 131072 + i;      // chave inteira com o índice embutido: sort numérico nativo
  }
  key.sort();
  const r = new Float32Array(N), ks = new Float32Array(n);
  for (let k = 0; k < n; k++) { const i = key[k] % 131072; r[i] = k; ks[k] = Math.floor(key[k] / 131072) / 1e5 - 4; }
  for (let i = n; i < N; i++) r[i] = 1e9;                    // pontos além do carregado: nunca vermelhos (ficam ocultos)
  pl.chaves[N] = ks;   // chaves em ordem: para achar quantos pontos ficam abaixo de um nível
  (pl.nCorpo || (pl.nCorpo = {}))[N] = nCorpo; (pl.rodaFlag || (pl.rodaFlag = {}))[N] = roda;
  return (pl.rank[N] = r);
}
// Tabela área × altura para a vista do momento: projeta os pontos (rotação da vista), guarda o ponto mais próximo de cada
// célula de uma grade fina e devolve as alturas das células de lataria visível, em ordem. O nível do share p é o quantil p
// dessa lista: com 44,8%, 44,8% da ÁREA visível da lataria fica abaixo do nível (não 44,8% dos pontos nem da altura).
const _rA = new THREE.Matrix3();
function tabelaArea(pl, n, yaw, pitch, esc = 1) {   // esc: escala do carro no mundo (a perspectiva aumenta o que está perto)
  rankVermelho(pl, n);
  const ck = n + ':' + yaw.toFixed(3) + ':' + pitch.toFixed(3) + ':' + esc.toFixed(2);
  const cache = pl.areas || (pl.areas = new Map());
  if (cache.has(ck)) return cache.get(ck);
  const m4 = new THREE.Matrix4().makeRotationX(pitch).multiply(new THREE.Matrix4().makeRotationY(yaw)), e = m4.elements;
  const nn = Math.min(n, pl.M), sx = new Float32Array(nn), sy = new Float32Array(nn), sz = new Float32Array(nn), roda = pl.rodaFlag[n];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < nn; i++) {
    const x = pl.pos[3 * i], y = pl.pos[3 * i + 1], z = pl.pos[3 * i + 2];
    const c = e[2] * x + e[6] * y + e[10] * z, f = esc * DIST / Math.max(1, DIST - esc * c);   // mesma perspectiva da tela
    const a = (e[0] * x + e[4] * y + e[8] * z) * f, b = (e[1] * x + e[5] * y + e[9] * z) * f;
    sx[i] = a; sy[i] = b; sz[i] = c;
    if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b;
  }
  const G = nn >= 40000 ? 240 : 150, cel = (x1 - x0) / G, gw = G + 1, gh = Math.ceil((y1 - y0) / cel) + 1;
  const prof = new Float32Array(gw * gh).fill(-1e9), dono = new Int32Array(gw * gh).fill(-1);
  // cada ponto cobre um pequeno disco (como na tela); pneus e aros (pontos raros e grandes) cobrem mais: tapam o que está atrás
  for (let i = 0; i < nn; i++) {
    // como na tela: o ponto virado para trás some (alpha pela face), então não ocupa área nem tapa nada
    if (e[2] * pl.nor[3 * i] + e[6] * pl.nor[3 * i + 1] + e[10] * pl.nor[3 * i + 2] < 0.06) continue;   // 0,06: onde a tela já deixa o ponto bem apagado
    const mt = Math.floor(pl.part[i] + 0.01), gx = Math.floor((sx[i] - x0) / cel), gy = Math.floor((sy[i] - y0) / cel), rr = mt === 2 || mt === 3 ? 2 : 1;
    for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
      if (dx * dx + dy * dy > rr * rr + 1) continue;
      const xx = gx + dx, yy = gy + dy; if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
      const k = yy * gw + xx; if (sz[i] > prof[k]) { prof[k] = sz[i]; dono[k] = i; }
    }
  }
  const alt = [];
  for (let k = 0; k < dono.length; k++) { const i = dono[k]; if (i >= 0 && !roda[i]) alt.push(alturaChave(pl, i)); }
  const t = Float32Array.from(alt).sort();
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(ck, t);
  return t;
}
/** Quantos pontos (na ordem do tanque) ficam vermelhos para o share pct na vista (yaw, pitch): pela área visível da lataria. */
function kArea(pl, n, yaw, pitch, pct, esc = 1) {
  if (pct == null || !(pct > 0)) return 0;
  rankVermelho(pl, n);
  const nb = pl.nCorpo[n], ks = pl.chaves[n];
  if (pct >= 100) return nb;
  const t = tabelaArea(pl, n, yaw, pitch, esc); if (!t.length) return 0;
  const nivel = t[Math.min(t.length - 1, Math.floor(pct / 100 * t.length))];
  let a = 0, b = nb;
  while (a < b) { const mm = (a + b) >> 1; if (ks[mm] < nivel) a = mm + 1; else b = mm; }
  return a;
}

const VERT = `
attribute vec3 aFrom; attribute vec3 aFromN; attribute vec3 aToN; attribute vec4 aFromP; attribute vec4 aToP; attribute vec4 aSeed; attribute float aKey;
uniform mat4 uFromM; uniform mat4 uToM;
uniform float uMedTam; uniform float uT, uStag, uSpread, uCurve, uTime, uPx, uSize, uRedKF, uRedKT, uHead, uScanX, uScanAmt, uLoose, uPass, uBias, uTouchAmt, uAspect, uDist, uFade, uEsc, uRefl, uFloor, uSurf, uN, uNb;
uniform vec2 uTouch; uniform vec3 uKey3; uniform float uDbg; uniform vec4 uRoda;
uniform mat3 uRotF; uniform mat3 uRotT; uniform vec4 uCarF; uniform vec4 uCarT; uniform float uCarPx;
varying vec3 vCol; varying float vA;
uniform float uOut;
float ease(float t){ return uOut > 0.5 ? 1.0 - pow(1.0 - t, 3.0) : (t < 0.5 ? 4.0*t*t*t : 1.0 - pow(-2.0*t + 2.0, 3.0)*0.5); }
float brilho(float p){       // gráficos (materiais 9 a 11)
  if (p < 9.5) return 0.86;  // gráfico
  if (p < 10.5) return 0.30; // contexto
  return 1.0;                // destaque
}
float tam(float p){ if (p < 9.5) return 1.0; if (p < 10.5) return 0.85; return 1.25; }
// classe de tamanho do ponto do carro (0,1 × tamanho no atributo): pequenos e densos na luz, grandes e raros na sombra
float classe(float p){ float tc = floor(fract(p)*10.0 + 0.5); return tc < 0.5 ? 0.72 : (tc < 1.5 ? 0.96 : 1.16); }   // forma_v4: sombra com pontos menores
// luz de estúdio do carro (no espaço do próprio carro: o mesmo desenho de luz do protótipo aprovado, de qualquer ângulo)
float luzCarro(float mc, float dif, float env, float soft, float faixa, float faixaV, float fres, float rim, float face){
  if (mc < 0.5) return 1.35*(0.42*dif + 1.60*env + 1.25*rim);                                // pintura
  if (mc < 1.5) return 0.025 + (0.85*faixaV + 0.12*soft)*fres*smoothstep(0.25, 0.55, face) + 0.06*rim;   // vidro escuro; sem brilho de quina (fio solto)
  if (mc < 2.5) return 0.14*dif + 0.10*env + 0.35*rim + 0.55*pow(1.0 - max(face, 0.0), 6.0);  // pneu: contraluz fina no contorno
  if (mc < 3.5) return 0.55*dif + 1.20*(soft + faixa) + 0.6*rim;                              // aro
  if (mc < 4.5) return 1.6;                                                                    // farol e barra de luz
  if (mc < 5.5) return 1.3;                                                                    // lanterna
  if (mc < 6.5) return 0.07 + 0.24*dif + 0.28*env + 0.3*rim;                                   // grade e o painel em volta, um pouco mais claro
  if (mc < 7.5) return 0.55*dif + 1.20*(soft + faixa) + 0.6*rim;                              // vinco e filete das caixas de roda
  return 0.035 + 0.05*env;                                                                     // escuro / frestas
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
  // só na lataria (ordens abaixo de uNb) e só enquanto o tanque não está cheio: vidros, rodas e frisos nunca brilham
  if (uSurf > 0.001 && uRedKT > 0.5 && uRedKT < uNb - 0.5 && aToP.z < uNb) { float dk = (aToP.z - uRedKT)/(uN*0.022 + 1.0); surf = exp(-dk*dk)*uSurf*e; }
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
  float roda = mix(step(1.5, pF)*step(pF, 3.5), step(1.5, pT)*step(pT, 3.5), e);
  vec2 dArco = vec2(min(abs(at.x - uRoda.x), abs(at.x - uRoda.y)), at.y - uRoda.z);
  roda = max(roda, e*step(length(dArco), uRoda.w)*step(0.45, abs(at.z)));   // caixas de roda do lado de lá também
  if (roda > 0.01) { // rodas do lado de lá ficam escondidas atrás da carroceria
    vec3 lw = normalize(mix(mat3(uFromM)*vec3(0.0, 0.0, sign(af.z)), mat3(uToM)*vec3(0.0, 0.0, sign(at.z)), e));
    float fl = dot(normalize(mat3(viewMatrix)*lw), vd);
    alpha *= mix(1.0, smoothstep(-0.22, -0.02, fl), roda*cull);
  }
  // ---- luz do carro: calculada no espaço do carro do lado que é carro (destino, se for; senão a origem) ----
  bool ladoT = pT < 8.5;
  mat3 Rr = ladoT ? uRotT : uRotF; vec4 Cc = ladoT ? uCarT : uCarF;
  vec3 nC = normalize(nW*Rr), vC = normalize(vd*Rr);          // v*M = transposta(M)*v: do mundo para o carro
  float yCar = (((ladoT ? pt : pf) - Cc.xyz)*Rr).y/max(Cc.w, 1e-4);
  float face = dot(nC, vC);
  vec3 L1 = normalize(vec3(0.30, 1.0, 0.40)), L2 = normalize(vec3(0.55, 0.25, 1.0));
  float dif = 0.20 + 0.66*max(dot(nC, L1), 0.0) + 0.16*max(dot(nC, L2), 0.0);
  vec3 rr = reflect(-vC, nC);
  float soft = smoothstep(0.72, 0.97, rr.y);
  float faixa = smoothstep(0.50, 0.60, rr.y)*(1.0 - smoothstep(0.86, 0.93, rr.y));   // faixa de luz larga que desenha o ombro
  float faixaV = exp(-pow((rr.y - 0.36)/0.075, 2.0));
  float fres = 0.45 + 0.55*pow(1.0 - max(face, 0.0), 2.0);
  float env = (0.60*soft + 1.30*faixa)*fres;
  vec3 Lb = normalize(vec3(-vC.x, 0.65, -vC.z));
  float rim = pow(1.0 - max(face, 0.0), 3.0)*max(dot(nC, Lb) + 0.25, 0.0);         // contraluz: recorta teto, ombros e capô
  float bF = pF < 8.5 ? luzCarro(floor(pF + 0.05), dif, env, soft, faixa, faixaV, fres, rim, face) : brilho(pF);
  float bT = pT < 8.5 ? luzCarro(floor(pT + 0.05), dif, env, soft, faixa, faixaV, fres, rim, face) : brilho(pT);
  float b = mix(bF, bT, e);
  float farol = mix(step(3.5, pF)*step(pF, 4.5), step(3.5, pT)*step(pT, 4.5), e);
  float luzp = mix(step(3.5, pF)*step(pF, 5.5), step(3.5, pT)*step(pT, 5.5), e);   // farol e lanterna não levam sombra
  b *= mix(1.0, 0.50 + 0.50*smoothstep(-0.46, 0.27, yCar), cull*(1.0 - luzp));      // sombra suave embaixo
  b = mix(b, 1.05*(1.0 - exp(-2.4*b)), cull*(1.0 - luzp));                           // exposição: compressão suave do brilho
  b = mix(b, mix(0.45, 1.75, uHead), farol);
  alpha *= mix(1.0, smoothstep(-0.12, 0.10, face), cull);                            // lado de trás some
  float red = mix(step(aFromP.z, uRedKF - 0.5), step(aToP.z, uRedKT - 0.5), e);
  float emph = mix(aFromP.w, aToP.w, e);
  vec3 col = mix(vec3(0.88, 0.90, 0.95), vec3(0.90, 0.94, 1.0), cull);
  // vermelho: no gráfico, chapado e forte; no carro, mantém a luz e o volume (brilhos claros puxam para o rosado, sombras ficam vermelho-escuro)
  vec3 verm = mix(vec3(1.0, 0.07, 0.15), mix(vec3(1.0, 0.05, 0.11), vec3(1.0, 0.50, 0.48), smoothstep(1.05, 1.55, b)*0.40), cull);
  col = mix(col, verm, red);
  col = mix(col, vec3(1.0, 0.97, 0.90), farol*uHead*(1.0 - red));
  b = mix(b, mix(max(b, 0.80), max(b*1.42 + 0.12, 0.52), cull), red);   // vermelho vivo até na sombra (capô e teto não somem)
  col = mix(col, vec3(1.0, 0.62, 0.58), surf*0.65*(1.0 - red));   // a linha do nível brilha do lado vazio; o lado cheio fica vermelho puro (a área vermelha é a do share)
  b += surf*(1.05 + 0.35*sin(uTime*3.1 + aSeed.y*20.0))*mix(1.0, 0.7, cull);
  b *= mix(1.0, mix(0.62, 1.20, red), uSurf);   // tanque: a parte cheia acende, a vazia recua
  b += band*1.1;
  b *= 1.0 + emph*0.9;
  float z = -mv.z; float dz = z - uDist;
  float fog = clamp((dz + 0.6)/5.5, 0.0, 1.0);
  float blur = 1.0 + abs(dz)*0.07;
  alpha *= mix((1.0 - 0.55*fog)/(blur*blur), 1.0, cull);
  alpha *= uFade;
  float szG = uSize*mix(tam(pF), tam(pT), e)*(uDist/z)*blur;
  float clT = pT < 8.5 ? classe(pT) : 1.0, clF = pF < 8.5 ? classe(pF) : 1.0;
  float szC = uCarPx*(uDist/z)*mix(clF, clT, e)*(1.0 + farol*0.43);
  float sz = mix(szG, szC, cull)*(1.0 + farol*uHead*0.25 + emph*0.35 + band*0.6 + surf*mix(0.55, 0.30*(1.0 - red), cull) + red*uSurf*mix(0.22, 0.0, cull));
  vCol = col*b; vA = alpha;
  if (uDbg > 0.0 && abs(pT - uDbg) < 0.5) { vCol = vec3(3.0, 0.0, 0.0); vA = 1.0; }
  if (uPass > 3.5) {          // cor do carro: mistura normal (como o protótipo aprovado), só a parte "carro" do ponto
    vA = alpha*cull;
    if (vA < (uPass > 4.5 ? 0.5 : 0.01)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
    if (uPass > 4.5) {        // medida do tanque (22/12): cada pixel guarda a ordem do ponto da lataria que está na frente (0 = não é lataria)
      float rk = floor(mix(aFromP.z, aToP.z, e) + 0.5), v = rk < uNb - 0.5 ? rk + 1.0 : 0.0;
      vCol = vec3(floor(v/65536.0), mod(floor(v/256.0), 256.0), mod(v, 256.0))/255.0; sz = max(sz*uMedTam, 7.0);   // fecha os vãos como o olho (pontos miúdos no celular)
    }
  } else if (uPass > 2.5) { // bloom contido: só os pontos dos faróis, grandes e bem fracos
    if (farol < 0.5 || uHead < 0.02 || alpha < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
    vA = 0.016*uHead*alpha; vCol = vec3(1.0, 0.96, 0.90); sz = min(sz*5.5, 32.0);
  } else if (uPass > 1.5) { // reflexo curto no chão: só a faixa de baixo do carro, para ele não flutuar
    float rf = 1.0 - smoothstep(0.0, 0.30, altura); vA = alpha*uRefl*0.22*rf*rf*cull; vCol = col*b*0.9;
    if (vA < 0.003) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  } else if (uPass > 0.5) {  // cor dos gráficos: mistura aditiva, só a parte "gráfico" do ponto
    vA = alpha*(1.0 - cull);
    if (vA < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  }
  if (uPass < 0.5) {
    if (alpha < 0.1 || cull < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
    mv.z -= 0.11*Cc.w; sz = uCarPx*(uDist/z)*2.5;       // pele de profundidade (como no protótipo): esconde o lado de lá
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
  if (uPass > 4.5) { gl_FragColor = vec4(vCol, 1.0); return; }
  if (uPass > 3.5) { gl_FragColor = vec4(vCol, vA*smoothstep(1.0, 0.24, d)); return; }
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
    uMedTam: { value: 1.6 }, uPx: { value: 1 }, uSize: { value: 2 }, uRedKF: { value: 0 }, uRedKT: { value: 0 }, uHead: { value: 0 },
    uScanX: { value: 0 }, uScanAmt: { value: 0 }, uLoose: { value: 0 }, uPass: { value: 1 }, uBias: { value: 0.13 },
    uTouch: { value: new THREE.Vector2(9, 9) }, uTouchAmt: { value: 0 }, uAspect: { value: 1 }, uDist: { value: DIST },
    uFade: { value: 1 }, uEsc: { value: 1 }, uRefl: { value: 0 }, uFloor: { value: -0.88 }, uSurf: { value: 0 }, uN: { value: N }, uNb: { value: 1e9 }, uDbg: { value: op.dbgParte || 0 },
    uKey3: { value: new THREE.Vector3(0.35, 0.82, 0.45).normalize() }, uRoda: { value: new THREE.Vector4(0, 0, 0, 0) }, uOut: { value: op.easing === 'out' ? 1 : 0 },
    uRotF: { value: new THREE.Matrix3() }, uRotT: { value: new THREE.Matrix3() }, uCarF: { value: new THREE.Vector4(0, 0, 0, 1) }, uCarT: { value: new THREE.Vector4(0, 0, 0, 1) }, uCarPx: { value: 2 },
  };
  let ptsRef = null, ptsBloom = null;
  const mats = [];
  if (renderer) {
    const mk = (uPass, extra) => { const m = new THREE.ShaderMaterial(Object.assign({ vertexShader: VERT, fragmentShader: FRAG, uniforms: Object.assign({}, U, { uPass: { value: uPass } }) }, extra)); mats.push(m); return m; };
    const add = (m, ordem) => { const p = new THREE.Points(geo, m); p.frustumCulled = false; p.renderOrder = ordem; scene.add(p); return p; };
    add(mk(0, { colorWrite: false, depthWrite: true, depthTest: true }), 0);                                   // profundidade (esconde o lado de trás)
    add(mk(4, { transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending }), 1);   // cor do carro (mistura normal)
    add(mk(1, { transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending }), 2); // cor dos gráficos
    ptsRef = add(mk(2, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), 3);   // reflexo no chão
    ptsBloom = add(mk(3, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), 4); // brilho dos faróis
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
  // caixa do carro NA TELA (mundo, em volta do centro), medida com uma amostra dos pontos: vista atual, giro lento (±0,16) e perspectiva
  const GIRO_AMP = 0.16;
  function caixaTela(nome, s, yawB, pitch, cx = 0, cy = 0, amp = GIRO_AMP) {   // amp: folga para o giro lento (0 = carro parado)
    const pl = pool(nome); if (!pl) return null;
    const passo = Math.max(1, Math.floor(Math.min(pl.M, 24000) / 900)), e = new THREE.Matrix3();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const yw of (amp ? [yawB - amp, yawB, yawB + amp] : [yawB])) {
      rotCarro(yw, pitch, e); const m = e.elements;
      for (let i = 0; i < Math.min(pl.M, 24000); i += passo) {
        const px = pl.pos[3 * i], py = pl.pos[3 * i + 1], pz = pl.pos[3 * i + 2];
        const wx = s * (m[0] * px + m[3] * py + m[6] * pz), wy = s * (m[1] * px + m[4] * py + m[7] * pz), wz = s * (m[2] * px + m[5] * py + m[8] * pz);
        const f = DIST / Math.max(1, DIST - wz), sx = (cx + wx) * f, sy = (cy + wy) * f;   // o centro também passa pela perspectiva
        if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
      }
    }
    return { x0, x1, y0: y0 - 0.22 * s, y1 };   // 0,22: o reflexo curto no chão
  }
  // escala e centro para o carro caber inteiro na área (w × h px), com margem, e ficar centrado nela
  function encaixar(nome, q, mxF = 0.04, myF = 0.03, sFixo = 0, yawB = vista.yawBase, amp = GIRO_AMP) {
    const [cxR, cyR] = px2w(q.x + q.w / 2, q.y + q.h / 2), aw = q.w * (1 - 2 * mxF) / ppw, ah = q.h * (1 - 2 * myF) / ppw;
    let s = sFixo || Math.min(aw / 5.6, ah / 2.25), cx = cxR, cy = cyR;
    if (!pool(nome)) return { s, cx, cy: cy + 0.12 * s };
    for (let k = 0; k < 5; k++) {   // escala e centro juntos (o centro fora do eixo muda a perspectiva); converge em 3-4 voltas
      let c = caixaTela(nome, s, yawB, vista.pitchBase, cx, cy, amp);
      if (!sFixo) { s *= Math.min(aw / (c.x1 - c.x0), ah / (c.y1 - c.y0)); c = caixaTela(nome, s, yawB, vista.pitchBase, cx, cy, amp); }
      cx += cxR - (c.x0 + c.x1) / 2; cy += cyR - (c.y0 + c.y1) / 2;
    }
    return { s, cx, cy };
  }
  function alvoQuadro() {
    if (!regiao) return encaixar(est.carro, { x: W * 0.05, y: H * 0.22, w: W * 0.90, h: H * 0.56 });
    return encaixar(est.carro, regiao);
  }
  const enq = { s: 1, cx: 0, cy: 0 };
  let enqAnim = null;
  const escalaCarro = () => alvoQuadro().s;
  function tamanhoPonto() { const s = escalaCarro(), area = (5.3 * s * ppw) * (1.8 * s * ppw); return clamp(Math.sqrt(area * 1.2 / N), 1.3, 3.6); }
  const px2w = (x, y) => [(x - W / 2) / ppw, -(y - H / 2) / ppw];

  const YAW34 = -0.94;   // 3/4 de frente, igual ao protótipo aprovado (câmera a 36° da frente, 9° acima)
  const vista = { yaw: YAW34, yawBase: YAW34, pitch: 0.16, pitchBase: 0.16, vy: 0, vp: 0, toque: -1e9 };
  let giroLento = op.giroLento !== false;
  const _m4a = new THREE.Matrix4(), _m4b = new THREE.Matrix4();
  function rotCarro(yaw, pitch, out = new THREE.Matrix3()) { _m4a.makeRotationX(pitch).multiply(_m4b.makeRotationY(yaw)); return out.setFromMatrix4(_m4a); }
  // luz do carro: rotação e (centro, escala) do carro no mundo; para o shader levar normal e altura de volta ao espaço do carro
  const luzCarroAtual = () => ({ rot: rotCarro(vista.yaw, vista.pitch), car: new THREE.Vector4(enq.cx, enq.cy, 0, enq.s) });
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
      if (this.n > N) console.warn('br-pontos: vagas', this.n, 'de', N);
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
  // carro-tanque (22/12): o nível segue a ÁREA visível da lataria na vista do momento (tabelaArea/kArea); rodas ficam neutras
  const Kcarro = () => {
    if (est.sharePct == null) return 0;
    const pl = pool(est.carro); if (!pl) return 0;
    // carro já na tela: o nível sai da medida na GPU (os pixels de verdade da lataria); antes disso, da tabela de área
    if (cur.layout?.tipo === 'carro' && cur.layout.carro === est.carro && !tr) { rankVermelho(pl, N); const kg = kGpu(est.sharePct, pl.nCorpo[N]); if (kg != null) return kg; }
    return kArea(pl, N, vista.yawBase, vista.pitchBase, est.sharePct, escalaCarro());
  };
  // 22/12 (forma_v4): mede, na vista do momento, quantos pixels da lataria cada ponto ocupa (passo 5, numa textura fora da
  // tela, pontos opacos um pouco maiores para fechar os vãos como o olho fecha) e devolve o K que deixa pct% DESSES pixels
  // em vermelho. Custa um desenho e uma leitura (~ms); só quando o share muda.
  let rtMed = null, cenaMed = null, bufMed = null;
  // Compila os shaders da cena para o destino atual e espera ficarem prontos sem travar a tela (KHR_parallel_shader_compile).
  // Não usa renderer.compileAsync do three r160: o laço dele (setTimeout de 10 ms) lê properties.get(material).currentProgram
  // sem conferir se o material ainda existe; se o palco é destruído (dispose) no meio, o programa some e dá
  // "Cannot read properties of undefined (reading 'isReady')". Aqui o laço termina quando o palco é destruído e trata o
  // material descartado como resolvido.
  function compilarParalelo(cena) {
    const mats = renderer.compile(cena, cam), paralelo = renderer.extensions.has('KHR_parallel_shader_compile');
    if (!(mats instanceof Set) || !mats.size) return Promise.resolve(true);
    return new Promise(res => {
      const ver = () => {
        if (destruido) return res(false);
        for (const m of mats) { const prog = renderer.properties.get(m).currentProgram; if (!prog || prog.isReady()) mats.delete(m); }
        if (!mats.size) return res(true);
        setTimeout(ver, 10);
      };
      if (paralelo) ver(); else setTimeout(ver, 10);
    });
  }
  function alvoMedida() {
    const w = Math.max(64, Math.round(W)), h = Math.max(64, Math.round(H));
    if (!rtMed || rtMed.width !== w || rtMed.height !== h) { if (rtMed) rtMed.dispose(); rtMed = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true }); bufMed = new Uint8Array(w * h * 4); }
    return { w, h };
  }
  // compila o programa da medida já para a textura fora da tela (o programa muda com o destino), em paralelo, sem travar a tela
  let medAquecida = false;
  function aquecerMedida() {
    if (medAquecida || !renderer || modo2d || destruido) return; medAquecida = true;
    try { alvoMedida(); const c = cenaMedida(), rt0 = renderer.getRenderTarget(); renderer.setRenderTarget(rtMed);
      compilarParalelo(c);
      renderer.setRenderTarget(rt0); } catch (e) { /* nada */ }
  }
  function cenaMedida() {   // o programa da medida é compilado antes (aquecer), senão a 1ª medida trava ~200 ms no celular
    if (cenaMed) return cenaMed;
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: Object.assign({}, U, { uPass: { value: 5 } }), depthWrite: true, depthTest: true, transparent: false, blending: THREE.NoBlending });
    mats.push(m); const pm = new THREE.Points(geo, m); pm.frustumCulled = false; cenaMed = new THREE.Scene(); cenaMed.add(pm);
    return cenaMed;
  }
  function kGpu(pct, nb) {
    if (!renderer || modo2d || !(pct > 0)) return null;
    if (pct >= 100) return nb;
    try {
      const { w, h } = alvoMedida();
      cenaMedida();
      const uT0 = U.uT.value, px0 = U.uPx.value, rt0 = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
      U.uT.value = 1; U.uPx.value = 1;
      renderer.setRenderTarget(rtMed); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(cenaMed, cam);
      renderer.readRenderTargetPixels(rtMed, 0, 0, w, h, bufMed);
      renderer.setRenderTarget(rt0); renderer.setClearColor(cc, ca); U.uT.value = uT0; U.uPx.value = px0;
    } catch (e) { return null; }
    const cont = new Uint32Array(nb + 1); let tot = 0;
    for (let k = 0; k < bufMed.length; k += 4) { if (!bufMed[k + 3]) continue; const r = bufMed[k] * 65536 + bufMed[k + 1] * 256 + bufMed[k + 2] - 1; if (r >= 0 && r < nb) { cont[r]++; tot++; } }
    if (tot < 50) return null;
    const alvo = pct / 100 * tot; let ac = 0;
    for (let r = 0; r < nb; r++) { ac += cont[r]; if (ac >= alvo) return r + 1; }
    return nb;
  }
  function contasBase() {      // pontos e vermelhos por item da base (os mesmos em todas as vistas: identidade dos pontos)
    const b = est.base, totV = b.itens.reduce((a, i) => a + i.v, 0), totF = b.itens.reduce((a, i) => a + i.f, 0);
    const K = kDe(totF, totV), cont = repartir(N, b.itens.map(i => i.v)), reds = repartir(K, b.itens.map(i => i.f));
    for (let i = 0; i < cont.length; i++) if (reds[i] > cont[i]) reds[i] = cont[i];
    return { totV, totF, K, cont, reds, idx: id => b.itens.findIndex(i => i.id === id) };
  }
  const valorTxt = it => it.valorTxt ?? `<span class="n v">${pct(shareDe(it))}</span>`;
  const subTxt = (it, comF) => it.subTxt ?? (comF ? `${it.v} vendas · ${it.f} fin.` : `${it.v} vendas`);

  // ---------- formas ----------
  // vagas do carro: dependem só do carro e de N — montadas uma vez e reaproveitadas (tira o tranco do começo das transições)
  function vagasCarro(nome) {
    const pl = pool(nome);
    if (!pl) throw new Error('br-pontos: carro ' + nome + ' ainda não carregado');
    const ch = 'carro:' + N; if (pl.cache[ch]) return pl.cache[ch];
    const rk = rankVermelho(pl, N), v = new Vagas(), M = Math.min(N, pl.M);
    // todos os pontos do carro têm ordem de vermelho (rank); o share só move o limite K (uRedKT) — sem refazer a forma
    for (let i = 0; i < M; i++) v.add(pl.pos[3 * i], pl.pos[3 * i + 1], pl.pos[3 * i + 2], 1, pl.part[i], true, 0, rk[i], pl.nor[3 * i], pl.nor[3 * i + 1], pl.nor[3 * i + 2]);
    for (let i = M; i < N; i++) { const j = i % M; v.add(pl.pos[3 * j], pl.pos[3 * j + 1], pl.pos[3 * j + 2], 0, pl.part[j], false); }   // além do carregado: ocultos
    v.fechar();
    return (pl.cache[ch] = v);
  }
  function layoutCarro(nome, K) {
    const v = vagasCarro(nome);
    if (!enqAnim) Object.assign(enq, alvoQuadro());
    const plc = pool(nome); rankVermelho(plc, N);
    return { tipo: 'carro', carro: nome, vagas: v, pool: nome, rotativo: true, K, Kvis: K, luz: luzCarroAtual, nb: plc.nCorpo[N],
      mat: () => matrizCarro(vista.yaw, vista.pitch, enq.s, enq.cx, enq.cy), rotulos: [], alvos: [] };
  }
  function layoutNuvem() {
    const v = new Vagas(), hw = W / ppw / 2, hh = H / ppw / 2;
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      v.add(Math.cos(a) * r * hw * 0.98, Math.sin(a) * r * hh * 0.9, (Math.random() - 0.6) * 5, 0.35 + Math.random() * 0.3, 9, false);
    }
    return { tipo: 'nuvem', vagas: v.fechar(), K: 0, Kvis: 0, mat: null, rotulos: [], alvos: [], aleatoria: true };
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
      const n = Math.min(cont[b], Math.max(24, Math.round(r.w * r.h * 1.0))), red = r.cor === 'vermelho', alpha = r.cor === 'cinza' ? 0.42 : 1, part = r.cor === 'cinza' ? 10 : 9, em = r.destaque ? 0.6 : 0, g = gid(r.id);
      const per = 2 * (r.w + r.h), nBorda = Math.round(n * Math.min(0.2, (per * 1.5) / area[b] + 0.05));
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
  let cacheNuvem = null;
  function formaNuvemFundo() {    // fundo discreto para cenas só de texto (montado uma vez por tamanho de tela)
    const ch = N + ':' + Math.round(W) + 'x' + Math.round(H);
    if (cacheNuvem && cacheNuvem.ch === ch) return { tipo: 'nuvem', vagas: cacheNuvem.v, K: 0, Kvis: 0, mat: null, rotulos: [], alvos: [], aleatoria: true };
    const v = new Vagas(), hw = W / ppw / 2, hh = H / ppw / 2;
    for (let i = 0; i < N; i++) {
      const [u, w2] = R2(i, 77);
      v.add((u * 2 - 1) * hw * 1.02, (w2 * 2 - 1) * hh * 1.02, -1.5 - Math.random() * 4, 0.10 + Math.random() * 0.14, 10, false);
    }
    cacheNuvem = { ch, v: v.fechar() };
    return { tipo: 'nuvem', vagas: cacheNuvem.v, K: 0, Kvis: 0, mat: null, rotulos: [], alvos: [], aleatoria: true };
  }

  function formaPerdas(lista, total) {
    const nome = est.carro, pl = pool(nome), rk = rankVermelho(pl, N), K = Kcarro();
    const R = regiao || { x: 0, y: 0, w: W, h: H }, mob = R.w < 560, pilhaH = mob ? 54 : 74, rotH = mob ? 50 : 56;
    const s = Math.min(escalaCarro() * 0.92, (R.h - pilhaH - rotH - 40) / (2.0 * ppw));
    const [cxC, cyW] = px2w(R.x + R.w / 2, R.y + (R.h - pilhaH - rotH - 20) / 2);
    const M = matrizCarro(vista.yaw, vista.pitch, s, cxC, cyW);
    const lojasP = lista.filter(l => l.p > 0), tmp = new THREE.Vector3(), nv = new THREE.Vector3(), v = new Vagas(), wx = new Float32Array(N);
    for (let i = 0; i < N; i++) {     // o carro, já no mundo
      const j = i < pl.M ? i : i % pl.M;
      tmp.set(pl.pos[3 * j], pl.pos[3 * j + 1], pl.pos[3 * j + 2]).applyMatrix4(M);
      nv.set(pl.nor[3 * j], pl.nor[3 * j + 1], pl.nor[3 * j + 2]).transformDirection(M);
      v.add(tmp.x, tmp.y, tmp.z, i < pl.M ? 1 : 0, pl.part[j], rk[i] < K, 0, rk[i], nv.x, nv.y, nv.z);
      wx[i] = tmp.x;
    }
    const yBase = R.y + R.h - rotH - 6, slot = R.w / Math.max(1, lojasP.length), rot = [], usado = new Uint8Array(N), maxP = Math.max(...lojasP.map(l => l.p), 1);
    const cand0 = []; for (let i = 0; i < Math.min(N, pl.M); i++) if (rk[i] >= K && Math.floor(pl.part[i]) !== 8) cand0.push(i);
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
    const luz = { rot: rotCarro(vista.yaw, vista.pitch), car: new THREE.Vector4(cxC, cyW, 0, s) };
    return { tipo: 'perdas', carro: nome, vagas: v, pool: nome, K: v.K, Kvis: v.K, mat: null, rotulos: rot, alvos: [], luz: () => luz, escala: s };
  }

  // dois (ou mais) carros-tanque lado a lado, cada um cheio pelo próprio share (ex.: Novos e Seminovos).
  // Cada carro usa o começo da lista de pontos (a ordem é progressiva: é uma boa amostra). Mesma escala e mesma altura
  // para todos (a luz e a sombra batem). O vermelho dos dois anda junto: o ponto de ordem r do carro c recebe
  // r × Kmax / K_c, e o limite comum vai de 0 a Kmax; no fim, cada carro tem exatamente K_c pontos vermelhos.
  // comprimento aparente do eixo do carro (frente-traseira) ÷ o da largura, na tela (mede o ângulo em que o carro aparece)
  function razaoEixos(yaw, pitch, s, cx, cy) {
    const M = matrizCarro(yaw, pitch, s, cx, cy), pr = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(M), f = DIST / Math.max(1, DIST - v.z); return [v.x * f, v.y * f]; };
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    return d(pr(2.6, 0, 0), pr(-2.6, 0, 0)) / d(pr(0, 0, 0.9), pr(0, 0, -0.9));
  }
  function formaTanques(d) {
    const nome = d.carro || est.carro, pl = pool(nome), regs = d.regs, nC = Math.max(1, regs.length);
    if (!pl) throw new Error('br-pontos: carro ' + nome + ' ainda não carregado');
    const per = Math.floor(N / nC), rk = rankVermelho(pl, per), ks = pl.chaves[per];
    // forma_v5: a câmera fica no meio; um carro à esquerda é visto mais pela frente e um à direita mais pelo lado. Cada carro
    // gira o ângulo da linha de visada até ele (atan(cx/DIST)) para os dois aparecerem no MESMO ângulo e com o mesmo tamanho.
    const yawDe = cx => YAW34 - Math.atan2(cx, DIST);
    let yaws = regs.map(() => YAW34), s = 0, centros = null;
    for (let k = 0; k < 3; k++) {
      s = Math.min(...regs.map((q, c) => encaixar(nome, q, 0.03, 0.03, 0, yaws[c], 0).s));   // carros-tanque ficam parados: sem folga de giro
      centros = regs.map((q, c) => encaixar(nome, q, 0.03, 0.03, s, yaws[c], 0));
      yaws = centros.map(c => yawDe(c.cx));
    }
    // a perspectiva fora do centro também estica o carro: acerta o giro de cada um até o ângulo MEDIDO na tela (razão entre o
    // comprimento e a largura aparentes) ser o mesmo do carro visto bem de frente para a câmera
    const pitch = vista.pitchBase;
    regs.forEach((q, c) => {
      const cy = centros[c].cy, alvo = razaoEixos(YAW34, pitch, s, 0, cy);
      let y = yaws[c];
      for (let k = 0; k < 4; k++) {
        const f = razaoEixos(y, pitch, s, centros[c].cx, cy) - alvo, d = (razaoEixos(y + 0.01, pitch, s, centros[c].cx, cy) - razaoEixos(y - 0.01, pitch, s, centros[c].cx, cy)) / 0.02;
        if (!(Math.abs(d) > 1e-6) || Math.abs(f) < 1e-4) break;
        y = clamp(y - f / d, yaws[c] - 0.35, yaws[c] + 0.35);
      }
      yaws[c] = y; centros[c] = encaixar(nome, q, 0.03, 0.03, s, y, 0);
    });
    const Ks = regs.map((q, c) => kArea(pl, per, yaws[c], pitch, q.share, s)), Kmax = Math.max(1, ...Ks);
    const yaw = YAW34;
    const v = new Vagas(), tmp = new THREE.Vector3(), nv = new THREE.Vector3(), g = new Float32Array(N).fill(1e9);
    let c0 = null;
    regs.forEach((q, c) => {
      const cx = centros[c].cx, cy = centros[c].cy, Mx = matrizCarro(yaws[c], pitch, s, cx, cy);
      if (!c0) c0 = [cx, cy];
      for (let i = 0; i < per; i++) {
        const j = i < pl.M ? i : i % pl.M;
        tmp.set(pl.pos[3 * j], pl.pos[3 * j + 1], pl.pos[3 * j + 2]).applyMatrix4(Mx);
        nv.set(pl.nor[3 * j], pl.nor[3 * j + 1], pl.nor[3 * j + 2]).transformDirection(Mx);
        const k = v.add(tmp.x, tmp.y, tmp.z, i < pl.M ? 1 : 0, pl.part[j], false, 0, 0, nv.x, nv.y, nv.z, gid('tanque:' + c));
        g[k] = Ks[c] > 0 && rk[i] < 1e8 ? rk[i] * Kmax / Ks[c] : 1e9;
      }
    });
    v.fechar();
    for (let i = 0; i < N; i++) v.prm[4 * i + 2] = g[i];
    const luz = { rot: rotCarro(yaw, pitch), car: new THREE.Vector4(c0[0], c0[1], 0, s) };
    return { tipo: 'tanques', carro: nome, vagas: v, K: 0, Kvis: 0, Kfinal: Kmax, Ks, nb: pl.nCorpo[per], mat: null, rotulos: [], alvos: [], luz: () => luz, escala: s, fatorPonto: Math.SQRT2,
      carros: centros.map((c, i) => ({ cx: c.cx, cy: c.cy, yaw: yaws[i] })) };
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
  function ordemEspacial(P, red, idx, cache) {   // ordena um subconjunto: vermelhos primeiro, depois x, y, z
    const xyz = cache && cache.ord && cache.ord.length === idx.length ? cache.ord : ordemXYZ(P, idx);
    if (cache) cache.ord = xyz;
    const L = xyz.length, out = new Uint32Array(L); let k = 0;
    for (let n = 0; n < L; n++) if (red[xyz[n]]) out[k++] = xyz[n];
    for (let n = 0; n < L; n++) if (!red[xyz[n]]) out[k++] = xyz[n];
    return out;
  }
  function ordemXYZ(P, idx) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const i of idx) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const sx = 47.99 / (x1 - x0 + 1e-6), sy = 23.99 / (y1 - y0 + 1e-6), sz = 98.99 / (z1 - z0 + 1e-6);
    // chave inteira com o índice embutido: ordenação numérica nativa (muito mais rápida que sort com comparador)
    const L = idx.length, k = new Float64Array(L), B = 131072;
    for (let n = 0; n < L; n++) {
      const i = idx[n];
      const c = Math.floor((P[3 * i] - x0) * sx) * 2500 + Math.floor((P[3 * i + 1] - y0) * sy) * 100 + Math.floor((P[3 * i + 2] - z0) * sz);
      k[n] = c * B + i;
    }
    k.sort();
    const out = new Uint32Array(L);
    for (let n = 0; n < L; n++) out[n] = k[n] % B;
    return out;
  }
  function particao(ord, red) {   // ordem espacial já pronta: vermelhos primeiro, sem reordenar
    const L = ord.length, out = new Uint32Array(L); let k = 0;
    for (let n = 0; n < L; n++) if (red[ord[n]]) out[k++] = ord[n];
    for (let n = 0; n < L; n++) if (!red[ord[n]]) out[k++] = ord[n];
    return out;
  }
  function casar(P, redA, grpA, Pv, redB, grpB, cacheB, ordA) {   // cada ponto vai para uma vaga; mesmo grupo primeiro (só o item tocado se abre)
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
      const a = ordA && restoA.length === N ? particao(ordA, redA) : ordemEspacial(P, redA, restoA), b = ordemEspacial(Pv, redB, restoB, restoB.length === N ? cacheB : null);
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
    if (T > 0.5) { U.uRotF.value.copy(U.uRotT.value); U.uCarF.value.copy(U.uCarT.value); }
  }
  function transicao(L, { dur = 1500, stag = 0.55, spread = 0.22, curve = 0, diag = [0.8, -0.6], instant = false, fixa = false } = {}) {
    if (op.fundo) container.style.pointerEvents = L.rotativo ? 'auto' : 'none';   // atrás do DOM: só recebe toque quando o carro gira
    if (!renderer || modo2d) { cur.layout = L; if (modo2d) desenhar2D(); return Promise.resolve(); }
    if (op.duracao && !fixa) { dur = op.duracao; stag = Math.min(stag, 0.35); }
    if (REDUZ && !instant) { dur = Math.min(dur, 600); spread = 0; curve = 0; stag = 0.15; }
    let interrompida = false;
    if (tr) { congelarMeio(); tr.resolve(); tr = null; interrompida = true; }
    else { A.aFrom.set(A.position); A.aFromN.set(A.aToN); A.aFromP.set(A.aToP); U.uFromM.value.copy(U.uToM.value); U.uRedKF.value = U.uRedKT.value; U.uRotF.value.copy(U.uRotT.value); U.uCarF.value.copy(U.uCarT.value); }
    const _t0 = performance.now();
    const P = posMundo(A.aFrom, U.uFromM.value), vg = L.vagas;
    let perm;
    if (L.pool && cur.pool === L.pool) perm = cur.poolIdx;
    else if (cur.layout?.aleatoria && U.uRedKF.value < 0.5) { perm = new Int32Array(N); for (let i = 0; i < N; i++) perm[i] = i; }   // de uma nuvem ao acaso: qualquer casamento serve
    else {
      const redA = new Uint8Array(N); for (let i = 0; i < N; i++) redA[i] = A.aFromP[4 * i + 2] < U.uRedKF.value - 0.5 ? 1 : 0;
      const Pv = posMundo(vg.pos, L.mat ? L.mat() : new THREE.Matrix4());
      const redB = new Uint8Array(N); for (let i = 0; i < N; i++) redB[i] = vg.prm[4 * i + 2] < L.Kvis - 0.5 ? 1 : 0;
      // a ordem espacial da origem já é conhecida: é a do destino anterior (ordenado quando foi destino), levada pela permutação
      let ordA = null;
      if (!interrompida && cur.ordSlots && cur.permAtual && cur.ordSlots.length === N && !cur.grp.some(g => g)) {
        const inv = new Int32Array(N); for (let i = 0; i < N; i++) inv[cur.permAtual[i]] = i;
        ordA = new Uint32Array(N); for (let n = 0; n < N; n++) ordA[n] = inv[cur.ordSlots[n]];
      }
      perm = casar(P, redA, cur.grp, Pv, redB, vg.grp, vg, ordA);
    }
    const _t1 = performance.now();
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
    cur.permAtual = perm; cur.ordSlots = vg.ord && vg.ord.length === N ? vg.ord : null;
    let d0 = 1e9, d1 = -1e9; const dk = new Float32Array(N);   // atraso: diagonal na tela (movimento) + um pouco de acaso
    for (let i = 0; i < N; i++) { const d = P[3 * i] * diag[0] + P[3 * i + 1] * diag[1]; dk[i] = d; if (d < d0) d0 = d; if (d > d1) d1 = d; }
    for (let i = 0; i < N; i++) A.aKey[i] = clamp(((dk[i] - d0) / (d1 - d0 + 1e-6)) * 0.72 + A.aSeed[4 * i] * 0.28, 0, 1);
    U.uToM.value.copy(L.mat ? L.mat() : new THREE.Matrix4());
    if (L.luz) { const lz = L.luz(); U.uRotT.value.copy(lz.rot); U.uCarT.value.copy(lz.car); }
    U.uRedKT.value = L.Kvis; U.uNb.value = L.nb ?? 1e9;
    const ro = L.tipo === 'carro' ? RODAS[L.carro] : null;
    if (ro) U.uRoda.value.set(ro[0], ro[1], ro[2], ro[3]); else U.uRoda.value.set(0, 0, 0, 0);
    U.uStag.value = stag; U.uSpread.value = spread; U.uCurve.value = curve;
    atualizarAtributos();
    etapas.push([L.tipo, Math.round(_t1 - _t0), Math.round(performance.now() - _t1)]); if (etapas.length > 40) etapas.shift();
    cur.layoutAnterior = cur.layout?.tipo; cur.layout = L;
    limparRotulos();
    if (instant) { U.uT.value = 1; mostrarRotulos(L); return Promise.resolve(); }
    U.uT.value = 0; pulo = true;   // o próximo quadro não conta o tempo de montagem: a animação começa do zero, sem salto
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
    else if (t === 'tanques') {
      const rs = r.dados.regs;
      rs.forEach(q => { const R = Math.min(q.w, q.h) * 0.36, cx = q.x + q.w / 2, cy = q.y + q.h / 2, C = 2 * Math.PI * R;
        s.push(`<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#33363b" stroke-width="12"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#e3001b" stroke-width="12" stroke-dasharray="${C * q.share / 100} ${C}" transform="rotate(-90 ${cx} ${cy})"/>`); });
    }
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
    U.uRotF.value.copy(U.uRotT.value); U.uCarF.value.copy(U.uCarT.value);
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
      case 'tanques': { const L = formaTanques(r.dados); if (r.cheio) L.Kvis = L.Kfinal; return L; }
      default: throw new Error('br-pontos: forma desconhecida ' + r.tipo);
    }
  }
  const tempos = [], etapas = [];   // etapas: [tipo, casar (ms), copiar (ms)]
  // a montagem (construir) e o casamento dos pontos (transição) rodam em quadros separados: o quadro mais longo cai à metade
  let filaIr = Promise.resolve();
  function ir(receita, opTr = {}) {
    cur.receita = receita;
    const t0 = performance.now(), L = construir(receita), t1 = performance.now();
    const fazer = () => { const a = performance.now(), p = transicao(L, opTr), t2 = performance.now();
      tempos.push([receita.tipo, Math.round(t1 - t0), Math.round(t2 - a)]); if (tempos.length > 40) tempos.shift(); return p; };
    if (opTr.instant || !renderer || modo2d || !rodando) return fazer();
    // a fila só espera o COMEÇO da transição anterior (uma nova transição continua interrompendo a de antes)
    const vez = filaIr = filaIr.then(() => new Promise(res => requestAnimationFrame(() => res({ p: fazer() }))));
    return vez.then(o => o.p);
  }

  // ---------- laço de animação ----------
  let pulo = false;
  let rodando = false, ultimo = 0, scanX = 0, scanAlvo = 0, soltarAlvo = 0, kAnim = null, headAnim = null, fadeAnim = null, destruido = false;
  function quadro(now) {
    if (!rodando) return;
    requestAnimationFrame(quadro);
    const dtBruto = ultimo ? now - ultimo : 16.7, dt = pulo ? 16.7 : Math.min(dtBruto, 100); ultimo = now; pulo = false;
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
    if (cur.layout?.rotativo) {   // giro com inércia; parado, volta devagar para a vista 3/4 de frente e balança de leve em volta dela
      if (!arrasto && !REDUZ) { vista.yaw += vista.vy; vista.pitch = clamp(vista.pitch + vista.vp, -0.05, 0.5); const k = Math.pow(0.94, dt / 16.7); vista.vy *= k; vista.vp *= k; }
      if (arrasto) vista.toque = relogio;
      if (!arrasto && giroLento && !REDUZ && relogio - vista.toque > 2500 && Math.abs(vista.vy) < 0.002) {
        const alvo = vista.yawBase + GIRO_AMP * Math.sin(relogio / 1000 * Math.PI * 2 / 18);
        let d = alvo - vista.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        vista.yaw += d * Math.min(1, 0.012 * dt / 16.7);
      }
      if (!arrasto) vista.pitch += (vista.pitchBase - vista.pitch) * 0.02;
      U.uToM.value.copy(cur.layout.mat());
      if (cur.layout.luz) { const lz = cur.layout.luz(); U.uRotT.value.copy(lz.rot); U.uCarT.value.copy(lz.car); }
    }
    { const sC = (cur.layout && cur.layout.luz ? U.uCarT.value.w : U.uCarF.value.w) || enq.s;   // tamanho do ponto do carro: 0,0168 do carro (como no protótipo), compensado pela quantidade de pontos
      U.uCarPx.value = 0.0168 * Math.sqrt(64000 / N) * sC * ppw * (op.tamanhoCarro || 1) * (cur.layout?.fatorPonto || 1); }
    const alvoT = toque.ativo && !REDUZ ? 1 : 0;   // afastamento do toque, com volta suave
    toque.amt += (alvoT - toque.amt) * (alvoT ? 0.18 : 0.06) * dt / 16.7;
    U.uTouchAmt.value = toque.amt < 0.002 ? 0 : toque.amt;
    const sa = U.uScanAmt.value + ((scanAlvo ? 1 : 0) - U.uScanAmt.value) * 0.08 * dt / 16.7;   // túnel de vento
    U.uScanAmt.value = sa < 0.003 ? 0 : sa;
    if (U.uScanAmt.value > 0) { const span = W / ppw * 0.55; scanX -= dt / 1000 * span * (REDUZ ? 0.6 : 1.6); if (scanX < -span) scanX = span; U.uScanX.value = scanX; } else scanX = W / ppw * 0.55;
    U.uLoose.value += (soltarAlvo - U.uLoose.value) * 0.03;
    const surfAlvo = ((cur.layout?.tipo === 'carro' && est.sharePct != null) || (cur.layout?.tipo === 'tanques' && cur.receita?.cheio)) && !tr && !REDUZ ? 1 : 0;   // superfície do tanque
    U.uSurf.value += (surfAlvo - U.uSurf.value) * (surfAlvo ? 0.05 : 0.3) * dt / 16.7; if (U.uSurf.value < 0.003) U.uSurf.value = 0;
    const refAlvo = cur.layout?.tipo === 'carro' && (!tr || tr.deCarro) ? 1 : 0;
    U.uRefl.value += (refAlvo - U.uRefl.value) * (refAlvo ? 0.04 : 0.25) * dt / 16.7;
    if (ptsRef) ptsRef.visible = U.uRefl.value > 0.01 && !op.semReflexo;
    if (ptsBloom) ptsBloom.visible = U.uHead.value > 0.02 && !!cur.layout && ['carro', 'perdas', 'tanques'].includes(cur.layout.tipo);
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
  if (renderer && !modo2d) compilarParalelo(scene);   // shaders em paralelo (KHR_parallel_shader_compile)
  const preparar = nome => carregar(nome, N).then(() => {   // forma_v4: o 2º carro fica pronto em pedaços, nos intervalos (sem tranco na 1ª troca)
    const ocioso = (window.requestIdleCallback || setTimeout), passos = [
      () => vagasCarro(nome),
      () => aquecerMedida(),
      () => rankVermelho(pool(nome), N),
      () => tabelaArea(pool(nome), N, vista.yawBase, vista.pitchBase, escalaCarro())];
    const prox = i => { if (i >= passos.length || modo2d || destruido) return; ocioso(() => { try { passos[i](); } catch (e) { /* nada */ } prox(i + 1); }, { timeout: 600 }); };
    prox(0); }, () => {});
  preparar(op.carroInicial || 'picape');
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
      const carga = carregar(carro, N);
      if (!instantaneo && !REDUZ && !pool(carro)) { U.uHead.value = 0; await ir({ tipo: 'nuvem' }, { instant: true }); }   // a nuvem aparece já, enquanto o carro chega
      await carga;
      if (instantaneo) { await ir({ tipo: 'carro', carro, mostrar: est.sharePct != null }, { instant: true }); U.uHead.value = 1; return; }
      if (REDUZ) {
        U.uFade.value = 0; await ir({ tipo: 'carro', carro, mostrar: false }, { instant: true }); U.uHead.value = 1;
        await new Promise(res => { fadeAnim = { t0: relogio, res }; });
        return;
      }
      U.uHead.value = 0;
      if (cur.layout?.tipo !== 'nuvem') await ir({ tipo: 'nuvem' }, { instant: true });
      await ir({ tipo: 'carro', carro, mostrar: est.sharePct != null }, { dur: 2000, stag: 0.45, spread: 0.35, diag: [0.8, -0.5], fixa: true });
      await new Promise(res => { headAnim = { t0: relogio, res }; });
    },
    /** Mostra o carro ('picape' | 'suv'). Troca de carro = os mesmos pontos se refazem. */
    async carro(nome = est.carro) {
      if (!modo2d) await carregar(nome, N);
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
    /** Dois carros-tanque lado a lado: regs = [{x, y, w, h, share}] em px do container. Os pontos voam e depois enchem juntos. */
    async tanques(regs, { carro = est.carro, animar = true } = {}) {
      soltarAlvo = 0; est.sel = [];
      if (modo2d || !renderer) { cur.receita = { tipo: 'tanques', dados: { regs, carro }, cheio: true }; if (modo2d) desenhar2D(); return; }
      await carregar(carro, N);
      await ir({ tipo: 'tanques', dados: { regs, carro } }, { dur: 1500, stag: 0.4, diag: [1, 0] });
      const L = cur.layout; if (!L || L.tipo !== 'tanques') return;
      cur.receita.cheio = true;
      if (!animar || REDUZ) { U.uRedKT.value = L.Kfinal; L.Kvis = L.Kfinal; return; }
      return new Promise(res => { kAnim = { de: 0, ate: L.Kfinal, t0: relogio, ms: 1600, res }; });
    },
    /** Tudo volta a ser carro (curvas no retorno: acolhimento). */
    async voltar({ carro = 'picape' } = {}) { if (!modo2d) await carregar(carro, N); soltarAlvo = 0; est.sel = []; est.carro = carro; return ir({ tipo: 'carro', carro, mostrar: est.sharePct != null }, { dur: 1700, curve: 0.65, spread: 0.12 }); },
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
    etapas: () => etapas.slice(),
    on(ev, fn) { (ouv[ev] || (ouv[ev] = [])).push(fn); return () => { ouv[ev] = ouv[ev].filter(f => f !== fn); }; },
    onToque(fn) { return palco.on('toque', fn); },
    /** Vista fixa do carro: 'frente' | 'lado' | '34' | 'tras34' | 'tras'. */
    vista(v) {
      vista.yaw = vista.yawBase = v === 'frente' ? -Math.PI / 2 : v === 'lado' ? 0 : v === 'tras' ? Math.PI * 0.75 : v === 'tras34' ? 0.66 : YAW34;
      vista.pitch = vista.pitchBase = v === 'lado' ? 0.05 : v === 'frente' ? 0.10 : 0.16; vista.vy = vista.vp = 0;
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
    /** Giro lento automático em volta da vista principal (liga/desliga). */
    giro(sim) { giroLento = !!sim; },
    /** Baixa o carro antes de ser pedido (ex.: a resposta fala de um SUV). */
    precarregar(nome) { if (modo2d) return Promise.resolve(); preparar(nome); return carregar(nome, N).then(() => true, () => false); },
    _uT: () => U.uT.value,
    /** Diagnóstico do enquadramento (px do container): região pedida, escala/centro atuais e a caixa do carro na tela. */
    diag() {
      const c = caixaTela(est.carro, enq.s, vista.yawBase, vista.pitchBase, enq.cx, enq.cy), w2p = (x, y) => [x * ppw + W / 2, -y * ppw + H / 2];
      const a = c ? w2p(c.x0, c.y1) : null, b = c ? w2p(c.x1, c.y0) : null;
      const L = cur.layout, tanques = L?.tipo === 'tanques' && L.carros ? L.carros.map(c => {
        const k = caixaTela(L.carro, L.escala, c.yaw, vista.pitchBase, c.cx, c.cy, 0);
        // ângulo medido na tela: comprimento aparente do eixo do carro (frente-traseira) ÷ o da largura (lado a lado)
        return { larguraPx: (k.x1 - k.x0) * ppw, alturaPx: (k.y1 - k.y0) * ppw, razaoEixos: razaoEixos(c.yaw, vista.pitchBase, L.escala, c.cx, c.cy),
          anguloGraus: (c.yaw + Math.atan2(c.cx, DIST)) * 180 / Math.PI, centroPx: ((k.x0 + k.x1) / 2) * ppw + W / 2 };
      }) : null;
      return { W, H, ppw, regiao, enq: Object.assign({}, enq), yaw: vista.yaw, yawBase: vista.yawBase, caixaPx: a && { x0: a[0], y0: a[1], x1: b[0], y1: b[1] }, forma: cur.layout?.tipo, tanques };
    },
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
