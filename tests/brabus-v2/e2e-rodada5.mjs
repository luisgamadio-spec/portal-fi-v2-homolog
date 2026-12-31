/* Rodada 5 da v2, no navegador de verdade: enviar limpa o campo e mostra "Analisando", um envio por vez, sem fileira de
   botões embaixo da resposta e com motivo claro quando a voz falha. Celular (390x844, com toque) e 3440x1440.
   No celular em pé a resposta é uma página só, que rola inteira; e a pergunta falada nunca apaga o rascunho digitado.
   O portal sobe no endereço de homologação, mas TODO pedido é respondido aqui, com fixture sintética: nada sai para a internet.

   node tests/brabus-v2/e2e-rodada5.mjs                 código da pasta
   node tests/brabus-v2/e2e-rodada5.mjs --ref 9687482   código daquele commit (deve falhar)
   node tests/brabus-v2/e2e-rodada5.mjs --so voz        só os cenários cujo nome casa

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
const TAMANHOS = [['390x844', 390, 844, true], ['3440x1440', 3440, 1440, false]];
const CELULARES = [TAMANHOS[0], ['412x915', 412, 915, true], ['360x800', 360, 800, true]];
const FALADA = 'ranking de lojas em dezembro', RASCUNHO = 'como está o Triton em nov';
const ECLIPSE = 'quantos Eclipse vendemos em dezembro';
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
  delete window.SpeechRecognition; delete window.webkitSpeechRecognition; // aqui se testa a gravação; o ditado fica em e2e-rodada7-voz.mjs
  window.__desligado = false;
  new MutationObserver(() => {
    const raiz = document.querySelector('#bv2Raiz');
    if (raiz && /desligad/i.test(raiz.innerText)) window.__desligado = true;
  }).observe(document, { childList: true, subtree: true, characterData: true });
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || undefined, headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--host-resolver-rules=MAP * ~NOTFOUND']
});

/* voz: 'fala' transcreve FALADA quando o teste soltar p.soltarVoz; '404' responde como função inexistente; 'cors' falha antes, como o navegador faz quando o OPTIONS dá 404. */
async function abrirPortal([, width, height, toque], voz) {
  const contexto = await navegador.newContext({ viewport: { width, height }, isMobile: toque, hasTouch: toque });
  await contexto.addInitScript(preparar);
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00')); // só a data; os temporizadores correm normalmente
  const p = { page, contexto, toque, erros: [], voz: [] };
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
    if (url.includes('/functions/v1/brabus-v2-voz-2')) { p.voz.push(corpo.acao); if (voz === 'fala') return new Promise((ok) => { p.soltarVoz = ok; }).then(() => json({ texto: FALADA })); return voz === 'cors' ? route.abort('failed') : json({ code: 'NOT_FOUND' }, 404); }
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

/* O que a pessoa vê agora. "À vista" = dentro da janela e por cima de tudo. */
const ver = (p) => p.page.evaluate(() => {
  const aVista = (n) => {
    if (!n || !n.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const r = n.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 20), y = r.top + Math.min(r.height / 2, 10);
    const topo = r.width && r.top >= 0 && r.bottom <= innerHeight + 1 && document.elementFromPoint(x, y);
    return !!topo && (n === topo || n.contains(topo));
  };
  const q = (s) => document.querySelector('#bv2Raiz ' + s), e = window.NX_BRABUS_V2.estado(), msg = q('.bv2Mensagem');
  return {
    estado: e.nome, pedido: e.pedidoId, campo: q('.bv2Campo').value, bloqueado: q('.bv2Enviar').disabled,
    mensagem: msg ? msg.textContent : '', mensagemAVista: aVista(msg), status: q('.bv2Status').textContent, statusAVista: aVista(q('.bv2Status')),
    ouvir: q('.bv2Ouvir').innerText.trim() + ',' + q('.bv2Ouvir').getAttribute('aria-pressed'),
    sugestoesAVista: [...document.querySelectorAll('#bv2Raiz .bv2Sugestao')].filter((n) => n.checkVisibility({ visibilityProperty: true })).length,
    botoesNaDoca: [...document.querySelectorAll('#bv2Raiz .bv2Doca button')].filter((n) => n.checkVisibility({ visibilityProperty: true })).map((n) => n.textContent || 'microfone'),
    desligado: window.__desligado || /desligad/i.test(document.querySelector('#bv2Raiz').innerText), foco: document.activeElement.className,
    vaza: [...document.querySelectorAll('#bv2Raiz, .bv2Doca, .bv2Painel, .bv2Painel *:not(.bv2SoLeitor)')].filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map((n) => n.className)
  };
});

/* Cada leitura da Análise Geral espera o teste soltar: o estado "Analisando" dura o quanto for preciso.
   Trocar o provider também esvazia o cache da v2, que é por provider; por isso se segura de novo a cada pergunta. */
const segurar = (p) => p.page.evaluate(() => {
  const real = window.__real = window.__real || window.NX_DASHBI_REAL_PROVIDER; window.__presas = [];
  const preso = (f) => (a, b) => new Promise((ok) => window.__presas.push(ok)).then(() => f(a, b));
  window.NX_DASHBI_REAL_PROVIDER = Object.assign({}, real, { loadMetrics: preso(real.loadMetrics), loadModels: preso(real.loadModels) });
});
const soltar = (p) => p.page.evaluate(() => window.__presas.splice(0).forEach((f) => f()));
const tocar = (p, s) => (p.toque ? p.page.tap(s) : p.page.click(s));
const respondeu = (p) => ate(async () => (await ver(p)).estado === 'RESPOSTA', 'a resposta');

const resultado = {}, falhas = [];
async function cenario(nome, tamanho, voz, roteiro) {
  nome += ' ' + tamanho[0];
  if (SO && !nome.includes(SO)) return;
  const conferir = (ok, mensagem) => { if (!ok) falhas.push(nome + ': ' + mensagem); };
  let p = null;
  try {
    p = await abrirPortal(tamanho, voz);
    await roteiro(p, conferir);
    const fim = await ver(p);
    conferir(!fim.desligado, 'apareceu "desligado" na tela');
    conferir(!fim.vaza.length, 'vaza na horizontal: ' + fim.vaza.join(', '));
    conferir(!p.erros.length, 'erro na página: ' + p.erros[0]);
    resultado[nome] = 'rodou até o fim';
  } catch (erro) { conferir(false, erro.message.split('\n')[0]); }
  if (p) await p.contexto.close();
}

async function envio(p, conferir) {
  const a = await ver(p);
  conferir(a.ouvir === 'Ouvir,false' && !a.status.match(/voz|microfone/i), 'abertura: ' + a.ouvir + ' / ' + a.status);
  conferir(a.sugestoesAVista === 0, 'a abertura mostra ' + a.sugestoesAVista + ' atalhos soltos');

  const formas = [
    ['botão', ECLIPSE, async () => { await p.page.fill('.bv2Campo', ECLIPSE); await tocar(p, '.bv2Enviar'); }],
    ['Enter', 'ranking de lojas em dezembro', async () => { await p.page.fill('.bv2Campo', 'ranking de lojas em dezembro'); await p.page.press('.bv2Campo', 'Enter'); }],
    ['sugestão', null, async () => {
      await tocar(p, '.bv2VerSugestoes');
      const s = await ver(p); conferir(s.sugestoesAVista >= 2, 'o toque deveria abrir as sugestões; à vista ' + s.sugestoesAVista);
      await tocar(p, '.bv2Sugestao');
    }]
  ];
  for (const [forma, texto, enviar] of formas) {
    await segurar(p);
    const antes = await ver(p);
    await enviar();
    const d = await ver(p), pergunta = texto || await p.page.evaluate(() => window.NX_BRABUS_V2.estado().pergunta);
    conferir(d.estado === 'BUSCANDO' && d.pedido === antes.pedido + 1, forma + ': não ficou em análise: ' + d.estado);
    conferir(d.campo === '', forma + ': o campo não limpou: ' + d.campo);
    conferir(d.mensagem === 'Analisando: ' + pergunta && d.mensagemAVista, forma + ': "Analisando" fora da vista: ' + d.mensagem);
    conferir(d.bloqueado, forma + ': Perguntar deveria ficar desabilitado');
    conferir(d.foco.includes(p.toque ? 'bv2Painel' : 'bv2Campo'), forma + ': foco em ' + d.foco);

    // insistir não dispara outra: Enter, clique e o envio do formulário por fora do botão
    await p.page.fill('.bv2Campo', 'como está o grupo'); await p.page.press('.bv2Campo', 'Enter');
    await p.page.evaluate(() => { document.querySelector('.bv2Enviar').click(); document.querySelector('.bv2Form').dispatchEvent(new Event('submit', { cancelable: true })); });
    const i = await ver(p);
    conferir(i.pedido === d.pedido && i.mensagem === d.mensagem, forma + ': o envio duplicado virou outra pergunta');
    conferir(i.campo === 'como está o grupo', forma + ': o rascunho digitado durante a análise se perdeu');
    await p.page.fill('.bv2Campo', '');

    await soltar(p); await respondeu(p);
    const r = await ver(p);
    conferir(!r.bloqueado && r.campo === '', forma + ': depois da resposta, bloqueado ' + r.bloqueado + ', campo "' + r.campo + '"');
    conferir(r.sugestoesAVista === 0 && r.botoesNaDoca.join() === 'Perguntas sugeridas,microfone,Perguntar', forma + ': botões embaixo da resposta: ' + r.botoesNaDoca.join());
    if (forma === 'botão') {
      const t = await p.page.evaluate(() => document.querySelector('.bv2Painel').innerText);
      for (const parte of ['Vendas', 'Receita total', 'Financiamentos', 'Penetração', 'novembro']) conferir(t.toLowerCase().includes(parte.toLowerCase()), 'Eclipse sem ' + parte);
    }
  }

  // erro também devolve o botão, com o caminho para tentar de novo
  await p.page.evaluate(() => { const f = () => Promise.reject(new Error('rede')); window.NX_DASHBI_REAL_PROVIDER = Object.assign({}, window.NX_DASHBI_REAL_PROVIDER, { loadMetrics: f, loadModels: f }); });
  await p.page.fill('.bv2Campo', ECLIPSE); await tocar(p, '.bv2Enviar');
  await ate(async () => (await ver(p)).estado === 'ERRO', 'o erro');
  const e = await ver(p);
  conferir(!e.bloqueado && e.campo === '' && e.botoesNaDoca.includes('Tentar de novo'), 'depois do erro: ' + JSON.stringify(e.botoesNaDoca));
}

async function vozForaDoAr(p, conferir) {
  const indisponivel = /servidor de voz do portal .*indisponível/;
  await tocar(p, '.bv2Ouvir');
  conferir((await ver(p)).ouvir === 'Ouvir,true', 'ligado, o Ouvir deveria indicar por aria-pressed');
  await p.page.fill('.bv2Campo', ECLIPSE); await tocar(p, '.bv2Enviar');
  await respondeu(p); await ate(async () => (await ver(p)).status, 'o motivo da falha da narração');
  const o = await ver(p);
  conferir(indisponivel.test(o.status) && o.statusAVista, 'narração: ' + o.status);
  conferir(o.ouvir === 'Ouvir,false' && o.estado === 'RESPOSTA', 'sem voz, o Ouvir solta e a resposta fica: ' + o.ouvir + ' ' + o.estado);

  await tocar(p, '.bv2Mic');
  await ate(async () => /Gravando/.test((await ver(p)).status), 'a gravação');
  await esperar(300);
  await p.page.clock.setFixedTime(new Date('2026-12-31T12:00:05')); // o relógio é fixo: a duração é dada aqui
  await tocar(p, '.bv2Mic');
  await ate(async () => indisponivel.test((await ver(p)).status), 'o motivo da falha do microfone');
  const m = await ver(p);
  conferir(m.statusAVista && !m.bloqueado && m.estado === 'RESPOSTA', 'depois do microfone: ' + JSON.stringify([m.status, m.bloqueado, m.estado]));
  conferir(p.voz.join() === 'falar,transcrever', 'pedidos de voz: ' + p.voz.join());
}

/* Rola com o dedo de verdade, do jeito que a pessoa rola: o arrasto começa em cima de `seletor`. */
async function arrastar(p, seletor, dy) {
  const { x, y } = await p.page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, seletor);
  const cdp = await p.contexto.newCDPSession(p.page);
  const toque = (type, py) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: py == null ? [] : [{ x, y: py }] });
  await toque('touchStart', y);
  for (let i = 1; i <= 10; i++) { await toque('touchMove', y - dy * i / 10); await esperar(16); }
  await esperar(100); await toque('touchEnd'); await esperar(300);
  await cdp.detach();
}

async function paginaUnica(p, conferir) {
  await p.page.fill('.bv2Campo', ECLIPSE); await tocar(p, '.bv2Enviar'); await respondeu(p); await esperar(1500);
  const medir = () => p.page.evaluate(() => {
    const q = (s) => document.querySelector('#bv2Raiz ' + s), meio = q('.bv2Meio'), m = meio.getBoundingClientRect();
    const caixa = (n) => { const r = n.getBoundingClientRect(); return { topo: r.top, base: r.bottom, dentro: r.top >= m.top - 1 && r.bottom <= m.bottom + 1 }; };
    const blocos = ['.bv2BlocoHeroi', '.bv2Kpis', '.bv2Alertas', '.bv2Palco', '.bv2Tendencia', '.bv2Detalhes'].filter(q);
    // quem prende rolagem entre um destaque e a página
    const janelinhas = [...document.querySelectorAll('#bv2Raiz .bv2Painel, #bv2Raiz .bv2Painel *:not(.bv2SoLeitor):not(.bv2Trilho)')].filter((n) => getComputedStyle(n).overflowY !== 'visible').map((n) => n.className);
    return {
      rolagem: meio.scrollTop, resta: meio.scrollHeight - meio.clientHeight - meio.scrollTop, janelinhas,
      blocos: blocos.map((s) => Object.assign({ s }, caixa(q(s)))), alertas: [...document.querySelectorAll('#bv2Raiz .bv2Alerta')].map(caixa),
      aviso: q('.bv2Mais').checkVisibility(), esmaece: getComputedStyle(q('.bv2Doca'), '::before').content !== 'none'
    };
  });
  const a = await medir();
  conferir(a.rolagem === 0 && a.resta > 8, 'a resposta deveria abrir no topo e passar da dobra: ' + a.rolagem + ', ' + a.resta);
  conferir(!a.janelinhas.length, 'há rolagem ou corte dentro da resposta: ' + a.janelinhas.join(', '));
  conferir(a.aviso && a.esmaece, 'há mais abaixo e nada avisa');
  conferir(a.alertas.length > 0 && a.blocos.length === 6, 'faltam blocos: ' + a.blocos.map((b) => b.s).join());
  a.blocos.slice(1).forEach((b, i) => conferir(b.topo >= a.blocos[i].base - 1, b.s + ' encosta em ' + a.blocos[i].s));

  // o dedo começa no gráfico ou no texto: a mesma página anda, e cada destaque chega inteiro à vista
  for (let i = 0; i < a.alertas.length; i++) {
    await p.page.evaluate((k) => document.querySelectorAll('#bv2Raiz .bv2Alerta')[k].scrollIntoView({ block: 'nearest' }), i);
    conferir((await medir()).alertas[i].dentro, 'o destaque ' + (i + 1) + ' não cabe inteiro na tela');
  }
  await p.page.evaluate(() => { document.querySelector('#bv2Raiz .bv2Meio').scrollTop = 0; });
  await arrastar(p, '.bv2Kpis', 200);
  const b = await medir();
  conferir(b.rolagem > 100, 'o arrasto sobre os cartões não rolou a página: ' + b.rolagem);
  await arrastar(p, '.bv2Palco', 150);
  const c = await medir();
  conferir(c.rolagem > b.rolagem + 50, 'o arrasto sobre o gráfico não rolou a página: ' + c.rolagem);
  await p.page.evaluate(() => { document.querySelector('#bv2Raiz .bv2Meio').scrollTop = 1e6; });
  await esperar(200);
  const fim = await medir();
  conferir(fim.resta <= 1 && !fim.aviso && !fim.esmaece, 'no fim da página o aviso deveria sumir: ' + JSON.stringify([fim.resta, fim.aviso, fim.esmaece]));

  // pergunta nova volta ao topo
  await p.page.fill('.bv2Campo', FALADA); await tocar(p, '.bv2Enviar'); await respondeu(p);
  conferir((await medir()).rolagem === 0, 'a resposta nova não abriu no topo');
}

async function rascunho(p, conferir) {
  const falar = async () => {
    p.soltarVoz = null;
    await p.page.clock.setFixedTime(new Date('2026-12-31T12:00:00'));
    await tocar(p, '.bv2Mic'); await ate(async () => /Gravando/.test((await ver(p)).status), 'a gravação'); await esperar(300);
    await p.page.clock.setFixedTime(new Date('2026-12-31T12:00:05'));
    await tocar(p, '.bv2Mic'); await ate(() => p.soltarVoz, 'o pedido de transcrição');
  };
  const falada = () => p.page.evaluate(() => { const n = document.querySelector('.bv2Falada'), b = n && n.querySelector('button'); return n && n.checkVisibility() ? { texto: n.querySelector('p').textContent, bloqueada: b.disabled } : null; });
  const enviarFalada = '.bv2Falada button:nth-of-type(1)', descartar = '.bv2Falada button:nth-of-type(2)';

  // 1. outra pergunta em análise, e a pessoa digitando a próxima
  await segurar(p);
  await p.page.fill('.bv2Campo', ECLIPSE); await tocar(p, '.bv2Enviar');
  const pedido = (await ver(p)).pedido;
  await falar();
  await p.page.fill('.bv2Campo', RASCUNHO); p.soltarVoz();
  await ate(falada, 'a pergunta falada na tela');
  let v = await ver(p), f = await falada();
  conferir(v.campo === RASCUNHO, 'em análise, a transcrição mexeu no rascunho: ' + v.campo);
  conferir(f.texto.includes(FALADA) && f.bloqueada && v.pedido === pedido && v.estado === 'BUSCANDO', 'em análise, a falada deveria esperar: ' + JSON.stringify([f, v.pedido, v.estado]));
  await soltar(p); await respondeu(p);
  v = await ver(p); f = await falada();
  conferir(v.campo === RASCUNHO && f && !f.bloqueada, 'depois da resposta: ' + JSON.stringify([v.campo, f]));
  await tocar(p, enviarFalada); await respondeu(p);
  v = await ver(p);
  conferir(v.pedido === pedido + 1 && await p.page.evaluate(() => window.NX_BRABUS_V2.estado().pergunta) === FALADA, 'a falada não foi enviada');
  conferir(v.campo === RASCUNHO && !(await falada()), 'enviar a falada mexeu no rascunho: ' + v.campo);

  // 2. nada em análise, com rascunho no campo: a falada espera, e pode ser descartada
  await falar(); p.soltarVoz(); await ate(falada, 'a pergunta falada na tela, fora de análise');
  v = await ver(p);
  conferir(v.campo === RASCUNHO && v.pedido === pedido + 1 && v.estado === 'RESPOSTA', 'fora de análise: ' + JSON.stringify([v.campo, v.pedido, v.estado]));
  await tocar(p, descartar);
  conferir((await ver(p)).campo === RASCUNHO && !(await falada()), 'descartar a falada mexeu no rascunho');

  // 3. campo vazio: vai direto, como antes
  await p.page.fill('.bv2Campo', ''); await falar(); p.soltarVoz();
  await ate(async () => (await ver(p)).pedido === pedido + 2, 'o envio direto da pergunta falada'); await respondeu(p);
  conferir(!(await falada()) && (await ver(p)).campo === '', 'com o campo vazio não deveria sobrar pergunta esperando');
}

await Promise.all([...CELULARES.map((t) => cenario('página única', t, '404', paginaUnica)), ...TAMANHOS.map((t) => cenario('rascunho', t, 'fala', rascunho)), ...TAMANHOS.flatMap((t) => [
  cenario('envio', t, '404', envio), cenario('voz 404', t, '404', vozForaDoAr), cenario('voz com CORS recusado', t, 'cors', vozForaDoAr)
])]);
if (!Object.keys(resultado).length && !falhas.length) falhas.push('nenhum cenário rodou');
await navegador.close();
console.log(JSON.stringify({ codigo: REF || 'pasta de trabalho', passou: !falhas.length, cenarios: resultado, falhas }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
