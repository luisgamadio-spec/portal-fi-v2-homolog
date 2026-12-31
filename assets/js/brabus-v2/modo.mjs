/* Brabus Resultados v2 — escolha entre o palco 3D e o modo leve.
   Regras: um só palco por vez (o antigo morre antes de o novo nascer), a forma da abertura nunca
   some (o palco leve cobre a tela enquanto o 3D carrega) e, na dúvida, modo leve.
   Sem DOM próprio: quem chama entrega a fábrica de canvas. */
export const CHAVE_MODO = 'brv2_modo_leve';
export const FPS_MINIMO = 30;
const JANELA_FPS_MS = 500;
const RENDER_SOFTWARE = /swiftshader|llvmpipe|softpipe|microsoft basic render|software/i;

// ------------------------------------------------------------------ preferência

/* '1' = modo leve · '0' = 3D · null = nunca escolheu */
export function lerPreferencia(armazem) {
  try { const v = (armazem || globalThis.localStorage).getItem(CHAVE_MODO); return v === '1' || v === '0' ? v : null; } catch (e) { return null; }
}
export function gravarPreferencia(leve, armazem) {
  try { (armazem || globalThis.localStorage).setItem(CHAVE_MODO, leve ? '1' : '0'); } catch (e) { /* sem armazenamento, vale só nesta abertura */ }
}

// ------------------------------------------------------------------ detecção

export const ehSoftware = (nome) => RENDER_SOFTWARE.test(String(nome || ''));

/* Abre um contexto de teste, lê o nome do renderizador e solta o contexto na mesma hora. */
export function sondarWebGL(criarCanvas) {
  let gl = null;
  try {
    const canvas = criarCanvas ? criarCanvas() : document.createElement('canvas');
    gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { ok: false, software: false };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const nome = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    return { ok: true, software: ehSoftware(nome) };
  } catch (e) {
    return { ok: false, software: false };
  } finally {
    try { const solta = gl && gl.getExtension('WEBGL_lose_context'); if (solta) solta.loseContext(); } catch (e) { /* já perdido */ }
  }
}

/* Decide sem tocar em WebGL quando não precisa. `sondar` só é chamada se o 3D ainda for possível.
   A escolha explícita pelo 3D vale mais que movimento reduzido (o 3D troca sem animar) e que
   renderizador por software (se ficar lento, o medidor de fps devolve ao modo leve). */
export function decidirModo({ preferencia, reduzido, lento, sondar }) {
  if (preferencia === '1') return { leve: true, motivo: 'escolha' };
  if (lento) return { leve: true, motivo: 'lento' };
  if (preferencia !== '0' && reduzido) return { leve: true, motivo: 'movimento-reduzido' };
  const gl = sondar();
  if (!gl.ok) return { leve: true, motivo: 'sem-webgl' };
  if (preferencia !== '0' && gl.software) return { leve: true, motivo: 'software' };
  return { leve: false, motivo: '' };
}

/* Fps médio de um movimento. Só acusa lentidão depois de uma janela sustentada; ignora os dois
   primeiros quadros (compilação do shader) e recomeça se a aba ficou parada. */
export function criarMedidorFps() {
  let ultimo = 0, quadros = 0, tempo = 0, pular = 2;
  const zerar = () => { ultimo = 0; quadros = 0; tempo = 0; pular = 2; };
  return {
    zerar,
    quadro(agora) {
      const passo = ultimo ? agora - ultimo : 0;
      ultimo = agora;
      if (!passo) return;
      if (passo > 1000) { zerar(); return; }
      if (pular > 0) { pular -= 1; return; }
      quadros += 1; tempo += passo;
    },
    fps: () => (tempo ? (quadros * 1000) / tempo : 0),
    lento: () => tempo >= JANELA_FPS_MS && (quadros * 1000) / tempo < FPS_MINIMO
  };
}

// ------------------------------------------------------------------ gestor

let lentoNestaPagina = false; // o aparelho já mostrou que não acompanha: a próxima abertura nem tenta

/* deps: { novoCanvas(), criarLeve(canvas, op), carregar3d(sinal) → criar(canvas, op),
           aoMedir(medidas), aoModo({ leve, motivo }), aoSemPalco(), armazem, reduzido(), sondar() } */
export function criarGestorDePalco(deps) {
  let palco = null, cena = { tipo: 'forma' }, morto = false;
  let leve = true, carga = null, insistiu = false;
  let falando = false, contadas = 0; // o palco pode ser trocado no meio da fala: quem lembra é o gestor

  const transicoesDoPalco = () => (palco && palco.transicoes ? palco.transicoes() : 0);

  function largarPalco() {
    contadas += transicoesDoPalco();
    if (palco) palco.destruir();
    palco = null;
  }

  function soltar() {
    if (carga) carga.abort();
    carga = null;
    largarPalco();
  }

  function trocar(criar, extras) {
    largarPalco();
    palco = criar(deps.novoCanvas(), Object.assign({ cena, falando, aoMedir: deps.aoMedir }, extras));
  }

  function usarLeve() {
    try { trocar(deps.criarLeve); } catch (e) { palco = null; if (deps.aoSemPalco) deps.aoSemPalco(); }
  }

  function anunciar(valor, motivo) { leve = valor; if (deps.aoModo) deps.aoModo({ leve, motivo: motivo || '' }); }

  function voltarAoLeve(motivo) {
    if (morto) return;
    if (carga) carga.abort();
    carga = null;
    if (!palco || palco.modo !== 'leve') usarLeve();
    anunciar(true, motivo);
  }

  function aoLento() {
    if (insistiu) return; // a pessoa ligou o 3D agora, sabendo como está
    lentoNestaPagina = true;
    voltarAoLeve('lento');
  }

  async function carregar() {
    const minha = new AbortController();
    if (carga) carga.abort();
    carga = minha;
    let criar;
    try { criar = await deps.carregar3d(minha.signal); } catch (e) { if (carga === minha) voltarAoLeve('falha-3d'); return; }
    if (morto || carga !== minha) return;
    carga = null;
    try { trocar(criar, { aoLento, aoPerder: () => voltarAoLeve('falha-3d') }); } catch (e) { voltarAoLeve('falha-3d'); }
  }

  const decidir = () => decidirModo({
    preferencia: lerPreferencia(deps.armazem), reduzido: deps.reduzido(), lento: lentoNestaPagina && !insistiu, sondar: deps.sondar || sondarWebGL
  });

  return {
    iniciar() {
      if (morto) return Promise.resolve();
      usarLeve(); // a forma aparece já; o 3D assume quando estiver pronto
      const d = decidir();
      anunciar(d.leve, d.motivo);
      return d.leve ? Promise.resolve() : carregar();
    },
    /* Clique no botão. */
    alternar() {
      if (morto) return Promise.resolve();
      gravarPreferencia(!leve, deps.armazem);
      if (!leve) { insistiu = false; voltarAoLeve('escolha'); return Promise.resolve(); }
      insistiu = true;
      const d = decidirModo({ preferencia: '0', reduzido: deps.reduzido(), lento: false, sondar: deps.sondar || sondarWebGL });
      anunciar(d.leve, d.motivo);
      return d.leve ? Promise.resolve() : carregar();
    },
    forma() {
      cena = { tipo: 'forma', veiculo: cena.veiculo };
      if (palco && palco.forma) palco.forma();
    },
    carro(veiculo) {
      cena = { tipo: 'carro', veiculo: veiculo || cena.veiculo };
      if (palco) palco.carro(cena.veiculo);
    },
    grafico(forma, itens) {
      cena = { tipo: 'grafico', forma, itens: itens.slice(), veiculo: cena.veiculo };
      if (palco) palco.grafico(forma, itens);
    },
    /* Mantém a cena viva enquanto a voz toca, inclusive se o palco for trocado no meio. */
    definirFalando(ativo) {
      falando = !!ativo;
      if (palco && palco.definirFalando) palco.definirFalando(falando);
    },
    leve: () => leve,
    palco: () => palco,
    animando: () => !!(palco && palco.animando && palco.animando()),
    transicoes: () => contadas + transicoesDoPalco(),
    destruir() {
      if (morto) return;
      soltar();
      morto = true;
    }
  };
}
