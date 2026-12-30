/* Palco 3D do Brabus Resultados: o carro de pontos vira o gráfico da resposta e volta. */
import * as THREE from '../vendor/three-0.160.0/three.module.min.js';

const CAR_BOX = [-3, 3, -0.92, 1.12, -1.15, 1.15];

function decode(buf, pos, offset, limit) {
  const m = buf.byteLength / 8;
  const n = Math.min(m, limit - offset);
  const u = new Uint16Array(buf, 0, 3 * m);
  const [X0, X1, Y0, Y1, Z0, Z1] = CAR_BOX;
  for (let i = 0; i < n; i++) {
    const o = offset + i;
    pos[3 * o] = X0 + (u[3 * i] >> 4) * ((X1 - X0) / 4095);
    pos[3 * o + 1] = Y0 + (u[3 * i + 1] >> 4) * ((Y1 - Y0) / 4095);
    pos[3 * o + 2] = Z0 + (u[3 * i + 2] >> 4) * ((Z1 - Z0) / 4095);
  }
  return offset + n;
}

async function loadCar(count) {
  const parts = count > 16000 ? [1, 2] : [1];
  const bufs = await Promise.all(parts.map(async (k) => {
    const res = await fetch(new URL('../br-pontos/carros/picape-' + k + '.bin', import.meta.url));
    if (!res.ok) throw new Error('Não carregou o carro.');
    return res.arrayBuffer();
  }));
  const pos = new Float32Array(count * 3);
  let off = 0;
  for (const buf of bufs) {
    off = decode(buf, pos, off, count);
    if (off >= count) break;
  }
  return { count: off, pos };
}

function alvoTorres(N, torres) {
  const pos = new Float32Array(N * 3);
  const lista = (torres && torres.length) ? torres : [{ valor: 1 }];
  const max = Math.max.apply(null, lista.map((t) => Math.abs(t.valor) || 0)) || 1;
  for (let i = 0; i < N; i++) {
    const t = lista[i % lista.length];
    const h = 0.4 + 2.6 * (Math.abs(t.valor) / max);
    const col = i % lista.length;
    const x = (col - (lista.length - 1) / 2) * 1.15;
    const jx = ((i * 17) % 10) / 28 - 0.16;
    const jz = ((i * 7) % 10) / 28 - 0.16;
    pos[3 * i] = x + jx;
    pos[3 * i + 1] = -0.85 + ((i * 13) % 100) / 100 * h;
    pos[3 * i + 2] = jz;
  }
  return pos;
}

function alvoEsferas(N, de100) {
  const pos = new Float32Array(N * 3);
  const n = Math.max(1, Math.min(100, de100 || 1));
  for (let i = 0; i < N; i++) {
    const k = i % 100;
    const a = (k / 100) * Math.PI * 2;
    const r = k < n ? 1.7 : 2.35;
    pos[3 * i] = Math.cos(a) * r;
    pos[3 * i + 1] = Math.sin(a) * r * 0.72;
    pos[3 * i + 2] = ((i % 7) - 3) * 0.04;
  }
  return pos;
}

function alvoPonte(N, ponte) {
  const pos = new Float32Array(N * 3);
  const vals = (ponte && ponte.length) ? ponte.map((p) => Math.abs(p.valor) || 0.2) : [1, 1, 1, 1];
  const max = Math.max.apply(null, vals) || 1;
  for (let i = 0; i < N; i++) {
    const col = i % vals.length;
    const h = 0.5 + 2.4 * (vals[col] / max);
    pos[3 * i] = (col - (vals.length - 1) / 2) * 1.3;
    pos[3 * i + 1] = -0.9 + ((i * 11) % 100) / 100 * h;
    pos[3 * i + 2] = ((i % 5) - 2) * 0.05;
  }
  return pos;
}

export async function iniciar(canvas) {
  const mobile = Math.min(window.innerWidth, window.innerHeight) < 700;
  const car = await loadCar(mobile ? 9000 : 18000);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070d);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
  camera.position.set(0, 0.4, 7.2);

  const geo = new THREE.BufferGeometry();
  const atual = new Float32Array(car.pos);
  geo.setAttribute('position', new THREE.BufferAttribute(atual, 3));
  const mat = new THREE.PointsMaterial({ color: 0xe0182d, size: mobile ? 0.035 : 0.028, transparent: true, opacity: 0.92 });
  scene.add(new THREE.Points(geo, mat));

  let destino = car.pos;
  let vivo = true;
  function tamanho() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  tamanho();
  window.addEventListener('resize', tamanho);

  function quadro() {
    if (!vivo) return;
    for (let i = 0; i < atual.length; i++) atual[i] += (destino[i] - atual[i]) * 0.16;
    geo.attributes.position.needsUpdate = true;
    scene.rotation.y = Math.sin(performance.now() / 4000) * 0.18;
    renderer.render(scene, camera);
    requestAnimationFrame(quadro);
  }
  quadro();

  return {
    carro: function () { destino = car.pos; },
    cena: function (cena) {
      if (!cena || cena.forma === 'resumo') destino = car.pos;
      else if (cena.forma === 'torres' || cena.forma === 'composicao') destino = alvoTorres(car.count, cena.torres || (cena.fatias || []).map((f) => ({ valor: f.valor })));
      else if (cena.forma === 'esferas') destino = alvoEsferas(car.count, cena.esferas && cena.esferas.de100);
      else if (cena.forma === 'ponte') destino = alvoPonte(car.count, cena.ponte);
      else destino = car.pos;
    },
    destruir: function () {
      vivo = false;
      window.removeEventListener('resize', tamanho);
      renderer.dispose();
    }
  };
}
