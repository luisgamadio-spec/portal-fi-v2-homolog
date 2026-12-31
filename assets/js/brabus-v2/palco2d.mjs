/* Brabus Resultados v2 — palco leve em Canvas 2D (sem three.js).
   Os mesmos pontos são a forma da abertura, o carro e o gráfico: eles viajam, nunca somem.
   Vermelho Brabus só no carro e numa minoria dos pontos da forma. No gráfico, o herói é prata claro e o resto é cinza neutro, como no portal.
   Toda resposta se anima, mesmo a que termina na mesma cena, e enquanto a voz fala a cena continua viva.
   Na abertura a forma respira e gira devagar. No gráfico em repouso e em silêncio o palco não desenha. */
export const TOTAL_PONTOS = 3200;
export const PONTOS_CELULAR = 1600;
export const TEMPO = Object.freeze({ VOLTAR: 600, GRAFICO: 900 });
export const TEXTO_ABERTURA = 'Faça sua pergunta ou peça um relatório';

// Cores em [r, g, b, a]. As do carro vão da sombra à luz.
export const VERMELHO = [255, 37, 58, 1]; // #ff253a
export const CARRO =[[92, 12, 26, 0.85], [150, 20, 38, 0.92], [205, 28, 48, 0.96], VERMELHO];
const TONS = [[240, 241, 242, 0.96], [171, 173, 177, 0.9], [128, 130, 134, 0.88], [98, 100, 104, 0.88], [72, 74, 78, 0.9]];
const BASE = [104, 106, 110, 0.7];
export const TONS_CSS = TONS.map((c) => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')');
export const FRACAO_VERMELHO_FORMA = 0.15; // minoria dos pontos da abertura; o resto fica no cinza do portal

/* Código 0–3: cinza do portal, do mais claro ao mais escuro. 4–7: o mesmo degrau em vermelho Brabus. */
export function corDaForma(codigo) {
  const tom = codigo & 3;
  return codigo >= 4 ? CARRO[3 - tom] : TONS[tom];
}

export function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
export const suave =(t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ------------------------------------------------------------------ vida durante a fala

const RAMPA_S = 0.35;          // entra e sai do movimento sem tranco
const ORBITA = 0.16;           // radianos: o carro balança de leve em torno do próprio eixo
const ONDA_GRAFICO = 1.8, ONDA_CARRO = 0.5; // px que cada ponto oscila
const aproximar = (v, alvo, passo) => (v < alvo ? Math.min(alvo, v + passo) : Math.max(alvo, v - passo));

/* Movimento contínuo e sutil por cima da cena, para os dois palcos. São só três números por quadro: nada de geometria
   nem de DOM. Não depende da transição, então entra e sai no meio dela sem salto. */
export function criarVida() {
  let tempo = 0, forca = 0, carro = 1, ultimo = 0;
  return {
    /* Devolve true enquanto ainda há o que mover. */
    avancar(agora, ligada, noCarro) {
      const passo = ultimo ? Math.min(Math.max(agora - ultimo, 0), 64) / 1000 : 0;
      ultimo = agora;
      const alvo = noCarro ? 1 : 0;
      carro = forca > 0 ? aproximar(carro, alvo, passo / RAMPA_S) : alvo;
      forca = aproximar(forca, ligada ? 1 : 0, passo / RAMPA_S);
      tempo += passo;
      return ligada || forca > 0;
    },
    repousar() { ultimo = 0; },
    ativa: () => forca > 0,
    tempo: () => tempo,
    orbita: () => ORBITA * Math.sin(tempo * 0.8) * forca * carro,
    onda: () => forca * (ONDA_GRAFICO + (ONDA_CARRO - ONDA_GRAFICO) * carro)
  };
}

// ------------------------------------------------------------------ geometria (pura)

/* Onde cada item do gráfico fica, em px do palco. O controlador usa as âncoras para os rótulos. */
export function medirGrafico(forma, itens, w, h) {
  const n = itens.length;
  const margem = limitar(w * 0.06, 14, 90);
  const util = w - margem * 2;
  if (forma === 'proporcao') {
    const total = itens.reduce((s, i) => s + Math.max(0, i.valor), 0) || 1;
    const vao = 6, alt = limitar(h * 0.26, 56, 190), y = h * 0.4 - alt / 2;
    const livre = util - vao * (n - 1);
    let x = margem;
    const slot = util / n;
    return {
      forma, base: null, barras: itens.map((item, i) => {
        const larg = livre * Math.max(0, item.valor) / total;
        const b = { x, y, w: larg, h: alt, tom: Math.min(i, TONS.length - 1), heroi: !!item.heroi };
        x += larg + vao;
        // legenda em colunas iguais: fatia estreita nunca empilha rótulo
        return Object.assign(b, { rotuloX: margem + slot * (i + 0.5), rotuloY: y + alt + 22, rotuloW: slot - 10, nomeY: null });
      })
    };
  }
  const topo = limitar(h * 0.14, 46, 110), pe = limitar(h * 0.14, 48, 96);
  const chao = h - pe, alturaMax = Math.max(20, chao - topo);
  const maior = Math.max.apply(null, itens.map((i) => i.valor).concat(0)) || 1;
  const slot = util / n, larg = limitar(slot * 0.46, 22, 150);
  return {
    forma, base: { x: margem, y: chao, w: util }, barras: itens.map((item, i) => {
      const alt = alturaMax * Math.max(0, item.valor) / maior;
      const cx = margem + slot * (i + 0.5);
      return {
        x: cx - larg / 2, y: chao - alt, w: larg, h: alt, tom: item.heroi ? 0 : 2, heroi: !!item.heroi,
        rotuloX: cx, rotuloY: chao - alt - 12, rotuloW: slot - 8, nomeY: chao + 14
      };
    })
  };
}

const novaNuvem = (n = TOTAL_PONTOS) => ({ x: new Float32Array(n), y: new Float32Array(n), s: new Float32Array(n), c: new Float32Array(n * 4) });

function por(nuvem, i, x, y, s, cor) {
  nuvem.x[i] = x; nuvem.y[i] = y; nuvem.s[i] = s;
  nuvem.c.set(cor, i * 4);
}

/* Espalha n pontos num retângulo em grade levemente irregular: preenche por igual sem parecer malha. */
function preencher(nuvem, i0, n, b, cor, r) {
  if (n <= 0) return;
  const w = Math.max(b.w, 1), h = Math.max(b.h, 1);
  const colunas = Math.max(1, Math.round(Math.sqrt(n * w / h)));
  const linhas = Math.ceil(n / colunas);
  const px = w / colunas, py = h / linhas;
  const s = limitar(Math.min(px, py) * 0.62, 1.3, 4.6);
  for (let k = 0; k < n; k++) {
    const lin = Math.floor(k / colunas), col = k % colunas;
    const naLinha = lin === linhas - 1 ? n - colunas * (linhas - 1) : colunas; // última linha também ocupa a largura toda
    por(nuvem, i0 + k,
      b.x + (col + 0.5 + (r() - 0.5) * 0.35) * (w / naLinha),
      b.y + h - (lin + 0.5 + (r() - 0.5) * 0.35) * py, s, cor);
  }
}

/* total: quantos pontos o palco tem. O palco 3D usa esta mesma geometria com mais pontos. */
export function nuvemDoGrafico(medidas, total = TOTAL_PONTOS) {
  const nuvem = novaNuvem(total), r = sorteio(77);
  const densidade = Math.min(5, total / TOTAL_PONTOS);
  const barras = medidas.barras;
  const area = barras.reduce((s, b) => s + b.w * b.h, 0);
  const naBase = medidas.base ? Math.round(260 * densidade) : 0;
  const livres = total - naBase;
  let i = 0;
  if (medidas.base) {
    const n = area ? naBase : total;
    for (let k = 0; k < n; k++, i++) por(nuvem, i, medidas.base.x + medidas.base.w * (k + 0.5) / n, medidas.base.y + 3 + r() * 1.5, 1.5, BASE);
    if (!area) return nuvem;
  }
  const ultima = barras.reduce((u, b, k) => (b.w * b.h > 0 ? k : u), 0);
  let restante = livres;
  barras.forEach((b, k) => {
    const n = k === ultima ? restante : Math.min(restante, Math.round(livres * (b.w * b.h) / area));
    preencher(nuvem, i, n, b, TONS[b.tom], r);
    i += n; restante -= n;
  });
  return nuvem;
}

// Picape de perfil (x: traseira → frente, y: chão → teto), só para o primeiro instante ou se o arquivo não carregar.
const CONTORNO = [[-3, -0.35], [-3, 0.25], [-1.35, 0.3], [-1.1, 0.95], [0.35, 1.02], [1.15, 0.36], [2.55, 0.2], [2.95, 0], [3, -0.4]];
function carroDesenhado() {
  const r = sorteio(11), pts = [];
  const topoEm = (x) => {
    for (let k = 1; k < CONTORNO.length; k++) {
      const [x0, y0] = CONTORNO[k - 1], [x1, y1] = CONTORNO[k];
      if (x >= x0 && x <= x1 && x1 > x0) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return -0.35;
  };
  const rodas = [[1.65, -0.45], [-1.5, -0.45]];
  while (pts.length < TOTAL_PONTOS) {
    const sorte = r();
    if (sorte < 0.2) {
      const roda = rodas[sorte < 0.1 ? 0 : 1], a = r() * Math.PI * 2, raio = 0.32 + r() * 0.14;
      pts.push([roda[0] + Math.cos(a) * raio, roda[1] + Math.sin(a) * raio, r() < 0.3 ? 1 : 0]);
      continue;
    }
    const x = -3 + r() * 6, topo = topoEm(x);
    const y = sorte < 0.5 ? topo - r() * 0.05 : -0.42 + r() * (topo + 0.42);
    if (rodas.some((c) => Math.hypot(x - c[0], y - c[1]) < 0.56)) continue;
    if (y > 0.4 && y < topo - 0.1 && x > -1 && x < 0.95 && r() < 0.8) continue; // vidros
    pts.push([x, y, sorte < 0.5 ? 3 : y > 0 ? 2 : 1]);
  }
  return pts;
}

/* Amostra do mesmo carro de pontos do portal (picape-1.bin: 8 bytes por ponto,
   posição em 12 bits por eixo + normal octaédrica), já projetada em 3/4. */
export function amostrarCarro(buffer) {
  const m = Math.floor(buffer.byteLength / 8);
  const u = new Uint16Array(buffer, 0, 3 * m), s = new Int8Array(buffer, 6 * m, 2 * m);
  const giro = -0.5, alt = 0.17;
  const cg = Math.cos(giro), sg = Math.sin(giro), ca = Math.cos(alt), sa = Math.sin(alt);
  const visiveis = [];
  for (let i = 0; i < m; i++) {
    const x = -3 + (u[3 * i] >> 4) * 6 / 4095, y = -0.92 + (u[3 * i + 1] >> 4) * 2.04 / 4095, z = -1.15 + (u[3 * i + 2] >> 4) * 2.3 / 4095;
    let nx = s[2 * i] / 127, ny = s[2 * i + 1] / 127;
    const nz = 1 - Math.abs(nx) - Math.abs(ny);
    if (nz < 0) { const q = (1 - Math.abs(ny)) * (nx < 0 ? -1 : 1); ny = (1 - Math.abs(nx)) * (ny < 0 ? -1 : 1); nx = q; }
    const len = Math.hypot(nx, ny, nz) || 1;
    const vx = x * cg + z * sg, prof = -x * sg + z * cg;
    const nProf = (-nx * sg + nz * cg) / len;
    if (nProf * ca + (ny / len) * sa < -0.05) continue; // lado de trás
    const luz = 0.25 + 0.75 * Math.max(0, (nx * cg + nz * sg) / len * 0.35 + (ny / len) * 0.75 + nProf * 0.4);
    visiveis.push([vx, y * ca - prof * sa, luz > 0.78 ? 3 : luz > 0.56 ? 2 : luz > 0.36 ? 1 : 0]);
  }
  if (visiveis.length < 200) return null;
  const r = sorteio(5), pts = [];
  for (let k = 0; k < TOTAL_PONTOS; k++) pts.push(visiveis[Math.min(visiveis.length - 1, Math.floor((k + r()) * visiveis.length / TOTAL_PONTOS))]);
  return pts;
}

function nuvemDoCarro(pts, w, h, total = TOTAL_PONTOS) {
  const nuvem = novaNuvem(total);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  pts.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
  const escala = Math.min(w * 0.86 / (x1 - x0), h * 0.74 / (y1 - y0));
  const cx = w / 2 - (x0 + x1) / 2 * escala, cy = h * 0.52 + (y0 + y1) / 2 * escala;
  const s = limitar(escala * 0.017, 1.3, 6);
  for (let i = 0; i < total; i++) {
    const p = pts[i % pts.length];
    por(nuvem, i, cx + p[0] * escala, cy - p[1] * escala, s, CARRO[p[2]]);
  }
  return nuvem;
}

/* Nuvem abstrata da abertura: um toro irregular, quase todo cinza, com vermelho só numa minoria dos pontos. */
export function pontosDaForma(total = TOTAL_PONTOS) {
  const r = sorteio(19), acento = sorteio(23), pts = [];
  const anel = 1.52, tubo = 0.5;
  for (let i = 0; i < total; i++) {
    const u = (i + r()) * Math.PI * 2 * 11 / total;
    const v = r() * Math.PI * 2;
    const casca = 0.92 + r() * 0.16;
    const raio = anel + tubo * Math.cos(v) * casca;
    const x = raio * Math.cos(u), y = tubo * Math.sin(v) * casca * 0.82, z = raio * Math.sin(u);
    const luz = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(v + u * 0.15));
    const degrau = luz > 0.78 ? 0 : luz > 0.56 ? 1 : luz > 0.36 ? 2 : 3;
    pts.push([x, y, z, acento() < FRACAO_VERMELHO_FORMA ? degrau + 4 : degrau]);
  }
  return pts;
}

export const GIRO_FORMA = 0.28;     // rad/s: giro lento
export const RESPIRO_FORMA = 0.07;  // amplitude da respiração
export const RITMO_FORMA = 1.05;    // rad/s da respiração
export const POSE_FORMA = 0.42;     // pose parada, com movimento reduzido

export function poseDaForma(tempo, parado) {
  if (parado) return { giro: POSE_FORMA, respiro: 1 };
  return { giro: POSE_FORMA + tempo * GIRO_FORMA, respiro: 1 + RESPIRO_FORMA * Math.sin(tempo * RITMO_FORMA) };
}

/* Projeta a forma no palco. giro e respiro vêm de poseDaForma. */
export function nuvemDaForma(pts, w, h, giro, respiro, total = pts.length) {
  const nuvem = novaNuvem(total);
  const tilt = 0.38, cg = Math.cos(giro), sg = Math.sin(giro), ct = Math.cos(tilt), st = Math.sin(tilt);
  const projetar = (p) => {
    const x = p[0] * cg + p[2] * sg, z = -p[0] * sg + p[2] * cg;
    return [x, p[1] * ct - z * st, p[1] * st + z * ct, p[3]];
  };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const q = projetar(pts[i]);
    if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
  }
  const escala = Math.min(w * 0.62 / Math.max(x1 - x0, 0.01), h * 0.58 / Math.max(y1 - y0, 0.01)) * respiro;
  const cx = w / 2, cy = h * 0.5;
  const s = limitar(escala * 0.018, 1.3, 5.2);
  for (let i = 0; i < total; i++) {
    const q = projetar(pts[i % pts.length]);
    por(nuvem, i, cx + q[0] * escala, cy - q[1] * escala, s, corDaForma(q[3]));
  }
  return nuvem;
}

export const pontosDoPalco = (g) => (g && g.matchMedia && g.matchMedia('(pointer: coarse)').matches ? PONTOS_CELULAR : TOTAL_PONTOS);

// ------------------------------------------------------------------ palco

/* opcoes: { aoMedir(medidas | null), urlCarro, reduzido, cena, falando }
   cena e falando: na troca de modo, o palco novo já nasce no que estava na tela. */
export function criarPalco(canvas, opcoes) {
  const op = opcoes || {};
  const g = globalThis;
  const ctx = canvas.getContext('2d');
  const midia = g.matchMedia ? g.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const semMovimento = () => (op.reduzido != null ? op.reduzido : !!(midia && midia.matches));
  const cancelar = typeof AbortController === 'function' ? new AbortController() : null;
  const N = op.total || pontosDoPalco(g);
  const tetoDpr = (g.matchMedia && g.matchMedia('(pointer: coarse)').matches) ? 1.5 : 2;
  const atraso = new Float32Array(N);
  const r = sorteio(3);
  for (let i = 0; i < N; i++) atraso[i] = r() * 0.22;

  let pts = carroDesenhado();
  const formaPts = pontosDaForma(N);
  let w = 0, h = 0, dpr = 1, raf = 0, morto = false;
  let cena = op.cena || { tipo: 'carro' };
  let de = null, para = null, atual = novaNuvem(N);
  let inicio = 0, duracao = 0, progresso = 1, rajada = 0;
  let falando = !!op.falando, transicoes = 0;
  let tempoForma = 0, ultimoForma = 0;
  const vida = criarVida();
  const viva = () => falando && !semMovimento();
  const oculta = () => !!(g.document && g.document.hidden);
  const formaViva = () => cena.tipo === 'forma' && progresso >= 1 && !semMovimento() && !oculta();

  function tamanho() {
    const caixa = canvas.getBoundingClientRect();
    w = Math.max(1, Math.round(caixa.width)); h = Math.max(1, Math.round(caixa.height));
    dpr = limitar(g.devicePixelRatio || 1, 1, tetoDpr);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }

  function nuvemDaCena() {
    if (cena.tipo === 'forma') {
      const pose = poseDaForma(tempoForma, semMovimento() || progresso < 1);
      return nuvemDaForma(formaPts, w, h, pose.giro, pose.respiro, N);
    }
    if (cena.tipo === 'carro') return nuvemDoCarro(pts, w, h, N);
    return null;
  }

  function alvo() {
    if (cena.tipo === 'grafico') {
      const medidas = medirGrafico(cena.forma, cena.itens, w, h);
      return { nuvem: nuvemDoGrafico(medidas, N), medidas };
    }
    return { nuvem: nuvemDaCena(), medidas: null };
  }

  function visual() {
    if (cena.tipo === 'forma' && progresso >= 1) return nuvemDaCena();
    return atual;
  }

  function desenhar() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let ultima = -1;
    const nuvem = visual();
    const c = nuvem.c;
    // em movimento, cor em degraus de 8 (menos trocas de fillStyle); parado, a cor exata
    const mascara = progresso < 1 || formaViva() ? 248 : 255;
    // a oscilação da fala entra só na hora de desenhar; as posições da cena ficam intactas
    const onda = vida.onda(), tempo = vida.tempo(), balanco = vida.orbita() * 60;
    for (let i = 0; i < N; i++) {
      const k = i * 4;
      const cr = c[k] & mascara, cg = c[k + 1] & mascara, cb = c[k + 2] & mascara, ca = Math.round(c[k + 3] * 100);
      const chave = ((cr * 256 + cg) * 256 + cb) * 128 + ca;
      if (chave !== ultima) { ctx.fillStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',' + ca / 100 + ')'; ultima = chave; }
      const s = nuvem.s[i];
      let x = nuvem.x[i] - s / 2, y = nuvem.y[i] - s / 2;
      if (onda > 0) { const fase = atraso[i] * 285; x += balanco + onda * Math.sin(tempo * 1.9 + fase); y += onda * Math.cos(tempo * 1.5 + fase * 1.3); }
      ctx.fillRect(x, y, s, s);
    }
  }

  function misturar(p) {
    for (let i = 0; i < N; i++) {
      const t = suave(limitar((p - atraso[i]) / 0.78, 0, 1));
      // todo ponto faz um arco: quando a origem e o destino são iguais, a nuvem se abre e volta
      const abre = rajada * Math.sin(Math.PI * t) * (0.4 + 2.7 * atraso[i]), angulo = atraso[i] * 285;
      atual.x[i] = de.x[i] + (para.x[i] - de.x[i]) * t + abre * Math.cos(angulo);
      atual.y[i] = de.y[i] + (para.y[i] - de.y[i]) * t + abre * Math.sin(angulo);
      atual.s[i] = de.s[i] + (para.s[i] - de.s[i]) * t;
      for (let k = i * 4; k < i * 4 + 4; k++) atual.c[k] = de.c[k] + (para.c[k] - de.c[k]) * t;
    }
  }

  function avancarForma(agora) {
    if (!formaViva()) { ultimoForma = 0; return; }
    const passo = ultimoForma ? Math.min(Math.max(agora - ultimoForma, 0), 64) / 1000 : 0;
    ultimoForma = agora;
    tempoForma += passo;
  }

  function quadro(agora) {
    raf = 0;
    if (morto) return;
    if (oculta()) { vida.repousar(); ultimoForma = 0; return; }
    if (progresso < 1) {
      if (!inicio) inicio = agora;
      progresso = limitar((agora - inicio) / duracao, 0, 1);
      misturar(progresso);
    }
    avancarForma(agora);
    vida.avancar(agora, viva(), cena.tipo === 'carro' || cena.tipo === 'forma');
    desenhar();
    seguir();
  }

  /* Pede quadro na transição, na fala, no desfazer da fala ou enquanto a forma da abertura está viva. */
  function seguir() {
    if (morto || raf) return;
    if (oculta()) { vida.repousar(); ultimoForma = 0; return; }
    if (progresso < 1 || viva() || vida.ativa() || formaViva()) raf = g.requestAnimationFrame(quadro);
    else vida.repousar();
  }

  const parar = () => { if (raf) g.cancelAnimationFrame(raf); raf = 0; };
  const copiar = (n) => ({ x: n.x.slice(), y: n.y.slice(), s: n.s.slice(), c: n.c.slice() });

  /* O arco vale para toda transição, sem perguntar se a cena se repete: com a resposta em cache, carro() e grafico()
     chegam antes de qualquer quadro, e os pontos ainda estão exatamente no destino. */
  function irPara(ms, partida) {
    if (morto) return;
    parar();
    // no celular o texto da resposta muda a altura do palco: mede antes de calcular
    if (mudouTamanho()) { tamanho(); desenhar(); }
    const deOnde = partida || (progresso >= 1 ? visual() : atual);
    const a = alvo();
    if (op.aoMedir) op.aoMedir(a.medidas);
    if (!ms || semMovimento()) { atual = a.nuvem; progresso = 1; desenhar(); seguir(); return; }
    // parte de onde os pontos estão agora, mesmo no meio de outro movimento
    de = copiar(deOnde); para = a.nuvem; duracao = ms; inicio = 0; progresso = 0;
    rajada = Math.min(w, h) * 0.12;
    transicoes += 1;
    seguir();
  }

  function mudouTamanho() {
    const caixa = canvas.getBoundingClientRect();
    return Math.max(1, Math.round(caixa.width)) !== w || Math.max(1, Math.round(caixa.height)) !== h || limitar(g.devicePixelRatio || 1, 1, tetoDpr) !== dpr;
  }

  function aoRedimensionar() {
    if (!morto && mudouTamanho()) irPara(0);
  }

  function aoVisibilidade() {
    if (morto) return;
    if (oculta()) { parar(); vida.repousar(); ultimoForma = 0; }
    else seguir();
  }

  irPara(0);
  if (g.addEventListener) g.addEventListener('resize', aoRedimensionar);
  if (g.document && g.document.addEventListener) g.document.addEventListener('visibilitychange', aoVisibilidade);
  const observador = typeof g.ResizeObserver === 'function' ? new g.ResizeObserver(aoRedimensionar) : null;
  if (observador) observador.observe(canvas);

  if (g.fetch && op.urlCarro !== null) {
    const url = op.urlCarro || new URL('../br-pontos/carros/picape-1.bin', import.meta.url).href;
    g.fetch(url, cancelar ? { signal: cancelar.signal } : undefined)
      .then((resp) => (resp.ok ? resp.arrayBuffer() : null))
      .then((buf) => {
        const amostra = buf && !morto ? amostrarCarro(buf) : null;
        if (!amostra) return;
        pts = amostra;
        if (cena.tipo === 'carro') irPara(TEMPO.VOLTAR);
      })
      .catch(() => {}); // fica o carro desenhado
  }

  return {
    modo: 'leve',
    forma() {
      const partida = progresso >= 1 ? visual() : atual;
      cena = { tipo: 'forma' };
      irPara(TEMPO.VOLTAR, partida);
    },
    carro() {
      const partida = progresso >= 1 ? visual() : atual;
      cena = { tipo: 'carro' };
      irPara(TEMPO.VOLTAR, partida);
    },
    grafico(forma, itens) {
      const partida = progresso >= 1 ? visual() : atual;
      cena = { tipo: 'grafico', forma, itens: itens.slice() };
      irPara(TEMPO.GRAFICO, partida);
    },
    /* true enquanto a voz toca: a cena segue viva até o fim da fala. Com movimento reduzido, não muda nada. */
    definirFalando(ativo) { falando = !!ativo; seguir(); },
    redimensionar: aoRedimensionar,
    progresso: () => progresso,
    parado: () => raf === 0,
    animando: () => raf !== 0,
    transicoes: () => transicoes,
    pontos: () => N,
    destruir() {
      if (morto) return;
      morto = true;
      parar();
      if (cancelar) cancelar.abort();
      if (observador) observador.disconnect();
      if (g.removeEventListener) g.removeEventListener('resize', aoRedimensionar);
      if (g.document && g.document.removeEventListener) g.document.removeEventListener('visibilitychange', aoVisibilidade);
      if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
      canvas.width = 0; canvas.height = 0;
      de = para = null;
    }
  };
}
