/* Rodada 4 da v2, no navegador de verdade: o Brabus Resultados abre calado, por qualquer porta de entrada.
   O portal inteiro sobe no endereço real de homologação (ou de produção), com login, matriz de acesso e roteador próprios,
   mas TODO pedido é respondido aqui, com fixture sintética: nada sai para a internet.

   node tests/brabus-v2/e2e-abertura-rodada4.mjs                 código da pasta
   node tests/brabus-v2/e2e-abertura-rodada4.mjs --ref 2d4ce00   código daquele commit (deve falhar)
   node tests/brabus-v2/e2e-abertura-rodada4.mjs --fotos PASTA   só fotografa a abertura e uma resposta em vários tamanhos
   node tests/brabus-v2/e2e-abertura-rodada4.mjs --so botão      só os cenários cujo nome casa

   PLAYWRIGHT_CORE (pasta do pacote) e CHROME (executável) trocam os caminhos padrão. Sai com código 1 se algo falhar. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opcao = (nome) => { const i = process.argv.indexOf(nome); return i < 0 ? null : process.argv[i + 1]; };
const REF = opcao('--ref'), FOTOS = opcao('--fotos'), SO = opcao('--so');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const HOMOLOG = 'https://luisgamadio-spec.github.io/portal-fi-v2-homolog/';
const PRODUCAO = 'https://brabus.blistiq.com.br/';
const PERGUNTA = 'ranking de lojas em dezembro';
const ESPERA_ABERTA_MS = 10000;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ arquivos e respostas simuladas

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
function lerArquivo(arquivo) {
  if (arquivo.endsWith('config.local.js')) return null; // pode ter credencial de verdade: nunca é servida
  if (REF) {
    try { return execFileSync('git', ['show', REF + ':' + arquivo], { cwd: RAIZ, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return null; }
  }
  const p = path.join(RAIZ, arquivo);
  return p.startsWith(RAIZ + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null;
}
const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/brabus-v2/fixtures/kimi_fixture_sintetica.json'), 'utf8')).rpcs;

/* Tom de 20 s: dura o bastante para duas vozes se encontrarem, se houver duas. */
const SOM = (() => {
  const taxa = 8000, total = taxa * 20, b = Buffer.alloc(44 + total);
  b.write('RIFF', 0); b.writeUInt32LE(36 + total, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(taxa, 24); b.writeUInt32LE(taxa, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(total, 40);
  for (let i = 0; i < total; i++) b[44 + i] = 128 + Math.round(20 * Math.sin(i / 6));
  return b.toString('base64');
})();

/* Roda na página antes de tudo: login fictício e contagem de tudo que pode fazer som. */
function preparar(perfil) {
  try { localStorage.setItem('nxLaunchExperienceSeenV1', '1'); } catch (e) { /* sem armazenamento */ }
  const sessao = { access_token: 'token-ficticio', user: { id: 'auth-ficticio' } };
  const linhas = {
    usuario_logado_fi: [{ usuario_id: 'u-ficticio', auth_user_id: 'auth-ficticio', nome: 'Pessoa Teste', perfil, loja: '', status: 'ATIVO', ativo: true }],
    portal_modulos_permitidos: ['resultadoMes', 'dashbi']
  };
  const auth = {
    getSession: async () => ({ data: { session: sessao }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null })
  };
  window.supabase = { createClient: () => ({ auth, rpc: async (nome) => ({ data: linhas[nome] || null, error: null }) }) };

  const SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZF'; // o destravar do Ouvir
  const elementos = new Set(), nos = new Set();
  const s = window.__som = { plays: 0, audios: 0, contextos: 0, nos: 0, falas: 0, maximo: 0 };
  s.agora = () => [...elementos].filter((e) => !e.paused && !e.ended && !e.muted && e.volume > 0 && e.src && !e.src.startsWith(SILENCIO)).length
    + nos.size + (window.speechSynthesis && speechSynthesis.speaking ? 1 : 0);
  const medir = () => { s.maximo = Math.max(s.maximo, s.agora()); };
  const tocar = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { s.plays += 1; elementos.add(this); this.addEventListener('playing', medir); return tocar.apply(this, arguments); };
  const contar = (nome, campo) => { if (window[nome]) window[nome] = new Proxy(window[nome], { construct(alvo, args) { s[campo] += 1; return new alvo(...args); } }); };
  contar('Audio', 'audios'); contar('AudioContext', 'contextos'); contar('webkitAudioContext', 'contextos');
  const iniciar = AudioScheduledSourceNode.prototype.start; // tudo que um AudioContext toca passa por aqui
  AudioScheduledSourceNode.prototype.start = function () { s.nos += 1; nos.add(this); this.addEventListener('ended', () => nos.delete(this)); medir(); return iniciar.apply(this, arguments); };
  if (window.speechSynthesis) {
    const falar = SpeechSynthesis.prototype.speak;
    SpeechSynthesis.prototype.speak = function () { s.falas += 1; const r = falar.apply(this, arguments); medir(); return r; };
  }
  setInterval(medir, 15);

  // o que apareceu alguma vez, mesmo que já tenha saído
  window.__viu = { v1: 0, classica: 0, respostas: 0 };
  new MutationObserver((lista) => lista.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.nodeType !== 1) return;
    const tem = (c) => (n.matches(c) ? 1 : 0) + n.querySelectorAll(c).length;
    window.__viu.v1 += tem('.bcOverlay'); window.__viu.classica += tem('.brOverlay'); window.__viu.respostas += tem('.bv2Heroi');
  }))).observe(document, { childList: true, subtree: true });
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || undefined, headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND'] // cinto e suspensório: sem DNS, nada escapa
});

async function abrirPortal({ base = HOMOLOG, perfil = 'MASTER', endereco = '#/landing', tela = { width: 1600, height: 900 } } = {}) {
  const contexto = await navegador.newContext({ viewport: tela });
  await contexto.addInitScript(preparar, perfil);
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00')); // só a data; os temporizadores correm normalmente
  const p = { page, contexto, erros: [], tts: [] };
  page.on('pageerror', (e) => p.erros.push(e.message));
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  await contexto.route(/^https?:/, (route) => {
    const req = route.request(), url = req.url();
    const json = (corpo) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(corpo) }).catch(() => {});
    if (url.startsWith(base)) {
      const arquivo = decodeURIComponent(new URL(url).pathname.slice(new URL(base).pathname.length)) || 'index.html', corpo = lerArquivo(arquivo);
      return route.fulfill({ status: corpo ? 200 : 404, contentType: TIPOS[path.extname(arquivo)] || 'application/octet-stream', body: corpo || '' }).catch(() => {});
    }
    if (!/\.supabase\.co\//.test(url)) return route.abort(); // CDN, Turnstile e afins
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let corpo = {}; try { corpo = JSON.parse(req.postData() || '{}'); } catch (e) { /* sem corpo */ }
    const rpc = (url.match(/\/rest\/v1\/rpc\/(operational_(?:model_)?metrics)\b/) || [])[1];
    if (rpc) return json(FIXTURE[rpc][corpo.p_start.startsWith('2026-12') ? 'atual' : 'anterior']);
    const funcao = (url.match(/\/functions\/v1\/(brabus-v2-voz-2|resultado-mes-v2)\b/) || [])[1];
    if (funcao) { p.tts.push(funcao + ' ' + corpo.acao); return json({ audio_base64: SOM, mime: 'audio/wav' }); }
    return json({});
  });
  await page.goto(base + endereco, { waitUntil: 'load' });
  await page.waitForFunction(() => window.NX_AUTH_CORE && window.NX_AUTH_CORE.getState() === 'AUTHORIZED');
  return p;
}

async function ate(condicao, oque, ms = 10000) {
  for (const fim = Date.now() + ms; Date.now() < fim;) { if (await condicao()) return; await esperar(25); }
  throw new Error('não aconteceu: ' + oque);
}
const retrato = (p) => p.page.evaluate(() => ({
  ambiente: window.NX_ENVIRONMENT.name, estado: window.NX_BRABUS_V2.estado() && window.NX_BRABUS_V2.estado().nome,
  ouvir: !!(window.NX_BRABUS_V2.estado() || {}).ouvir, telas: document.querySelectorAll('#bv2Raiz').length,
  outras: document.querySelectorAll('.bcOverlay, .brOverlay').length, respostas: document.querySelectorAll('.bv2Heroi').length,
  viu: window.__viu, som: Object.assign({}, window.__som, { agora: window.__som.agora() })
}));

async function perguntar(p) {
  await p.page.click('.bv2Ouvir');
  await p.page.fill('.bv2Campo', PERGUNTA);
  await p.page.click('.bv2Enviar');
  await ate(async () => (await retrato(p)).estado === 'RESPOSTA', 'a resposta');
}

// ------------------------------------------------------------------ cenários

const resultado = {}, falhas = [];
async function cenario(nome, opcoes, roteiro) {
  if (SO && !nome.includes(SO)) return;
  const conferir = (ok, mensagem) => { if (!ok) falhas.push(nome + ': ' + mensagem); };
  let p = null;
  try {
    p = await abrirPortal(opcoes);
    resultado[nome] = await roteiro(p, conferir);
    conferir(!p.erros.length, 'erro na página: ' + p.erros[0]);
  } catch (erro) { conferir(false, erro.message.split('\n')[0]); }
  if (p) await p.contexto.close();
}

async function abreCaladaEResponde(p, conferir) {
  await esperar(ESPERA_ABERTA_MS);
  const a = await retrato(p), tts = p.tts.length;
  conferir(a.ambiente === 'AUTHORIZED_HOMOLOGATION', 'ambiente ' + a.ambiente);
  conferir(a.telas === 1 && a.estado === 'PRONTO', 'deveria haver uma v2 em PRONTO; telas ' + a.telas + ', estado ' + a.estado);
  conferir(a.outras === 0 && a.viu.v1 === 0 && a.viu.classica === 0, 'outra versão foi montada: ' + JSON.stringify(a.viu));
  conferir(a.respostas === 0 && a.viu.respostas === 0, 'abriu com resposta na tela');
  conferir(!a.ouvir, 'Ouvir não deveria abrir ligado');
  const botao = await p.page.evaluate(() => { const b = document.querySelector('.bv2Ouvir'); return b && [b.innerText.trim(), b.getAttribute('aria-pressed')].join(); });
  conferir(botao === 'Ouvir,false', 'botão Ouvir na abertura: ' + botao);
  conferir(a.som.plays + a.som.audios + a.som.nos + a.som.falas === 0 && a.som.maximo === 0, 'abriu com som: ' + JSON.stringify(a.som));
  conferir(tts === 0, 'pediu voz sem pergunta: ' + p.tts.join(', '));
  if (a.estado !== 'PRONTO') return { abertura: a, tts: p.tts };

  // o campo abre com o foco: contorno visível e neutro, porque vermelho é só do carro e do Perguntar
  const foco = await p.page.evaluate(() => {
    const e = getComputedStyle(document.activeElement);
    return { campo: document.activeElement.matches('.bv2Campo:focus-visible'), contorno: [e.outlineStyle, e.outlineWidth, e.outlineOffset, e.outlineColor].join(' '), borda: e.borderTopColor };
  });
  conferir(foco.campo && foco.contorno === 'solid 2px 2px rgb(238, 240, 241)' && foco.borda === 'rgba(255, 255, 255, 0.16)', 'foco do campo na abertura: ' + JSON.stringify(foco));

  // o portal redesenha a rota com a tela aberta: continua a mesma, calada
  await p.page.evaluate(() => { window.__tela = document.querySelector('#bv2Raiz'); window.NX_ROUTER.navigate('resultado-mes'); window.NX_ROUTER.resolveInitial(); });
  await esperar(1000);
  conferir(await p.page.evaluate(() => document.querySelector('#bv2Raiz') === window.__tela && !document.querySelector('.bcOverlay, .brOverlay')), 'o redesenho da rota trocou a tela');
  conferir(p.tts.length === 0, 'o redesenho da rota pediu voz');

  await perguntar(p);
  await ate(async () => (await retrato(p)).som.agora > 0, 'a voz da resposta');
  await esperar(2500);
  const d = await retrato(p);
  conferir(d.respostas === 1 && d.viu.respostas === 1, 'esperada 1 resposta; foram ' + d.viu.respostas);
  conferir(d.som.agora === 1 && d.som.maximo === 1, 'esperada 1 voz; agora ' + d.som.agora + ', pico ' + d.som.maximo);
  conferir(p.tts.join() === 'brabus-v2-voz-2 falar', 'pedidos de voz: ' + p.tts.join(', '));
  conferir(d.outras === 0 && d.viu.v1 === 0 && d.viu.classica === 0, 'outra versão foi montada depois da pergunta');
  return { abertura: a.som, depois: d.som, tts: p.tts };
}

const TAMANHOS = [['3440x1440', 3440, 1440], ['1600x900', 1600, 900], ['1366x768', 1366, 768], ['390x844', 390, 844], ['844x390', 844, 390]];

if (FOTOS) {
  fs.mkdirSync(FOTOS, { recursive: true });
  for (const [nome, width, height] of TAMANHOS) {
    await cenario('foto ' + nome, { endereco: '#/resultado-mes', tela: { width, height } }, async (p, conferir) => {
      await p.page.waitForSelector('#bv2Raiz[data-estado=PRONTO]'); await esperar(2500);
      await p.page.screenshot({ path: path.join(FOTOS, nome + '-abertura.png') });
      await perguntar(p); await esperar(2500);
      await p.page.screenshot({ path: path.join(FOTOS, nome + '-resposta.png') });
      const vaza = await p.page.evaluate(() => [...document.querySelectorAll('#bv2Raiz, .bv2Painel, .bv2Painel *:not(.bv2SoLeitor)')].filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map((n) => n.className + ' ' + n.scrollWidth + '>' + n.clientWidth));
      conferir(!vaza.length, 'vaza na horizontal: ' + vaza.join(', '));
      return 'ok';
    });
  }
} else {
  await cenario('link com ?v2=1', { endereco: '#/resultado-mes?v2=1' }, abreCaladaEResponde);
  await cenario('link com ?v2=1 antes da rota', { endereco: '?v2=1#/resultado-mes' }, abreCaladaEResponde);
  await cenario('rota sem parâmetro', { endereco: '#/resultado-mes' }, abreCaladaEResponde);
  await cenario('botão Brabus Resultados', { endereco: '#/landing' }, async (p, conferir) => {
    await p.page.click('#landingResultadoMesBtn');
    return abreCaladaEResponde(p, conferir);
  });

  for (const endereco of ['#/resultado-mes', '#/resultado-mes?v2=1']) {
    await cenario('produção, ' + endereco, { base: PRODUCAO, endereco }, async (p, conferir) => {
      await esperar(3000);
      const a = await retrato(p);
      conferir(a.ambiente === 'AUTHORIZED_PRODUCTION', 'ambiente ' + a.ambiente);
      conferir(a.telas === 0 && a.viu.v1 === 1, 'a produção deveria seguir como antes: ' + JSON.stringify(a.viu));
      conferir(await p.page.evaluate(() => !window.NX_BRABUS_V2.ativo() && window.NX_BRABUS_V2.abrir().then(() => false, () => true)), 'a v2 abriu em produção');
      conferir(await p.page.evaluate(() => !document.querySelector('#bv2Raiz') && !document.querySelector('link[href*="brabus-v2.css"]')), 'sobrou algo da v2 em produção');
      return { ambiente: a.ambiente, telasDaV2: a.telas };
    });
    await cenario('não MASTER, ' + endereco, { perfil: 'GERENTE', endereco }, async (p, conferir) => {
      await esperar(3000);
      const a = await retrato(p);
      conferir(a.telas === 0 && a.viu.v1 === 0 && a.viu.classica === 1, 'quem não é MASTER deveria seguir na tela clássica: ' + JSON.stringify(a.viu));
      conferir(await p.page.evaluate(() => !window.NX_BRABUS_V2.ativo() && window.NX_BRABUS_V2.abrir().then(() => false, () => true)), 'a v2 abriu para quem não é MASTER');
      return { ambiente: a.ambiente, telasDaV2: a.telas };
    });
  }

  await cenario('v2 não carregou', { endereco: '#/landing' }, async (p, conferir) => {
    await p.page.evaluate(() => { delete window.NX_BRABUS_V2; });
    await p.page.click('#landingResultadoMesBtn'); await esperar(2000);
    const v = await p.page.evaluate(() => ({ outras: document.querySelectorAll('.bcOverlay, .brOverlay').length, plays: window.__som.plays }));
    conferir(v.outras === 0 && v.plays === 0 && !p.tts.length, 'a versão original entrou no lugar: ' + JSON.stringify(v));
    return v;
  });
}

if (!Object.keys(resultado).length && !falhas.length) falhas.push('nenhum cenário rodou');
await navegador.close();
console.log(JSON.stringify({ codigo: REF || 'pasta de trabalho', passou: !falhas.length, cenarios: resultado, falhas }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
