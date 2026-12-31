/* Rodada 7 da v2, no navegador de verdade: a abertura mostra uma forma abstrata em movimento e o convite,
   sem resposta e sem voz. O texto some quando a pessoa pergunta. Dados sintéticos: nada sai para a internet.

   node tests/brabus-v2/e2e-rodada7-abertura.mjs
   node tests/brabus-v2/e2e-rodada7-abertura.mjs --so celular

   PLAYWRIGHT_CORE (pasta do pacote) e CHROME (executável) trocam os caminhos padrão. Sai com código 1 se algo falhar. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opcao = (nome) => { const i = process.argv.indexOf(nome); return i < 0 ? null : process.argv[i + 1]; };
const SO = opcao('--so');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const BASE = 'https://luisgamadio-spec.github.io/portal-fi-v2-homolog/';
const PRODUCAO = 'https://brabus.blistiq.com.br/';
const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/brabus-v2/fixtures/kimi_fixture_sintetica.json'), 'utf8')).rpcs;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.bin': 'application/octet-stream' };
const CONVITE = 'Faça sua pergunta ou peça um relatório';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function lerArquivo(arquivo) {
  if (arquivo.endsWith('config.local.js')) return null;
  const p = path.join(RAIZ, arquivo);
  return p.startsWith(RAIZ + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null;
}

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
  window.__som = { plays: 0 };
  const tocar = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__som.plays += 1; return tocar.apply(this, arguments); };
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || undefined, headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--host-resolver-rules=MAP * ~NOTFOUND']
});

async function abrirPortal({ base = BASE, perfil = 'MASTER', tela = { width: 1600, height: 900 }, toque = false, reduzido = false, leve = false } = {}) {
  const contexto = await navegador.newContext({
    viewport: tela, isMobile: toque, hasTouch: toque,
    reducedMotion: reduzido ? 'reduce' : 'no-preference'
  });
  await contexto.addInitScript(preparar, perfil);
  if (leve) await contexto.addInitScript(() => { try { localStorage.setItem('brv2_modo_leve', '1'); } catch (e) { /* sem armazenamento */ } });
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00'));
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
    if (!/\.supabase\.co\//.test(url)) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let corpo = {}; try { corpo = JSON.parse(req.postData() || '{}'); } catch (e) { /* sem corpo */ }
    const rpc = (url.match(/\/rest\/v1\/rpc\/(operational_(?:model_)?metrics)\b/) || [])[1];
    if (rpc) return json(FIXTURE[rpc][corpo.p_start.startsWith('2026-12') ? 'atual' : 'anterior']);
    const funcao = (url.match(/\/functions\/v1\/(brabus-v2-voz|resultado-mes-v2)\b/) || [])[1];
    if (funcao) { p.tts.push(funcao + ' ' + corpo.acao); return json({ audio_base64: '', mime: 'audio/wav' }); }
    return json({});
  });
  await page.goto(base + '#/resultado-mes', { waitUntil: 'load' });
  await page.waitForFunction(() => window.NX_AUTH_CORE && window.NX_AUTH_CORE.getState() === 'AUTHORIZED');
  return p;
}

async function ate(condicao, oque, ms = 12000) {
  for (const fim = Date.now() + ms; Date.now() < fim;) { if (await condicao()) return; await esperar(25); }
  throw new Error('não aconteceu: ' + oque);
}

const retrato = (p) => p.page.evaluate((texto) => {
  const convite = document.querySelector('.bv2Convite');
  const estilo = convite ? getComputedStyle(convite) : null;
  return {
    estado: window.NX_BRABUS_V2.estado() && window.NX_BRABUS_V2.estado().nome,
    ouvir: !!(window.NX_BRABUS_V2.estado() || {}).ouvir,
    respostas: document.querySelectorAll('.bv2Heroi').length,
    telas: document.querySelectorAll('#bv2Raiz').length,
    convite: convite && !convite.hidden ? convite.textContent : '',
    fonte: estilo && estilo.fontFamily,
    cor: estilo && estilo.color,
    fundo: getComputedStyle(document.querySelector('#bv2Raiz')).backgroundColor,
    raio: estilo && estilo.borderRadius,
    tamanho: estilo && parseFloat(estilo.fontSize),
    linhas: convite ? Math.round(convite.getBoundingClientRect().height / parseFloat(estilo.lineHeight)) : 0,
    largura: convite ? convite.scrollWidth : 0,
    animando: window.NX_BRABUS_V2.animando(),
    leve: !!(window.NX_BRABUS_V2.estado() || {}).leve,
    plays: window.__som.plays,
    texto
  };
}, CONVITE);

const coresDoPalco = (p) => p.page.evaluate(() => {
  const canvas = document.querySelector('.bv2Canvas');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return null;
  const dados = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let vermelho = 0, neutro = 0;
  for (let i = 0; i < dados.length; i += 16) {
    if (dados[i + 3] < 40) continue;
    const r = dados[i], g = dados[i + 1], b = dados[i + 2];
    if (r > g + 30 && r > b + 30) vermelho += 1;
    else if (Math.max(r, g, b) - Math.min(r, g, b) <= 24) neutro += 1;
  }
  const total = vermelho + neutro;
  return { vermelho, neutro, fracao: total ? vermelho / total : 0 };
});

async function fotoPalco(p) {
  const caixa = await p.page.locator('.bv2Palco').boundingBox();
  return p.page.screenshot({ clip: caixa });
}

function diferenca(a, b) {
  const n = Math.min(a.length, b.length);
  let d = 0;
  for (let i = 0; i < n; i++) d += Math.abs(a[i] - b[i]);
  return d / n;
}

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

async function aberturaViva(p, conferir) {
  await p.page.waitForSelector('#bv2Raiz[data-estado=PRONTO]');
  await esperar(800);
  const a = await retrato(p);
  conferir(a.telas === 1 && a.estado === 'PRONTO', 'estado ' + a.estado);
  conferir(a.respostas === 0, 'abriu com resposta');
  conferir(!a.ouvir && a.plays === 0 && p.tts.length === 0, 'abriu com voz: ' + JSON.stringify({ ouvir: a.ouvir, plays: a.plays, tts: p.tts }));
  conferir(a.convite === CONVITE, 'convite: ' + a.convite);
  conferir(/Titillium Web/.test(a.fonte || ''), 'fonte ' + a.fonte);
  conferir(a.fundo === 'rgb(10, 10, 10)', 'fundo ' + a.fundo);
  conferir(a.raio === '0px', 'convite com pílula: ' + a.raio);
  conferir(a.animando === true, 'a forma deveria estar em movimento');
  const celular = (p.page.viewportSize() || {}).width < 500;
  if (celular) {
    conferir(a.tamanho >= 18, 'convite pequeno no celular: ' + a.tamanho);
  } else {
    conferir(a.tamanho >= 24 && a.tamanho <= 28, 'convite fora de 24–28 px: ' + a.tamanho);
    conferir(a.linhas === 1, 'convite em ' + a.linhas + ' linhas no desktop');
  }
  if (a.leve) {
    const cores = await coresDoPalco(p);
    conferir(cores && cores.fracao >= 0.08 && cores.fracao <= 0.28, 'vermelho no modo leve: ' + JSON.stringify(cores));
    conferir(cores && cores.neutro > cores.vermelho * 2, 'a forma leve deveria ser majoritariamente neutra: ' + JSON.stringify(cores));
  }
  const um = await fotoPalco(p);
  await esperar(900);
  const dois = await fotoPalco(p);
  const delta = diferenca(um, dois);
  conferir(delta > 0.4, 'a forma não se mexeu entre dois momentos: ' + delta.toFixed(3));
  await p.page.fill('.bv2Campo', 'ranking de lojas em dezembro');
  await p.page.click('.bv2Enviar');
  await ate(async () => (await retrato(p)).convite === '', 'o convite sumir');
  await ate(async () => (await retrato(p)).estado === 'RESPOSTA', 'a resposta');
  const d = await retrato(p);
  conferir(d.respostas === 1 && d.convite === '', 'depois da pergunta: ' + JSON.stringify({ respostas: d.respostas, convite: d.convite }));
  if (d.leve) {
    await esperar(1100);
    const noGrafico = await coresDoPalco(p);
    conferir(noGrafico && noGrafico.fracao < 0.03, 'o gráfico manteve vermelho: ' + JSON.stringify(noGrafico));
  }
  return { modoLeve: a.leve, delta: Number(delta.toFixed(3)), animando: a.animando, tamanho: a.tamanho, linhas: a.linhas };
}

await cenario('abertura 1600', { tela: { width: 1600, height: 900 } }, aberturaViva);
await cenario('abertura celular', { tela: { width: 390, height: 844 }, toque: true }, aberturaViva);
await cenario('modo leve', { tela: { width: 1600, height: 900 }, leve: true }, async (p, conferir) => {
  const r = await aberturaViva(p, conferir);
  conferir(r.modoLeve === true, 'deveria estar no modo leve');
  return r;
});
await cenario('movimento reduzido', { tela: { width: 1600, height: 900 }, reduzido: true }, async (p, conferir) => {
  await p.page.waitForSelector('#bv2Raiz[data-estado=PRONTO]');
  await esperar(800);
  const a = await retrato(p);
  conferir(a.convite === CONVITE && a.respostas === 0 && !a.ouvir && p.tts.length === 0, 'abertura com movimento reduzido');
  conferir(a.animando === false, 'com movimento reduzido a forma deveria ficar parada');
  const um = await fotoPalco(p);
  await esperar(900);
  const dois = await fotoPalco(p);
  const delta = diferenca(um, dois);
  conferir(delta < 0.15, 'a forma se mexeu com movimento reduzido: ' + delta.toFixed(3));
  return { delta: Number(delta.toFixed(3)), leve: a.leve };
});
await cenario('produção intacta', { base: PRODUCAO }, async (p, conferir) => {
  await esperar(2500);
  const v = await p.page.evaluate(() => ({
    ambiente: window.NX_ENVIRONMENT.name,
    v2: document.querySelectorAll('#bv2Raiz').length,
    v1: document.querySelectorAll('.bcOverlay').length
  }));
  conferir(v.ambiente === 'AUTHORIZED_PRODUCTION', 'ambiente ' + v.ambiente);
  conferir(v.v2 === 0, 'a v2 abriu em produção');
  return v;
});

if (!Object.keys(resultado).length && !falhas.length) falhas.push('nenhum cenário rodou');
await navegador.close();
console.log(JSON.stringify({ passou: !falhas.length, cenarios: resultado, falhas }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
