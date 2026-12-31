/* Homologação simulada com as RPCs sintéticas da rodada 6, sem rede. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const BASE = 'https://luisgamadio-spec.github.io/portal-fi-v2-homolog/';
const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/brabus-v2/fixtures/kimi_fixture_sintetica.json'), 'utf8')).rpcs;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const TAMANHOS = [['390x844', 390, 844, true], ['1600x900', 1600, 900, false], ['3440x1440', 3440, 1440, false]];

function lerArquivo(arquivo) {
  if (arquivo.endsWith('config.local.js')) return null; // pode ter credencial de verdade: nunca é servida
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

const perguntas = ['como está o Eclipse em dezembro', 'como está o grupo em novembro',
  'ranking de lojas em dezembro', 'análise de modelos em dezembro', 'planos em dezembro',
  'ranking de lojas em balão em dezembro', 'seguro do grupo em dezembro', 'Europa contra Alphaville em dezembro'];
try {
  for (const tamanho of TAMANHOS) {
    const { page, contexto, erros } = await abrirPortal(tamanho);
    for (const pergunta of perguntas) {
      await page.fill('.bv2Campo', pergunta);
      await page.click('.bv2Enviar');
      await page.waitForFunction((q) => {
        const e = window.NX_BRABUS_V2.estado();
        return e.nome === 'RESPOSTA' && e.pergunta === q;
      }, pergunta);
      const resultado = await page.evaluate((mes) => {
        const linhas = [...document.querySelectorAll('.bv2Linha')];
        const dados = window.NX_BRABUS_V2.estado().tela.detalhes.flatMap((b) => b.linhas);
        const falhas = [];
        let vistos = 0;
        linhas.forEach((linha, i) => {
          const caixa = linha.getBoundingClientRect();
          const medidas = [...linha.querySelectorAll('.bv2Medida')];
          if (medidas.length !== dados[i].apoio.length) falhas.push('medida ausente');
          medidas.forEach((m, j) => {
            const a = m.querySelector('.bv2ApoioAnterior'), valor = dados[i].apoioAnterior[j];
            if (!valor && !a) return;
            if (!a || a.textContent.trim() !== '(' + mes + ': ' + valor + ')') return falhas.push('anterior incorreto');
            vistos++;
            const r = a.getBoundingClientRect(), c = getComputedStyle(a);
            if (r.left < caixa.left || r.right > caixa.right || r.bottom > caixa.bottom ||
                parseFloat(c.fontSize) < 13 || parseFloat(c.fontSize) >= parseFloat(getComputedStyle(m).fontSize) ||
                c.color !== getComputedStyle(document.querySelector('.bv2Titulo')).color) falhas.push('posição, tamanho ou cor');
          });
          if (linha.scrollWidth > linha.clientWidth + 1) falhas.push('corte horizontal');
        });
        return { vistos, falhas };
      }, pergunta.includes('novembro') ? 'out' : 'nov');
      assert.deepEqual(resultado.falhas, [], pergunta);
      assert.ok(resultado.vistos, pergunta);
    }
    assert.deepEqual(erros, []);
    await contexto.close();
    console.log(tamanho[0], perguntas.length, 'cenários aprovados');
  }
} finally {
  await navegador.close();
}
