/* Rodada 7 da v2, no navegador de verdade: ditado ao vivo (com o reconhecimento de fala simulado), rascunho protegido, uma voz só,
   erro que diz qual parte falhou e o sinal % numa fonte própria. Celular (390x844, com toque) e 3440x1440.
   O portal sobe no endereço de homologação, mas TODO pedido é respondido aqui, com fixture sintética: nada sai para a internet.

   node tests/brabus-v2/e2e-rodada7-voz.mjs                 código da pasta
   node tests/brabus-v2/e2e-rodada7-voz.mjs --so rascunho   só os cenários cujo nome casa
   node tests/brabus-v2/e2e-rodada7-voz.mjs --fotos PASTA   guarda prints (dados fictícios)

   PLAYWRIGHT_CORE (pasta do pacote) e CHROME (executável) trocam os caminhos padrão. Sai com código 1 se algo falhar. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opcao = (nome) => { const i = process.argv.indexOf(nome); return i < 0 ? null : process.argv[i + 1]; };
const REF = opcao('--ref'), SO = opcao('--so'), FOTOS = opcao('--fotos');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const BASE = 'https://luisgamadio-spec.github.io/portal-fi-v2-homolog/';
const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/brabus-v2/fixtures/kimi_fixture_sintetica.json'), 'utf8')).rpcs;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const TAMANHOS = [['390x844', 390, 844, true], ['3440x1440', 3440, 1440, false]];
const RASCUNHO = 'como está o Triton em nov', FALADA = 'como está o Eclipse em dezembro';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function lerArquivo(arquivo) {
  if (arquivo.endsWith('config.local.js')) return null; // pode ter credencial de verdade: nunca é servida
  if (REF) { try { return execFileSync('git', ['show', REF + ':' + arquivo], { cwd: RAIZ, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return null; } }
  const p = path.join(RAIZ, arquivo);
  return p.startsWith(RAIZ + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null;
}

/* Login fictício e um registro de tudo que passou pela tela, mesmo que já tenha saído. */
function preparar() {
  try { localStorage.setItem('nxLaunchExperienceSeenV1', '1'); } catch (e) { /* sem armazenamento */ }
  const sessao = { access_token: 'token-ficticio', user: { id: 'auth-ficticio' } };
  const linhas = {
    usuario_logado_fi: [{ usuario_id: 'u-ficticio', auth_user_id: 'auth-ficticio', nome: 'Pessoa Teste', perfil: 'MASTER', loja: '', status: 'ATIVO', ativo: true }],
    portal_modulos_permitidos: ['resultadoMes', 'dashbi']
  };
  const auth = {
    getSession: async () => ({ data: { session: sessao }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null })
  };
  window.supabase = { createClient: () => ({ auth, rpc: async (nome) => ({ data: linhas[nome] || null, error: null }) }) };
  /* Reconhecimento de fala simulado: o teste fala por window.__sr. */
  const sr = window.__sr = { sessoes: [], tocandoAoAbrir: [], atual: null };
  const tocando = () => { const p = window.__BRV2_AUDIO_SINGLETON; return !!(p && p.audio && !p.audio.paused && p.audio.src.length > 200); };
  window.SpeechRecognition = undefined;
  window.webkitSpeechRecognition = class {
    constructor() { sr.sessoes.push(this); this.estado = 'novo'; }
    start() { sr.tocandoAoAbrir.push(tocando()); sr.atual = this; this.estado = 'ouvindo'; setTimeout(() => this.onstart && this.onstart(new Event('start')), 0); }
    stop() { this.estado = 'parado'; setTimeout(() => this.onend && this.onend(new Event('end')), 30); }
    abort() { this.estado = 'abortado'; }
  };
  sr.ouvir = (...trechos) => sr.atual.onresult && sr.atual.onresult({ results: trechos.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) });
  sr.falhar = (error) => sr.atual.onerror && sr.atual.onerror({ error });
  sr.tocando = tocando;
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || undefined, headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--host-resolver-rules=MAP * ~NOTFOUND']
});

/* Tom de 20 s: a narração dura o bastante para se encontrar com o ditado, se deixarem. */
const SOM = (() => {
  const taxa = 8000, total = taxa * 20, b = Buffer.alloc(44 + total, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + total, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(taxa, 24); b.writeUInt32LE(taxa, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(total, 40);
  return b.toString('base64');
})();

async function abrirPortal([, width, height, toque]) {
  const contexto = await navegador.newContext({ viewport: { width, height }, isMobile: toque, hasTouch: toque });
  await contexto.addInitScript(preparar);
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00')); // só a data; os temporizadores correm normalmente
  const p = { page, contexto, toque, erros: [], voz: [], falhaVoz: null };
  page.on('pageerror', (e) => p.erros.push(e.message));
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  await contexto.route(/^https?:/, (route) => {
    const req = route.request(), url = req.url();
    const json = (corpo, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(corpo) }).catch(() => {});
    if (url.startsWith(BASE)) {
      const arquivo = decodeURIComponent(new URL(url).pathname.slice(new URL(BASE).pathname.length)) || 'index.html', corpo = lerArquivo(arquivo);
      return route.fulfill({ status: corpo ? 200 : 404, contentType: TIPOS[path.extname(arquivo)] || 'application/octet-stream', body: corpo || '' }).catch(() => {});
    }
    if (!/\.supabase\.co\//.test(url)) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let corpo = {}; try { corpo = JSON.parse(req.postData() || '{}'); } catch (e) { /* sem corpo */ }
    const rpc = (url.match(/\/rest\/v1\/rpc\/(operational_(?:model_)?metrics)\b/) || [])[1];
    if (rpc) return json(FIXTURE[rpc][corpo.p_start.startsWith('2026-12') ? 'atual' : 'anterior']);
    if (url.includes('/functions/v1/brabus-v2-voz-2')) {
      p.voz.push(corpo.acao);
      return p.falhaVoz ? json({ erro: 'x', codigo: p.falhaVoz }, 503) : json({ audio_base64: SOM, mime: 'audio/wav' });
    }
    return json({});
  });
  await page.goto(BASE + '#/resultado-mes', { waitUntil: 'load' });
  await page.waitForSelector('#bv2Raiz[data-estado=PRONTO]');
  return p;
}

async function ate(condicao, oque, ms = 15000) {
  for (const fim = Date.now() + ms; Date.now() < fim;) { if (await condicao()) return; await esperar(25); }
  throw new Error('não aconteceu: ' + oque);
}
const ver = (p) => p.page.evaluate(() => {
  const q = (s) => document.querySelector('#bv2Raiz ' + s), e = window.NX_BRABUS_V2.estado(), caixa = q('.bv2Falada'), campo = q('.bv2Campo');
  return {
    estado: e.nome, pedido: e.pedidoId, pergunta: e.pergunta, microfone: e.microfone, campo: campo.value, travado: campo.readOnly, status: q('.bv2Status').textContent,
    falada: caixa.checkVisibility() ? caixa.querySelector('p').textContent : null, faladaTravada: caixa.querySelector('button').disabled,
    aceso: q('.bv2Mic').getAttribute('aria-pressed'), sessoes: window.__sr.sessoes.length, tocando: window.__sr.tocando(),
    vaza: [...document.querySelectorAll('#bv2Raiz, .bv2Doca, .bv2Painel, .bv2Painel *:not(.bv2SoLeitor)')].filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map((n) => n.className)
  };
});
const tocar = (p, s) => (p.toque ? p.page.tap(s) : p.page.click(s));
/* aria-disabled não impede o toque da pessoa, mas o Playwright esperaria o botão liberar. */
const tocarBloqueado = (p, s) => (p.toque ? p.page.tap(s, { force: true }) : p.page.click(s, { force: true }));
const falar = (p, ...trechos) => p.page.evaluate((t) => window.__sr.ouvir(...t), trechos);
const falhar = (p, erro) => p.page.evaluate((e) => window.__sr.falhar(e), erro);
const respondeu = (p) => ate(async () => (await ver(p)).estado === 'RESPOSTA', 'a resposta');
const abrirMicrofone = async (p) => { await tocar(p, '.bv2Mic'); await ate(async () => (await ver(p)).microfone === 'OUVINDO', 'o ditado'); };
async function foto(p, nome) { if (FOTOS) { fs.mkdirSync(FOTOS, { recursive: true }); await esperar(400); await p.page.screenshot({ path: path.join(FOTOS, nome + '_' + p.tamanho + '.png') }); } }

const resultado = {}, falhas = [];
async function cenario(nome, tamanho, roteiro) {
  nome += ' ' + tamanho[0];
  if (SO && !nome.includes(SO)) return;
  const conferir = (ok, mensagem) => { if (!ok) falhas.push(nome + ': ' + mensagem); };
  let p = null;
  try {
    p = await abrirPortal(tamanho); p.tamanho = tamanho[0];
    const a = await ver(p);
    conferir(a.sessoes === 0 && !a.tocando && !p.voz.length && a.microfone === null, 'a abertura deveria ser calada e sem microfone: ' + JSON.stringify(a));
    await roteiro(p, conferir);
    const fim = await ver(p).catch(() => null);
    if (fim) conferir(!fim.vaza.length, 'vaza na horizontal: ' + fim.vaza.join(', '));
    conferir(!p.erros.length, 'erro na página: ' + p.erros[0]);
    resultado[nome] = 'rodou até o fim';
  } catch (erro) { conferir(false, erro.message.split('\n')[0]); }
  if (p) await p.contexto.close();
}

async function aoVivo(p, conferir) {
  await abrirMicrofone(p);
  let v = await ver(p);
  conferir(/Ouvindo/.test(v.status) && v.aceso === 'true' && v.travado, 'ao abrir: ' + JSON.stringify(v));
  await falar(p, ['como está', false]); conferir((await ver(p)).campo === 'como está', 'o parcial não apareceu no campo');
  await falar(p, ['como está o Eclipse', true], [' em dezem', false]);
  v = await ver(p); conferir(v.campo === 'como está o Eclipse em dezem' && v.pedido === 0, 'ao vivo: ' + JSON.stringify(v));
  await foto(p, 'ditado_ao_vivo');
  await falar(p, [FALADA, true]);
  await respondeu(p); await esperar(500);
  v = await ver(p);
  conferir(v.pergunta === FALADA && v.pedido === 1, 'deveria enviar uma vez: ' + v.pedido + ' ' + v.pergunta);
  conferir(v.campo === '' && !v.travado && v.microfone === null && v.sessoes === 1, 'depois do envio: ' + JSON.stringify(v));
  conferir(!p.voz.length, 'o ditado não deveria usar o servidor: ' + p.voz.join());

  // tocar de novo envia na hora, sem esperar o silêncio
  await abrirMicrofone(p); await falar(p, ['ranking de lojas em dezembro', false]); await tocar(p, '.bv2Mic');
  await ate(async () => (await ver(p)).pedido === 2, 'o envio pelo segundo toque', 1500); await respondeu(p);
  // e o botão Perguntar também
  await abrirMicrofone(p); await falar(p, [FALADA, false]); await tocar(p, '.bv2Enviar');
  await ate(async () => (await ver(p)).pedido === 3, 'o envio pelo Perguntar', 1500); await esperar(400);
  conferir((await ver(p)).pedido === 3, 'Perguntar durante o ditado enviou duas vezes');
}

async function rascunho(p, conferir) {
  await p.page.fill('.bv2Campo', RASCUNHO);
  await abrirMicrofone(p); await falar(p, ['como está', false]);
  let v = await ver(p);
  conferir(v.campo === RASCUNHO && !v.travado && v.falada === 'Você falou: como está' && v.faladaTravada && /Ouvindo/.test(v.status), 'ao vivo com rascunho: ' + JSON.stringify(v));
  await foto(p, 'ditado_com_rascunho');
  await falar(p, [FALADA, true]);
  await ate(async () => (await ver(p)).microfone === null, 'o fim do ditado');
  v = await ver(p);
  conferir(v.campo === RASCUNHO && v.falada === 'Você falou: ' + FALADA && !v.faladaTravada && v.pedido === 0, 'a falada deveria esperar: ' + JSON.stringify(v));
  // com uma falada esperando, o microfone não abre outro ditado: ela só sai por Enviar ou Descartar
  await tocarBloqueado(p, '.bv2Mic'); await esperar(300);
  v = await ver(p); conferir(v.falada === 'Você falou: ' + FALADA && v.campo === RASCUNHO && v.sessoes === 1 && v.microfone === null && /Envie ou descarte/.test(v.status), 'a falada que esperava deveria ficar: ' + JSON.stringify(v));
  await tocar(p, '.bv2Falada button:nth-of-type(1)'); await respondeu(p);
  v = await ver(p); conferir(v.pergunta === FALADA && v.pedido === 1 && v.campo === RASCUNHO && v.falada === null, 'depois de enviar: ' + JSON.stringify(v));
  // falha no meio, com rascunho: o que foi ouvido espera, e também não pode ser trocado; Descartar libera o microfone
  await abrirMicrofone(p); await falar(p, ['ranking de', false]); await falhar(p, 'audio-capture');
  await tocarBloqueado(p, '.bv2Mic'); await esperar(300);
  v = await ver(p); conferir(v.falada === 'Você falou: ranking de' && v.sessoes === 2 && v.pedido === 1, 'depois da falha: ' + JSON.stringify(v));
  await tocar(p, '.bv2Falada button:nth-of-type(2)'); await abrirMicrofone(p);
  conferir((await ver(p)).sessoes === 3, 'descartada, o microfone deveria abrir'); await p.page.keyboard.press('Escape');
}

async function cancelar(p, conferir) {
  await abrirMicrofone(p); await falar(p, [FALADA, true]);
  await p.page.evaluate(() => { const s = window.__sr.atual; window.__atrasados = [s.onresult, s.onend]; });
  await p.page.keyboard.press('Escape');
  await p.page.evaluate((t) => { const [r, f] = window.__atrasados; r({ results: [Object.assign([{ transcript: t }], { isFinal: true })] }); f(); }, FALADA);
  await esperar(2200);
  const v = await ver(p);
  conferir(v.pedido === 0 && v.campo === '' && v.microfone === null && v.estado === 'PRONTO' && !v.travado, 'Esc deveria só desistir: ' + JSON.stringify(v));
  await abrirMicrofone(p); await falar(p, [FALADA, true]); await tocar(p, '.bv2Acoes button:last-child'); await esperar(300);
  conferir(await p.page.evaluate(() => !document.querySelector('#bv2Raiz') && window.__sr.atual.estado === 'abortado'), 'fechar deveria soltar o reconhecimento');
}

/* O navegador retira o trecho provisório: some da tela e não vira pergunta. */
async function retirado(p, conferir) {
  await abrirMicrofone(p); await falar(p, ['ranking de lojas', false]); await falar(p);
  let v = await ver(p); conferir(v.campo === '' && v.microfone === 'OUVINDO', 'o trecho retirado ficou na tela: ' + JSON.stringify(v));
  await esperar(3300); conferir((await ver(p)).microfone === 'OUVINDO', 'o silêncio do trecho retirado encerrou o ditado');
  await tocar(p, '.bv2Mic'); await ate(async () => (await ver(p)).microfone === null, 'o fim do ditado');
  v = await ver(p); conferir(v.pedido === 0 && /Não ouvi/.test(v.status), 'enviou o que foi retirado: ' + JSON.stringify(v));
}

async function umaVoz(p, conferir) {
  await tocar(p, '.bv2Ouvir'); await p.page.fill('.bv2Campo', FALADA); await tocar(p, '.bv2Enviar'); await respondeu(p);
  await ate(async () => (await ver(p)).tocando, 'a narração');
  await abrirMicrofone(p);
  conferir((await p.page.evaluate(() => window.__sr.tocandoAoAbrir)).join() === 'false', 'a narração deveria parar antes de o reconhecimento abrir');
  // a resposta de uma sugestão não narra por cima; aqui, religar o Ouvir também não
  await tocar(p, '.bv2Ouvir'); await tocar(p, '.bv2Ouvir'); await esperar(400);
  conferir(!(await ver(p)).tocando && p.voz.length === 1, 'narrou durante o ditado: ' + p.voz.join());
  await falar(p, ['ranking de lojas em dezembro', true]);
  await ate(async () => (await ver(p)).tocando, 'a narração da resposta nova'); conferir(p.voz.join() === 'falar,falar', 'pedidos de voz: ' + p.voz.join());
}

async function erros(p, conferir) {
  for (const [erro, padrao] of [['not-allowed', /microfone está bloqueado/], ['audio-capture', /ausente ou em uso/], ['no-speech', /Não ouvi/]]) {
    await abrirMicrofone(p); await falhar(p, erro);
    const v = await ver(p); conferir(padrao.test(v.status) && v.microfone === null && v.pedido === 0, erro + ': ' + v.status);
  }
  await abrirMicrofone(p); await falar(p, ['como está o', false]); await falhar(p, 'network');
  let v = await ver(p);
  conferir(/reconhecimento de fala do navegador está sem conexão/.test(v.status) && v.campo === 'como está o' && !v.travado && v.pedido === 0, 'rede: ' + JSON.stringify(v));
  await foto(p, 'erro_do_reconhecimento');
  // o próximo toque grava; o servidor diz que a cota acabou
  p.falhaVoz = 'COTA'; const sessoes = v.sessoes;
  await tocar(p, '.bv2Mic'); await ate(async () => /Gravando/.test((await ver(p)).status), 'a gravação'); await esperar(300);
  await p.page.clock.setFixedTime(new Date('2026-12-31T12:00:05')); await tocar(p, '.bv2Mic');
  await ate(async () => /transcrição falhou: a cota do ElevenLabs acabou/.test((await ver(p)).status), 'o motivo da transcrição');
  v = await ver(p); conferir(v.sessoes === sessoes && p.voz.join() === 'transcrever', 'deveria ter gravado: ' + p.voz.join());
  p.falhaVoz = 'CHAVE_RECUSADA'; await tocar(p, '.bv2Ouvir'); await p.page.fill('.bv2Campo', FALADA); await tocar(p, '.bv2Enviar'); await respondeu(p);
  await ate(async () => /narração falhou: o ElevenLabs recusou a chave/.test((await ver(p)).status), 'o motivo da narração');
}

/* Pergunta ao Chrome qual fonte desenhou cada caractere: o % sai da IBM Plex e o resto da Titillium, em todo lugar. */
async function porcento(p, conferir) {
  await p.page.fill('.bv2Campo', FALADA); await tocar(p, '.bv2Enviar'); await respondeu(p); await esperar(800);
  const cdp = await p.contexto.newCDPSession(p.page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  await p.page.evaluate(() => {
    const anda = document.createTreeWalker(document.querySelector('#bv2Raiz'), NodeFilter.SHOW_TEXT), nos = [];
    while (anda.nextNode()) if (anda.currentNode.data.includes('%') && anda.currentNode.parentElement.checkVisibility()) nos.push(anda.currentNode.parentElement);
    nos.forEach((n) => n.setAttribute('data-porcento', ''));
  });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-porcento]' });
  conferir(nodeIds.length > 5, 'poucos % na tela: ' + nodeIds.length);
  for (const nodeId of nodeIds) {
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId }), nomes = fonts.map((f) => f.familyName);
    conferir(nomes.some((n) => /Plex/.test(n)) && nomes.some((n) => /Titillium/.test(n)), 'fontes de um %: ' + nomes.join());
  }
  await cdp.detach(); await foto(p, 'porcento');
}

await Promise.all(TAMANHOS.flatMap((t) => [
  cenario('ao vivo', t, aoVivo), cenario('rascunho', t, rascunho), cenario('cancelar', t, cancelar), cenario('retirado', t, retirado), cenario('uma voz', t, umaVoz), cenario('erros', t, erros), cenario('porcento', t, porcento)
]));
if (!Object.keys(resultado).length && !falhas.length) falhas.push('nenhum cenário rodou');
await navegador.close();
console.log(JSON.stringify({ codigo: REF || 'pasta de trabalho', passou: !falhas.length, cenarios: resultado, falhas }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
