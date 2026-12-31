/* Rodada 6 da v2, no navegador de verdade: junto de cada variação, pequeno e neutro, o valor do período anterior.
   Celular (390x844, com toque: abaixo do %), 1600x900 e 3440x1440. O portal sobe no endereço de homologação, mas TODO
   pedido é respondido aqui, com fixture sintética: nada sai para a internet.

   node tests/brabus-v2/e2e-rodada6.mjs                 código da pasta
   node tests/brabus-v2/e2e-rodada6.mjs --ref 81b25d8   código daquele commit (deve falhar)
   node tests/brabus-v2/e2e-rodada6.mjs --so grupo      só os cenários cujo nome casa

   PLAYWRIGHT_CORE (pasta do pacote) e CHROME (executável) trocam os caminhos padrão. Sai com código 1 se algo falhar. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opcao = (nome) => { const i = process.argv.indexOf(nome); return i < 0 ? null : process.argv[i + 1]; };
const REF = opcao('--ref'), SO = opcao('--so');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const BASE = 'https://luisgamadio-spec.github.io/portal-fi-v2-homolog/';
const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/brabus-v2/fixtures/kimi_fixture_sintetica.json'), 'utf8')).rpcs;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const TAMANHOS = [['390x844', 390, 844, true], ['1600x900', 1600, 900, false], ['3440x1440', 3440, 1440, false]];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function lerArquivo(arquivo) {
  if (arquivo.endsWith('config.local.js')) return null; // pode ter credencial de verdade: nunca é servida
  if (REF) { try { return execFileSync('git', ['show', REF + ':' + arquivo], { cwd: RAIZ, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return null; } }
  const p = path.join(RAIZ, arquivo);
  return p.startsWith(RAIZ + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null;
}

/* Login fictício. */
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
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || undefined, headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND']
});

async function abrirPortal([, width, height, toque]) {
  const contexto = await navegador.newContext({ viewport: { width, height }, isMobile: toque, hasTouch: toque });
  await contexto.addInitScript(preparar);
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00')); // só a data; os temporizadores correm normalmente
  const p = { page, contexto, toque, erros: [] };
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
    if (rpc) return json(FIXTURE[rpc][corpo.p_start.startsWith('2026-11') ? 'anterior' : 'atual']); // outubro repete dezembro: difere de novembro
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

/* Cada variação na tela, com o valor anterior ao lado: texto, posição, tamanho e cor. */
const ver = (p) => p.page.evaluate(() => {
  const raiz = document.querySelector('#bv2Raiz'), txt = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const forma = (n) => { const r = n.getBoundingClientRect(), c = getComputedStyle(n); return { x: r.left, dir: r.right, topo: r.top, base: r.bottom, corpo: parseFloat(c.fontSize), cor: c.color }; };
  return {
    estado: window.NX_BRABUS_V2.estado().nome, heroi: txt(raiz.querySelector('.bv2VariacaoContra')),
    itens: [...raiz.querySelectorAll('.bv2Kpi, .bv2Linha')].filter((n) => n.querySelector('.bv2Sinal')).map((n) => {
      const a = n.querySelector('.bv2Anterior'), s = n.querySelector('.bv2Sinal > span:last-child');
      return { onde: txt(n.querySelector('dt, .bv2LinhaNome')), kpi: n.matches('.bv2Kpi'), variacao: txt(s), anterior: txt(a), caixa: forma(n), a: a && forma(a), s: forma(s) };
    }),
    neutro: getComputedStyle(raiz.querySelector('.bv2Titulo') || raiz).color,
    vaza: [...document.querySelectorAll('#bv2Raiz, .bv2Doca, .bv2Painel, .bv2Painel *:not(.bv2SoLeitor)')].filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map((n) => n.className)
  };
});
const tocar = (p, s) => (p.toque ? p.page.tap(s) : p.page.click(s));
const respondeu = (p) => ate(async () => (await ver(p)).estado === 'RESPOSTA', 'a resposta');

const resultado = {}, falhas = [];
async function cenario(nome, tamanho, roteiro) {
  nome += ' ' + tamanho[0];
  if (SO && !nome.includes(SO)) return;
  const conferir = (ok, mensagem) => { if (!ok) falhas.push(nome + ': ' + mensagem); };
  let p = null;
  try {
    p = await abrirPortal(tamanho);
    await roteiro(p, conferir);
    const fim = await ver(p);
    conferir(!fim.vaza.length, 'vaza na horizontal: ' + fim.vaza.join(', '));
    conferir(!p.erros.length, 'erro na página: ' + p.erros[0]);
    resultado[nome] = 'rodou até o fim';
  } catch (erro) { conferir(false, erro.message.split('\n')[0]); }
  if (p) await p.contexto.close();
}

const roteiro = (pergunta, mes, nomeMes, cartoes) => async (p, conferir) => {
  await p.page.fill('.bv2Campo', pergunta); await tocar(p, '.bv2Enviar'); await respondeu(p); await esperar(1200);
  const v = await ver(p);
  conferir(new RegExp('^vs\\. ' + nomeMes + ' \\(R\\$ [\\d.]+,\\d\\d\\)$').test(v.heroi), 'herói: ' + v.heroi);
  const kpis = v.itens.filter((i) => i.kpi), linhas = v.itens.filter((i) => !i.kpi);
  conferir(kpis.map((k) => k.onde).join() === cartoes.join() && linhas.length > 0, 'cartões: ' + kpis.map((k) => k.onde).join() + '; linhas: ' + linhas.length);
  for (const i of v.itens) {
    conferir(i.anterior.startsWith(mes + ': ') && /\d/.test(i.anterior), i.onde + ' sem o valor anterior: "' + i.anterior + '"');
    if (!i.a) continue;
    conferir(i.a.cor === v.neutro, i.onde + ': cor ' + i.a.cor);
    conferir(i.a.corpo >= 13 && i.a.corpo < i.s.corpo, i.onde + ': corpo ' + i.a.corpo + ' contra ' + i.s.corpo);
    conferir(i.a.x >= i.caixa.x && i.a.dir <= i.caixa.dir && i.a.base <= i.caixa.base, i.onde + ': sai do cartão');
    conferir(i.a.topo >= i.s.base - 4 || i.a.x >= i.s.dir, i.onde + ': por cima do %');
    if (p.toque) conferir(i.a.topo >= i.s.base - 4, i.onde + ': no celular fica abaixo do %');
  }
};
const ECLIPSE = ['Vendas', 'Financiamentos', 'Penetração (share)', 'Ticket médio'], GRUPO = ['Vendas', 'Financiamentos', 'Penetração (share)', 'Seguro (SPF)'];
await Promise.all(TAMANHOS.flatMap((t) => [
  cenario('eclipse', t, roteiro('como está o Eclipse em dezembro', 'nov', 'novembro', ECLIPSE)),
  cenario('grupo', t, roteiro('como está o grupo em dezembro', 'nov', 'novembro', GRUPO)),
  cenario('novembro', t, roteiro('como está o grupo em novembro', 'out', 'outubro', GRUPO))
]));
if (!Object.keys(resultado).length && !falhas.length) falhas.push('nenhum cenário rodou');
await navegador.close();
console.log(JSON.stringify({ codigo: REF || 'pasta de trabalho', passou: !falhas.length, cenarios: resultado, falhas }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
