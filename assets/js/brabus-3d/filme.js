// Brabus Resultados 3D — Round 2 Surreal Cinematic Data Film
// Self-contained ES module, zero CDN dependencies, custom multi-pass Bloom + GPU Staggered Particle Morph.
import * as THREE from '../vendor/three-0.160.0/three.module.min.js';

const DURATION = 46.0;

// Timeline synced to the 5 approved voice segments (amostra.json)
const STORY = window.NX_BRABUS_3D_STORY;
if (!STORY) throw new Error('História da apresentação ausente.');
const SCENES = [
  { id: 0, kicker: '01 · ONDE ESTAMOS', start: 0.0, end: 12.8, audioStart: 0.45, audioSrc: '', subtitle: STORY.falas[0] },
  { id: 1, kicker: '02 · AS LOJAS', start: 12.8, end: 22.0, audioStart: 13.35, audioSrc: '', subtitle: STORY.falas[1] },
  { id: 2, kicker: '03 · A DIFERENÇA', start: 22.0, end: 32.0, audioStart: 22.55, audioSrc: '', subtitle: STORY.falas[2] },
  { id: 3, kicker: '04 · A OPORTUNIDADE', start: 32.0, end: 38.6, audioStart: 32.55, audioSrc: '', subtitle: STORY.falas[3] },
  { id: 4, kicker: '05 · A DECISÃO', start: 38.6, end: 46.0, audioStart: 39.15, audioSrc: '', subtitle: STORY.falas[4] }
];
const D = window.NX_BRABUS_3D_DADOS;
function rs(v) { return D.reais(v); }
function rsS(v) { return D.reaisSinal(v); }

const CAR_BOX = [-3, 3, -0.92, 1.12, -1.15, 1.15];
const FLOOR_Y = -0.92;
const CAR_SCALE = 1.32;
const CAR_MIN_X = -3.0 * CAR_SCALE;
const CAR_MAX_X =  3.0 * CAR_SCALE;

const params = new URLSearchParams(window.location.search);
const CAPTURE_MODE = params.get('capture') === '1';
if (CAPTURE_MODE) document.body.classList.add('capture-mode');

// Deterministic PRNG (Mulberry32)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOutCubic = t => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

// Decode real 64k-point car cloud (picape-1.bin & picape-2.bin)
function decodeCarBin(buf, box, pos, nor, mat, size, offset, limit) {
  const m = buf.byteLength / 8;
  const n = Math.min(m, limit - offset);
  const u = new Uint16Array(buf, 0, 3 * m);
  const s = new Int8Array(buf, 6 * m, 2 * m);
  const [X0, X1, Y0, Y1, Z0, Z1] = box;
  const kx = (X1 - X0) / 4095;
  const ky = (Y1 - Y0) / 4095;
  const kz = (Z1 - Z0) / 4095;
  for (let i = 0; i < n; i++) {
    const a = u[3 * i];
    const b = u[3 * i + 1];
    const c = u[3 * i + 2];
    const o = offset + i;
    pos[3 * o]     = X0 + (a >> 4) * kx;
    pos[3 * o + 1] = Y0 + (b >> 4) * ky;
    pos[3 * o + 2] = Z0 + (c >> 4) * kz;
    mat[o]  = a & 15;
    size[o] = ((b >> 2) & 3) + 1;
    let nx = s[2 * i] / 127;
    let ny = s[2 * i + 1] / 127;
    const nz = 1 - Math.abs(nx) - Math.abs(ny);
    if (nz < 0) {
      const px = (1 - Math.abs(ny)) * (nx < 0 ? -1 : 1);
      const py = (1 - Math.abs(nx)) * (ny < 0 ? -1 : 1);
      nx = px; ny = py;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    nor[3 * o]     = nx / len;
    nor[3 * o + 1] = ny / len;
    nor[3 * o + 2] = nz / len;
  }
  return offset + n;
}

async function loadCarCloud(targetCount) {
  const parts = targetCount > 28000 ? [1, 2] : [1];
  const bufs = await Promise.all(
    parts.map(async k => {
      const res = await fetch(new URL(`../br-pontos/carros/picape-${k}.bin`, import.meta.url));
      if (!res.ok) throw new Error(`Failed to load picape-${k}.bin`);
      return res.arrayBuffer();
    })
  );
  const pos = new Float32Array(targetCount * 3);
  const nor = new Float32Array(targetCount * 3);
  const mat = new Float32Array(targetCount);
  const size = new Float32Array(targetCount);
  let off = 0;
  for (const buf of bufs) {
    off = decodeCarBin(buf, CAR_BOX, pos, nor, mat, size, off, targetCount);
    if (off >= targetCount) break;
  }
  return { count: off, pos, nor, mat, size };
}

// Build all 5 3D target formations for GPU staggered morphing
function buildFormations(car) {
  const N = car.count;
  const rng = mulberry32(20261229);

  const fGalaxy     = new Float32Array(N * 3);
  const fCar        = new Float32Array(N * 3);
  const fTowers     = new Float32Array(N * 3);
  const fTowerColor = new Float32Array(N * 3);
  const fTowerRole  = new Float32Array(N); // 0=building, 1=crown-spark, 2=bg-city
  const fBridge     = new Float32Array(N * 3);
  const fBridgeColor= new Float32Array(N * 3);
  const fBridgeRole = new Float32Array(N); // 0=solid, 1=fall(Novos), 2=ember(Seguro), 3=rise(Seminovos), 4=stream
  const fHalo       = new Float32Array(N * 3);
  const fHaloRole   = new Float32Array(N); // 0=ghost-car, 1=orbital-ring
  const fRand       = new Float32Array(N);

  // 1) Car (scaled up to dominate frame, resting on FLOOR_Y)
  for (let i = 0; i < N; i++) {
    fRand[i] = rng();
    const x = car.pos[3 * i] * CAR_SCALE;
    const y = FLOOR_Y + (car.pos[3 * i + 1] - FLOOR_Y) * CAR_SCALE;
    const z = car.pos[3 * i + 2] * CAR_SCALE;
    fCar[3 * i]     = x;
    fCar[3 * i + 1] = y;
    fCar[3 * i + 2] = z;

    // 0) Opening Galaxy Spiral Vortex
    const arm = i % 3;
    const radius = 0.8 + Math.pow(rng(), 0.7) * 11.0;
    const angle = (arm * Math.PI * 2) / 3 + radius * 0.62 + (rng() - 0.5) * 0.85;
    const spreadY = (rng() - 0.5) * (3.0 * Math.exp(-radius * 0.13) + 0.45);
    fGalaxy[3 * i]     = Math.cos(angle) * radius;
    fGalaxy[3 * i + 1] = 0.9 + spreadY;
    fGalaxy[3 * i + 2] = Math.sin(angle) * radius;
  }

  // Helper: architectural skyscraper prism with glowing vertical ribs & stepped crown
  function sampleSkyscraper(cx, y0, totalH, cz, baseW, baseD, r) {
    const uPick = r();
    // 3 architectural tiers: podium (0..18%), main shaft (18..82%), stepped crown (82..100%)
    let tierY0, tierY1, w, d;
    if (uPick < 0.16) {
      tierY0 = y0; tierY1 = y0 + totalH * 0.18; w = baseW * 1.18; d = baseD * 1.18;
    } else if (uPick < 0.82) {
      tierY0 = y0 + totalH * 0.16; tierY1 = y0 + totalH * 0.84; w = baseW; d = baseD;
    } else {
      tierY0 = y0 + totalH * 0.82; tierY1 = y0 + totalH; w = baseW * 0.68; d = baseD * 0.68;
    }
    const mode = r();
    let x, y, z;
    if (mode < 0.34) {
      // Crisp glowing architectural vertical edge ribs & horizontal floor plates
      if (r() < 0.65) {
        const corner = Math.floor(r() * 4);
        const sx = (corner & 1) ? 0.5 : -0.5;
        const sz = (corner & 2) ? 0.5 : -0.5;
        x = cx + sx * w + (r() - 0.5) * 0.04;
        z = cz + sz * d + (r() - 0.5) * 0.04;
        y = tierY0 + r() * (tierY1 - tierY0);
      } else {
        // Luminous architectural floor bands
        const band = Math.floor(r() * 14) / 14;
        const side = Math.floor(r() * 4);
        const u = r() - 0.5;
        y = tierY0 + band * (tierY1 - tierY0);
        if (side === 0) { x = cx + u * w; z = cz + d * 0.5; }
        else if (side === 1) { x = cx + u * w; z = cz - d * 0.5; }
        else if (side === 2) { x = cx + w * 0.5; z = cz + u * d; }
        else { x = cx - w * 0.5; z = cz + u * d; }
      }
    } else if (mode < 0.84) {
      // Facade shell
      const face = Math.floor(r() * 5);
      const u = r() - 0.5;
      const v = r();
      if (face === 0) { x = cx + u * w; y = tierY0 + v * (tierY1 - tierY0); z = cz + d * 0.5; }
      else if (face === 1) { x = cx + u * w; y = tierY0 + v * (tierY1 - tierY0); z = cz - d * 0.5; }
      else if (face === 2) { x = cx + w * 0.5; y = tierY0 + v * (tierY1 - tierY0); z = cz + u * d; }
      else if (face === 3) { x = cx - w * 0.5; y = tierY0 + v * (tierY1 - tierY0); z = cz + u * d; }
      else { x = cx + (r() - 0.5) * w; y = tierY1; z = cz + (r() - 0.5) * d; }
    } else {
      // Core glow volume
      x = cx + (r() - 0.5) * w * 0.88;
      y = tierY0 + r() * (tierY1 - tierY0);
      z = cz + (r() - 0.5) * d * 0.88;
    }
    return [x, y, z];
  }

  // 2) Scene 2: Futuristic Cyber-Skyline (3 Monumental Hero Skyscrapers + Erupting Sparks + Distant City)
  const lojaAlta = STORY.tela2.loja || { receita: 1, receitaPrev: 1, nome: 'Loja' };
  const lojaMaior = STORY.tela2.maior || lojaAlta;
  const tetoTorre = Math.max(lojaAlta.receita, lojaAlta.receitaPrev, lojaMaior.receita, 1);
  const alturaTorre = (v) => 1.6 + 3.8 * Math.max(0, v) / tetoTorre;
  const heroTowers = [
    { cx: -2.35, h: alturaTorre(lojaAlta.receitaPrev), cz:  0.30, w: 1.28, d: 1.28, share: 0.21, col: [0.64, 0.78, 1.00], isHero: false },
    { cx: -0.05, h: alturaTorre(lojaAlta.receita), cz:  0.00, w: 1.52, d: 1.52, share: 0.34, col: [0.76, 0.88, 1.00], isHero: true },
    { cx:  2.40, h: alturaTorre(lojaMaior.receita), cz: -0.25, w: 1.38, d: 1.38, share: 0.24, col: [0.85, 0.92, 1.00], isHero: false }
  ];
  // Background cyber-city spires for metropolitan depth
  const bgSpires = [];
  for (let b = 0; b < 18; b++) {
    const ang = -Math.PI * 0.15 + (b / 17) * Math.PI * 1.3;
    const rad = 5.4 + rng() * 5.2;
    bgSpires.push({
      cx: Math.cos(ang) * rad,
      cz: -Math.abs(Math.sin(ang) * rad) - 1.2,
      h: 1.2 + rng() * 3.4,
      w: 0.45 + rng() * 0.65,
      d: 0.45 + rng() * 0.65
    });
  }

  for (let i = 0; i < N; i++) {
    const p = i / N;
    let acc = 0;
    let chosen = null;
    for (const tw of heroTowers) {
      acc += tw.share;
      if (p < acc) { chosen = tw; break; }
    }
    if (chosen) {
      const [x, y, z] = sampleSkyscraper(chosen.cx, FLOOR_Y, chosen.h, chosen.cz, chosen.w, chosen.d, rng);
      fTowers[3 * i]     = x;
      fTowers[3 * i + 1] = y;
      fTowers[3 * i + 2] = z;
      const hNorm = clamp((y - FLOOR_Y) / chosen.h, 0, 1);
      const boost = chosen.isHero ? (0.78 + 0.85 * Math.pow(hNorm, 1.1)) : (0.62 + 0.62 * Math.pow(hNorm, 1.2));
      fTowerColor[3 * i]     = chosen.col[0] * boost;
      fTowerColor[3 * i + 1] = chosen.col[1] * boost;
      fTowerColor[3 * i + 2] = chosen.col[2] * boost;
      fTowerRole[i] = 0.0;
    } else if (p < 0.87) {
      // Erupting particle sparks & light fountain rising from Europa Dez crown!
      const ang = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.7) * 0.78;
      fTowers[3 * i]     = -0.05 + Math.cos(ang) * rad;
      fTowers[3 * i + 1] = FLOOR_Y + 4.85 + rng() * 1.4;
      fTowers[3 * i + 2] = Math.sin(ang) * rad;
      fTowerColor[3 * i]     = 0.95;
      fTowerColor[3 * i + 1] = 0.98;
      fTowerColor[3 * i + 2] = 1.00;
      fTowerRole[i] = 1.0;
    } else {
      // Distant background cyber-city spires & luminous plaza rings
      if (rng() < 0.72) {
        const sp = bgSpires[i % bgSpires.length];
        const [x, y, z] = sampleSkyscraper(sp.cx, FLOOR_Y, sp.h, sp.cz, sp.w, sp.d, rng);
        fTowers[3 * i]     = x;
        fTowers[3 * i + 1] = y;
        fTowers[3 * i + 2] = z;
        fTowerColor[3 * i]     = 0.30;
        fTowerColor[3 * i + 1] = 0.42;
        fTowerColor[3 * i + 2] = 0.68;
      } else {
        const ang = rng() * Math.PI * 2;
        const ringR = rng() < 0.5 ? 3.8 + (rng() - 0.5) * 0.15 : 5.2 + (rng() - 0.5) * 0.2;
        fTowers[3 * i]     = Math.cos(ang) * ringR;
        fTowers[3 * i + 1] = FLOOR_Y + 0.04;
        fTowers[3 * i + 2] = Math.sin(ang) * ringR;
        fTowerColor[3 * i]     = 0.45;
        fTowerColor[3 * i + 1] = 0.62;
        fTowerColor[3 * i + 2] = 0.92;
      }
      fTowerRole[i] = 2.0;
    }
  }

  // 3) Scene 3: Monumental 3D Waterfall Bridge (Full Stage Width & Height)
  function samplePrism(cx, y0, y1, cz, w, d, r) {
    const mode = r();
    let x, y, z;
    if (mode < 0.78) {
      const face = Math.floor(r() * 5);
      const u = r() - 0.5;
      const v = r();
      if (face === 0) { x = cx + u * w; y = y0 + v * (y1 - y0); z = cz + d * 0.5; }
      else if (face === 1) { x = cx + u * w; y = y0 + v * (y1 - y0); z = cz - d * 0.5; }
      else if (face === 2) { x = cx + w * 0.5; y = y0 + v * (y1 - y0); z = cz + u * d; }
      else if (face === 3) { x = cx - w * 0.5; y = y0 + v * (y1 - y0); z = cz + u * d; }
      else { x = cx + (r() - 0.5) * w; y = y1; z = cz + (r() - 0.5) * d; }
    } else {
      x = cx + (r() - 0.5) * w * 0.92;
      y = y0 + r() * (y1 - y0);
      z = cz + (r() - 0.5) * d * 0.92;
    }
    return [x, y, z];
  }

  const niveis = [
    STORY.tela3.prev,
    STORY.tela3.prev + STORY.tela3.dNovos,
    STORY.tela3.prev + STORY.tela3.dNovos + STORY.tela3.dSeguro,
    STORY.tela3.atual
  ];
  const tetoPonte = Math.max(...niveis.map(Math.abs), 1);
  const altPonte = (v) => 0.55 + 4.5 * Math.max(0, v) / tetoPonte;
  const H0 = altPonte(niveis[0]), H1 = altPonte(niveis[1]), H2 = altPonte(niveis[2]), H3 = altPonte(niveis[3]);
  const H_NOV = H0;
  const H_DEZ = H3;
  const faixa = (a, b) => {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return { y0: FLOOR_Y + lo, y1: FLOOR_Y + Math.max(hi, lo + 0.28) };
  };
  const fNovos = faixa(H0, H1), fSeg = faixa(H1, H2), fSemi = faixa(H2, H3);

  const bridgeCols = [
    { cx: -4.2, y0: FLOOR_Y, y1: FLOOR_Y + H0, cz: 0.0, w: 1.32, d: 1.15, share: 0.21, col: [0.68, 0.79, 0.96], role: 0 },
    { cx: -2.1, y0: fNovos.y0, y1: fNovos.y1, cz: 0.0, w: 1.24, d: 1.10, share: 0.14, col: [0.76, 0.85, 0.98], role: 1 },
    { cx:  0.0, y0: fSeg.y0, y1: fSeg.y1, cz: 0.25, w: 1.38, d: 1.20, share: 0.22, col: [1.00, 0.14, 0.24], role: 2 },
    { cx:  2.1, y0: fSemi.y0, y1: fSemi.y1, cz: 0.0, w: 1.24, d: 1.10, share: 0.14, col: [0.95, 0.98, 1.00], role: 3 },
    { cx:  4.2, y0: FLOOR_Y, y1: FLOOR_Y + H3, cz: 0.0, w: 1.32, d: 1.15, share: 0.21, col: [0.90, 0.95, 1.00], role: 0 }
  ];

  for (let i = 0; i < N; i++) {
    const p = i / N;
    let acc = 0;
    let chosen = null;
    for (const bc of bridgeCols) {
      acc += bc.share;
      if (p < acc) { chosen = bc; break; }
    }
    if (chosen) {
      const [x, y, z] = samplePrism(chosen.cx, chosen.y0, chosen.y1, chosen.cz, chosen.w, chosen.d, rng);
      fBridge[3 * i]     = x;
      fBridge[3 * i + 1] = y;
      fBridge[3 * i + 2] = z;
      const hNorm = clamp((y - chosen.y0) / Math.max(0.2, chosen.y1 - chosen.y0), 0, 1);
      const boost = chosen.role === 2 ? (1.05 + 0.55 * hNorm) : (0.72 + 0.48 * hNorm);
      fBridgeColor[3 * i]     = chosen.col[0] * boost;
      fBridgeColor[3 * i + 1] = chosen.col[1] * boost;
      fBridgeColor[3 * i + 2] = chosen.col[2] * boost;
      fBridgeRole[i] = chosen.role;
    } else {
      // Cascading glowing waterfall streams pouring between columns
      const streamIdx = i % 4;
      const u = rng();
      const xStart = [-3.54, -1.48, 0.68, 2.72][streamIdx];
      const xEnd   = [-2.72, -0.68, 1.48, 3.54][streamIdx];
      const yLevel = [
        FLOOR_Y + H0,
        FLOOR_Y + H1,
        FLOOR_Y + H2,
        FLOOR_Y + H3
      ][streamIdx];
      fBridge[3 * i]     = lerp(xStart, xEnd, u);
      fBridge[3 * i + 1] = yLevel + Math.sin(u * Math.PI) * 0.16 + (rng() - 0.5) * 0.14;
      fBridge[3 * i + 2] = (rng() - 0.5) * 0.45;
      const isRedStream = (streamIdx === 1 || streamIdx === 2);
      fBridgeColor[3 * i]     = isRedStream ? 1.00 : 0.85;
      fBridgeColor[3 * i + 1] = isRedStream ? 0.24 : 0.92;
      fBridgeColor[3 * i + 2] = isRedStream ? 0.34 : 1.00;
      fBridgeRole[i] = 4.0;
    }
  }

  // 4) Scene 4: Ghostly Brabus Pickup Silhouette in Center + Tilted Orbital Light Ring
  for (let i = 0; i < N; i++) {
    if (i < N * 0.58) {
      // Ghost car silhouette centered inside the 100-sphere orbital constellation!
      const s = 0.72;
      fHalo[3 * i] = car.pos[3 * i] * s + 1.55;
      fHalo[3 * i + 1] = (car.pos[3 * i + 1] - FLOOR_Y) * s + 0.55;
      fHalo[3 * i + 2] = car.pos[3 * i + 2] * s - 0.15;
      fHaloRole[i] = 0.0;
    } else {
      // Shimmering tilted orbital light ring sweeping through the 100 spheres
      const ang = rng() * Math.PI * 2;
      const rad = 2.6 + rng() * 2.2;
      const lx = Math.cos(ang) * rad;
      const lz = Math.sin(ang) * rad * 0.76;
      const tilt = 0.42;
      const ry = lz * Math.sin(tilt) + (rng() - 0.5) * 0.28;
      const rz = lz * Math.cos(tilt);
      fHalo[3 * i] = 1.55 + lx;
      fHalo[3 * i + 1] = 1.15 + ry;
      fHalo[3 * i + 2] = -0.15 + rz;
      fHaloRole[i] = 1.0;
    }
  }

  return { fGalaxy, fCar, fTowers, fTowerColor, fTowerRole, fBridge, fBridgeColor, fBridgeRole, fHalo, fHaloRole, fRand };
}

// Create radial glow sprite texture
function makeGlowTexture(innerRgba, midRgba, outerRgba, size = 128) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size/2, size/2, 1, size/2, size/2, size/2);
  g.addColorStop(0.0, innerRgba);
  g.addColorStop(0.32, midRgba);
  g.addColorStop(1.0, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

// Create horizontal anamorphic lens flare texture for Scene 5 headlights
function makeAnamorphicFlareTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  // Wide horizontal streak
  const gh = ctx.createLinearGradient(0, 64, 512, 64);
  gh.addColorStop(0.0, 'rgba(180, 215, 255, 0)');
  gh.addColorStop(0.28, 'rgba(200, 225, 255, 0.25)');
  gh.addColorStop(0.5, 'rgba(255, 252, 245, 0.98)');
  gh.addColorStop(0.72, 'rgba(200, 225, 255, 0.25)');
  gh.addColorStop(1.0, 'rgba(180, 215, 255, 0)');
  ctx.fillStyle = gh;
  ctx.fillRect(0, 56, 512, 16);
  // Bright core burst
  const gc = ctx.createRadialGradient(256, 64, 2, 256, 64, 62);
  gc.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  gc.addColorStop(0.25, 'rgba(255, 240, 220, 0.72)');
  gc.addColorStop(0.6, 'rgba(255, 90, 110, 0.18)');
  gc.addColorStop(1.0, 'rgba(255, 90, 110, 0)');
  ctx.fillStyle = gc;
  ctx.fillRect(0, 0, 512, 128);
  return new THREE.CanvasTexture(c);
}

// -------------------------------------------------------------------------
// MAIN APP INITIALIZATION
// -------------------------------------------------------------------------
async function boot(bootId) {
  const canvas = document.getElementById('stage');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: CAPTURE_MODE
    });
  } catch (err) {
    document.getElementById('webgl-fallback').hidden = false;
    return;
  }

  const isPortrait = () => window.innerHeight > window.innerWidth * 1.05;
  const particleCount = isPortrait() ? 28000 : 48000;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x05070d, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x060912, 0.018);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 140);

  // -----------------------------------------------------------------------
  // CUSTOM MULTI-PASS BLOOM PIPELINE (Zero CDN deps, works on SwiftShader & GPU)
  // -----------------------------------------------------------------------
  function makeRT(w, h) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    });
  }

  let rtW = Math.floor(window.innerWidth * renderer.getPixelRatio());
  let rtH = Math.floor(window.innerHeight * renderer.getPixelRatio());
  let rtScene  = makeRT(rtW, rtH);
  let rtBright = makeRT(Math.floor(rtW / 2), Math.floor(rtH / 2));
  let rtBlurH  = makeRT(Math.floor(rtW / 4), Math.floor(rtH / 4));
  let rtBlurV  = makeRT(Math.floor(rtW / 4), Math.floor(rtH / 4));

  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uThreshold: { value: 0.56 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uThreshold;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        // Extra bloom lift for vibrant Brabus red
        float redness = max(0.0, c.r - max(c.g, c.b)) * 0.65;
        float energy = lum + redness;
        float soft = smoothstep(uThreshold, uThreshold + 0.42, energy);
        gl_FragColor = vec4(c * soft * 1.05, 1.0);
      }
    `
  });

  const blurMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uDir: { value: new THREE.Vector2(1 / 480, 0) }
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec2 uDir;
      varying vec2 vUv;
      void main() {
        vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
        sum += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
        sum += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
        sum += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
        sum += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
        gl_FragColor = vec4(sum, 1.0);
      }
    `
  });

  const compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: null },
      tBloom: { value: null },
      uBloomStrength: { value: 0.68 }
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform float uBloomStrength;
      varying vec2 vUv;
      void main() {
        vec3 base = texture2D(tScene, vUv).rgb;
        vec3 bloom = texture2D(tBloom, vUv).rgb;
        vec3 col = base + bloom * uBloomStrength;
        // Soft cinematic shoulder so highlights glow richly without clipping
        col = col / (1.0 + col * 0.16);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const postSceneBright = new THREE.Scene(); postSceneBright.add(new THREE.Mesh(quadGeo, brightMat));
  const postSceneBlur   = new THREE.Scene(); postSceneBlur.add(new THREE.Mesh(quadGeo, blurMat));
  const postSceneComp   = new THREE.Scene(); postSceneComp.add(new THREE.Mesh(quadGeo, compositeMat));

  function renderWithBloom() {
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(scene, camera);

    brightMat.uniforms.tDiffuse.value = rtScene.texture;
    renderer.setRenderTarget(rtBright);
    renderer.render(postSceneBright, postCam);

    const bw = Math.max(1, rtBlurH.width);
    const bh = Math.max(1, rtBlurH.height);

    // Pass 1 (tight glow)
    blurMat.uniforms.tDiffuse.value = rtBright.texture;
    blurMat.uniforms.uDir.value.set(1.4 / bw, 0);
    renderer.setRenderTarget(rtBlurH);
    renderer.render(postSceneBlur, postCam);

    blurMat.uniforms.tDiffuse.value = rtBlurH.texture;
    blurMat.uniforms.uDir.value.set(0, 1.4 / bh);
    renderer.setRenderTarget(rtBlurV);
    renderer.render(postSceneBlur, postCam);

    // Pass 2 (wide cinematic halo)
    blurMat.uniforms.tDiffuse.value = rtBlurV.texture;
    blurMat.uniforms.uDir.value.set(2.6 / bw, 0);
    renderer.setRenderTarget(rtBlurH);
    renderer.render(postSceneBlur, postCam);

    blurMat.uniforms.tDiffuse.value = rtBlurH.texture;
    blurMat.uniforms.uDir.value.set(0, 2.6 / bh);
    renderer.setRenderTarget(rtBlurV);
    renderer.render(postSceneBlur, postCam);

    // Final composite to screen
    compositeMat.uniforms.tScene.value = rtScene.texture;
    compositeMat.uniforms.tBloom.value = rtBlurV.texture;
    renderer.setRenderTarget(null);
    renderer.render(postSceneComp, postCam);
  }

  // -----------------------------------------------------------------------
  // 0. VOLUMETRIC ATMOSPHERE DOME + AMBIENT 3D STARFIELD/BOKEH DUST
  // -----------------------------------------------------------------------
  const atmoUniforms = {
    uTime: { value: 0 },
    uRedMood: { value: 0.75 },
    uBlueMood: { value: 0.35 }
  };
  const atmoMesh = new THREE.Mesh(
    new THREE.SphereGeometry(72, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: atmoUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uRedMood;
        uniform float uBlueMood;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 zenith = vec3(0.025, 0.036, 0.072);
          vec3 horizon = vec3(0.068, 0.088, 0.145);
          vec3 col = mix(horizon, zenith, pow(abs(vDir.y), 0.55));
          // Volumetric crimson/sapphire studio haze band near horizon
          float band = exp(-pow((vDir.y - 0.06) * 4.5, 2.0));
          float wave = 0.5 + 0.5 * sin(vDir.x * 2.8 + uTime * 0.15);
          col += vec3(0.32, 0.035, 0.065) * band * uRedMood * (0.55 + 0.45 * wave);
          col += vec3(0.06, 0.14, 0.28) * band * uBlueMood * (0.65 + 0.35 * (1.0 - wave));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    })
  );
  scene.add(atmoMesh);

  // Ambient 3D starfield / volumetric dust killing the empty black void
  const DUST_COUNT = 2400;
  const dRng = mulberry32(442026);
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustSize = new Float32Array(DUST_COUNT);
  const dustPhase = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    const r = 4.0 + Math.pow(dRng(), 0.7) * 28.0;
    const th = dRng() * Math.PI * 2;
    dustPos[3 * i]     = Math.cos(th) * r;
    dustPos[3 * i + 1] = FLOOR_Y + 0.2 + dRng() * 14.0;
    dustPos[3 * i + 2] = Math.sin(th) * r;
    dustSize[i]  = 0.7 + dRng() * 2.2;
    dustPhase[i] = dRng() * 6.28318;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1));
  const dustUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uSpeed: { value: 0 }
  };
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: dustUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uSpeed;
        varying float vTwinkle;
        varying float vRed;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.45 + aPhase) * 0.25;
          p.x -= mod(uSpeed * uTime * 10.0, 24.0) * step(0.01, uSpeed) * 0.25;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (20.0 / max(2.0, -mv.z)), 1.2, 8.5);
          vTwinkle = 0.45 + 0.55 * sin(uTime * 1.4 + aPhase * 2.0);
          vRed = step(5.2, aPhase);
        }
      `,
      fragmentShader: `
        varying float vTwinkle;
        varying float vRed;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = pow(1.0 - d, 2.2) * 0.45 * vTwinkle;
          vec3 col = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.26, 0.36), vRed);
          gl_FragColor = vec4(col, a);
        }
      `
    })
  );
  scene.add(dustPoints);

  // Studio Lights for 3D Spheres & Portal
  scene.add(new THREE.AmbientLight(0x8aa2cc, 1.2));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
  keyLight.position.set(5, 9, 8);
  scene.add(keyLight);
  const rimRed = new THREE.PointLight(0xff253a, 7.0, 28);
  rimRed.position.set(-2.5, 2.6, 4.0);
  scene.add(rimRed);
  const rimCool = new THREE.PointLight(0x8cc2ff, 4.2, 28);
  rimCool.position.set(6, 5.0, -5);
  scene.add(rimCool);

  // Load real 64k-point car cloud
  const car = await loadCarCloud(particleCount);
  const forms = buildFormations(car);

  // -----------------------------------------------------------------------
  // 1. REFLECTIVE STUDIO FLOOR + CITY PLAZA RINGS + CYBER HIGHWAY
  // -----------------------------------------------------------------------
  const floorGeo = new THREE.PlaneGeometry(90, 90);
  floorGeo.rotateX(-Math.PI / 2);
  const floorUniforms = {
    uTime: { value: 0 },
    uRoadMode: { value: 0 },
    uCityMode: { value: 0 },
    uRedGlow: { value: 1.0 },
    uHeroPos: { value: new THREE.Vector3(0, 0, 0) }
  };
  const floorMesh = new THREE.Mesh(
    floorGeo,
    new THREE.ShaderMaterial({
      uniforms: floorUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uRoadMode;
        uniform float uCityMode;
        uniform float uRedGlow;
        uniform vec3 uHeroPos;
        varying vec3 vWorld;

        void main() {
          vec2 p = vWorld.xz;
          float dist = length(p - uHeroPos.xz);
          float fade = exp(-dist * 0.085);

          // Architectural studio grid (rushes backward in Scene 5 highway mode)
          vec2 gp = p;
          gp.x -= uRoadMode * uTime * 22.0;
          vec2 grid = abs(fract(gp * 0.45 - 0.5) - 0.5) / fwidth(gp * 0.45);
          float line = 1.0 - min(min(grid.x, grid.y), 1.0);
          float gridAlpha = line * (0.20 + uRoadMode * 0.16) * fade;

          // Scene 2: Concentric architectural city plaza rings
          float rCity = length(p);
          float cRing1 = exp(-pow((rCity - 3.6) * 9.0, 2.0));
          float cRing2 = exp(-pow((rCity - 5.4) * 7.0, 2.0));
          float cityRings = uCityMode * (cRing1 * 0.75 + cRing2 * 0.45);

          // Scene 5: High-speed glowing Cyber-Highway streaming toward JANEIRO (+X)
          float forwardMask = smoothstep(-6.0, 2.0, p.x) * exp(-max(0.0, p.x - 4.0) * 0.032);
          float laneCenter = smoothstep(0.11, 0.0, abs(p.y)) * forwardMask;
          float laneSideL  = smoothstep(0.13, 0.0, abs(p.y - 2.65)) * forwardMask;
          float laneSideR  = smoothstep(0.13, 0.0, abs(p.y + 2.65)) * forwardMask;
          float railOuterL = smoothstep(0.22, 0.0, abs(p.y - 3.25)) * forwardMask;
          float railOuterR = smoothstep(0.22, 0.0, abs(p.y + 3.25)) * forwardMask;
          float dash = smoothstep(0.15, 0.85, sin(p.x * 1.15 - uTime * 28.0));
          float roadWhite = uRoadMode * (laneCenter * dash * 1.15 + (laneSideL + laneSideR) * 0.95);
          float roadRed   = uRoadMode * (railOuterL + railOuterR) * 0.95;

          // Glossy floor reflection pool under hero
          float poolRed   = exp(-dist * 0.28) * 0.34 * uRedGlow;
          float poolCool  = exp(-length(p - vec2(1.2, 0.0)) * 0.22) * 0.16;

          // Blazing headlight pool illuminating the highway ahead of car (+X)
          float headDist = length(vec2((p.x - 6.8) * 0.32, p.y * 0.85));
          float headPool = uRoadMode * exp(-headDist * 0.55) * smoothstep(2.6, 5.2, p.x) * 0.95;

          // Intense crimson underglow beneath car in Scene 5
          float underGlow = uRoadMode * exp(-length(vec2(p.x * 0.36, p.y * 0.9)) * 1.05) * 0.85;

          vec3 col = vec3(0.06, 0.08, 0.13) * fade * 0.55;
          col += vec3(0.55, 0.68, 0.92) * (gridAlpha + cityRings * 0.85);
          col += vec3(1.00, 0.12, 0.22) * (poolRed + roadRed + underGlow);
          col += vec3(0.95, 0.98, 1.00) * (poolCool + roadWhite + headPool);

          float alpha = clamp(fade * 0.78 + roadWhite + roadRed + headPool + cityRings + underGlow, 0.0, 0.96);
          gl_FragColor = vec4(col, alpha);
        }
      `
    })
  );
  floorMesh.position.y = FLOOR_Y - 0.01;
  scene.add(floorMesh);

  // -----------------------------------------------------------------------
  // 2. MASTER GPU PARTICLE SYSTEM (Staggered Per-Particle Curl-Swirl Morph!)
  // -----------------------------------------------------------------------
  const pGeo = new THREE.BufferGeometry();
  const meta1 = new Float32Array(car.count * 4);
  const meta2 = new Float32Array(car.count * 2);
  for (let i = 0; i < car.count; i++) {
    meta1[4 * i]     = car.mat[i];
    meta1[4 * i + 1] = car.size[i];
    meta1[4 * i + 2] = forms.fRand[i];
    meta1[4 * i + 3] = forms.fTowerRole[i];
    meta2[2 * i]     = forms.fBridgeRole[i];
    meta2[2 * i + 1] = forms.fHaloRole[i];
  }
  pGeo.setAttribute('position',   new THREE.BufferAttribute(forms.fCar, 3));
  pGeo.setAttribute('aGalaxy',    new THREE.BufferAttribute(forms.fGalaxy, 3));
  pGeo.setAttribute('aTowers',    new THREE.BufferAttribute(forms.fTowers, 3));
  pGeo.setAttribute('aTowerCol',  new THREE.BufferAttribute(forms.fTowerColor, 3));
  pGeo.setAttribute('aBridge',    new THREE.BufferAttribute(forms.fBridge, 3));
  pGeo.setAttribute('aBridgeCol', new THREE.BufferAttribute(forms.fBridgeColor, 3));
  pGeo.setAttribute('aHalo',      new THREE.BufferAttribute(forms.fHalo, 3));
  pGeo.setAttribute('aNormal',    new THREE.BufferAttribute(car.nor, 3));
  pGeo.setAttribute('aMeta1',     new THREE.BufferAttribute(meta1, 4));
  pGeo.setAttribute('aMeta2',     new THREE.BufferAttribute(meta2, 2));

  const pUniforms = {
    uTime:         { value: 0 },
    uPixelRatio:   { value: renderer.getPixelRatio() },
    uStageFrom:    { value: 0.0 },
    uStageTo:      { value: 1.0 },
    uMorph:        { value: 1.0 },
    uFillPct:      { value: STORY.tela1.pctCheio / 100 },
    uUseFill:      { value: 1.0 },
    uDriveMode:    { value: 0.0 },
    uEmberPower:   { value: 0.0 },
    uTowerSpark:   { value: 0.0 },
    uOpacityScale: { value: 1.0 },
    uIsReflection: { value: 0.0 },
    uPointScale:   { value: isPortrait() ? 1.24 : 1.08 }
  };

  const particleVertexShader = `
    attribute vec3 aGalaxy;
    attribute vec3 aTowers;
    attribute vec3 aTowerCol;
    attribute vec3 aBridge;
    attribute vec3 aBridgeCol;
    attribute vec3 aHalo;
    attribute vec3 aNormal;
    attribute vec4 aMeta1; // x=mat, y=size, z=rand, w=towerRole
    attribute vec2 aMeta2; // x=bridgeRole, y=haloRole

    uniform float uTime;
    uniform float uPixelRatio;
    uniform float uStageFrom;
    uniform float uStageTo;
    uniform float uMorph;
    uniform float uFillPct;
    uniform float uUseFill;
    uniform float uDriveMode;
    uniform float uEmberPower;
    uniform float uTowerSpark;
    uniform float uIsReflection;
    uniform float uPointScale;

    varying vec3 vColor;
    varying float vAlpha;
    varying float vGlow;

    vec3 getStagePos(float st) {
      if (st < 0.5) {
        // Rotating galaxy
        float ga = uTime * 0.28;
        float cg = cos(ga), sg = sin(ga);
        return vec3(aGalaxy.x * cg - aGalaxy.z * sg, aGalaxy.y, aGalaxy.x * sg + aGalaxy.z * cg);
      } else if (st < 1.5) {
        return position;
      } else if (st < 2.5) {
        return aTowers;
      } else if (st < 3.5) {
        return aBridge;
      } else {
        return aHalo;
      }
    }

    vec3 getStageCol(float st, vec3 carCol, vec3 galCol, vec3 haloCol) {
      if (st < 0.5) return galCol;
      else if (st < 1.5) return carCol;
      else if (st < 2.5) return aTowerCol;
      else if (st < 3.5) return aBridgeCol;
      else return haloCol;
    }

    float getStageGlow(float st, float carGlow) {
      if (st < 0.5) return 0.72;
      else if (st < 1.5) return carGlow;
      else if (st < 2.5) return aMeta1.w > 0.5 && aMeta1.w < 1.5 ? 1.15 : (aMeta1.w > 1.5 ? 0.35 : 0.78);
      else if (st < 3.5) return aMeta2.x > 1.5 && aMeta2.x < 2.5 ? 1.25 : 0.75;
      else return aMeta2.y < 0.5 ? 0.55 : 0.65;
    }

    void main() {
      // Staggered per-particle transition progress (eliminates hard cuts!)
      float delay = aMeta1.z * 0.42;
      float pT = smoothstep(delay, delay + 0.58, uMorph);
      float eT = pT * pT * (3.0 - 2.0 * pT);
      float arc = sin(eT * 3.14159265);

      vec3 pFrom = getStagePos(uStageFrom);
      vec3 pTo   = getStagePos(uStageTo);
      vec3 pos   = mix(pFrom, pTo, eT);

      // Dramatic 3D helical swirl & curl-like ribbons during mid-flight!
      if (arc > 0.001) {
        float swirlAng = arc * (1.8 + aMeta1.z * 2.8) * (aMeta1.z > 0.5 ? 1.0 : -1.0);
        float cs = cos(swirlAng), sn = sin(swirlAng);
        vec2 rotXZ = vec2(pos.x * cs - pos.z * sn, pos.x * sn + pos.z * cs);
        pos.xz = mix(pos.xz, rotXZ, arc * 0.52);
        pos.y += sin(aMeta1.z * 24.0 + uTime * 3.5) * arc * 1.15 + arc * 0.65;
        pos.x += cos(aMeta1.z * 19.0 + uTime * 2.8) * arc * 0.48;
      }

      // Active stage weight helpers
      float wCar    = (uStageFrom > 0.5 && uStageFrom < 1.5 ? (1.0 - eT) : 0.0) + (uStageTo > 0.5 && uStageTo < 1.5 ? eT : 0.0);
      float wTowers = (uStageFrom > 1.5 && uStageFrom < 2.5 ? (1.0 - eT) : 0.0) + (uStageTo > 1.5 && uStageTo < 2.5 ? eT : 0.0);
      float wBridge = (uStageFrom > 2.5 && uStageFrom < 3.5 ? (1.0 - eT) : 0.0) + (uStageTo > 2.5 && uStageTo < 3.5 ? eT : 0.0);
      float wHalo   = (uStageFrom > 3.5 ? (1.0 - eT) : 0.0) + (uStageTo > 3.5 ? eT : 0.0);

      float dynAlpha = 1.0;

      // Scene 2: Erupting sparks fountain from Europa Dez skyscraper crown
      if (wTowers > 0.05 && aMeta1.w > 0.5 && aMeta1.w < 1.5 && uTowerSpark > 0.01) {
        float ph = fract(aMeta1.z + uTime * 0.52);
        pos.y += ph * 2.65 * wTowers * uTowerSpark;
        pos.x += sin(aMeta1.z * 50.0 + uTime * 2.2) * 0.55 * ph * wTowers;
        pos.z += cos(aMeta1.z * 42.0 + uTime * 2.0) * 0.55 * ph * wTowers;
        dynAlpha = smoothstep(1.0, 0.15, ph);
      }

      // Scene 3: Live Waterfall physics (falling Novos, rising RED Seguro embers, rising Seminovos, flowing streams)
      if (wBridge > 0.05 && uEmberPower > 0.01) {
        float phase = fract(aMeta1.z + uTime * 0.44);
        if (aMeta2.x > 0.5 && aMeta2.x < 1.5 && aMeta1.z > 0.55) {
          pos.y -= phase * 1.75 * uEmberPower * wBridge;
          dynAlpha = 1.0 - phase * 0.65;
        } else if (aMeta2.x > 1.5 && aMeta2.x < 2.5 && aMeta1.z > 0.42) {
          float rise = pow(phase, 1.1) * 2.95 * uEmberPower * wBridge;
          pos.y += rise;
          pos.x += sin(uTime * 3.8 + aMeta1.z * 44.0) * 0.34 * phase * wBridge;
          pos.z += cos(uTime * 3.1 + aMeta1.z * 32.0) * 0.34 * phase * wBridge;
          dynAlpha = smoothstep(1.0, 0.10, phase);
        } else if (aMeta2.x > 2.5 && aMeta2.x < 3.5 && aMeta1.z > 0.55) {
          pos.y += (phase - 0.35) * 1.65 * uEmberPower * wBridge;
          dynAlpha = 1.0 - abs(phase - 0.5) * 1.1;
        } else if (aMeta2.x > 3.5) {
          pos.y -= sin(phase * 3.14159) * 0.38 * wBridge;
          pos.x += (phase - 0.5) * 0.65 * wBridge;
        }
      }

      // Scene 4: Gentle breathing ghost car + slowly orbiting dust ring
      if (wHalo > 0.05) {
        if (aMeta2.y > 0.5) {
          float ha = uTime * 0.22;
          float ch = cos(ha), sh = sin(ha);
          vec3 rel = pos - vec3(1.55, 1.15, -0.15);
          vec3 rot = vec3(rel.x * ch - rel.z * sh, rel.y, rel.x * sh + rel.z * ch) + vec3(1.55, 1.15, -0.15);
          pos = mix(pos, rot, wHalo);
        } else {
          pos.y += sin(uTime * 1.6 + pos.x * 0.8) * 0.04 * wHalo;
        }
      }

      // Scene 5: High-speed engine hum & forward dynamic energy
      if (uDriveMode > 0.01 && wCar > 0.5) {
        pos.y += sin(uTime * 22.0 + pos.x * 2.2) * 0.012 * uDriveMode;
      }

      // Mirror below FLOOR_Y for glossy studio floor reflection
      if (uIsReflection > 0.5) {
        float fy = -0.92;
        pos.y = fy - (pos.y - fy);
      }

      // ---- COLOR & LIGHTING COMPUTATION ----
      vec3 lightDir = normalize(vec3(0.55, 0.78, 0.52));
      float diff = max(dot(aNormal, lightDir), 0.0);
      float rim = pow(1.0 - abs(aNormal.z), 1.8);
      float shade = 0.72 + 0.62 * diff + 0.48 * rim;

      vec3 carCol = vec3(1.00, 0.07, 0.13) * shade; // 0: pintura Brabus Red (vivid crimson)
      float carGlow = 0.62 + 0.25 * uDriveMode;
      if (aMeta1.x > 0.5 && aMeta1.x < 1.5) { carCol = vec3(0.42, 0.58, 0.82) * shade; carGlow = 0.42; } // vidro
      else if (aMeta1.x > 1.5 && aMeta1.x < 2.5) { carCol = vec3(0.26, 0.30, 0.38) * shade; carGlow = 0.26; } // pneu
      else if (aMeta1.x > 2.5 && aMeta1.x < 3.5) { carCol = vec3(0.95, 0.98, 1.00) * shade; carGlow = 0.78; } // aro
      else if (aMeta1.x > 3.5 && aMeta1.x < 4.5) { carCol = vec3(1.00, 0.98, 0.92) * (1.45 + uDriveMode * 1.8); carGlow = 1.4; } // farol
      else if (aMeta1.x > 4.5 && aMeta1.x < 5.5) { carCol = vec3(1.00, 0.14, 0.24) * (1.45 + uDriveMode * 0.9); carGlow = 1.25; } // lanterna
      else if (aMeta1.x > 5.5 && aMeta1.x < 6.5) { carCol = vec3(0.48, 0.54, 0.64) * shade; carGlow = 0.35; } // grade
      else if (aMeta1.x > 6.5 && aMeta1.x < 7.5) { carCol = vec3(1.00, 0.44, 0.50) * shade; carGlow = 0.82; } // vinco
      else if (aMeta1.x > 7.5) { carCol = vec3(0.22, 0.26, 0.34); carGlow = 0.20; }

      // Scene 1: Unmistakable 60.4% fuel-gauge fill sweep front (+X) to back (-X)
      if (uUseFill > 0.01) {
        float xNorm = clamp((3.96 - position.x) / 7.92, 0.0, 1.0); // 0 = nose, 1 = tail
        float filled = 1.0 - smoothstep(uFillPct - 0.018, uFillPct + 0.018, xNorm);
        float scanLine = exp(-pow((xNorm - uFillPct) / 0.018, 2.0));
        // Rear unfilled section stays clearly visible luminous titanium-silver wireframe!
        vec3 unfilledCol = vec3(0.46, 0.56, 0.72) * (0.75 + 0.55 * rim);
        vec3 filledCar = mix(unfilledCol, carCol * 1.15, filled) + vec3(1.0, 0.35, 0.42) * scanLine * 1.35;
        carCol = mix(carCol, filledCar, uUseFill);
        carGlow = mix(carGlow, mix(0.38, 0.92, filled) + scanLine * 1.35, uUseFill);
      }

      vec3 galCol  = mix(vec3(0.64, 0.78, 1.0), vec3(1.0, 0.22, 0.32), step(0.64, aMeta1.z));
      vec3 haloCol = aMeta2.y < 0.5
        ? mix(vec3(0.45, 0.56, 0.78), vec3(0.95, 0.16, 0.26), step(0.76, aMeta1.z))
        : mix(vec3(0.55, 0.70, 0.95), vec3(1.0, 0.22, 0.32), step(0.84, aMeta1.z));

      vec3 cFrom = getStageCol(uStageFrom, carCol, galCol, haloCol);
      vec3 cTo   = getStageCol(uStageTo,   carCol, galCol, haloCol);
      vColor = mix(cFrom, cTo, eT) + vec3(0.35, 0.12, 0.16) * arc;

      float gFrom = getStageGlow(uStageFrom, carGlow);
      float gTo   = getStageGlow(uStageTo,   carGlow);
      vGlow = mix(gFrom, gTo, eT) + arc * 0.85;

      vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mvPos;

      float baseSize = (1.38 + aMeta1.y * 0.44) * uPointScale;
      baseSize *= (1.0 + 0.16 * wTowers + 0.18 * wBridge + 0.22 * arc);
      if (aMeta1.x > 3.5 && aMeta1.x < 5.5 && wCar > 0.5) baseSize *= (1.35 + uDriveMode * 0.55);

      float ptSize = baseSize * uPixelRatio * (17.0 / max(1.6, -mvPos.z));
      gl_PointSize = clamp(ptSize, 1.2, 13.5);

      float reflFade  = uIsReflection > 0.5 ? clamp(exp(-(-0.92 - pos.y) * 0.68) * 0.28, 0.0, 0.30) : 1.0;
      float bgCityDim = (wTowers > 0.5 && aMeta1.w > 1.5) ? 0.55 : 1.0;
      float haloDim   = mix(1.0, aMeta2.y < 0.5 ? 0.28 : 0.18, wHalo);
      float sceneDen  = mix(1.0, 0.96, wTowers) * mix(1.0, 1.02, wBridge) * mix(1.0, 1.48, wCar);
      vAlpha = dynAlpha * reflFade * bgCityDim * haloDim * sceneDen;
    }
  `;

  const particleFragmentShader = `
    uniform float uOpacityScale;
    varying vec3 vColor;
    varying float vAlpha;
    varying float vGlow;

    void main() {
      vec2 uv = gl_PointCoord - 0.5;
      float d = length(uv) * 2.0;
      if (d > 1.0) discard;

      float core = smoothstep(0.55, 0.0, d);
      float halo = pow(1.0 - d, 2.4) * (0.30 + 0.38 * vGlow);
      vec3 col = vColor * (0.85 + 0.45 * core) + vColor * 0.25 * core * vGlow;
      float alpha = clamp((core * 0.46 + halo * 0.29) * vAlpha * uOpacityScale, 0.0, 0.92);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const pMat = new THREE.ShaderMaterial({
    uniforms: pUniforms,
    vertexShader: particleVertexShader,
    fragmentShader: particleFragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  scene.add(new THREE.Points(pGeo, pMat));

  const reflUniforms = THREE.UniformsUtils.clone(pUniforms);
  reflUniforms.uIsReflection.value = 1.0;
  scene.add(new THREE.Points(pGeo, new THREE.ShaderMaterial({
    uniforms: reflUniforms,
    vertexShader: particleVertexShader,
    fragmentShader: particleFragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  })));

  // -----------------------------------------------------------------------
  // 2B. SCENE 1: GLOWING 60,4% LASER SCAN PLANE ON THE PICKUP
  // -----------------------------------------------------------------------
  const scanUniforms = { uOpacity: { value: 0 }, uTime: { value: 0 } };
  const scanPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.7),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: scanUniforms,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(vec2(p.x * 0.9, p.y * 1.05));
          float ring = exp(-pow((r - 0.82) * 14.0, 2.0)) * 0.75;
          float glow = exp(-r * r * 2.6) * 0.28;
          float mask = smoothstep(1.0, 0.72, r);
          float pulse = 0.85 + 0.15 * sin(uTime * 5.0);
          vec3 col = mix(vec3(1.0, 0.14, 0.24), vec3(1.0, 0.75, 0.78), ring);
          gl_FragColor = vec4(col, (glow + ring) * mask * uOpacity * pulse);
        }
      `
    })
  );
  scanPlane.rotation.y = Math.PI / 2;
  scanPlane.position.set(0, FLOOR_Y + 1.48, 0);
  scene.add(scanPlane);

  // -----------------------------------------------------------------------
  // 2C. SCENE 2: EUROPA DEZ ROOFTOP LIGHT BEACON COLUMN
  // -----------------------------------------------------------------------
  const beaconUniforms = { uOpacity: { value: 0 }, uTime: { value: 0 } };
  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.72, 7.5, 24, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: beaconUniforms,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float vFade = pow(1.0 - vUv.y, 1.8) * smoothstep(0.0, 0.08, vUv.y);
          float shimmer = 0.82 + 0.18 * sin(vUv.y * 18.0 - uTime * 6.0);
          vec3 col = mix(vec3(0.55, 0.82, 1.0), vec3(1.0, 0.99, 1.0), 1.0 - vUv.y);
          gl_FragColor = vec4(col, vFade * shimmer * uOpacity * 0.34);
        }
      `
    })
  );
  beaconBeam.position.set(-0.05, FLOOR_Y + 5.25 + 3.5, 0.0);
  scene.add(beaconBeam);

  // -----------------------------------------------------------------------
  // 3. SCENE 3 WATERFALL ENERGY CONNECTOR RAILS
  // -----------------------------------------------------------------------
  const bridgeLinesGroup = new THREE.Group();
  const niveisPonte = [
    STORY.tela3.prev,
    STORY.tela3.prev + STORY.tela3.dNovos,
    STORY.tela3.prev + STORY.tela3.dNovos + STORY.tela3.dSeguro,
    STORY.tela3.atual
  ];
  const tetoPonteBoot = Math.max(...niveisPonte.map(Math.abs), 1);
  const altPonteBoot = (v) => 0.55 + 4.5 * Math.max(0, v) / tetoPonteBoot;
  const H0 = altPonteBoot(niveisPonte[0]), H1 = altPonteBoot(niveisPonte[1]), H2 = altPonteBoot(niveisPonte[2]), H3 = altPonteBoot(niveisPonte[3]);
  const H_NOV = H0;
  const H_DEZ = H3;
  const linkLevels = [
    { x1: -3.54, x2: -2.72, y: FLOOR_Y + H0, col: 0x9ec0f5 },
    { x1: -1.48, x2: -0.68, y: FLOOR_Y + H1, col: 0xff3b4e },
    { x1:  0.68, x2:  1.48, y: FLOOR_Y + H2, col: 0xff3b4e },
    { x1:  2.72, x2:  3.54, y: FLOOR_Y + H3, col: 0xe6f0ff }
  ];
  for (const lk of linkLevels) {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(lk.x1, lk.y, 0),
      new THREE.Vector3(lk.x2, lk.y, 0)
    ]);
    bridgeLinesGroup.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: lk.col, transparent: true, opacity: 0.0 })));
  }
  scene.add(bridgeLinesGroup);

  // -----------------------------------------------------------------------
  // 3b. ROUND 3 — SCENE 3: PARTÍCULAS FLUINDO/CASCATEANDO ENTRE AS COLUNAS,
  //     BRASAS NO SEGURO E BRILHO EM DEZEMBRO (só visível na Tela 3)
  // -----------------------------------------------------------------------
  const flowGroup = new THREE.Group();
  scene.add(flowGroup);
  const flowUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() }, uScale: { value: 1 } };
  {
    const yNovTop = FLOOR_Y + H0;
    const yNovosBot = FLOOR_Y + H1;
    const ySegBot = FLOOR_Y + H2;
    const yDezTop = FLOOR_Y + H3;
    // streams: [x0, y0, x1, y1, kind] kind 0 = horizontal flow, 1 = falling cascade, 2 = rising cascade
    const streams = [
      { a: [-3.50, yNovTop + 0.02], b: [-2.76, yNovTop + 0.02], kind: 0, col: [0.80, 0.90, 1.0] },
      { a: [-1.44, yNovTop - 0.05], b: [-0.72, yNovosBot + 0.02], kind: 1, col: [1.0, 0.42, 0.50] },
      { a: [ 0.72, yNovosBot + 0.02], b: [ 1.44, ySegBot + 0.02], kind: 1, col: [1.0, 0.30, 0.40] },
      { a: [ 2.76, ySegBot + 0.10], b: [ 3.50, yDezTop + 0.02], kind: 2, col: [0.92, 0.97, 1.0] }
    ];
    const PER = 520;
    const EMB = 420;
    const total = PER * streams.length + EMB;
    const pos = new Float32Array(total * 3);
    const seed = new Float32Array(total * 3); // phase, lateral, kind
    const col = new Float32Array(total * 3);
    const ends = new Float32Array(total * 4);
    const fr = mulberry32(4242);
    let k = 0;
    streams.forEach((st) => {
      for (let i = 0; i < PER; i++, k++) {
        seed[3 * k] = fr();
        seed[3 * k + 1] = (fr() - 0.5) * 2;
        seed[3 * k + 2] = st.kind;
        ends[4 * k] = st.a[0]; ends[4 * k + 1] = st.a[1]; ends[4 * k + 2] = st.b[0]; ends[4 * k + 3] = st.b[1];
        col[3 * k] = st.col[0]; col[3 * k + 1] = st.col[1]; col[3 * k + 2] = st.col[2];
        pos[3 * k + 2] = (fr() - 0.5) * 0.9;
      }
    });
    for (let i = 0; i < EMB; i++, k++) {
      seed[3 * k] = fr();
      seed[3 * k + 1] = (fr() - 0.5) * 2;
      seed[3 * k + 2] = 3;
      ends[4 * k] = 0.0; ends[4 * k + 1] = ySegBot; ends[4 * k + 2] = fr(); ends[4 * k + 3] = yNovosBot;
      const hot = fr();
      col[3 * k] = 1.0; col[3 * k + 1] = 0.22 + 0.45 * hot; col[3 * k + 2] = 0.12 + 0.18 * hot;
      pos[3 * k + 2] = (fr() - 0.5) * 1.1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aEnds', new THREE.BufferAttribute(ends, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: flowUniforms,
      vertexShader: `
        attribute vec3 aSeed;
        attribute vec3 aCol;
        attribute vec4 aEnds;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uScale;
        varying vec3 vCol;
        varying float vA;
        void main() {
          float kind = aSeed.z;
          float ph = fract(aSeed.x + uTime * (kind > 2.5 ? 0.38 : 0.62));
          vec3 p;
          float a;
          if (kind < 2.5) {
            float u = ph;
            float x = mix(aEnds.x, aEnds.z, u);
            float y;
            if (kind < 0.5) {
              y = mix(aEnds.y, aEnds.w, u) + sin(u * 3.14159) * 0.10;
            } else if (kind < 1.5) {
              // falling cascade: stays high then pours down near the end
              y = mix(aEnds.y, aEnds.w, smoothstep(0.35, 1.0, u)) ;
            } else {
              // rising cascade into December
              y = mix(aEnds.y, aEnds.w, smoothstep(0.0, 0.65, u));
            }
            p = vec3(x, y + aSeed.y * 0.07, position.z * (0.6 + 0.4 * sin(u * 3.14159)));
            a = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.86, 1.0, u));
            a *= 0.75 + 0.25 * sin(u * 40.0 + aSeed.x * 30.0);
          } else {
            // Seguro embers: rise from the red block, drift and fade
            float u = ph;
            float x = aEnds.x + aSeed.y * 0.62 + sin(u * 9.0 + aSeed.x * 25.0) * 0.22 * u;
            float y = aEnds.w + 0.05 + u * 2.6;
            p = vec3(x, y, position.z);
            a = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.45, 1.0, u));
            a *= 0.6 + 0.4 * sin(uTime * 9.0 + aSeed.x * 60.0);
          }
          vCol = aCol;
          vA = a;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float sz = (kind > 2.5 ? 3.4 : 4.2) * uScale;
          gl_PointSize = clamp(sz * uPixelRatio * (17.0 / max(1.6, -mv.z)), 1.5, 22.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vCol;
        varying float vA;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(1.0, 0.0, d);
          float a = pow(core, 1.6) * vA * uOpacity;
          gl_FragColor = vec4(vCol * (1.0 + core * 1.2), a);
        }
      `
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    flowGroup.add(pts);

    // Glowing aura behind the December column
    const glowTex = makeGlowTexture('rgba(225, 238, 255, 0.95)', 'rgba(150, 190, 255, 0.42)', 'rgba(120, 160, 255, 0)');
    const dezGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    dezGlow.position.set(4.2, FLOOR_Y + H_DEZ * 0.55, -0.9);
    dezGlow.scale.set(4.6, H_DEZ * 1.55, 1);
    flowGroup.add(dezGlow);
    const dezTopGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    dezTopGlow.position.set(4.2, FLOOR_Y + H_DEZ + 0.02, 0.2);
    dezTopGlow.scale.set(3.2, 0.9, 1);
    flowGroup.add(dezTopGlow);
    // Red ember aura on Seguro
    const redTex = makeGlowTexture('rgba(255, 90, 105, 0.9)', 'rgba(224, 24, 45, 0.38)', 'rgba(224, 24, 45, 0)');
    const segGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: redTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    segGlow.position.set(0.0, FLOOR_Y + (H1 + H2) * 0.5, -0.6);
    segGlow.scale.set(3.4, 3.2, 1);
    flowGroup.add(segGlow);
    flowGroup.userData = { dezGlow, dezTopGlow, segGlow };
  }

  // -----------------------------------------------------------------------
  // 4. SCENE 4: 3D ORBITAL CONSTELLATION OF 100 LUMINOUS SPHERES (NO WAFFLE GRID!)
  // 18 November ghost spheres on front hero arc; 9 ignite blazing Brabus Red!
  // -----------------------------------------------------------------------
  const orbitGroup = new THREE.Group();
  orbitGroup.position.set(1.05, 1.15, -0.15);
  scene.add(orbitGroup);

  // Custom Luminous Fresnel Crystal Shader for the 82 non-insured spheres (NEVER vanish into black!)
  const crystalUniforms = { uOpacity: { value: 0 }, uTime: { value: 0 } };
  const crystalSphereMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: crystalUniforms,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.1);
        float spec = pow(max(dot(reflect(-normalize(vec3(0.4, 0.7, 0.6)), vNormal), vView), 0.0), 18.0);
        vec3 core = vec3(0.24, 0.34, 0.56);
        vec3 rim  = vec3(0.76, 0.88, 1.00);
        vec3 col  = mix(core, rim, fres) + vec3(0.95, 0.98, 1.0) * spec * 0.85;
        gl_FragColor = vec4(col, uOpacity * (0.72 + 0.28 * fres));
      }
    `
  });

  // Ghost November sphere shell (translucent glowing silver-white crystal for the 9 lost November contracts)
  const ghostShellUniforms = { uOpacity: { value: 0 } };
  const ghostShellMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: ghostShellUniforms,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 1.8);
        vec3 col = vec3(0.88, 0.94, 1.0);
        gl_FragColor = vec4(col, (0.14 + 0.78 * fres) * uOpacity);
      }
    `
  });

  const sphereRedMat = new THREE.MeshStandardMaterial({
    color: 0xff1e38,
    emissive: 0xe61028,
    emissiveIntensity: 1.85,
    metalness: 0.15,
    roughness: 0.16,
    transparent: true,
    opacity: 0.0
  });

  const ringGeo = new THREE.TorusGeometry(0.245, 0.022, 14, 36);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf0f6ff,
    transparent: true,
    opacity: 0.0
  });

  const redHaloTex = makeGlowTexture('rgba(255,90,108,1)', 'rgba(224,24,45,0.52)', 'rgba(224,24,45,0)');
  const iceHaloTex = makeGlowTexture('rgba(200,228,255,0.75)', 'rgba(110,165,255,0.22)', 'rgba(80,120,255,0)');

  const sphereGeo = new THREE.SphereGeometry(0.145, 22, 18);
  const heroSphereGeo = new THREE.SphereGeometry(0.175, 24, 20);

  const spheres = [];
  const ghostRings = [];
  const redHalos = [];

  // 100 spheres in a grand 3D tilted orbital constellation (3 concentric sculpted rings!)
  // Ring 0 (indices 0..17): The 18 November insured contracts prominently on the front-facing hero arc!
  //   - 0..8: The 9 December active insured contracts (blazing Brabus Red + halos)
  //   - 9..17: The 9 lost November insured contracts (luminous hollow ghost spheres + rings)
  // Ring 1 (indices 18..55, 38 spheres): Mid 3D orbital ring wrapping around the ghost car
  // Ring 2 (indices 56..99, 44 spheres): Outer elevated 3D orbital ring for full cosmic depth
  const tilt = 0.42;
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const redArcPts = [];

  for (let idx = 0; idx < 100; idx++) {
    let lx, ly, lz, ang;
    const isRed = idx < Math.max(0, Math.min(100, STORY.tela4.de100));
    const isNov = idx < Math.max(STORY.tela4.de100, Math.min(100, STORY.tela4.eram100));

    if (idx < Math.max(STORY.tela4.de100, Math.min(40, STORY.tela4.eram100), 1)) {
      // Front-most hero arc facing the camera (+Z), spanning -68° to +68° (20 Nov -> 9 Dez)
      const frente = Math.max(STORY.tela4.de100, Math.min(40, STORY.tela4.eram100), 1);
      const u = frente <= 1 ? 0.5 : idx / (frente - 1);
      ang = lerp(-1.36, 1.36, u);
      const R = 3.55;
      lx = Math.sin(ang) * R;
      const flatZ = Math.cos(ang) * R * 0.84;
      ly = -0.52 + Math.sin(u * Math.PI) * 0.26;
      lz = flatZ;
    } else if (idx < 58) {
      // Mid orbital ring (38 spheres)
      const k = idx - 20;
      ang = (k / 38) * Math.PI * 2 + 0.14;
      const R = 3.55;
      lx = Math.cos(ang) * R;
      const flatZ = Math.sin(ang) * R * 0.82;
      ly = 0.35 + flatZ * sinT + Math.sin(ang * 3.0) * 0.16;
      lz = flatZ * cosT;
    } else {
      // Outer elevated orbital ring (42 spheres)
      const k = idx - 58;
      ang = (k / 42) * Math.PI * 2 - 0.08;
      const R = 4.45;
      lx = Math.cos(ang) * R;
      const flatZ = Math.sin(ang) * R * 0.82;
      ly = 0.92 + flatZ * sinT + Math.cos(ang * 2.0) * 0.22;
      lz = flatZ * cosT;
    }

    const basePos = new THREE.Vector3(lx, ly, lz);
    let mat = crystalSphereMat;
    if (isRed) mat = sphereRedMat;
    else if (isNov) mat = ghostShellMat;

    const mesh = new THREE.Mesh(isNov ? heroSphereGeo : sphereGeo, mat);
    mesh.position.copy(basePos);
    mesh.userData = { idx, basePos, isRed, isNov, ang };
    orbitGroup.add(mesh);
    spheres.push(mesh);

    if (isRed) redArcPts.push(basePos.clone());

    if (isNov) {
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(basePos);
      ring.userData = { idx, isRed };
      orbitGroup.add(ring);
      ghostRings.push(ring);
    }

    if (isRed) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: redHaloTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0
      }));
      sp.position.copy(basePos);
      sp.scale.set(1.18, 1.18, 1);
      orbitGroup.add(sp);
      redHalos.push(sp);
    } else if (!isNov && idx % 3 === 0) {
      // Subtle sparkle sprite on every 3rd outer crystal orb for cosmic shimmer
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: iceHaloTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.45
      }));
      sp.position.copy(basePos);
      sp.scale.set(0.55, 0.55, 1);
      mesh.add(sp);
    }
  }

  // Glowing crimson energy curve linking the 9 active red spheres
  const redCurveGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(redArcPts), 48, 0.025, 8, false);
  const redCurveMat = new THREE.MeshBasicMaterial({ color: 0xff3048, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending });
  orbitGroup.add(new THREE.Mesh(redCurveGeo, redCurveMat));

  // -----------------------------------------------------------------------
  // 5. SCENE 5: VOLUMETRIC HEADLIGHT BEAMS + ANAMORPHIC FLARES + JANEIRO PORTAL
  // -----------------------------------------------------------------------
  const driveGroup = new THREE.Group();
  scene.add(driveGroup);

  // Volumetric headlight cones slicing forward (+X)
  const beamGeo = new THREE.ConeGeometry(2.15, 14.5, 32, 1, true);
  beamGeo.rotateZ(Math.PI / 2);
  beamGeo.translate(7.25, 0, 0);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        // Round 3: cone volumétrico forte, núcleo brilhante e bordas suaves
        float along = vUv.y; // 0 = ponta distante, 1 = farol (cone aberto)
        float fadeFar = pow(smoothstep(0.0, 0.85, along), 1.25);
        float fadeTip = smoothstep(1.0, 0.90, along);
        float softEdge = pow(sin(vUv.x * 3.14159), 0.8);
        float core = pow(sin(vUv.x * 3.14159), 3.0);
        vec3 col = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.98, 0.93), along) + vec3(0.6) * core * along;
        float a = fadeFar * fadeTip * (0.34 + 0.50 * softEdge + 0.75 * core) * uOpacity * 1.05;
        gl_FragColor = vec4(col * (1.0 + 0.8 * core), a);
      }
    `
  });
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.position.set(3.52, 0.14,  0.80);
  beamL.rotation.z = -0.045;
  const beamR = new THREE.Mesh(beamGeo, beamMat);
  beamR.position.set(3.52, 0.14, -0.80);
  beamR.rotation.z = -0.045;
  driveGroup.add(beamL, beamR);

  // Anamorphic Lens Flare Sprites at both headlights!
  const flareTex = makeAnamorphicFlareTexture();
  const flareMat = new THREE.SpriteMaterial({
    map: flareTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0
  });
  const flareL = new THREE.Sprite(flareMat);
  flareL.position.set(3.75, 0.20,  0.82);
  flareL.scale.set(4.6, 1.2, 1);
  const flareR = new THREE.Sprite(flareMat);
  flareR.position.set(3.75, 0.20, -0.82);
  flareR.scale.set(4.6, 1.2, 1);
  driveGroup.add(flareL, flareR);

  // Round 3: lens flares anamórficos fortes (núcleo + riscos horizontais longos) e halo dos faróis
  const flareHotTex = makeAnamorphicFlareTexture();
  const flareHotMat = new THREE.SpriteMaterial({
    map: flareHotTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0,
    color: 0xffffff
  });
  const flareHotL = new THREE.Sprite(flareHotMat);
  flareHotL.position.set(3.78, 0.22, 0.84);
  const flareHotR = new THREE.Sprite(flareHotMat);
  flareHotR.position.set(3.78, 0.22, -0.80);
  const headGlowTex = makeGlowTexture('rgba(255, 255, 255, 1)', 'rgba(210, 230, 255, 0.55)', 'rgba(160, 200, 255, 0)');
  const headGlowMat = new THREE.SpriteMaterial({ map: headGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  const headGlowL = new THREE.Sprite(headGlowMat);
  headGlowL.position.set(3.72, 0.22, 0.84);
  const headGlowR = new THREE.Sprite(headGlowMat);
  headGlowR.position.set(3.72, 0.22, -0.80);
  driveGroup.add(flareHotL, flareHotR, headGlowL, headGlowR);

  // Round 3: riscos anamórficos horizontais longos e finos (inequívocos em qualquer formato)
  function makeStreakTexture() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 1024, 0);
    g.addColorStop(0.0, 'rgba(150, 190, 255, 0)');
    g.addColorStop(0.30, 'rgba(170, 205, 255, 0.55)');
    g.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.70, 'rgba(170, 205, 255, 0.55)');
    g.addColorStop(1.0, 'rgba(150, 190, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 29, 1024, 6);
    const g2 = ctx.createLinearGradient(0, 0, 1024, 0);
    g2.addColorStop(0.0, 'rgba(190, 215, 255, 0)');
    g2.addColorStop(0.5, 'rgba(220, 235, 255, 0.45)');
    g2.addColorStop(1.0, 'rgba(190, 215, 255, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 24, 1024, 16);
    const gc = ctx.createRadialGradient(512, 32, 1, 512, 32, 30);
    gc.addColorStop(0, 'rgba(255,255,255,1)');
    gc.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = gc;
    ctx.fillRect(470, 0, 84, 64);
    return new THREE.CanvasTexture(c);
  }
  const streakFlareMat = new THREE.SpriteMaterial({ map: makeStreakTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0 });
  const streakFlareL = new THREE.Sprite(streakFlareMat);
  streakFlareL.position.set(3.80, 0.22, 0.84);
  streakFlareL.renderOrder = 20;
  const streakFlareR = new THREE.Sprite(streakFlareMat);
  streakFlareR.position.set(3.80, 0.22, -0.80);
  streakFlareR.renderOrder = 20;
  driveGroup.add(streakFlareL, streakFlareR);

  // Radiant 3D Horizon Portal Arch down the glowing highway ("JANEIRO")
  const portalGroup = new THREE.Group();
  portalGroup.position.set(17.5, FLOOR_Y, 0);
  const archMat = new THREE.MeshBasicMaterial({
    color: 0xff3048,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending
  });
  const archOuter = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.085, 16, 64, Math.PI), archMat);
  archOuter.rotation.y = Math.PI / 2;
  const archInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending
  });
  const archInner = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.045, 16, 64, Math.PI), archInnerMat);
  archInner.rotation.y = Math.PI / 2;
  portalGroup.add(archOuter, archInner);
  driveGroup.add(portalGroup);

  // Round 3: halo luminoso do portal JANEIRO
  const portalGlowTex = makeGlowTexture('rgba(255, 120, 135, 0.75)', 'rgba(224, 24, 45, 0.32)', 'rgba(224, 24, 45, 0)');
  const portalGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: portalGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  portalGlow.position.set(0, 2.2, 0);
  portalGlow.scale.set(13, 9, 1);
  portalGroup.add(portalGlow);


  // High-speed light streaks flying past the camera
  const STREAK_COUNT = 120;
  const streakPos = new Float32Array(STREAK_COUNT * 6);
  const sRng = mulberry32(9901);
  const streakSeeds = [];
  for (let i = 0; i < STREAK_COUNT; i++) {
    streakSeeds.push({
      x: (sRng() - 0.3) * 38,
      y: FLOOR_Y + 0.06 + sRng() * 4.2,
      z: (sRng() > 0.5 ? 1 : -1) * (2.1 + sRng() * 7.0),
      len: 1.8 + sRng() * 4.2,
      spd: 18 + sRng() * 18
    });
  }
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  const streakMat = new THREE.LineBasicMaterial({
    color: 0xffd0d6,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending
  });
  driveGroup.add(new THREE.LineSegments(streakGeo, streakMat));

  // -----------------------------------------------------------------------
  // 6. 3D-PROJECTED ANCHORED LABELS (S1 Gauge, S2 Skyline, S3 Waterfall, S5 Janeiro)
  // -----------------------------------------------------------------------
  const labelsContainer = document.getElementById('labels-3d');
  const alta = STORY.tela2.loja || { nome: 'Loja', receita: 0, receitaPrev: 0, delta: 0, pct: 0, fins: 0, vendas: 0 };
  const maiorL = STORY.tela2.maior || alta;
  const mesPrevUp = STORY.periodo.mesPrevNome.toUpperCase();
  const mesUp = STORY.periodo.mesNome.toUpperCase();
  const labelDefs = [
    { id: 's1-gauge', scene: 0, pos: new THREE.Vector3(-0.92, FLOOR_Y + 2.85, 0.1), tag: 'RITMO VS ' + mesPrevUp + ' INTEIRO', val: STORY.tela1.pctCheioTxt, sub: '', cls: 'is-gauge' },
    { scene: 1, pos: new THREE.Vector3(-2.35, FLOOR_Y + 3.05, 0.30), tag: alta.nome.toUpperCase() + ' · ' + mesPrevUp.slice(0, 3), val: rs(alta.receitaPrev), sub: STORY.periodo.mesPrevNome, cls: 'is-muted' },
    { scene: 1, pos: new THREE.Vector3(-0.05, FLOOR_Y + 5.38, 0.00), tag: alta.nome.toUpperCase() + ' · ' + mesUp.slice(0, 3), val: rs(alta.receita), sub: STORY.tela2.hero + ' (' + rsS(alta.delta) + ')', cls: '' },
    { scene: 1, pos: new THREE.Vector3( 2.40, FLOOR_Y + 5.55, -0.25), tag: maiorL.nome.toUpperCase() + ' · ' + mesUp.slice(0, 3), val: rs(maiorL.receita), sub: '1ª em receita', cls: '' },
    { scene: 2, bridgeTag: STORY.periodo.mesPrevNome, pos: new THREE.Vector3(-4.2, FLOOR_Y + H_NOV + 0.24, 0), tag: mesPrevUp, val: rs(STORY.tela3.prev), sub: STORY.periodo.prevInicio.slice(8) + ' a ' + STORY.periodo.prevFim.slice(8), cls: 'is-muted' },
    { scene: 2, bridgeTag: 'Retorno de Novos', pos: new THREE.Vector3(-2.1, FLOOR_Y + Math.max(H0, H1) + 0.24, 0), tag: 'RETORNO DE NOVOS', val: rsS(STORY.tela3.dNovos), sub: STORY.tela3.finsNovos + ' vs ' + STORY.tela3.finsNovosPrev + ' contr.', cls: 'is-muted' },
    { scene: 2, bridgeTag: 'Seguro', pos: new THREE.Vector3( 0.0, FLOOR_Y + Math.max(H1, H2) + 0.24, 0.25), tag: 'SEGURO', val: rsS(STORY.tela3.dSeguro), sub: STORY.tela3.dSeguro < 0 ? 'AÇÃO URGENTE' : 'SEGURO', cls: STORY.tela3.dSeguro < 0 ? 'is-red' : '' },
    { scene: 2, bridgeTag: 'Retorno de Seminovos', pos: new THREE.Vector3( 2.1, FLOOR_Y + Math.max(H2, H3) + 0.24, 0), tag: 'SEMINOVOS', val: rsS(STORY.tela3.dSemi), sub: STORY.tela3.finsSemi + ' vs ' + STORY.tela3.finsSemiPrev + ' contr.', cls: '' },
    { scene: 2, bridgeTag: STORY.periodo.mesNome, pos: new THREE.Vector3( 4.2, FLOOR_Y + H_DEZ + 0.24, 0), tag: mesUp, val: rs(STORY.tela3.atual), sub: STORY.periodo.inicio.slice(8) + ' a ' + STORY.periodo.fim.slice(8), cls: '' },
    { id: 's5-janeiro', scene: 4, pos: new THREE.Vector3(17.5, FLOOR_Y + 4.65, 0), tag: 'PRÓXIMO DESTINO', val: STORY.periodo.proximoMesNome.toUpperCase() + ' →', sub: '', cls: 'is-beacon' }
  ];
  for (const ld of labelDefs) {
    const el = document.createElement('div');
    el.className = `label-3d ${ld.cls}${ld.scene === 2 ? ' is-bridge' : ''}`;
    const subHtml = ld.sub ? `<span class="l-sub">${ld.sub}</span>` : '';
    el.innerHTML = `<div class="l-card"><span class="l-tag">${ld.tag}</span><span class="l-val">${ld.val}</span>${subHtml}</div><span class="l-stem"></span>`;
    labelsContainer.appendChild(el);
    ld.el = el;
  }

  // Interactive hover hitboxes for Scene 2 & Scene 3
  const hitGroup = new THREE.Group();
  scene.add(hitGroup);
  const hitDefs = [
    { scene: 1, x: -2.35, y: FLOOR_Y + 1.42, z: 0.30, w: 1.4, h: 2.9, d: 1.4, title: alta.nome + ' — ' + STORY.periodo.mesPrevNome, desc: rs(alta.receitaPrev) + ' de receita' },
    { scene: 1, x: -0.05, y: FLOOR_Y + 2.58, z: 0.00, w: 1.7, h: 5.2, d: 1.7, title: alta.nome + ' — ' + STORY.periodo.mesNome, desc: rs(alta.receita) + ' (' + STORY.tela2.hero + ', ' + rsS(alta.delta) + ') · Novos ' + rsS(alta.deltaNovos) + ' · Seminovos ' + rsS(alta.deltaSeminovos) },
    { scene: 1, x:  2.40, y: FLOOR_Y + 2.68, z: -0.25, w: 1.5, h: 5.4, d: 1.5, title: maiorL.nome + ' — ' + STORY.periodo.mesNome, desc: rs(maiorL.receita) + ' · maior receita absoluta do grupo' },
    { scene: 2, x: -4.2, y: FLOOR_Y + H_NOV * 0.5, z: 0, w: 1.4, h: H_NOV, d: 1.3, title: STORY.periodo.mesPrevNome, desc: rs(STORY.tela3.prev) + ' = ' + rs(STORY.tela3.retornoPrev) + ' retorno + ' + rs(STORY.tela3.spfPrev) + ' seguro' },
    { scene: 2, x: -2.1, y: FLOOR_Y + (H0 + H1) * 0.5, z: 0, w: 1.3, h: Math.abs(H0 - H1) + 0.5, d: 1.2, title: 'Retorno de Novos', desc: rsS(STORY.tela3.dNovos) + ' (' + STORY.tela3.finsNovos + ' contratos vs ' + STORY.tela3.finsNovosPrev + ')' },
    { scene: 2, x:  0.0, y: FLOOR_Y + (H1 + H2) * 0.5, z: 0.25, w: 1.4, h: Math.abs(H1 - H2) + 0.6, d: 1.3, title: 'Seguro (SPF líquido)', desc: rsS(STORY.tela3.dSeguro) },
    { scene: 2, x:  2.1, y: FLOOR_Y + (H2 + H3) * 0.5, z: 0, w: 1.3, h: Math.abs(H3 - H2) + 0.5, d: 1.2, title: 'Retorno de Seminovos', desc: rsS(STORY.tela3.dSemi) + ' (' + STORY.tela3.finsSemi + ' contratos vs ' + STORY.tela3.finsSemiPrev + ')' },
    { scene: 2, x:  4.2, y: FLOOR_Y + H_DEZ * 0.5, z: 0, w: 1.4, h: H_DEZ, d: 1.3, title: STORY.periodo.mesNome, desc: rs(STORY.tela3.atual) + ' = ' + rs(STORY.tela3.retornoAtual) + ' retorno + ' + rs(STORY.tela3.spfAtual) + ' seguro' }
  ];
  const hitMeshes = hitDefs.map(hd => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(hd.w, hd.h, hd.d), new THREE.MeshBasicMaterial({ visible: false }));
    m.position.set(hd.x, hd.y, hd.z);
    m.userData = hd;
    hitGroup.add(m);
    return m;
  });

  // -----------------------------------------------------------------------
  // 7. CINEMATOGRAPHY CAMERA RIG (Closer heroes ≥55–65% frame + dynamic moves!)
  // -----------------------------------------------------------------------
  let userYaw = 0, userPitch = 0;
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();

  function getSceneCamera(idx, t, portrait) {
    if (idx === 0) {
      // Scene 1: Sweeping close dolly-orbit around the huge blazing red dot pickup
      const lt = clamp(t / 12.8, 0, 1);
      if (portrait) {
        const ang = lerp(0.48, -0.28, easeInOutCubic(lt));
        const r = lerp(13.6, 12.4, easeOutCubic(lt));
        return {
          pos: new THREE.Vector3(Math.sin(ang) * r, 2.35 + Math.sin(lt * Math.PI) * 0.35, Math.cos(ang) * r),
          tgt: new THREE.Vector3(0.0, 0.85, 0.0)
        };
      }
      const ang = lerp(0.64, 0.14, easeInOutCubic(lt));
      const r = lerp(8.3, 7.65, easeOutCubic(lt));
      return {
        pos: new THREE.Vector3(-1.05 + Math.sin(ang) * r, 1.72 + Math.sin(lt * Math.PI) * 0.3, Math.cos(ang) * r),
        tgt: new THREE.Vector3(-0.95, 0.35, 0.0)
      };
    }
    if (idx === 1) {
      // Scene 2: Dynamic crane camera sweeping up and across the cyber-skyline
      const lt = clamp((t - 12.8) / 9.2, 0, 1);
      if (portrait) {
        return {
          pos: new THREE.Vector3(lerp(-0.9, 0.7, easeInOutCubic(lt)), lerp(2.2, 3.8, easeOutCubic(lt)), lerp(15.2, 14.2, lt)),
          tgt: new THREE.Vector3(0.0, 3.35, 0.0)
        };
      }
      return {
        pos: new THREE.Vector3(lerp(-3.4, -1.6, easeInOutCubic(lt)), lerp(1.85, 3.35, easeOutCubic(lt)), lerp(10.6, 9.8, lt)),
        tgt: new THREE.Vector3(-1.05, 2.35, 0.0)
      };
    }
    if (idx === 2) {
      // Scene 3: Sweeping hero shot framing the full monumental 5-column waterfall
      const lt = clamp((t - 22.0) / 10.0, 0, 1);
      if (portrait) {
        return {
          pos: new THREE.Vector3(lerp(-0.45, 0.45, easeInOutCubic(lt)), 3.25, 22.8),
          tgt: new THREE.Vector3(0.0, 2.55, 0.0)
        };
      }
      return {
        pos: new THREE.Vector3(lerp(-1.1, 0.85, easeInOutCubic(lt)), 2.75, 12.2),
        tgt: new THREE.Vector3(0.0, 2.35, 0.0)
      };
    }
    if (idx === 3) {
      // Scene 4: Cinematic parallax orbiting the 3D 100-sphere constellation & ghost car
      const lt = clamp((t - 32.0) / 6.6, 0, 1);
      if (portrait) {
        return {
          pos: new THREE.Vector3(Math.sin(lt * 1.3) * 0.9, 2.25, 14.6),
          tgt: new THREE.Vector3(0.0, 1.85, 0.0)
        };
      }
      return {
        pos: new THREE.Vector3(-0.35 + Math.sin(lt * 1.5) * 1.1, 2.35, 8.9),
        tgt: new THREE.Vector3(-0.15, 1.25, 0.0)
      };
    }
    // Scene 5: Dramatic LOW-ANGLE rear-3/4 chase camera skimming the glowing highway toward JANEIRO!
    const lt = clamp((t - 38.6) / 7.4, 0, 1);
    if (portrait) {
      // Round 3: câmera mais aberta e girada para a frente, para caber faróis, feixes e o portal JANEIRO
      return {
        pos: new THREE.Vector3(lerp(-12.6, -11.2, easeOutCubic(lt)), lerp(3.4, 3.0, easeOutCubic(lt)), lerp(7.6, 6.8, easeOutCubic(lt))),
        tgt: new THREE.Vector3(4.6, 0.9, -0.3)
      };
    }
    return {
      pos: new THREE.Vector3(lerp(-8.4, -7.2, easeOutCubic(lt)), lerp(1.18, 0.95, easeOutCubic(lt)), lerp(5.8, 5.1, easeOutCubic(lt))),
      tgt: new THREE.Vector3(2.2, 1.05, -0.35)
    };
  }

  function computeCamera(t, portrait) {
    // Smooth continuous camera flight across transition windows (matching particle morph!)
    const transitions = [
      { start: 12.0, end: 13.8, from: 0, to: 1 },
      { start: 21.2, end: 23.0, from: 1, to: 2 },
      { start: 31.2, end: 33.0, from: 2, to: 3 },
      { start: 37.8, end: 39.6, from: 3, to: 4 }
    ];
    let blended = false;
    for (const tr of transitions) {
      if (t >= tr.start && t <= tr.end) {
        const cA = getSceneCamera(tr.from, t, portrait);
        const cB = getSceneCamera(tr.to, t, portrait);
        const k = easeInOutCubic((t - tr.start) / (tr.end - tr.start));
        camPos.lerpVectors(cA.pos, cB.pos, k);
        camTarget.lerpVectors(cA.tgt, cB.tgt, k);
        blended = true;
        break;
      }
    }
    if (!blended) {
      let idx = 0;
      for (let i = 0; i < SCENES.length; i++) if (t >= SCENES[i].start) idx = i;
      const c = getSceneCamera(idx, t, portrait);
      camPos.copy(c.pos);
      camTarget.copy(c.tgt);
    }

    // Apply gentle interactive orbit offset
    if (Math.abs(userYaw) > 0.0001 || Math.abs(userPitch) > 0.0001) {
      const rel = camPos.clone().sub(camTarget);
      const r = rel.length();
      const theta = Math.atan2(rel.x, rel.z) + userYaw;
      const phi = clamp(Math.acos(clamp(rel.y / r, -0.99, 0.99)) + userPitch, 0.22, Math.PI * 0.48);
      camPos.set(
        camTarget.x + r * Math.sin(phi) * Math.sin(theta),
        camTarget.y + r * Math.cos(phi),
        camTarget.z + r * Math.sin(phi) * Math.cos(theta)
      );
    }
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    // Round 3: FOV extra só na Tela 5 vertical (interpolado na transição 4→5)
    {
      const portraitNow = isPortrait();
      let fov = 42;
      if (portraitNow) {
        const k5 = smoothstep(37.8, 39.6, t);
        fov = lerp(42, 52, k5);
      }
      if (Math.abs(camera.fov - fov) > 1e-4) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
  }

  // -----------------------------------------------------------------------
  // 8. DETERMINISTIC TIMELINE UPDATE AT EXACT TIME t (0 .. 38.0s)
  // -----------------------------------------------------------------------
  const sceneHuds   = Array.from(document.querySelectorAll('.scene-hud'));
  const sceneBtns   = Array.from(document.querySelectorAll('.scene-btn'));
  const kickerEl    = document.getElementById('scene-kicker');
  const subtitleEl  = document.getElementById('subtitle-bar');
  const progressFill= document.getElementById('progress-fill');
  const timeReadout = document.getElementById('time-readout');
  const s1Counter   = document.getElementById('s1-counter');
  const s1PctPill   = document.getElementById('s1-pct-pill');

  let currentSceneIdx = 0;

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function applyTimeline(t) {
    t = clamp(t, 0, DURATION);
    const portrait = isPortrait();

    let sIdx = 0;
    for (let i = 0; i < SCENES.length; i++) if (t >= SCENES[i].start) sIdx = i;
    currentSceneIdx = sIdx;

    sceneBtns.forEach((btn, idx) => btn.classList.toggle('active', idx === sIdx));
    kickerEl.textContent = SCENES[sIdx].kicker;
    subtitleEl.textContent = SCENES[sIdx].subtitle;
    progressFill.style.width = `${(t / DURATION) * 100}%`;
    timeReadout.textContent = `${formatTime(t)} / ${formatTime(DURATION)}`;

    // Deterministic smooth HUD cross-fades (zero hard cuts even in 30fps capture!)
    const hudWindows = [
      [0.15, 0.85, 11.95, 12.60],
      [13.15, 13.80, 21.15, 21.85],
      [22.35, 23.05, 31.15, 31.85],
      [32.35, 33.05, 37.75, 38.45],
      [38.95, 39.70, 46.00, 46.50]
    ];
    sceneHuds.forEach((el, idx) => {
      const [in0, in1, out0, out1] = hudWindows[idx];
      const op = smoothstep(in0, in1, t) * (1.0 - smoothstep(out0, out1, t));
      el.style.opacity = op.toFixed(4);
      el.style.transform = `translateY(${((1 - op) * 12).toFixed(1)}px)`;
      el.style.pointerEvents = op > 0.5 ? 'auto' : 'none';
    });

    // Scene 1 animated counter & 60,4% fill sweep
    const countP = easeOutCubic(clamp(t / 1.8, 0, 1));
    s1Counter.textContent = Math.round(STORY.tela1.receita * countP).toLocaleString('pt-BR');
    const fillProg = easeOutCubic(clamp((t - 0.9) / 3.1, 0, 1));
    const curFillPct = (STORY.tela1.pctCheio / 100) * fillProg;
    const pctStr = `${(curFillPct * 100).toFixed(1).replace('.', ',')}%`;
    s1PctPill.textContent = pctStr;

    // Continuous GPU staggered particle morph stage selection (ZERO snaps!)
    let stFrom = 0, stTo = 1, morph = 1.0;
    if (t < 12.0) {
      stFrom = 0; stTo = 1;
      morph = clamp((t - 0.05) / 1.95, 0, 1);
    } else if (t < 21.2) {
      stFrom = 1; stTo = 2;
      morph = clamp((t - 12.0) / 1.80, 0, 1);
    } else if (t < 31.2) {
      stFrom = 2; stTo = 3;
      morph = clamp((t - 21.2) / 1.80, 0, 1);
    } else if (t < 37.8) {
      stFrom = 3; stTo = 4;
      morph = clamp((t - 31.2) / 1.80, 0, 1);
    } else {
      stFrom = 4; stTo = 1;
      morph = clamp((t - 37.8) / 1.80, 0, 1);
    }

    const useFill = 1.0 - smoothstep(11.8, 12.6, t);
    const cityMode = smoothstep(12.6, 13.7, t) * (1.0 - smoothstep(21.2, 22.1, t));
    const emberPower = smoothstep(22.0, 23.2, t) * (1.0 - smoothstep(31.2, 32.1, t));
    const driveMode = smoothstep(38.4, 39.8, t);

    for (const u of [pUniforms, reflUniforms]) {
      u.uTime.value = t;
      u.uStageFrom.value = stFrom;
      u.uStageTo.value = stTo;
      u.uMorph.value = morph;
      u.uFillPct.value = curFillPct;
      u.uUseFill.value = useFill;
      u.uDriveMode.value = driveMode;
      u.uEmberPower.value = emberPower;
      u.uTowerSpark.value = cityMode;
      u.uPointScale.value = portrait ? 1.24 : 1.08;
    }

    // Atmosphere & Dust
    atmoUniforms.uTime.value = t;
    atmoUniforms.uRedMood.value  = lerp(0.85, 0.25, cityMode);
    atmoUniforms.uBlueMood.value = lerp(0.32, 0.95, cityMode);
    dustUniforms.uTime.value = t;
    dustUniforms.uSpeed.value = driveMode;

    // Floor uniforms
    floorUniforms.uTime.value = t;
    floorUniforms.uRoadMode.value = driveMode;
    floorUniforms.uCityMode.value = cityMode;
    floorUniforms.uRedGlow.value = lerp(1.0, 0.22, cityMode);

    // Scene 1: 60,4% glowing laser slice plane on pickup
    const scanVis = smoothstep(1.2, 2.0, t) * (1.0 - smoothstep(11.8, 12.4, t));
    const scanX = lerp(CAR_MAX_X, CAR_MIN_X, curFillPct);
    scanPlane.visible = scanVis > 0.01;
    scanPlane.position.x = scanX;
    scanUniforms.uOpacity.value = scanVis;
    scanUniforms.uTime.value = t;

    // Scene 2: Europa Dez beacon beam
    beaconBeam.visible = cityMode > 0.01;
    beaconUniforms.uOpacity.value = cityMode;
    beaconUniforms.uTime.value = t;

    // Scene 3: Waterfall connector rails
    const railOp = smoothstep(22.6, 23.4, t) * (1.0 - smoothstep(31.2, 32.0, t)) * 0.65;
    bridgeLinesGroup.children.forEach(line => { line.material.opacity = railOp; });

    // Scene 4: 3D Orbital Constellation of 100 Luminous Spheres
    const orbVis = smoothstep(31.8, 32.9, t) * (1.0 - smoothstep(37.7, 38.6, t));
    orbitGroup.visible = orbVis > 0.005;
    if (orbitGroup.visible) {
      orbitGroup.position.set(portrait ? 0.0 : 1.65, portrait ? 0.10 : 1.05, -0.15);
      orbitGroup.scale.setScalar(portrait ? 0.78 : 1.0);
      orbitGroup.rotation.y = Math.sin((t - 32.0) * 0.32) * 0.16;

      const ringVis = smoothstep(32.3, 33.3, t) * orbVis;
      const redIgnite = smoothstep(33.0, 34.2, t) * orbVis;

      crystalUniforms.uOpacity.value = orbVis * 0.96;
      crystalUniforms.uTime.value = t;
      ghostShellUniforms.uOpacity.value = ringVis * 0.92;
      sphereRedMat.opacity = orbVis;
      sphereRedMat.emissiveIntensity = lerp(0.3, 2.05 + Math.sin(t * 4.5) * 0.32, redIgnite);
      ringMat.opacity = ringVis * 0.92;
      redCurveMat.opacity = redIgnite * 0.65;

      for (let i = 0; i < spheres.length; i++) {
        const sp = spheres[i];
        const ud = sp.userData;
        const pop = easeOutCubic(clamp((t - 31.8 - (i % 20) * 0.025) / 0.55, 0, 1));
        const sc = pop * (ud.isRed ? lerp(1.0, 1.32, redIgnite) : (ud.isNov ? 1.08 : 0.98));
        sp.scale.setScalar(Math.max(0.001, sc * orbVis));
        // Gentle cosmic orbital bobbing
        const bob = Math.sin(t * 1.45 + ud.ang * 2.0) * 0.06;
        sp.position.set(ud.basePos.x, ud.basePos.y + bob, ud.basePos.z);
        if (ud.isRed) {
          redHalos[i].position.copy(sp.position);
          redHalos[i].material.opacity = redIgnite * (0.85 + 0.15 * Math.sin(t * 4.5 + i));
        }
      }
      for (let i = 0; i < ghostRings.length; i++) {
        const r = ghostRings[i];
        r.position.copy(spheres[i].position);
        r.scale.setScalar(Math.max(0.001, ringVis * 1.08));
        r.lookAt(camera.position);
      }
    }

    // Round 3: Scene 3 flowing streams / embers / December glow
    {
      const fOp = smoothstep(22.7, 23.6, t) * (1.0 - smoothstep(31.2, 32.0, t));
      flowGroup.visible = fOp > 0.005;
      flowUniforms.uTime.value = t;
      flowUniforms.uOpacity.value = fOp;
      flowUniforms.uScale.value = portrait ? 0.9 : 1.0;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
      flowGroup.userData.dezGlow.material.opacity = fOp * (0.42 + 0.10 * pulse);
      flowGroup.userData.dezTopGlow.material.opacity = fOp * (0.55 + 0.15 * pulse);
      flowGroup.userData.segGlow.material.opacity = fOp * (0.40 + 0.14 * pulse);
    }

    // Scene 5: Headlights + Anamorphic Flares + JANEIRO Portal + Speed Streaks
    driveGroup.visible = driveMode > 0.005;
    // Round 3: no vertical o portal vem para mais perto, dentro do quadro 9:16
    portalGroup.position.x = portrait ? 8.6 : 17.5;
    portalGroup.scale.setScalar(portrait ? 0.62 : 1.0);
    if (driveGroup.visible) {
      // Round 3: no 9:16 o feixe é mais curto (o cone inteiro cabe no quadro) e um pouco menos intenso (evita estourar em branco)
      beamMat.uniforms.uOpacity.value = driveMode * (portrait ? 1.7 : 1.0);
      beamL.scale.set(portrait ? 0.85 : 1.0, portrait ? 0.8 : 1.0, portrait ? 0.8 : 1.0);
      beamR.scale.copy(beamL.scale);
      flareMat.opacity = driveMode * (0.88 + 0.12 * Math.sin(t * 12.0));
      {
        const flick = 0.92 + 0.08 * Math.sin(t * 11.0);
        flareHotMat.opacity = driveMode * flick;
        headGlowMat.opacity = driveMode * 0.95 * flick;
        const fw = portrait ? 7.2 : 9.5;
        flareHotL.scale.set(fw, portrait ? 0.55 : 0.62, 1);
        flareHotR.scale.set(fw, portrait ? 0.55 : 0.62, 1);
        const gw = portrait ? 1.9 : 2.4;
        headGlowL.scale.set(gw, gw, 1);
        headGlowR.scale.set(gw, gw, 1);
        portalGlow.material.opacity = driveMode * (0.75 + 0.12 * Math.sin(t * 3.0));
        streakFlareMat.opacity = driveMode * flick;
        const sw = portrait ? 5.6 : 11.0;
        const sh = portrait ? 0.42 : 0.55;
        streakFlareL.scale.set(sw, sh, 1);
        streakFlareR.scale.set(sw, sh, 1);
      }
      archMat.opacity = driveMode * 1.0;
      archInnerMat.opacity = driveMode * 1.0;
      streakMat.opacity = driveMode * 0.58;
      const arr = streakGeo.attributes.position.array;
      for (let i = 0; i < STREAK_COUNT; i++) {
        const sd = streakSeeds[i];
        const x = 22.0 - ((sd.x + t * sd.spd) % 40.0 + 40.0) % 40.0;
        arr[i * 6]     = x;
        arr[i * 6 + 1] = sd.y;
        arr[i * 6 + 2] = sd.z;
        arr[i * 6 + 3] = x + sd.len;
        arr[i * 6 + 4] = sd.y;
        arr[i * 6 + 5] = sd.z;
      }
      streakGeo.attributes.position.needsUpdate = true;
    }

    // Update camera
    computeCamera(t, portrait);

    // Round 3: keep label projection in sync with the camera of THIS frame (no 1-frame lag)
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

    // Project 3D-anchored labels with smooth deterministic opacity
    const w = window.innerWidth;
    const h = window.innerHeight;
    const tmp = new THREE.Vector3();
    // Round 3: full names on mobile too (never abbreviated), arranged in two tiers
    const compactBridge = [
      [STORY.periodo.mesPrevNome, rs(STORY.tela3.prev), 0],
      ['Retorno de Novos', rsS(STORY.tela3.dNovos), -1],
      ['Seguro', rsS(STORY.tela3.dSeguro), 0],
      ['Retorno de Seminovos', rsS(STORY.tela3.dSemi), -1],
      [STORY.periodo.mesNome, rs(STORY.tela3.atual), 0]
    ];
    let bIdx = 0;
    for (const ld of labelDefs) {
      let op = 0;
      let bridgeIn = 1;
      if (ld.id === 's1-gauge') {
        op = smoothstep(1.6, 2.3, t) * (1.0 - smoothstep(11.7, 12.3, t));
        ld.pos.set(scanX, FLOOR_Y + (portrait ? 2.55 : 2.75), 0.15);
        ld.el.querySelector('.l-val').textContent = pctStr;
      } else if (ld.scene === 1) {
        op = smoothstep(13.35, 14.0, t) * (1.0 - smoothstep(21.15, 21.8, t));
      } else if (ld.scene === 2) {
        // Round 3: staggered elegant entrance, one label as each column settles
        const tIn = 22.95 + bIdx * 0.45;
        bridgeIn = easeOutCubic(smoothstep(tIn, tIn + 0.75, t));
        op = bridgeIn * (1.0 - smoothstep(31.15, 31.8, t));
            } else if (ld.id === 's5-janeiro') {
        op = smoothstep(39.2, 40.0, t);
        ld.pos.x = portrait ? portalGroup.position.x : 17.5;
      }

      if (op > 0.01) {
        tmp.copy(ld.pos).project(camera);
        if (tmp.z < 1) {
          let sx = (tmp.x * 0.5 + 0.5) * w;
          let sy = (-tmp.y * 0.5 + 0.5) * h;
          if (ld.scene === 2) {
            ld.el.querySelector('.l-tag').textContent = ld.bridgeTag;
            ld.el.querySelector('.l-val').textContent = ld.val;
          }
          if (portrait && ld.scene === 2) {
            const [ctag, cval, tier] = compactBridge[bIdx] || [ld.tag, ld.val, 0];
            ld.el.querySelector('.l-tag').textContent = ctag;
            ld.el.querySelector('.l-val').textContent = cval;
            // two tiers: floating steps (Novos, Seminovos) sit on the upper tier
            sy = tier < 0 ? h * 0.318 : h * 0.398;
            if (bIdx === 0) sx = w * 0.135;
            if (bIdx === 1) sx = w * 0.335;
            if (bIdx === 2) sx = w * 0.50;
            if (bIdx === 3) sx = w * 0.705;
            if (bIdx === 4) sx = w * 0.865;
            // Round 3: keep the whole card inside the frame (Novembro was 4 px from the left edge)
            const halfW = (ld.el.querySelector('.l-card').offsetWidth || 104) / 2 + 10;
            sx = clamp(sx, halfW, w - halfW);
          } else if (portrait && ld.scene === 1) {
            sx = clamp(sx, 62, w - 62);
          } else if (ld.id === 's5-janeiro') {
            sx = clamp(sx, 95, w - 95);
            sy = clamp(sy, portrait ? h * 0.40 : 110, h - 130);
            if (portrait) sy = Math.max(h * 0.56, sy);
          }
          ld.el.style.left = `${sx.toFixed(1)}px`;
          ld.el.style.top  = `${sy.toFixed(1)}px`;
          ld.el.style.opacity = op.toFixed(4);
          if (ld.scene === 2) {
            // fade + rise
            ld.el.style.transform = `translate(-50%, -100%) translateY(${((1 - bridgeIn) * 22).toFixed(1)}px) scale(${(0.94 + 0.06 * bridgeIn).toFixed(3)})`;
          }
        } else {
          ld.el.style.opacity = '0';
        }
      } else {
        ld.el.style.opacity = '0';
      }
      if (ld.scene === 2) bIdx++;
    }

    // Round 3: lens flares anamórficos dos faróis em espaço de tela (Tela 5)
    updateLensFlares(driveMode, portrait, w, h);

    renderWithBloom();
  }

  const lfEls = [document.getElementById('lf-l'), document.getElementById('lf-r')];
  const lfWorld = [new THREE.Vector3(3.80, 0.22, 0.84), new THREE.Vector3(3.80, 0.22, -0.80)];
  const lfTmp = new THREE.Vector3();
  function updateLensFlares(driveMode, portrait, w, h) {
    if (!lfEls[0] || !lfEls[1]) return;
    const on = driveMode > 0.01;
    for (let i = 0; i < 2; i++) {
      const el = lfEls[i];
      if (!on) { el.style.opacity = '0'; continue; }
      lfTmp.copy(lfWorld[i]).project(camera);
      if (lfTmp.z >= 1) { el.style.opacity = '0'; continue; }
      const sx = (lfTmp.x * 0.5 + 0.5) * w;
      const sy = (-lfTmp.y * 0.5 + 0.5) * h;
      el.style.left = sx.toFixed(1) + 'px';
      el.style.top = sy.toFixed(1) + 'px';
      el.style.setProperty('--lfw', (portrait ? w * 0.92 : w * 0.40).toFixed(0) + 'px');
      el.style.setProperty('--lfh', (portrait ? 4 : 5) + 'px');
      el.style.setProperty('--lfg', (portrait ? 26 : 40) + 'px');
      el.style.opacity = (driveMode * 0.95).toFixed(3);
    }
  }

  // -----------------------------------------------------------------------
  // 9. AUDIO ENGINE (5 approved MP3 tracks synced to timeline)
  // -----------------------------------------------------------------------
  const audios = [];
  let muted = false;
  let playing = false;
  let currentTime = 0;
  let lastPerf = performance.now();
  const playedFlags = SCENES.map(() => false);

  function stopAllAudio() {
    playedFlags.fill(false);
  }

  function syncAudio(t) {
    if (CAPTURE_MODE || muted || !playing) return;
    for (let i = 0; i < SCENES.length; i++) {
      const sc = SCENES[i];
      if (!playedFlags[i] && t >= sc.audioStart && t < sc.end - 0.5) {
        playedFlags[i] = true;
        // Sem áudio fixo: a legenda da cena já traz os números ao vivo.
      }
    }
  }

  function seekTo(newT, autoPlay = true) {
    currentTime = clamp(newT, 0, DURATION);
    stopAllAudio();
    for (let i = 0; i < SCENES.length; i++) {
      if (currentTime > SCENES[i].audioStart + 0.4) playedFlags[i] = true;
    }
    if (autoPlay) {
      playing = true;
      lastPerf = performance.now();
      syncAudio(currentTime);
    }
    applyTimeline(currentTime);
    updatePlayBtn();
  }

  // -----------------------------------------------------------------------
  // 10. INTERACTIVE CONTROLS, DRAG-TO-ORBIT, HOVER TOOLTIPS
  // -----------------------------------------------------------------------
  const btnPlay = document.getElementById('btn-play');
  const btnReplay = document.getElementById('btn-replay');
  const btnMute = document.getElementById('btn-mute');
  const startOverlay = document.getElementById('start-overlay');
  const btnStartExp = document.getElementById('btn-start-experience');
  const progressTrack = document.getElementById('progress-track');
  const btnCriterios = document.getElementById('btn-criterios');
  const btnCloseCrit = document.getElementById('btn-close-criterios');
  const criteriosModal = document.getElementById('criterios-modal');
  const tooltipEl = document.getElementById('tooltip-3d');

  function updatePlayBtn() {
    btnPlay.textContent = playing ? '❚❚ Pausar' : (currentTime >= DURATION - 0.05 ? '↺ Reassistir' : '▶ Iniciar');
  }

  function startExperience() {
    startOverlay.classList.add('hidden');
    if (currentTime >= DURATION - 0.1) currentTime = 0;
    stopAllAudio();
    playing = true;
    lastPerf = performance.now();
    syncAudio(currentTime);
    updatePlayBtn();
  }

  btnStartExp.addEventListener('click', startExperience);
  btnPlay.addEventListener('click', () => {
    startOverlay.classList.add('hidden');
    if (playing) {
      playing = false;
      for (const a of audios) a.pause();
    } else {
      if (currentTime >= DURATION - 0.1) { currentTime = 0; stopAllAudio(); }
      playing = true;
      lastPerf = performance.now();
      syncAudio(currentTime);
    }
    updatePlayBtn();
  });
  btnReplay.addEventListener('click', () => { startOverlay.classList.add('hidden'); seekTo(0, true); });
  btnMute.addEventListener('click', () => {
    muted = !muted;
    btnMute.textContent = muted ? 'Legenda oculta' : 'Legenda';
    const sub = document.getElementById('subtitle-bar');
    if (sub) sub.style.visibility = muted ? 'hidden' : 'visible';
  });
  sceneBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      startOverlay.classList.add('hidden');
      const idx = Number(btn.dataset.goto);
      seekTo(SCENES[idx].start + 0.02, true);
    });
  });
  progressTrack.addEventListener('click', e => {
    const rect = progressTrack.getBoundingClientRect();
    seekTo(clamp((e.clientX - rect.left) / rect.width, 0, 1) * DURATION, playing);
  });
  btnCriterios.addEventListener('click', () => { criteriosModal.hidden = false; });
  btnCloseCrit.addEventListener('click', () => { criteriosModal.hidden = true; });
  criteriosModal.addEventListener('click', e => { if (e.target === criteriosModal) criteriosModal.hidden = true; });

  let dragging = false, lastX = 0, lastY = 0;
  canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('pointermove', e => {
    if (dragging) {
      userYaw   = clamp(userYaw   - (e.clientX - lastX) * 0.0045, -0.75, 0.75);
      userPitch = clamp(userPitch - (e.clientY - lastY) * 0.0035, -0.35, 0.35);
      lastX = e.clientX; lastY = e.clientY;
      if (!playing && !CAPTURE_MODE) applyTimeline(currentTime);
      return;
    }
    if (CAPTURE_MODE || (currentSceneIdx !== 1 && currentSceneIdx !== 2)) {
      tooltipEl.classList.remove('show');
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const res = ray.intersectObjects(hitMeshes.filter(m => m.userData.scene === currentSceneIdx), false);
    if (res.length > 0) {
      const hd = res[0].object.userData;
      tooltipEl.innerHTML = `<strong>${hd.title}</strong><span>${hd.desc}</span>`;
      tooltipEl.style.left = `${e.clientX}px`;
      tooltipEl.style.top  = `${e.clientY}px`;
      tooltipEl.classList.add('show');
    } else {
      tooltipEl.classList.remove('show');
    }
  });

  window.addEventListener('resize', () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    rtW = Math.max(1, Math.floor(window.innerWidth * dpr));
    rtH = Math.max(1, Math.floor(window.innerHeight * dpr));
    rtScene.setSize(rtW, rtH);
    rtBright.setSize(Math.max(1, Math.floor(rtW / 2)), Math.max(1, Math.floor(rtH / 2)));
    rtBlurH.setSize(Math.max(1, Math.floor(rtW / 4)), Math.max(1, Math.floor(rtH / 4)));
    rtBlurV.setSize(Math.max(1, Math.floor(rtW / 4)), Math.max(1, Math.floor(rtH / 4)));
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    pUniforms.uPixelRatio.value = dpr;
    reflUniforms.uPixelRatio.value = dpr;
    dustUniforms.uPixelRatio.value = dpr;
    applyTimeline(currentTime);
  });

  // Expose deterministic capture API for Playwright + ffmpeg
  window.__BRABUS3D__ = {
    ready: true,
    duration: DURATION,
    setTime(t) { currentTime = clamp(t, 0, DURATION); applyTimeline(currentTime); },
    getScene() { return currentSceneIdx; }
  };

  applyTimeline(CAPTURE_MODE ? 0.0 : 4.5);

  if (!CAPTURE_MODE) {
    function animate(now) {
      if (window.__BRABUS3D_BOOT__ !== bootId) return;
      requestAnimationFrame(animate);
      const dt = Math.min((now - lastPerf) / 1000, 0.1);
      lastPerf = now;
      if (playing) {
        currentTime += dt;
        if (currentTime >= DURATION) {
          currentTime = DURATION;
          playing = false;
          updatePlayBtn();
        }
        syncAudio(currentTime);
        applyTimeline(currentTime);
      } else {
        if (!dragging) { userYaw *= 0.96; userPitch *= 0.96; }
        applyTimeline(currentTime);
      }
    }
    requestAnimationFrame(animate);
  }
}

let bootSeq = 0;
export function iniciar() {
  const my = ++bootSeq;
  window.__BRABUS3D_BOOT__ = my;
  return boot(my).catch(err => {
    console.error('Brabus3D boot error:', err);
    const fb = document.getElementById('webgl-fallback');
    if (fb) fb.hidden = false;
  });
}
