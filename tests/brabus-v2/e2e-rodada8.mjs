/* Rodada 8 da v2, no navegador: estados sem gráfico ficam vivos, o gráfico segue sutil e o logo entra no ciclo.
   3D e 2D, desktop 3440x1440 e celular 390x844, além de prefers-reduced-motion. Dados sintéticos.

   node tests/brabus-v2/e2e-rodada8.mjs
   node tests/brabus-v2/e2e-rodada8.mjs --so celular

   PLAYWRIGHT_CORE e CHROME trocam os caminhos padrão. Sai com código 1 se algo falhar. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opcao = (nome) => { const i = process.argv.indexOf(nome); return i < 0 ? null : process.argv[i + 1]; };
const SO = opcao('--so');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const BASE = 'https://luisgamadio-spec.github.io/portal-fi-v2-homolog/';
const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/brabus-v2/fixtures/kimi_fixture_sintetica.json'), 'utf8')).rpcs;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.bin': 'application/octet-stream' };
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
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || undefined, headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--host-resolver-rules=MAP * ~NOTFOUND']
});

async function abrirPortal({ tela, toque = false, reduzido = false, leve = false, atrasar = 0 } = {}) {
  const contexto = await navegador.newContext({
    viewport: tela, isMobile: toque, hasTouch: toque,
    reducedMotion: reduzido ? 'reduce' : 'no-preference'
  });
  await contexto.addInitScript(preparar, 'MASTER');
  await contexto.addInitScript((modo) => { try { localStorage.setItem('brv2_modo_leve', modo); } catch (e) { /* sem armazenamento */ } }, leve ? '1' : '0');
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00'));
  const p = { page, contexto, erros: [], atrasar };
  page.on('pageerror', (e) => p.erros.push(e.message));
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  await contexto.route(/^https?:/, async (route) => {
    const req = route.request(), url = req.url();
    const json = (corpo) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(corpo) }).catch(() => {});
    if (url.startsWith(BASE)) {
      const arquivo = decodeURIComponent(new URL(url).pathname.slice(new URL(basePath()).pathname.length)) || 'index.html', corpo = lerArquivo(arquivo);
      return route.fulfill({ status: corpo ? 200 : 404, contentType: TIPOS[path.extname(arquivo)] || 'application/octet-stream', body: corpo || '' }).catch(() => {});
    }
    if (!/\.supabase\.co\//.test(url)) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let corpo = {}; try { corpo = JSON.parse(req.postData() || '{}'); } catch (e) { /* sem corpo */ }
    const rpc = (url.match(/\/rest\/v1\/rpc\/(operational_(?:model_)?metrics)\b/) || [])[1];
    if (rpc) {
      if (p.atrasar) await esperar(p.atrasar);
      return json(FIXTURE[rpc][String(corpo.p_start || '').startsWith('2026-12') ? 'atual' : 'anterior']);
    }
    const funcao = (url.match(/\/functions\/v1\/(brabus-v2-voz-2|brabus-v2-voz|resultado-mes-v2)\b/) || [])[1];
    if (funcao) return json({ audio_base64: '', mime: 'audio/wav' });
    return json({});
  });
  await page.goto(BASE + '#/resultado-mes', { waitUntil: 'load' });
  await page.waitForFunction(() => window.NX_AUTH_CORE && window.NX_AUTH_CORE.getState() === 'AUTHORIZED');
  return p;
}

function basePath() { return BASE; }

async function ate(condicao, oque, ms = 14000) {
  for (const fim = Date.now() + ms; Date.now() < fim;) { if (await condicao()) return; await esperar(25); }
  throw new Error('não aconteceu: ' + oque);
}

const retrato = (p) => p.page.evaluate(() => ({
  estado: window.NX_BRABUS_V2.estado() && window.NX_BRABUS_V2.estado().nome,
  leve: !!(window.NX_BRABUS_V2.estado() || {}).leve,
  animando: window.NX_BRABUS_V2.animando(),
  respostas: document.querySelectorAll('.bv2Heroi').length,
  mensagem: (document.querySelector('.bv2Mensagem') || {}).textContent || '',
  imagens: document.querySelectorAll('#bv2Raiz img').length,
  modo: (document.querySelector('#bv2Raiz') || {}).getAttribute?.('data-modo') || ''
}));

async function fotoPalco(p) {
  const caixa = await p.page.locator('.bv2Palco').boundingBox();
  return p.page.screenshot({ clip: caixa });
}

async function diferenca(p, a, b) {
  return p.page.evaluate(async ([a64, b64]) => {
    const ler = (b64) => new Promise((ok, falha) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        ok(ctx.getImageData(0, 0, c.width, c.height).data);
      };
      img.onerror = () => falha(new Error('png'));
      img.src = 'data:image/png;base64,' + b64;
    });
    const [da, db] = await Promise.all([ler(a64), ler(b64)]);
    const n = Math.min(da.length, db.length);
    let d = 0;
    for (let i = 0; i < n; i++) d += Math.abs(da[i] - db[i]);
    return d / n;
  }, [a.toString('base64'), b.toString('base64')]);
}

async function doisQuadros(p) {
  const um = await fotoPalco(p);
  await esperar(1000);
  const dois = await fotoPalco(p);
  return diferenca(p, um, dois);
}

async function garantirModo(p, leve) {
  await p.page.waitForSelector('#bv2Raiz[data-estado=PRONTO]');
  const atual = await retrato(p);
  if (!!atual.leve !== !!leve) {
    await p.page.click('.bv2Leve');
    await ate(async () => (await retrato(p)).leve === !!leve, 'alternar para ' + (leve ? '2D' : '3D'));
    await esperar(400);
  }
}

async function perguntar(p, texto) {
  await p.page.fill('.bv2Campo', texto);
  await p.page.click('.bv2Enviar');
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

async function percorrer(p, conferir, { leve, reduzido }) {
  await garantirModo(p, leve);
  const visto = {};
  const vivo = async (chave, minimo) => {
    const a = await retrato(p);
    conferir(a.imagens === 0, chave + ': o logo não pode aparecer como imagem');
    if (reduzido) {
      conferir(a.animando === false, chave + ': movimento reduzido deveria parar');
      const delta = await doisQuadros(p);
      conferir(delta < 0.2, chave + ': mexeu com movimento reduzido: ' + delta.toFixed(3));
      visto[chave] = { animando: a.animando, delta: Number(delta.toFixed(3)), estado: a.estado };
      return;
    }
    conferir(a.animando === true, chave + ': a cena deveria estar viva');
    const delta = await doisQuadros(p);
    conferir(delta > minimo, chave + ': quadros iguais em 1 s: ' + delta.toFixed(3));
    visto[chave] = { animando: a.animando, delta: Number(delta.toFixed(3)), estado: a.estado, leve: a.leve };
  };

  await esperar(reduzido ? 600 : 4200);
  await vivo('abertura', 0.25);

  p.atrasar = 2500;
  // setembro não entra na pré-busca dos três meses: a consulta espera e o analisando fica visível
  await perguntar(p, 'ranking de lojas em setembro');
  await ate(async () => (await retrato(p)).estado === 'BUSCANDO', 'analisando');
  await esperar(500);
  await vivo('analisando', 0.2);
  await ate(async () => (await retrato(p)).estado === 'RESPOSTA', 'resposta do ranking');
  p.atrasar = 0;
  await esperar(1200);
  await vivo('grafico', reduzido ? 0 : 0.08);

  await perguntar(p, 'teste');
  await ate(async () => (await retrato(p)).estado === 'DUVIDA', 'dúvida');
  await esperar(700);
  const duvida = await retrato(p);
  conferir(/Não reconheci/.test(duvida.mensagem), 'mensagem da dúvida: ' + duvida.mensagem);
  await vivo('duvida', 0.2);

  await perguntar(p, 'qual o salário do vendedor');
  await ate(async () => (await retrato(p)).estado === 'RECUSA', 'recusa');
  await esperar(700);
  await vivo('recusa', 0.2);

  const modoAntes = (await retrato(p)).leve;
  await p.page.click('.bv2Leve');
  await ate(async () => (await retrato(p)).leve !== modoAntes, 'troca de modo');
  await esperar(500);
  const depois = await retrato(p);
    conferir(depois.estado === 'RECUSA', 'a troca de modo perdeu o estado: ' + depois.estado);
  if (!reduzido) conferir(depois.animando === true, 'depois da troca a forma deveria seguir viva');
  visto.troca = { de: modoAntes, para: depois.leve, estado: depois.estado, animando: depois.animando };
  if (!reduzido) {
    await p.page.emulateMedia({ reducedMotion: 'reduce' });
    await esperar(200);
    const parado = await retrato(p);
    conferir(parado.animando === false, 'ao ligar movimento reduzido a cena deveria parar');
    await p.page.emulateMedia({ reducedMotion: 'no-preference' });
    await esperar(200);
    const vivoDeNovo = await retrato(p);
    conferir(vivoDeNovo.animando === true, 'ao desligar movimento reduzido a cena deveria voltar a viver');
    visto.movimento = { parado: parado.animando, vivo: vivoDeNovo.animando };
  }
  return visto;
}

const DESKTOP = { width: 3440, height: 1440 };
const CELULAR = { width: 390, height: 844 };

await cenario('desktop 3D', { tela: DESKTOP, leve: false }, (p, c) => percorrer(p, c, { leve: false, reduzido: false }));
await cenario('desktop 2D', { tela: DESKTOP, leve: true }, (p, c) => percorrer(p, c, { leve: true, reduzido: false }));
await cenario('celular 3D', { tela: CELULAR, toque: true, leve: false }, (p, c) => percorrer(p, c, { leve: false, reduzido: false }));
await cenario('celular 2D', { tela: CELULAR, toque: true, leve: true }, (p, c) => percorrer(p, c, { leve: true, reduzido: false }));
await cenario('reduzido desktop', { tela: DESKTOP, reduzido: true }, (p, c) => percorrer(p, c, { leve: true, reduzido: true }));
await cenario('reduzido celular', { tela: CELULAR, toque: true, reduzido: true }, (p, c) => percorrer(p, c, { leve: true, reduzido: true }));

if (!Object.keys(resultado).length && !falhas.length) falhas.push('nenhum cenário rodou');
await navegador.close();
console.log(JSON.stringify({ passou: !falhas.length, cenarios: resultado, falhas }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
