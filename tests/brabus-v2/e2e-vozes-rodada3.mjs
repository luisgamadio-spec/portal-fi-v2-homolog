/* Rodada 3 da v2, no navegador de verdade: nunca duas vozes ao mesmo tempo.
   Serve o repositório, simula MASTER, RPCs (fixture sintética) e voz (um wav por fala), e conta os áudios que tocam juntos.
   Nada sai para a internet: tudo que não é 127.0.0.1 é respondido aqui.

   node tests/brabus-v2/e2e-vozes-rodada3.mjs                 código da pasta
   node tests/brabus-v2/e2e-vozes-rodada3.mjs --ref 4d8f411   código daquele commit
   node tests/brabus-v2/e2e-vozes-rodada3.mjs --fotos PASTA   guarda a tela de carregamento
   node tests/brabus-v2/e2e-vozes-rodada3.mjs --so 'v1|juntas'  só os cenários cujo nome casa (dá para rodar partes em paralelo)

   PLAYWRIGHT_CORE (pasta do pacote) e CHROME (executável) trocam os caminhos padrão. Sai com código 1 se algo falhar. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opcao = (nome) => { const i = process.argv.indexOf(nome); return i < 0 ? null : process.argv[i + 1]; };
const REF = opcao('--ref'), FOTOS = opcao('--fotos'), SO = opcao('--so');
const COMMIT_ANTIGO = '4facb9b'; // entrada.js?v=20261230v4 e voz.mjs?v=20261230v3, de antes do player único

const exigir = createRequire(import.meta.url);
const { chromium } = [process.env.PLAYWRIGHT_CORE, 'playwright-core', path.join(os.homedir(), 'diag_br_tmp/node_modules/playwright-core')]
  .filter(Boolean).reduce((achado, p) => { if (achado) return achado; try { return exigir(p); } catch (e) { return null; } }, null) || {};
if (!chromium) throw new Error('playwright-core não encontrado: informe a pasta em PLAYWRIGHT_CORE.');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ servidor

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const doGit = new Map();
function lerDoCommit(ref, arquivo) {
  const chave = ref + ':' + arquivo;
  if (!doGit.has(chave)) {
    try { doGit.set(chave, execFileSync('git', ['show', chave], { cwd: RAIZ, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) { doGit.set(chave, null); }
  }
  return doGit.get(chave);
}
function lerArquivo(arquivo) {
  if (REF) return lerDoCommit(REF, arquivo);
  const p = path.join(RAIZ, arquivo);
  return p.startsWith(RAIZ) && fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null;
}
const ENTRADA_ANTIGA = 'assets/js/brabus-v2/entrada.js?v=20261230v4';
const ENTRADA_ATUAL = lerArquivo('index.html').toString().match(/assets\/js\/brabus-v2\/entrada\.js\?v=\w+/)[0];
if (!lerDoCommit(COMMIT_ANTIGO, 'assets/js/brabus-v2/entrada.js')) throw new Error('O commit ' + COMMIT_ANTIGO + ' não está neste clone (git fetch --unshallow).');

const servidor = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), arquivo = decodeURIComponent(u.pathname).slice(1) || 'index.html';
  const antigo = arquivo.startsWith('assets/js/brabus-v2/') && /^20261230v[34]$/.test(u.searchParams.get('v') || '');
  // a configuração local pode ter credencial de verdade na máquina de quem roda: nunca é servida
  let corpo = arquivo.endsWith('config.local.js') ? null : antigo ? lerDoCommit(COMMIT_ANTIGO, arquivo) : lerArquivo(arquivo);
  if (corpo && arquivo === 'index.html' && u.searchParams.has('entradaAntiga')) corpo = Buffer.from(corpo.toString().replace(ENTRADA_ATUAL, ENTRADA_ANTIGA));
  res.writeHead(corpo ? 200 : 404, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(corpo || '');
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const BASE = 'http://127.0.0.1:' + servidor.address().port + '/';

// ------------------------------------------------------------------ respostas simuladas

const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/brabus-v2/fixtures/kimi_fixture_sintetica.json'), 'utf8')).rpcs;

/* Tom de 20 s; os últimos bytes dizem qual fala é. */
function wav(n) {
  const taxa = 8000, total = taxa * 20, b = Buffer.alloc(44 + total);
  b.write('RIFF', 0); b.writeUInt32LE(36 + total, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(taxa, 24); b.writeUInt32LE(taxa, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(total, 40);
  for (let i = 0; i < total; i++) b[44 + i] = 128 + Math.round(20 * Math.sin(i / 6));
  b.write(String(n).padStart(12, '0'), b.length - 12);
  return b.toString('base64');
}

/* Roda na página antes de tudo: conta fontes de som distintas que tocam ao mesmo tempo. */
function instrumentar() {
  const SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZF'; // o destravar do Ouvir
  const elementos = new Set(), nos = new Set();
  const s = window.__som = { maximo: 0, criados: 0, elementos };
  s.midias = () => [...elementos].filter((e) => !e.paused && !e.ended && !e.muted && e.volume > 0 && e.src && !e.src.startsWith(SILENCIO));
  const medir = () => {
    const n = s.midias().length + nos.size + (window.speechSynthesis && speechSynthesis.speaking ? 1 : 0);
    if (n > s.maximo) s.maximo = n;
  };
  const tocar = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (!elementos.has(this)) { elementos.add(this); this.addEventListener('playing', medir); }
    return tocar.apply(this, arguments);
  };
  window.Audio = new Proxy(window.Audio, { construct(alvo, args) { s.criados += 1; return new alvo(...args); } });
  const iniciar = AudioScheduledSourceNode.prototype.start; // tudo que um AudioContext toca passa por aqui
  AudioScheduledSourceNode.prototype.start = function () {
    nos.add(this); this.addEventListener('ended', () => nos.delete(this)); medir();
    return iniciar.apply(this, arguments);
  };
  if (window.speechSynthesis) {
    const falar = SpeechSynthesis.prototype.speak;
    SpeechSynthesis.prototype.speak = function () { const r = falar.apply(this, arguments); medir(); return r; };
  }
  setInterval(medir, 15);

  delete window.SpeechRecognition; delete window.webkitSpeechRecognition; // aqui se testa a gravação; o ditado fica em e2e-rodada7-voz.mjs
  window.__trilhas = []; // microfones abertos
  const pedir = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (o) => { const f = await pedir(o); window.__trilhas.push(...f.getTracks()); return f; };
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-webgl', '--ignore-gpu-blocklist']
});

/* Página nova, com MASTER, já em #/resultado-mes?v2=1. */
async function novaPagina({ busca = '', atrasoRpc = 0, abrir = true } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1600, height: 900 } });
  await contexto.addInitScript(instrumentar);
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00')); // só a data; os temporizadores correm normalmente
  const p = { page, contexto, erros: [], rpcs: [], falas: [], voo: 0, picoVoo: 0, segurarFala: false };
  page.on('pageerror', (e) => p.erros.push(e.message));

  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  const json = (route, corpo) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(corpo) }).catch(() => {}); // pedido já abortado
  await page.route((u) => !u.href.startsWith(BASE) && /^https?:$/.test(u.protocol), async (route) => {
    const req = route.request(), url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let corpo = {}; try { corpo = JSON.parse(req.postData() || '{}'); } catch (e) { /* sem corpo */ }
    const rpc = (url.match(/\/rest\/v1\/rpc\/(operational_(?:model_)?metrics)\b/) || [])[1];
    if (rpc) {
      p.rpcs.push(rpc + ' ' + corpo.p_start + ' ' + corpo.p_end);
      p.picoVoo = Math.max(p.picoVoo, ++p.voo);
      await esperar(atrasoRpc); p.voo -= 1;
      return json(route, FIXTURE[rpc][corpo.p_start.startsWith('2026-12') ? 'atual' : 'anterior']);
    }
    if (url.includes('/functions/v1/') && (corpo.acao === 'falar' || corpo.acao === 'narrar')) {
      const fala = { acao: corpo.acao, texto: corpo.texto || (corpo.frases || []).join(' '), som: wav(p.falas.length) };
      p.falas.push(fala);
      if (p.segurarFala) await new Promise((ok) => { fala.soltar = ok; });
      return json(route, { audio_base64: fala.som, mime: 'audio/wav' });
    }
    if (url.includes('/functions/v1/') && corpo.acao === 'transcrever') return json(route, { texto: DIGITADA });
    return json(route, {});
  });

  await page.goto(BASE + 'index.html' + busca, { waitUntil: 'load' });
  await page.waitForFunction(() => window.NX_BRABUS_V2 && window.NX_BRABUS_RESULTADOS_PAGE && window.NX_AUTH_CORE);
  await page.evaluate(() => {
    window.NX_AUTH_CORE.getContext = () => ({ isMaster: true, profile: 'MASTER' });
    window.NX_AUTH.getAccessToken = async () => 'token-ficticio';
    window.NX_INTELLIGENCE_CONFIG = Object.assign({}, window.NX_INTELLIGENCE_CONFIG, { supabaseUrl: 'https://mock.supabase.co', supabasePublishableKey: 'mock-key' });
  });
  if (abrir) await abrirRota(p);
  return p;
}

/* Sem login de verdade, o roteador do portal para antes; daqui em diante é a mesma chamada que ele faz. */
async function abrirRota(p, hash = '#/resultado-mes?v2=1') {
  await p.page.evaluate((h) => { location.hash = h; }, hash);
  await p.page.evaluate(() => { window.NX_BRABUS_RESULTADOS_PAGE.render(document.createElement('div')); });
  if (hash.includes('v2=1')) await p.page.waitForSelector('#bv2Raiz[data-estado=PRONTO]');
}

const carregarEntrada = (p, src) => p.page.evaluate((s) => new Promise((ok, falha) => {
  const tag = document.createElement('script'); tag.src = s; tag.onload = ok; tag.onerror = falha; document.body.appendChild(tag);
}), src);
const abrirPelaApi = async (p) => { await p.page.evaluate(() => window.NX_BRABUS_V2.abrir().then(() => {})); await esperar(300); };

// As ações valem para toda tela da v2 que existir: com duas, as duas recebem, como na reprodução.
const clicar = (p, seletor, texto) => p.page.evaluate(([s, t]) => {
  const alvos = [...document.querySelectorAll(s)].filter((b) => !t || b.textContent === t);
  if (!alvos.length) throw new Error('não achei ' + s + ' ' + (t || ''));
  alvos.forEach((b) => b.click());
}, [seletor, texto]);
const digitar = (p, texto) => p.page.evaluate((t) => {
  document.querySelectorAll('.bv2Campo').forEach((c) => { c.value = t; });
  document.querySelectorAll('.bv2Enviar').forEach((b) => b.click());
}, texto);
async function ate(condicao, oque, ms = 8000) {
  for (const fim = Date.now() + ms; Date.now() < fim;) { if (await condicao()) return; await esperar(25); }
  throw new Error('não aconteceu: ' + oque);
}
const estado = (p) => p.page.evaluate(() => window.NX_BRABUS_V2.estado());
const respondeu = (p, trecho) => ate(async () => { const e = await estado(p); return e && e.nome === 'RESPOSTA' && e.pergunta.includes(trecho); }, 'resposta de ' + trecho);
/* As falas que estão tocando agora, pelo fim do áudio. */
async function tocando(p) {
  const fins = await p.page.evaluate(() => window.__som.midias().map((e) => e.src.slice(-16)));
  return fins.map((f) => p.falas.find((x) => x.som.endsWith(f)) || { acao: 'avulsa', texto: '' });
}
const falando = (p) => ate(async () => (await tocando(p)).length > 0, 'uma voz tocando');

/* Segura as leituras da Análise Geral. Trocar o provider também esvazia o cache da v2, que é por provider. */
const segurarLeituras = (p) => p.page.evaluate(() => {
  const real = window.NX_DASHBI_REAL_PROVIDER, presas = window.__presas = [];
  const preso = (f) => (inicio, fim) => new Promise((ok) => presas.push({ inicio, ok })).then(() => f(inicio, fim));
  window.NX_DASHBI_REAL_PROVIDER = Object.assign({}, real, { loadMetrics: preso(real.loadMetrics), loadModels: preso(real.loadModels) });
});
const soltarLeituras = (p, desde, ateMes) => p.page.evaluate(([a, b]) => {
  window.__presas.filter((x) => x.inicio.slice(0, 7) >= a && x.inicio.slice(0, 7) <= b).forEach((x) => x.ok());
}, [desde, ateMes]);

// Eclipse lê out–dez; a digitada lê jul–set. Meses diferentes: cada resposta é liberada quando o teste quer.
const DIGITADA = 'ranking de lojas em setembro';
async function ateModelos(p) {
  await clicar(p, '.bv2Ouvir');
  await clicar(p, '.bv2Sugestao', 'Análise de modelos');
  await respondeu(p, 'Análise de modelos');
  await falando(p);
}
/* A tela não deixa enviar com outra pergunta em análise; o controlador, sim, e é ele que garante uma resposta e uma voz. */
const perguntarDireto = (p, texto) => p.page.evaluate((t) => { window.__BRV2_CONTROLADOR.perguntar(t); }, texto);
async function duasPerguntas(p) {
  await ateModelos(p);
  await segurarLeituras(p);
  await clicar(p, '.bv2Sugestao', 'Eclipse Cross');
  await esperar(150);
  await perguntarDireto(p, DIGITADA);
  await esperar(150);
}

// ------------------------------------------------------------------ cenários

const resultado = {}, falhas = [];
async function cenario(nome, opcoes, roteiro) {
  if (SO && !new RegExp(SO).test(nome)) return;
  const p = await novaPagina(opcoes), r = resultado[nome] = { maximo: null, telas: null };
  const conferir = (ok, mensagem) => { if (!ok) falhas.push(nome + ': ' + mensagem); };
  try {
    Object.assign(r, await roteiro(p, conferir));
  } catch (erro) { conferir(false, erro.message.split('\n')[0]); }
  const fim = await p.page.evaluate(() => ({ maximo: window.__som.maximo, telas: document.querySelectorAll('#bv2Raiz').length, elementosQueTocaram: window.__som.elementos.size }));
  Object.assign(r, fim);
  if (p.erros.length) r.erros = [...new Set(p.erros)];
  conferir(fim.maximo <= 1, fim.maximo + ' áudios ao mesmo tempo');
  conferir(fim.telas <= 1, fim.telas + ' telas da v2 no documento');
  conferir(!p.erros.length, 'erro na página: ' + p.erros[0]);
  await p.contexto.close();
}

/* Sem isto, um portal mudo passaria: no fim tem de soar uma voz só, a da última pergunta. */
async function soaSoADigitada(p, conferir) {
  await esperar(600);
  const agora = await tocando(p), e = await estado(p), ultima = p.falas.filter((f) => f.acao === 'falar').at(-1);
  conferir(e.pergunta === DIGITADA && e.nome === 'RESPOSTA', 'a tela não ficou com a última pergunta');
  conferir(agora.length === 1 && agora[0] === ultima, 'no fim deveria soar só a última resposta; soam ' + agora.length);
}

await cenario('resposta antiga depois da nova', {}, async (p, conferir) => {
  await duasPerguntas(p);
  await soltarLeituras(p, '2026-07', '2026-09'); await respondeu(p, DIGITADA); await falando(p);
  await soltarLeituras(p, '2026-10', '2026-12');
  await soaSoADigitada(p, conferir);
});

await cenario('respostas juntas', {}, async (p, conferir) => {
  await duasPerguntas(p);
  await soltarLeituras(p, '2026-07', '2026-12'); await respondeu(p, DIGITADA); await falando(p);
  await soaSoADigitada(p, conferir);
});

await cenario('voz antiga depois da nova', {}, async (p, conferir) => {
  await ateModelos(p);
  p.segurarFala = true;
  await clicar(p, '.bv2Sugestao', 'Eclipse Cross'); await ate(() => p.falas.length === 2, 'pedido de voz do Eclipse');
  await digitar(p, DIGITADA); await ate(() => p.falas.length === 3, 'pedido de voz da digitada');
  p.falas[2].soltar(); await falando(p);
  p.falas[1].soltar();
  await soaSoADigitada(p, conferir);
});

/* Carrega outra cópia com a v2 aberta, sem reabrir: nada do que a pessoa vê, digita ou grava pode mudar. */
async function carregarSemMexer(p, conferir, src, quando) {
  await p.page.evaluate(() => {
    window.__antes = { raiz: document.querySelector('#bv2Raiz'), foco: document.activeElement, api: window.NX_BRABUS_V2, vivo: window.__BRV2_CONTROLADOR, estado: window.NX_BRABUS_V2.estado(), campo: document.querySelector('.bv2Campo').value };
  });
  const vozAntes = await tocando(p);
  await carregarEntrada(p, src); await esperar(200);
  const d = await p.page.evaluate(() => {
    const a = window.__antes, telas = document.querySelectorAll('#bv2Raiz'), campo = document.querySelector('.bv2Campo');
    return {
      'a tela': telas.length === 1 && telas[0] === a.raiz && document.body.classList.contains('bv2Aberto'),
      'o foco': a.foco !== document.body && document.activeElement === a.foco,
      'o controlador': !!a.vivo && window.__BRV2_CONTROLADOR === a.vivo && window.NX_BRABUS_V2 === a.api,
      'a pergunta e a resposta': window.NX_BRABUS_V2.estado() === a.estado && !!campo && campo.value === a.campo
    };
  });
  const vozDepois = await tocando(p);
  d['a voz'] = vozDepois.length === vozAntes.length && vozDepois.every((f, i) => f === vozAntes[i]);
  Object.keys(d).forEach((k) => conferir(d[k], quando + ': mudou ' + k));
}

for (const [qual, src] of [['a mesma versão', ENTRADA_ATUAL + '&copia=2'], ['a cópia antiga', ENTRADA_ANTIGA]]) {
  await cenario(qual + ' chega com a v2 aberta, sem reabrir', {}, async (p, conferir) => {
    const microfone = () => p.page.evaluate(() => ({ fase: window.NX_BRABUS_V2.estado()?.microfone, trilhas: window.__trilhas.map((t) => t.readyState).join() }));
    await p.page.focus('.bv2Leve');
    await carregarSemMexer(p, conferir, src, 'em repouso');

    await ateModelos(p);
    await p.page.focus('.bv2Campo'); await p.page.fill('.bv2Campo', 'pergunta pela metade');
    await carregarSemMexer(p, conferir, src, 'com a voz tocando');

    await segurarLeituras(p);
    await clicar(p, '.bv2Sugestao', 'Eclipse Cross'); await esperar(150);
    await carregarSemMexer(p, conferir, src, 'com a pergunta em curso');
    await soltarLeituras(p, '2026-07', '2026-12'); await respondeu(p, 'Eclipse Cross'); await falando(p);

    await p.page.focus('.bv2Mic'); await clicar(p, '.bv2Mic');
    await ate(async () => (await microfone()).fase === 'OUVINDO', 'microfone gravando');
    await carregarSemMexer(p, conferir, src, 'gravando');
    const m = await microfone();
    conferir(m.fase === 'OUVINDO' && m.trilhas === 'live', 'o microfone foi encerrado: ' + JSON.stringify(m));

    // a mesma gravação ainda vira pergunta; o relógio da página é fixo, então a duração é dada aqui
    await p.page.clock.setFixedTime(new Date('2026-12-31T12:00:05'));
    await clicar(p, '.bv2Mic');
    await ate(() => p.page.evaluate(() => window.__presas.some((x) => x.inicio.startsWith('2026-09'))), 'leitura da pergunta falada');
    await soltarLeituras(p, '2026-07', '2026-12'); await respondeu(p, DIGITADA); await falando(p);
    conferir((await microfone()).trilhas === 'ended', 'depois de enviar, o microfone deveria ser solto');
    await soaSoADigitada(p, conferir);
  });
}

await cenario('entrada.js antiga carregada depois da atual', {}, async (p, conferir) => {
  await carregarEntrada(p, ENTRADA_ANTIGA); await abrirPelaApi(p);
  await duasPerguntas(p);
  await soltarLeituras(p, '2026-07', '2026-12'); await respondeu(p, DIGITADA); await falando(p);
  await soaSoADigitada(p, conferir);
});

await cenario('entrada.js atual carregada depois da antiga', { busca: '?entradaAntiga' }, async (p, conferir) => {
  await carregarEntrada(p, ENTRADA_ATUAL);
  conferir(await p.page.evaluate(() => !document.querySelector('#bv2Raiz') && !document.body.classList.contains('bv2Aberto') && !!window.NX_BRABUS_V2.versao), 'a cópia nova deveria fechar a antiga e assumir');
  await abrirPelaApi(p);
  await duasPerguntas(p);
  await soltarLeituras(p, '2026-07', '2026-12'); await respondeu(p, DIGITADA); await falando(p);
  await soaSoADigitada(p, conferir);
});

await cenario('entrada.js atual carregada duas vezes', {}, async (p, conferir) => {
  await p.page.evaluate(() => { window.__primeiro = document.querySelector('#bv2Raiz'); });
  await carregarEntrada(p, ENTRADA_ATUAL + '&copia=2'); await abrirPelaApi(p);
  await duasPerguntas(p);
  await soltarLeituras(p, '2026-07', '2026-12'); await respondeu(p, DIGITADA); await falando(p);
  conferir(await p.page.evaluate(() => window.__primeiro.isConnected), 'a mesma versão deveria manter a tela aberta');
  await soaSoADigitada(p, conferir);
});

await cenario('v1 abre com a v2 falando', {}, async (p, conferir) => {
  await ateModelos(p);
  const lidas = p.rpcs.length;
  await p.page.evaluate(() => { window.NX_BRABUS_AGENTE.abrir({}); });
  await ate(() => p.page.evaluate(() => !!document.querySelector('.bcOverlay[data-pronto="1"]')), 'resposta da v1');
  await esperar(800);
  conferir(p.rpcs.length > lidas, 'a v1 deveria ter respondido');
  conferir((await tocando(p)).every((f) => f.acao === 'falar'), 'a v1 tocou com a v2 aberta');
});

// Desde a rodada 4 a rota do MASTER abre a v2; aqui a versão original é chamada direto, só para medir o encontro das duas.
const abrirV1 = (p) => p.page.evaluate(() => { window.NX_BRABUS_AGENTE.abrir({}); });

await cenario('v1 narrando quando a v2 abre', { abrir: false }, async (p, conferir) => {
  await abrirV1(p);
  await falando(p);
  conferir((await tocando(p))[0].acao === 'narrar', 'sem a v2, a v1 narra como sempre');
  await abrirRota(p);
  conferir((await tocando(p)).length === 0, 'a v1 deveria se calar ao abrir a v2');
  await ateModelos(p); await esperar(300);
});

await cenario('narração da v1 a caminho quando a v2 abre', { abrir: false }, async (p, conferir) => {
  p.segurarFala = true;
  await abrirV1(p);
  await ate(() => p.falas.length === 1, 'pedido de narração da v1');
  await abrirRota(p);
  p.segurarFala = false;
  await ateModelos(p);
  p.falas[0].soltar(); await esperar(600);
  conferir((await tocando(p)).every((f) => f.acao === 'falar'), 'a narração atrasada da v1 tocou');
});

await cenario('outro áudio da página, e a v2 fechada', {}, async (p, conferir) => {
  const avulso = () => p.page.evaluate((src) => { const a = window.__avulso = new Audio(src); return a.play().then(() => 'tocou', () => 'bloqueado'); }, 'data:audio/wav;base64,' + wav(999));
  await ateModelos(p);
  conferir((await avulso()) === 'bloqueado', 'com a v2 aberta, outro áudio deveria ser bloqueado');
  await p.page.evaluate(() => { window.NX_BRABUS_V2.fechar(); });
  conferir((await avulso()) === 'tocou', 'com a v2 fechada, a página toca normalmente');
  await abrirRota(p);
  conferir(await p.page.evaluate(() => window.__avulso.paused), 'abrir a v2 pausa o que estava tocando fora do DOM');
});

await cenario('carregamento', { atrasoRpc: 700 }, async (p, conferir) => {
  await esperar(100);
  const t0 = Date.now();
  await clicar(p, '.bv2Sugestao', 'Grupo neste mês');
  await p.page.evaluate(() => { window.__quadros = []; const q = (t) => { window.__quadros.push(t); requestAnimationFrame(q); }; requestAnimationFrame(q); });
  await esperar(300);
  const durante = await p.page.evaluate(() => {
    const c = document.querySelector('#bv2Raiz .bv2Painel .bv2Mensagem');
    return { visivel: !!c && c.checkVisibility(), texto: c ? c.textContent : '', animando: window.NX_BRABUS_V2.animando() };
  });
  if (FOTOS) { fs.mkdirSync(FOTOS, { recursive: true }); await p.page.screenshot({ path: path.join(FOTOS, 'carregando-1600x900.png') }); }
  await respondeu(p, 'Resultado do grupo neste mês');
  const primeira = Date.now() - t0;
  const quadros = await p.page.evaluate(() => { const q = window.__quadros; return { total: q.length, maiorPausaMs: Math.round(Math.max(...q.slice(1).map((t, i) => t - q[i]))) }; });
  const t1 = Date.now();
  await digitar(p, 'ranking de lojas neste mês'); await respondeu(p, 'ranking de lojas neste mês');
  const segunda = Date.now() - t1, sumiu = await p.page.evaluate(() => { return !document.querySelector('.bv2Painel').textContent.includes('Analisando'); });
  conferir(durante.visivel && durante.texto === 'Analisando: Resultado do grupo neste mês', 'o painel deveria mostrar "Analisando: <pergunta>"');
  conferir(durante.animando, 'a cena deveria continuar viva durante a leitura');
  conferir(sumiu, 'o aviso deveria sair com a resposta');
  conferir(p.rpcs.length === 6 && new Set(p.rpcs).size === 6, 'esperadas 6 leituras sem repetição; foram ' + p.rpcs.length);
  conferir(p.picoVoo === 6, 'as 6 leituras deveriam sair em paralelo; pico de ' + p.picoVoo);
  return { rpcs: p.rpcs.length, rpcsEmParalelo: p.picoVoo, primeiraRespostaMs: primeira, segundaRespostaMs: segunda, quadros };
});

if (!Object.keys(resultado).length) falhas.push('nenhum cenário rodou');
await navegador.close();
servidor.close();
console.log(JSON.stringify({ codigo: REF || 'pasta de trabalho', entrada: ENTRADA_ATUAL, passou: !falhas.length, maximoGeral: Math.max(...Object.values(resultado).map((r) => r.maximo)), cenarios: resultado, falhas }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
