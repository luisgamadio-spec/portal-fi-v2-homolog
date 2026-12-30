/* Brabus Resultados — palco cinematográfico reutilizável.
   Mesmo motor do filme aprovado: bloom em várias passagens, carro de pontos
   com profundidade, piso em grade, morph com redemoinho e cartões de vidro.
   A cena vem do objeto da resposta, não de uma história fixa. */
import * as THREE from '../vendor/three-0.160.0/three.module.min.js';

const CAR_BOX = [-3, 3, -0.92, 1.12, -1.15, 1.15];
const FLOOR_Y = -0.92;
const CAR_SCALE = 1.32;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function decodeCarBin(buf, pos, nor, mat, size, offset, limit) {
  const m = buf.byteLength / 8;
  const n = Math.min(m, limit - offset);
  const u = new Uint16Array(buf, 0, 3 * m);
  const s = new Int8Array(buf, 6 * m, 2 * m);
  const [X0, X1, Y0, Y1, Z0, Z1] = CAR_BOX;
  const kx = (X1 - X0) / 4095, ky = (Y1 - Y0) / 4095, kz = (Z1 - Z0) / 4095;
  for (let i = 0; i < n; i++) {
    const a = u[3 * i], b = u[3 * i + 1], c = u[3 * i + 2];
    const o = offset + i;
    pos[3 * o] = X0 + (a >> 4) * kx;
    pos[3 * o + 1] = Y0 + (b >> 4) * ky;
    pos[3 * o + 2] = Z0 + (c >> 4) * kz;
    mat[o] = a & 15;
    size[o] = ((b >> 2) & 3) + 1;
    let nx = s[2 * i] / 127, ny = s[2 * i + 1] / 127;
    const nz = 1 - Math.abs(nx) - Math.abs(ny);
    if (nz < 0) {
      const px = (1 - Math.abs(ny)) * (nx < 0 ? -1 : 1);
      const py = (1 - Math.abs(nx)) * (ny < 0 ? -1 : 1);
      nx = px; ny = py;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    nor[3 * o] = nx / len; nor[3 * o + 1] = ny / len; nor[3 * o + 2] = nz / len;
  }
  return offset + n;
}

async function loadCarCloud(targetCount) {
  const parts = targetCount > 28000 ? [1, 2] : [1];
  const bufs = await Promise.all(parts.map(async (k) => {
    const res = await fetch(new URL('../br-pontos/carros/picape-' + k + '.bin', import.meta.url));
    if (!res.ok) throw new Error('Não carregou o carro.');
    return res.arrayBuffer();
  }));
  const pos = new Float32Array(targetCount * 3);
  const nor = new Float32Array(targetCount * 3);
  const mat = new Float32Array(targetCount);
  const size = new Float32Array(targetCount);
  let off = 0;
  for (const buf of bufs) {
    off = decodeCarBin(buf, pos, nor, mat, size, off, targetCount);
    if (off >= targetCount) break;
  }
  return { count: off, pos, nor, mat, size };
}

function sampleSkyscraper(cx, y0, totalH, cz, baseW, baseD, r) {
  const uPick = r();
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
    if (r() < 0.65) {
      const corner = Math.floor(r() * 4);
      x = cx + ((corner & 1) ? 0.5 : -0.5) * w + (r() - 0.5) * 0.04;
      z = cz + ((corner & 2) ? 0.5 : -0.5) * d + (r() - 0.5) * 0.04;
      y = tierY0 + r() * (tierY1 - tierY0);
    } else {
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
    const face = Math.floor(r() * 5);
    const u = r() - 0.5, v = r();
    if (face === 0) { x = cx + u * w; y = tierY0 + v * (tierY1 - tierY0); z = cz + d * 0.5; }
    else if (face === 1) { x = cx + u * w; y = tierY0 + v * (tierY1 - tierY0); z = cz - d * 0.5; }
    else if (face === 2) { x = cx + w * 0.5; y = tierY0 + v * (tierY1 - tierY0); z = cz + u * d; }
    else if (face === 3) { x = cx - w * 0.5; y = tierY0 + v * (tierY1 - tierY0); z = cz + u * d; }
    else { x = cx + (r() - 0.5) * w; y = tierY1; z = cz + (r() - 0.5) * d; }
  } else {
    x = cx + (r() - 0.5) * w * 0.88;
    y = tierY0 + r() * (tierY1 - tierY0);
    z = cz + (r() - 0.5) * d * 0.88;
  }
  return [x, y, z];
}

function samplePrism(cx, y0, y1, cz, w, d, r) {
  const mode = r();
  let x, y, z;
  if (mode < 0.78) {
    const face = Math.floor(r() * 5);
    const u = r() - 0.5, v = r();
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

function itensDaCena(cena) {
  if (!cena) return [];
  if (cena.forma === 'composicao' && cena.fatias && cena.fatias.length) {
    const prio = { Subsidiado: 5, 'Reversão': 4, Coparticipado: 3, 'Balão': 2, Linear: 1 };
    return cena.fatias
      .filter((f) => Number(f.valor) > 0)
      .slice()
      .sort((a, b) => (b.valor - a.valor) || ((prio[b.nome] || 0) - (prio[a.nome] || 0)))
      .map((f) => ({ nome: f.nome, valor: f.valor, texto: String(f.valor) }));
  }
  if (cena.torres && cena.torres.length) return cena.torres;
  if (cena.fatias && cena.fatias.length) return cena.fatias.map((f) => ({ nome: f.nome, valor: f.valor, texto: String(f.valor) }));
  if (cena.ponte && cena.ponte.length) return cena.ponte.map((p) => ({ nome: p.nome, valor: Math.abs(p.valor), texto: String(p.valor) }));
  return [];
}

export async function criarPalco(canvas, opcoes) {
  opcoes = opcoes || {};
  const labelsEl = opcoes.labels || null;
  const portrait = () => canvas.clientHeight > canvas.clientWidth * 1.05;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0x05070d, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0814, 0.018);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);

  function makeRT(w, h) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true
    });
  }
  let rtScene, rtBright, rtBlurH, rtBlurV;
  function resizeRT() {
    const w = Math.max(1, Math.floor(canvas.clientWidth * renderer.getPixelRatio()));
    const h = Math.max(1, Math.floor(canvas.clientHeight * renderer.getPixelRatio()));
    if (!rtScene) {
      rtScene = makeRT(w, h);
      rtBright = makeRT(w / 2, h / 2);
      rtBlurH = makeRT(w / 4, h / 4);
      rtBlurV = makeRT(w / 4, h / 4);
    } else {
      rtScene.setSize(w, h);
      rtBright.setSize(Math.max(1, w / 2), Math.max(1, h / 2));
      rtBlurH.setSize(Math.max(1, w / 4), Math.max(1, h / 4));
      rtBlurV.setSize(Math.max(1, w / 4), Math.max(1, h / 4));
    }
  }

  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  const postScene = new THREE.Scene();
  postScene.add(quad);
  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uThreshold: { value: 0.48 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float lum = dot(c, vec3(0.299,0.587,0.114));
      float red = max(0.0, c.r - max(c.g, c.b)) * 0.75; float soft = smoothstep(uThreshold, uThreshold + 0.38, lum + red);
      gl_FragColor = vec4(c * soft * 1.12, 1.0); }`
  });
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1 / 420, 0) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
      void main(){ vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227;
      s += texture2D(tDiffuse, vUv + uDir * 1.384).rgb * 0.316;
      s += texture2D(tDiffuse, vUv - uDir * 1.384).rgb * 0.316;
      s += texture2D(tDiffuse, vUv + uDir * 3.23).rgb * 0.07;
      s += texture2D(tDiffuse, vUv - uDir * 3.23).rgb * 0.07;
      gl_FragColor = vec4(s, 1.0); }`
  });
  const compMat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.78 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uBloom; varying vec2 vUv;
      void main(){ vec3 col = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom;
      col = col / (1.0 + col * 0.16); gl_FragColor = vec4(col, 1.0); }`
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCity: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime; uniform float uCity; varying vec3 vW;
      void main(){
        vec2 p = vW.xz; float dist = length(p); float fade = exp(-dist * 0.078);
        vec2 grid = abs(fract(p * 0.45 - 0.5) - 0.5) / fwidth(p * 0.45);
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);
        float ring1 = exp(-pow((dist - 3.6) * 9.0, 2.0));
        float ring2 = exp(-pow((dist - 5.4) * 7.0, 2.0));
        float rings = uCity * (ring1 * 0.78 + ring2 * 0.46);
        vec3 col = vec3(0.055, 0.07, 0.12) * fade;
        col += vec3(0.55, 0.68, 0.95) * (line * 0.26 * fade + rings);
        col += vec3(1.0, 0.12, 0.22) * exp(-dist * 0.30) * 0.32;
        gl_FragColor = vec4(col, clamp(fade * 0.84 + line * 0.22 + rings * 0.35, 0.0, 0.96));
      }`
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y - 0.01;
  scene.add(floor);

  scene.add(new THREE.AmbientLight(0x8aa2cc, 1.15));
  const rim = new THREE.PointLight(0xff253a, 7.2, 28);
  rim.position.set(-2.2, 2.4, 3.6);
  scene.add(rim);

  const count = portrait() ? 36000 : 56000;
  const car = await loadCarCloud(count);
  const N = car.count;
  const rng = mulberry32(20261230);
  const fCar = new Float32Array(N * 3);
  const fGalaxy = new Float32Array(N * 3);
  const fChart = new Float32Array(N * 3);
  const fChartCol = new Float32Array(N * 3);
  const fRand = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    fRand[i] = rng();
    fCar[3 * i] = car.pos[3 * i] * CAR_SCALE;
    fCar[3 * i + 1] = FLOOR_Y + (car.pos[3 * i + 1] - FLOOR_Y) * CAR_SCALE;
    fCar[3 * i + 2] = car.pos[3 * i + 2] * CAR_SCALE;
    const arm = i % 3;
    const radius = 0.28 + Math.pow(rng(), 0.52) * 6.4;
    const angle = (arm * Math.PI * 2) / 3 + radius * 1.05 + (rng() - 0.5) * 0.38;
    fGalaxy[3 * i] = Math.cos(angle) * radius;
    fGalaxy[3 * i + 1] = 1.15 + (rng() - 0.5) * (2.8 * Math.exp(-radius * 0.22) + 0.7);
    fGalaxy[3 * i + 2] = Math.sin(angle) * radius;
    fChart[3 * i] = fCar[3 * i];
    fChart[3 * i + 1] = fCar[3 * i + 1];
    fChart[3 * i + 2] = fCar[3 * i + 2];
  }

  const geo = new THREE.BufferGeometry();
  const meta = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { meta[2 * i] = car.mat[i]; meta[2 * i + 1] = car.size[i]; }
  geo.setAttribute('position', new THREE.BufferAttribute(fCar, 3));
  geo.setAttribute('aGalaxy', new THREE.BufferAttribute(fGalaxy, 3));
  geo.setAttribute('aChart', new THREE.BufferAttribute(fChart, 3));
  geo.setAttribute('aChartCol', new THREE.BufferAttribute(fChartCol, 3));
  geo.setAttribute('aNormal', new THREE.BufferAttribute(car.nor, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(fRand, 1));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 2));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uFrom: { value: 1 },
    uTo: { value: 1 },
    uMorph: { value: 1 },
    uPointScale: { value: 1.08 },
    uReflect: { value: 0 }
  };
  const vert = `
    attribute vec3 aGalaxy; attribute vec3 aChart; attribute vec3 aChartCol; attribute vec3 aNormal;
    attribute float aRand; attribute vec2 aMeta;
    uniform float uTime; uniform float uPixelRatio; uniform float uFrom; uniform float uTo; uniform float uMorph;
    uniform float uPointScale; uniform float uReflect;
    varying vec3 vColor; varying float vAlpha; varying float vGlow;
    vec3 stagePos(float st){
      if (st < 0.5) {
        float r = length(aGalaxy.xz);
        float a = uTime * (0.78 + 0.95 / max(r, 0.35));
        float c = cos(a), s = sin(a);
        float y = aGalaxy.y + sin(uTime * 2.1 + aRand * 18.0) * 0.16;
        return vec3(aGalaxy.x*c - aGalaxy.z*s, y, aGalaxy.x*s + aGalaxy.z*c);
      }
      if (st < 1.5) return position;
      return aChart;
    }
    void main(){
      float delay = aRand * 0.42;
      float pT = smoothstep(delay, delay + 0.58, uMorph);
      float eT = pT * pT * (3.0 - 2.0 * pT);
      float arc = sin(eT * 3.14159265);
      vec3 pos = mix(stagePos(uFrom), stagePos(uTo), eT);
      if (arc > 0.001) {
        float ang = arc * (1.15 + aRand * 1.7) * (aRand > 0.5 ? 1.0 : -1.0);
        float cs = cos(ang), sn = sin(ang);
        vec2 rot = vec2(pos.x * cs - pos.z * sn, pos.x * sn + pos.z * cs);
        pos.xz = mix(pos.xz, rot, arc * 0.38);
        pos.y += sin(aRand * 24.0 + uTime * 3.5) * arc * 0.38 + arc * 0.16;
        pos.x += cos(aRand * 19.0 + uTime * 2.8) * arc * 0.22;
      }
      if (uReflect > 0.5) pos.y = -0.92 - (pos.y + 0.92);
      vec3 lightDir = normalize(vec3(0.55, 0.78, 0.52));
      float diff = max(dot(aNormal, lightDir), 0.0);
      float rimL = pow(1.0 - abs(aNormal.z), 1.8);
      float shade = 0.72 + 0.62 * diff + 0.48 * rimL;
      vec3 carCol = mix(vec3(0.78, 0.84, 0.94), vec3(1.00, 0.46, 0.54), rimL * 0.78) * shade;
      float glow = 0.72;
      if (aMeta.x > 0.5 && aMeta.x < 1.5) { carCol = vec3(0.42, 0.58, 0.82) * shade; glow = 0.42; }
      else if (aMeta.x > 1.5 && aMeta.x < 2.5) { carCol = vec3(0.26, 0.30, 0.38) * shade; glow = 0.26; }
      else if (aMeta.x > 2.5 && aMeta.x < 3.5) { carCol = vec3(0.95, 0.98, 1.00) * shade; glow = 0.78; }
      else if (aMeta.x > 3.5 && aMeta.x < 4.5) { carCol = vec3(1.00, 0.98, 0.92) * 1.5; glow = 1.45; }
      else if (aMeta.x > 4.5 && aMeta.x < 5.5) { carCol = vec3(1.00, 0.14, 0.24) * 1.45; glow = 1.25; }
      else if (aMeta.x > 5.5 && aMeta.x < 6.5) { carCol = vec3(0.48, 0.54, 0.64) * shade; glow = 0.35; }
      else if (aMeta.x > 6.5 && aMeta.x < 7.5) { carCol = vec3(1.00, 0.44, 0.50) * shade; glow = 0.86; }
      else if (aMeta.x > 7.5) { carCol = vec3(0.22, 0.26, 0.34); glow = 0.20; }
      vec3 galCol = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.28, 0.38), step(0.58, aRand));
      vec3 cFrom = uFrom < 0.5 ? galCol : (uFrom < 1.5 ? carCol : aChartCol);
      vec3 cTo = uTo < 0.5 ? galCol : (uTo < 1.5 ? carCol : aChartCol);
      float gal = (uFrom < 0.5 && uTo < 0.5) ? 1.0 : 0.0;
      vColor = mix(cFrom, cTo, eT) + vec3(0.28, 0.10, 0.12) * arc + vec3(0.18, 0.08, 0.10) * gal;
      vGlow = mix(uFrom < 1.5 ? glow : 0.84, uTo < 1.5 ? glow : 0.88, eT) + arc * 0.42 + gal * 0.85;
      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mv;
      float chartBoost = (uTo > 1.5 || uFrom > 1.5) ? 1.12 : 1.0;
      float galBoost = gal > 0.5 ? 2.05 : ((uTo < 0.5 || uFrom < 0.5) ? 1.45 : 1.0);
      float base = (1.30 + aMeta.y * 0.40) * uPointScale * chartBoost * galBoost;
      gl_PointSize = clamp(base * uPixelRatio * (17.4 / max(1.6, -mv.z)), 1.2, gal > 0.5 ? 16.0 : 12.5);
      vAlpha = uReflect > 0.5 ? 0.22 : 0.94;
    }`;
  const frag = `
    varying vec3 vColor; varying float vAlpha; varying float vGlow;
    void main(){
      vec2 uv = gl_PointCoord - 0.5; float d = length(uv) * 2.0; if (d > 1.0) discard;
      float core = smoothstep(0.55, 0.0, d);
      float halo = pow(1.0 - d, 2.4) * (0.34 + 0.42 * vGlow);
      vec3 col = vColor * (0.90 + 0.48 * core) + vColor * 0.30 * core * vGlow;
      gl_FragColor = vec4(col, clamp((core * 0.50 + halo * 0.32) * vAlpha, 0.0, 0.95));
    }`;
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  scene.add(new THREE.Points(geo, mat));
  const reflU = THREE.UniformsUtils.clone(uniforms);
  reflU.uReflect.value = 1;
  scene.add(new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: reflU, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));

  const orbit = new THREE.Group();
  scene.add(orbit);
  const spheres = [];
  for (let i = 0; i < 100; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 12), new THREE.MeshStandardMaterial({ color: 0xd7e4f7, emissive: 0x1a2740, roughness: 0.32 }));
    orbit.add(m);
    spheres.push(m);
  }
  orbit.visible = false;

  let vivo = true;
  let morph = 1;
  let from = 1, to = 1;
  let morphStart = 0;
  let labels = [];
  let cenaAtual = null;
  let morphTimer = 0;
  let morphHold = null;
  const camPos = new THREE.Vector3(6.4, 1.8, 7.4);
  const camTgt = new THREE.Vector3(0, 0.4, 0);
  let wantPos = camPos.clone();
  let wantTgt = camTgt.clone();
  let wantFov = 42;

  function tamanho() {
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 480;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    resizeRT();
    uniforms.uPixelRatio.value = renderer.getPixelRatio();
    reflU.uPixelRatio.value = renderer.getPixelRatio();
    uniforms.uPointScale.value = portrait() ? 1.02 : 1.08;
    reflU.uPointScale.value = uniforms.uPointScale.value;
    compMat.uniforms.uBloom.value = portrait() ? 0.56 : 0.78;
    if (cenaAtual) {
      cameraDaCena((cenaAtual && cenaAtual.forma) || 'resumo');
      const formaAgora = cenaAtual.forma || 'resumo';
      if (formaAgora !== 'resumo' && formaAgora !== 'galaxia') montarGrafico(cenaAtual);
    }
  }
  tamanho();
  window.addEventListener('resize', tamanho);

  function pintar(i, x, y, z, col) {
    fChart[3 * i] = x; fChart[3 * i + 1] = y; fChart[3 * i + 2] = z;
    fChartCol[3 * i] = col[0]; fChartCol[3 * i + 1] = col[1]; fChartCol[3 * i + 2] = col[2];
  }

  function fundoCidade(i) {
    if (rng() < 0.72) {
      const ang = -Math.PI * 0.2 + rng() * Math.PI * 1.35;
      const rad = 5.6 + rng() * 5.4;
      const cx = Math.cos(ang) * rad;
      const cz = -Math.abs(Math.sin(ang) * rad) - 1.1;
      const h = 1.1 + rng() * 3.2;
      const w = 0.42 + rng() * 0.55;
      const [x, y, z] = sampleSkyscraper(cx, FLOOR_Y, h, cz, w, w, rng);
      pintar(i, x, y, z, [0.28, 0.40, 0.66]);
    } else {
      const ang = rng() * Math.PI * 2;
      const ringR = rng() < 0.5 ? 3.7 + (rng() - 0.5) * 0.16 : 5.3 + (rng() - 0.5) * 0.2;
      pintar(i, Math.cos(ang) * ringR, FLOOR_Y + 0.04, Math.sin(ang) * ringR, [0.46, 0.64, 0.94]);
    }
  }

  function montarTorres(itens, heroIdx) {
    const p = portrait();
    const n = itens.length;
    const max = Math.max.apply(null, itens.map((t) => Math.abs(Number(t.valor) || 0))) || 1;
    const maxH = p ? 3.05 : (n > 4 ? 3.85 : 4.85);
    const minH = p ? 1.62 : 1.78;
    const span = p ? (n > 4 ? 3.15 : n > 2 ? 2.85 : 2.15) : (n > 4 ? 6.55 : n > 2 ? 5.75 : 3.35);
    const gap = n === 1 ? 0 : span / (n - 1);
    const origin = p ? 0 : (n > 4 ? 2.55 : n > 2 ? 2.35 : 2.15);
    const w = p ? (n > 4 ? 0.44 : n > 2 ? 0.62 : 0.78) : (n > 4 ? 0.92 : n > 2 ? 1.22 : 1.48);
    const towers = itens.map((item, idx) => {
      const ratio = Math.abs(Number(item.valor) || 0) / max;
      return {
        item, idx,
        h: minH + (maxH - minH) * ratio,
        cx: origin + (idx - (n - 1) / 2) * (n === 1 ? 0 : gap),
        cz: (idx % 2 === 0 ? 0.16 : -0.14),
        w: idx === heroIdx ? w * 1.08 : w,
        hero: idx === heroIdx
      };
    });
    const heroShare = 0.90;
    for (let i = 0; i < N; i++) {
      const pShare = i / N;
      if (pShare < heroShare) {
        const tw = towers[i % n];
        const [x, y, z] = sampleSkyscraper(tw.cx, FLOOR_Y, tw.h, tw.cz, tw.w, tw.w, rng);
        const hNorm = clamp((y - FLOOR_Y) / tw.h, 0, 1);
        const boost = tw.hero ? (0.78 + 0.78 * Math.pow(hNorm, 1.1)) : (0.62 + 0.58 * Math.pow(hNorm, 1.2));
        const col = tw.hero ? [1.00, 0.22, 0.32] : [0.72, 0.84, 1.00];
        pintar(i, x, y, z, [col[0] * boost, col[1] * boost, col[2] * boost]);
      } else if (pShare < 0.945) {
        const tw = towers[heroIdx] || towers[0];
        const ang = rng() * Math.PI * 2;
        const rad = Math.pow(rng(), 0.7) * tw.w * 0.42;
        pintar(i, tw.cx + Math.cos(ang) * rad, FLOOR_Y + tw.h + rng() * (p ? 0.28 : 0.85), tw.cz + Math.sin(ang) * rad, [0.78, 0.86, 0.98]);
      } else {
        fundoCidade(i);
      }
    }
    labels = towers.map((tw) => ({
      pos: new THREE.Vector3(tw.cx, FLOOR_Y + tw.h + 0.28, tw.cz),
      tag: tw.item.nome,
      val: tw.item.texto || String(tw.item.valor),
      hero: tw.hero
    }));
  }

  function montarPonte(cena) {
    const p = portrait();
    const ponte = (cena.ponte && cena.ponte.length >= 4) ? cena.ponte : null;
    const torres = cena.torres || [];
    const ant = ponte ? Number(ponte[0].valor) : Number((torres[0] && torres[0].valor) || 0);
    const atual = ponte ? Number(ponte[ponte.length - 1].valor) : Number((torres[1] && torres[1].valor) || 0);
    const dRec = ponte ? Number(ponte[1].valor) : (atual - ant);
    const dSpf = ponte && ponte[2] ? Number(ponte[2].valor) : 0;
    const niveis = [ant, ant + dRec, ant + dRec + dSpf, atual];
    const teto = Math.max.apply(null, niveis.map((v) => Math.abs(v)).concat([1]));
    const alt = (v) => (p ? 0.72 : 0.85) + (p ? 3.15 : 3.85) * Math.max(0, v) / teto;
    const H = niveis.map(alt);
    const faixa = (a, b) => {
      const lo = Math.min(a, b), hi = Math.max(a, b);
      return { y0: FLOOR_Y + lo, y1: FLOOR_Y + Math.max(hi, lo + (p ? 0.42 : 0.52)) };
    };
    const xs = p ? [-1.42, -0.48, 0.48, 1.42] : [-2.55, -0.85, 0.85, 2.55];
    const origin = p ? 0 : 2.15;
    const cols = [
      { cx: origin + xs[0], y0: FLOOR_Y, y1: FLOOR_Y + H[0], w: p ? 0.62 : 1.28, col: [0.62, 0.74, 0.94], share: 0.27, role: 0 },
      { cx: origin + xs[1], y0: faixa(H[0], H[1]).y0, y1: faixa(H[0], H[1]).y1, w: p ? 0.52 : 1.02, col: dRec < 0 ? [1.00, 0.22, 0.32] : [0.74, 0.86, 1.00], share: 0.16, role: 1 },
      { cx: origin + xs[2], y0: faixa(H[1], H[2]).y0, y1: faixa(H[1], H[2]).y1, w: p ? 0.52 : 1.02, col: dSpf < 0 ? [1.00, 0.22, 0.32] : [0.86, 0.92, 1.00], share: 0.16, role: 1 },
      { cx: origin + xs[3], y0: FLOOR_Y, y1: FLOOR_Y + H[3], w: p ? 0.62 : 1.28, col: [0.82, 0.90, 1.00], share: 0.27, role: 0 }
    ];
    for (let i = 0; i < N; i++) {
      const u = i / N;
      let acc = 0, chosen = null;
      for (const c of cols) { acc += c.share; if (u < acc) { chosen = c; break; } }
      if (chosen) {
        const [x, y, z] = samplePrism(chosen.cx, chosen.y0, chosen.y1, 0, chosen.w, chosen.w * 0.92, rng);
        const hNorm = clamp((y - chosen.y0) / Math.max(0.2, chosen.y1 - chosen.y0), 0, 1);
        const boost = chosen.role ? (0.82 + 0.32 * hNorm) : (0.62 + 0.34 * hNorm);
        pintar(i, x, y, z, [chosen.col[0] * boost, chosen.col[1] * boost, chosen.col[2] * boost]);
      } else if (u < 0.94) {
        const stream = i % 3;
        const a = cols[stream], b = cols[stream + 1];
        const t = rng();
        const yLevel = Math.max(a.y1, b.y0);
        pintar(i, lerp(a.cx + a.w * 0.45, b.cx - b.w * 0.45, t), yLevel + Math.sin(t * Math.PI) * 0.14, (rng() - 0.5) * 0.35,
          stream === 1 ? [1.00, 0.28, 0.36] : [0.86, 0.93, 1.00]);
      } else {
        fundoCidade(i);
      }
    }
    const nomes = ponte
      ? [ponte[0].nome, ponte[1].nome, ponte[2].nome, ponte[3].nome]
      : ['Anterior', 'Receita', 'Seguro', 'Atual'];
    const textos = [
      (ponte && ponte[0].texto) || (torres[0] && torres[0].texto) || String(Math.round(ant)),
      (ponte && ponte[1].texto) || ((dRec >= 0 ? '+' : '−') + Math.abs(Math.round(dRec)).toLocaleString('pt-BR')),
      (ponte && ponte[2].texto) || ((dSpf >= 0 ? '+' : '−') + Math.abs(Math.round(dSpf)).toLocaleString('pt-BR')),
      (ponte && ponte[3].texto) || (torres[1] && torres[1].texto) || String(Math.round(atual))
    ];
    labels = cols.map((c, idx) => ({
      pos: new THREE.Vector3(c.cx, c.y1 + (c.role ? 0.42 : 0.38), 0),
      tag: nomes[idx],
      val: textos[idx],
      hero: idx === 3,
      ponte: true,
      degrau: c.role === 1
    }));
  }

  function montarGrafico(cena) {
    const forma = cena && cena.forma;
    labels = [];
    orbit.visible = forma === 'esferas';
    floor.material.uniforms.uCity.value = forma && forma !== 'resumo' ? 1 : 0;
    if (forma === 'esferas') {
      const de100 = (cena.esferas && cena.esferas.de100) || 0;
      for (let i = 0; i < 100; i++) {
        const a = (i / 100) * Math.PI * 2;
        const r = portrait() ? 1.85 : 2.25;
        spheres[i].position.set(Math.cos(a) * r, 1.2 + Math.sin(a) * r * 0.62, Math.sin(a) * 0.38);
        const red = i < de100;
        spheres[i].material.color.set(red ? 0xff2a40 : 0xd5e2f4);
        spheres[i].material.emissive.set(red ? 0xff1830 : 0x24344c);
        spheres[i].material.emissiveIntensity = red ? 1.7 : 0.38;
      }
      for (let i = 0; i < N; i++) {
        if (i < N * 0.62) {
          fChart[3 * i] = fCar[3 * i] * 0.7;
          fChart[3 * i + 1] = FLOOR_Y + (fCar[3 * i + 1] - FLOOR_Y) * 0.7 + 0.12;
          fChart[3 * i + 2] = fCar[3 * i + 2] * 0.7;
          fChartCol[3 * i] = 0.78; fChartCol[3 * i + 1] = 0.86; fChartCol[3 * i + 2] = 1;
        } else {
          const ang = rng() * Math.PI * 2;
          const rad = 2.5 + rng() * 1.8;
          fChart[3 * i] = Math.cos(ang) * rad;
          fChart[3 * i + 1] = 1.15 + (rng() - 0.5) * 0.4;
          fChart[3 * i + 2] = Math.sin(ang) * rad * 0.72;
          fChartCol[3 * i] = 0.7; fChartCol[3 * i + 1] = 0.82; fChartCol[3 * i + 2] = 1;
        }
      }
      geo.attributes.aChart.needsUpdate = true;
      geo.attributes.aChartCol.needsUpdate = true;
      return;
    }
    if (forma === 'ponte') {
      montarPonte(cena);
      geo.attributes.aChart.needsUpdate = true;
      geo.attributes.aChartCol.needsUpdate = true;
      return;
    }
    const limite = portrait() ? 6 : 6;
    const itens = itensDaCena(cena).slice(0, limite);
    if (!itens.length) {
      fChart.set(fCar);
      geo.attributes.aChart.needsUpdate = true;
      return;
    }
    let heroIdx = 0;
    itens.forEach((item, idx) => { if (Math.abs(Number(item.valor) || 0) > Math.abs(Number(itens[heroIdx].valor) || 0)) heroIdx = idx; });
    montarTorres(itens, heroIdx);
    geo.attributes.aChart.needsUpdate = true;
    geo.attributes.aChartCol.needsUpdate = true;
  }

  function irPara(stageTo) {
    from = to;
    to = stageTo;
    morph = 0;
    morphStart = performance.now();
    uniforms.uFrom.value = from;
    uniforms.uTo.value = to;
    reflU.uFrom.value = from;
    reflU.uTo.value = to;
  }

  function caixa(sel) {
    const el = document.querySelector(sel);
    return el ? el.getBoundingClientRect() : null;
  }

  function desenharLabels() {
    if (!labelsEl) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const show = to > 1.5 && morph > 0.78;
    labelsEl.innerHTML = '';
    if (!show) return;
    const p = portrait();
    const hud = caixa('.bcHud');
    const hero = caixa('.bcHero');
    const leg = caixa('.bcLegenda');
    const cenas = caixa('.bcCenas');
    const top = caixa('.bcTop');
    const canvasBox = canvas.getBoundingClientRect();
    const topSafe = p
      ? Math.max((hud ? hud.bottom - canvasBox.top : 0) + 12, (top ? top.bottom - canvasBox.top : 48) + 10)
      : Math.max((top ? top.bottom - canvasBox.top : 56) + 12, 72);
    const botSafe = Math.min(
      h - 12,
      (leg ? leg.top - canvasBox.top : h) - 12,
      (cenas ? cenas.top - canvasBox.top : h) - 10
    );
    const leftSafe = p ? 10 : Math.max(16, Math.max(hud ? hud.right : 0, hero ? hero.right : 0) - canvasBox.left + 18);
    const rightSafe = p ? w - 10 : w - 14;
    const heroBox = hero ? {
      left: hero.left - canvasBox.left,
      right: hero.right - canvasBox.left,
      top: hero.top - canvasBox.top,
      bottom: hero.bottom - canvasBox.top
    } : null;
    const nodes = [];
    labels.forEach((lb) => {
      const v = lb.pos.clone().project(camera);
      if (v.z > 1) return;
      const el = document.createElement('div');
      el.className = 'bcLabel' + (lb.hero ? ' is-hero' : '') + (lb.degrau ? ' is-step' : '');
      el.innerHTML = '<span>' + escHtml(lb.tag) + '</span><strong>' + escHtml(lb.val) + '</strong>';
      labelsEl.appendChild(el);
      nodes.push({
        el,
        sx: (v.x * 0.5 + 0.5) * w,
        sy: (-v.y * 0.5 + 0.5) * h,
        tx: (v.x * 0.5 + 0.5) * w,
        ty: (-v.y * 0.5 + 0.5) * h,
        hero: !!lb.hero,
        ponte: !!lb.ponte,
        degrau: !!lb.degrau
      });
    });
    const placed = nodes.map((n) => ({
      el: n.el,
      sx: n.sx,
      sy: n.sy,
      rw: n.el.offsetWidth || 84,
      rh: n.el.offsetHeight || 42,
      ponte: n.ponte,
      degrau: n.degrau,
      tx: n.tx,
      ty: n.ty,
      hero: n.hero
    }));
    placed.sort((a, b) => a.sx - b.sx);
    const minSy = (n) => topSafe + n.rh * 1.18;
    const maxSy = (n) => botSafe + n.rh * 0.18;
    const visual = (n) => ({
      left: n.sx - n.rw / 2,
      right: n.sx + n.rw / 2,
      top: n.sy - n.rh * 1.18,
      bottom: n.sy - n.rh * 0.18
    });
    const cabe = (n) => {
      n.sx = clamp(n.sx, leftSafe + n.rw / 2, rightSafe - n.rw / 2);
      n.sy = clamp(n.sy, minSy(n), maxSy(n));
      if (!p && heroBox) {
        const box = visual(n);
        if (box.left < heroBox.right + 12 && box.bottom > heroBox.top - 8 && box.top < heroBox.bottom + 8) {
          n.sx = heroBox.right + 12 + n.rw / 2;
          n.sx = clamp(n.sx, leftSafe + n.rw / 2, rightSafe - n.rw / 2);
        }
      }
    };
    placed.forEach((n) => {
      n.sy -= n.ponte ? (n.degrau ? (p ? 18 : 24) : 10) : (p ? 10 : 8);
      cabe(n);
    });
    placed.forEach((n) => { n.ax = n.sx; n.ay = n.sy; });
    if (placed.length >= 4) {
      const rowH = Math.max.apply(null, placed.map((n) => n.rh)) + 7;
      placed.forEach((n, i) => {
        n.sx = clamp(n.tx, leftSafe + n.rw / 2, rightSafe - n.rw / 2);
        n.sy = n.ty - 6 - (i % 2) * rowH;
        cabe(n);
      });
      for (let pass = 0; pass < 10; pass++) {
        let moved = false;
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const a = placed[i], b = placed[j];
            const gapX = (a.rw + b.rw) / 2 + 5 - Math.abs(b.sx - a.sx);
            const gapY = (a.rh + b.rh) / 2 + 5 - Math.abs(b.sy - a.sy);
            if (gapX <= 0 || gapY <= 0) continue;
            const upper = a.sy <= b.sy ? a : b;
            const floorSy = upper.ty - 6 - rowH * 2.05;
            const next = Math.max(upper.sy - (gapY + 2), floorSy);
            if (next < upper.sy - 0.4) { upper.sy = next; moved = true; }
            else if (gapX > 0) {
              const dir = a.tx <= b.tx ? -1 : 1;
              a.sx = clamp(a.sx + dir * gapX * 0.35, leftSafe + a.rw / 2, rightSafe - a.rw / 2);
              b.sx = clamp(b.sx - dir * gapX * 0.35, leftSafe + b.rw / 2, rightSafe - b.rw / 2);
              moved = true;
            }
          }
        }
        placed.forEach(cabe);
        if (!moved) break;
      }
      for (let pass = 0; pass < 8; pass++) {
        let hit = false;
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const a = placed[i], b = placed[j];
            const gapX = (a.rw + b.rw) / 2 + 8 - Math.abs(b.sx - a.sx);
            const gapY = (a.rh + b.rh) / 2 + 8 - Math.abs(b.sy - a.sy);
            if (gapX <= 0 || gapY <= 0) continue;
            hit = true;
            const dir = a.tx <= b.tx ? -1 : 1;
            a.sx = clamp(a.sx + dir * (gapX / 2 + 1), leftSafe + a.rw / 2, rightSafe - a.rw / 2);
            b.sx = clamp(b.sx - dir * (gapX / 2 + 1), leftSafe + b.rw / 2, rightSafe - b.rw / 2);
            if (Math.abs(b.sx - a.sx) < (a.rw + b.rw) / 2 + 6) {
              const upper = a.sy <= b.sy ? a : b;
              upper.sy -= gapY + 4;
            }
          }
        }
        placed.forEach(cabe);
        if (!hit) break;
      }
    } else {
      for (let pass = 0; pass < 22; pass++) {
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const a = placed[i], b = placed[j];
            const gapX = (a.rw + b.rw) / 2 + 8 - Math.abs(b.sx - a.sx);
            const gapY = (a.rh + b.rh) / 2 + 8 - Math.abs(b.sy - a.sy);
            if (gapX <= 0 || gapY <= 0) continue;
            const sobe = (a.rh + b.rh) / 2 + 10;
            if (a.sy <= b.sy) a.sy = b.sy - sobe;
            else b.sy = a.sy - sobe;
            if (Math.abs(b.sy - a.sy) < (a.rh + b.rh) / 2 + 8) {
              const push = gapX / 2 + 1;
              a.sx -= push;
              b.sx += push;
            }
          }
        }
        placed.forEach(cabe);
      }
    }
    if (placed.length >= 4) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'bcFios');
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      placed.forEach((n) => {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', n.sx.toFixed(1));
        line.setAttribute('y1', (n.sy - n.rh * 0.18).toFixed(1));
        line.setAttribute('x2', n.tx.toFixed(1));
        line.setAttribute('y2', n.ty.toFixed(1));
        if (n.hero) line.setAttribute('class', 'is-hero');
        svg.appendChild(line);
      });
      labelsEl.insertBefore(svg, labelsEl.firstChild);
    }
    placed.forEach((n) => {
      n.el.style.left = n.sx.toFixed(1) + 'px';
      n.el.style.top = n.sy.toFixed(1) + 'px';
    });
  }

  function quadro(now) {
    if (!vivo) return;
    requestAnimationFrame(quadro);
    const t = now / 1000;
    if (morphHold != null) morph = morphHold;
    else if (morph < 1) morph = clamp((now - morphStart) / 1700, 0, 1);
    uniforms.uTime.value = t;
    uniforms.uMorph.value = morph;
    reflU.uTime.value = t;
    reflU.uMorph.value = morph;
    floor.material.uniforms.uTime.value = t;
    camPos.lerp(wantPos, 0.08);
    camTgt.lerp(wantTgt, 0.08);
    camera.position.copy(camPos);
    camera.lookAt(camTgt);
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      camera.fov = lerp(camera.fov, wantFov, 0.06);
      camera.updateProjectionMatrix();
    }
    if (orbit.visible) orbit.rotation.y = t * 0.18;

    renderer.setRenderTarget(rtScene);
    renderer.render(scene, camera);
    quad.material = brightMat;
    brightMat.uniforms.tDiffuse.value = rtScene.texture;
    renderer.setRenderTarget(rtBright);
    renderer.render(postScene, postCam);
    quad.material = blurMat;
    blurMat.uniforms.tDiffuse.value = rtBright.texture;
    blurMat.uniforms.uDir.value.set(1 / Math.max(1, rtBlurH.width), 0);
    renderer.setRenderTarget(rtBlurH);
    renderer.render(postScene, postCam);
    blurMat.uniforms.tDiffuse.value = rtBlurH.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / Math.max(1, rtBlurV.height));
    renderer.setRenderTarget(rtBlurV);
    renderer.render(postScene, postCam);
    const bloomBase = portrait() ? 0.54 : 0.72;
    const loading = to < 0.5 && from < 0.5;
    compMat.uniforms.uBloom.value = loading ? bloomBase * 1.28 : bloomBase * (morph < 0.98 && to !== from ? 0.78 : 1);
    quad.material = compMat;
    compMat.uniforms.tScene.value = rtScene.texture;
    compMat.uniforms.tBloom.value = rtBlurV.texture;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
    desenharLabels();
  }
  requestAnimationFrame(quadro);

  function cameraDaCena(forma) {
    const p = portrait();
    wantFov = p ? 48 : 40;
    if (forma === 'torres' || forma === 'composicao') {
      wantFov = p ? 40 : 38;
      wantPos.set(p ? 0 : 0.55, p ? 2.35 : 2.35, p ? 16.4 : 11.2);
      wantTgt.set(p ? 0 : 2.28, p ? 0.72 : 1.42, 0);
    } else if (forma === 'ponte') {
      wantFov = p ? 40 : 38;
      wantPos.set(p ? 0 : 0.45, p ? 2.35 : 2.65, p ? 16.8 : 11.4);
      wantTgt.set(p ? 0 : 2.05, p ? 0.78 : 1.72, 0);
    } else if (forma === 'esferas') {
      wantPos.set(0.15, p ? 1.7 : 1.95, p ? 13.8 : 8.4);
      wantTgt.set(0, p ? 0.85 : 1.15, 0);
    } else if (forma === 'galaxia') {
      wantFov = p ? 46 : 44;
      wantPos.set(0.08, p ? 2.55 : 2.85, p ? 10.6 : 8.2);
      wantTgt.set(0, 1.18, 0);
    } else {
      wantFov = p ? 40 : 40;
      wantPos.set(p ? 0.02 : -0.55, p ? 1.72 : 1.58, p ? 17.6 : 8.2);
      wantTgt.set(p ? 0 : -0.35, p ? 0.28 : 0.32, 0);
    }
  }

  return {
    carregando() {
      cenaAtual = { forma: 'galaxia' };
      labels = [];
      orbit.visible = false;
      floor.material.uniforms.uCity.value = 0;
      cameraDaCena('galaxia');
      irPara(0);
    },
    carro() {
      cenaAtual = { forma: 'resumo' };
      orbit.visible = false;
      labels = [];
      floor.material.uniforms.uCity.value = 0;
      cameraDaCena('resumo');
      irPara(1);
    },
    cena(cena) {
      cenaAtual = cena || { forma: 'resumo' };
      const forma = (cena && cena.forma) || 'resumo';
      cameraDaCena(forma);
      clearTimeout(morphTimer);
      if (forma === 'resumo') {
        orbit.visible = false;
        labels = [];
        floor.material.uniforms.uCity.value = 0;
        irPara(1);
        return;
      }
      montarGrafico(cena);
      irPara(1);
      morphTimer = setTimeout(() => { if (vivo) irPara(2); }, 520);
    },
    progresso() {
      return { morph, from, to, labels: labels.length };
    },
    segurarMorph(v) {
      morphHold = v == null ? null : clamp(Number(v) || 0, 0, 1);
    },
    destruir() {
      vivo = false;
      clearTimeout(morphTimer);
      window.removeEventListener('resize', tamanho);
      renderer.dispose();
    }
  };
}
