/* Rodada 7 da v2: ditado ao vivo pelo navegador, erro que diz qual parte falhou e códigos da Edge Function. Tudo fictício, sem rede.
   O navegador de verdade fica em e2e-rodada7-voz.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import modulo from 'node:module';
import {
  criarVoz, erroDoDitado, erroDoServico, textoDitado, MENSAGENS, MAX_GRAVACAO_MS, SILENCIO_FINAL_MS, SILENCIO_PARCIAL_MS, ESPERA_FIM_MS, ESPERA_INICIO_MS, ESPERA_MS
} from '../../assets/js/brabus-v2/voz.mjs';

const ler = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const passar = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const trechos = (...lista) => lista.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }));

function estudio(extra) {
  delete globalThis.__BRV2_AUDIO_SINGLETON;
  const e = { eventos: [], textos: [], erros: [], recs: [], gravou: 0, chamadas: [], audios: [], prazos: new Map(), n: 0 };
  class Reconhecimento {
    constructor() { this.paradas = 0; this.abortos = 0; e.recs.push(this); }
    start() { this.iniciou = true; }
    stop() { this.paradas += 1; }
    abort() { this.abortos += 1; }
  }
  class Audio { constructor() { this.src = ''; this.paused = true; e.audios.push(this); } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } }
  e.deps = Object.assign({
    nav: { mediaDevices: { getUserMedia: async () => { e.gravou += 1; throw Object.assign(new Error('x'), { name: 'NotFoundError' }); } } },
    seguro: true, Reconhecimento, Gravador: class {}, Audio, token: async () => 'token-ficticio', config: () => ({ supabaseUrl: 'https://exemplo.invalid' }),
    agendar: (f, ms) => { e.prazos.set(++e.n, { f, ms }); return e.n; }, desagendar: (id) => e.prazos.delete(id), agora: () => 0,
    fetch: async (u, o) => { e.chamadas.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ audio_base64: 'QUJD' }) }; }
  }, extra);
  e.voz = criarVoz({
    aoMicrofone: (f) => e.eventos.push(f), aoParcial: (x) => e.eventos.push('~' + x), aoTexto: (x) => e.textos.push(x), aoErro: (m, c) => e.erros.push(c)
  }, e.deps);
  e.vencer = (ms) => { const [id, p] = [...e.prazos].find(([, x]) => x.ms === ms); e.prazos.delete(id); p.f(); };
  e.ms = () => [...e.prazos.values()].map((p) => p.ms).sort((a, b) => a - b);
  e.ouvir = () => { e.voz.alternarMicrofone(); const rec = e.recs.at(-1); rec.onstart(); return rec; };
  return e;
}

test('ditado: o texto sai ao vivo e, no silêncio, a pergunta vai uma vez só', async () => {
  const e = estudio(), rec = e.ouvir();
  assert.deepEqual([rec.lang, rec.interimResults, rec.continuous], ['pt-BR', true, true]);
  assert.equal(e.voz.microfone(), 'ouvindo'); assert.deepEqual(e.ms(), [MAX_GRAVACAO_MS]);
  rec.onresult({ results: trechos(['ranking', false]) }); assert.deepEqual(e.ms(), [SILENCIO_PARCIAL_MS, MAX_GRAVACAO_MS]);
  rec.onresult({ results: trechos(['ranking de lojas', true]) }); assert.deepEqual(e.ms(), [SILENCIO_FINAL_MS, MAX_GRAVACAO_MS]);
  assert.deepEqual(e.textos, [], 'ainda não enviou');
  e.vencer(SILENCIO_FINAL_MS); assert.equal(rec.paradas, 1); assert.deepEqual(e.textos, []); assert.deepEqual(e.ms(), [ESPERA_FIM_MS]);
  const fim = rec.onend, resultado = rec.onresult;
  rec.onresult({ results: trechos(['ranking de lojas', true], ['em dezembro', true]) });
  assert.deepEqual(e.ms(), [ESPERA_FIM_MS], 'a confirmação final não reabre a espera');
  fim(); fim(); resultado({ results: trechos(['atrasado', true]) }); await passar();
  assert.deepEqual(e.textos, ['ranking de lojas em dezembro']);
  assert.deepEqual(e.eventos, ['ouvindo', '~ranking', '~ranking de lojas', '~ranking de lojas em dezembro', '~', null]);
  assert.equal(e.voz.microfone(), null); assert.equal(e.prazos.size, 0); assert.equal(e.recs.length, 1, 'não recomeça sozinho');
  assert.equal(e.gravou + e.chamadas.length, 0, 'não gravou nem chamou o servidor');
});

test('ditado: toque de novo, limite de tempo, fim do navegador e navegador mudo também enviam uma vez', () => {
  const fins = {
    toque: (e, rec) => { e.voz.alternarMicrofone(); e.voz.alternarMicrofone(); assert.equal(rec.paradas, 1); rec.onend(); },
    limite: (e, rec) => { e.vencer(MAX_GRAVACAO_MS); rec.onend(); },
    navegador: (e, rec) => rec.onend(),
    mudo: (e) => { e.voz.alternarMicrofone(); e.vencer(ESPERA_FIM_MS); },
    silencio: (e, rec) => { rec.onerror({ error: 'no-speech' }); }
  };
  for (const [nome, terminar] of Object.entries(fins)) {
    const e = estudio(), rec = e.ouvir();
    rec.onresult({ results: trechos(['como está o grupo', false]) }); terminar(e, rec);
    assert.deepEqual(e.textos, ['como está o grupo'], nome); assert.deepEqual(e.erros, [], nome); assert.equal(e.prazos.size, 0, nome);
  }
});

test('ditado: cancelar ou fechar não envia, e resultado atrasado não ressuscita', () => {
  for (const desistir of ['cancelarMicrofone', 'destruir']) for (const parando of [false, true]) {
    const e = estudio(), rec = e.ouvir();
    rec.onresult({ results: trechos(['como está', true]) });
    if (parando) e.voz.alternarMicrofone();
    const { onresult, onend, onerror } = rec;
    e.voz[desistir](); assert.equal(rec.abortos, 1); assert.equal(rec.onresult, null);
    onresult({ results: trechos(['como está o grupo', true]) }); onerror({ error: 'aborted' }); onend();
    assert.deepEqual(e.textos, []); assert.deepEqual(e.erros, []); assert.equal(e.prazos.size, 0); assert.equal(e.voz.microfone(), null);
    assert.equal(e.eventos.at(-2), '~', 'o texto ao vivo saiu da tela');
  }
  const p = estudio(); p.voz.alternarMicrofone(); const rec = p.recs[0], { onstart } = rec;
  p.voz.alternarMicrofone(); onstart(); // desistiu com o pedido de permissão aberto
  assert.equal(rec.abortos, 1); assert.equal(p.voz.microfone(), null); assert.deepEqual(p.eventos, [null]);
});

test('ditado: cada falha tem seu código; se foi o reconhecimento, o próximo toque grava', async () => {
  const casos = {
    'not-allowed': ['PERMISSAO', false], 'audio-capture': ['DITADO_CAPTURA', false], 'no-speech': ['DITADO_SILENCIO', false],
    network: ['DITADO_REDE', true], 'service-not-allowed': ['DITADO_SERVICO', true], 'language-not-supported': ['DITADO_SERVICO', true], aborted: ['DITADO_FALHOU', true]
  };
  for (const [nome, [codigo, grava]] of Object.entries(casos)) {
    assert.equal(erroDoDitado(nome), codigo);
    const e = estudio(); e.ouvir().onerror({ error: nome });
    assert.deepEqual(e.erros, [codigo]); assert.deepEqual(e.textos, []); assert.equal(e.recs.length + e.gravou, 1, 'nada recomeça sozinho');
    await e.voz.alternarMicrofone(); assert.equal(e.gravou, grava ? 1 : 0, nome);
    if (grava) { e.voz.alternarMicrofone(); assert.equal(e.recs.length, 2, 'a gravação também falhou: volta ao ditado'); }
  }
  const vazio = estudio(); vazio.ouvir().onend(); assert.deepEqual(vazio.erros, ['DITADO_SILENCIO']);
  const quebrado = estudio({ Reconhecimento: class { start() { throw new Error('x'); } abort() {} } }); quebrado.voz.alternarMicrofone(); assert.deepEqual(quebrado.erros, ['DITADO_FALHOU']);
  const inseguro = estudio({ seguro: false }); inseguro.voz.alternarMicrofone(); assert.deepEqual(inseguro.erros, ['INSEGURO']); assert.equal(inseguro.recs.length, 0);
  const sem = estudio({ Reconhecimento: undefined }); await sem.voz.alternarMicrofone(); assert.equal(sem.gravou, 1, 'sem reconhecimento, grava');
  const caiu = estudio(), rec = caiu.ouvir(); rec.onresult({ results: trechos(['como está', true]) }); rec.onerror({ error: 'network' });
  assert.deepEqual(caiu.textos, []); assert.ok(!caiu.eventos.includes('~'), 'o que já foi ouvido não é apagado');
});

test('ditado: trecho provisório retirado some da tela, para o relógio do silêncio e não é enviado', () => {
  for (const terminar of [(e, rec) => rec.onend(), (e, rec) => { e.voz.alternarMicrofone(); rec.onend(); }, (e) => { e.voz.alternarMicrofone(); e.vencer(ESPERA_FIM_MS); }, (e, rec) => rec.onerror({ error: 'no-speech' })]) {
    const e = estudio(), rec = e.ouvir();
    rec.onresult({ results: trechos(['ranking de lojas', false]) }); rec.onresult({ results: [] });
    assert.equal(e.eventos.at(-1), '~'); assert.deepEqual(e.ms(), [MAX_GRAVACAO_MS]);
    terminar(e, rec); assert.deepEqual(e.textos, []); assert.deepEqual(e.erros, ['DITADO_SILENCIO']);
  }
  const parando = estudio(), rec = parando.ouvir(); // retirado já depois do pedido de parar
  rec.onresult({ results: trechos(['ranking', false]) }); parando.voz.alternarMicrofone(); rec.onresult({ results: [] }); rec.onend(); assert.deepEqual(parando.textos, []);
  const resto = estudio(), r2 = resto.ouvir(); // só a parte provisória saiu: a confirmada continua
  r2.onresult({ results: trechos(['ranking de lojas', true], ['hoje', false]) }); r2.onresult({ results: trechos(['ranking de lojas', true]) });
  assert.deepEqual(resto.ms(), [SILENCIO_FINAL_MS, MAX_GRAVACAO_MS]); r2.onend(); assert.deepEqual(resto.textos, ['ranking de lojas']);
});

test('ditado: se o navegador nunca iniciar, encerra com erro próprio e o próximo toque grava', async () => {
  const e = estudio(); e.voz.alternarMicrofone(); const rec = e.recs[0], { onstart } = rec;
  assert.deepEqual(e.ms(), [ESPERA_INICIO_MS]); e.vencer(ESPERA_INICIO_MS);
  assert.deepEqual(e.erros, ['DITADO_NAO_INICIOU']); assert.equal(rec.abortos, 1); assert.equal(e.voz.microfone(), null);
  onstart(); assert.equal(e.voz.microfone(), null, 'início atrasado não reabre'); assert.equal(e.prazos.size, 0);
  await e.voz.alternarMicrofone(); assert.equal(e.gravou, 1);
});

test('uma voz só: o ditado cala a narração antes de abrir, e nada narra durante ele', async () => {
  let paradoAoAbrir = null; const e = estudio();
  await e.voz.falar('Resposta.'); assert.equal(e.audios[0].paused, false);
  const original = e.deps.Reconhecimento.prototype.start;
  e.deps.Reconhecimento.prototype.start = function () { paradoAoAbrir = e.audios[0].paused; original.call(this); };
  const rec = e.ouvir(); assert.equal(paradoAoAbrir, true);
  await e.voz.falar('Outra.'); assert.equal(e.chamadas.length, 1, 'não pediu narração durante o ditado'); assert.equal(e.audios[0].paused, true);
  rec.onresult({ results: trechos(['oi', true]) }); rec.onend();
  await e.voz.falar('Agora sim.'); assert.equal(e.chamadas.length, 2);
});

test('texto do ditado: soma trechos e troca os cumulativos do Android', () => {
  assert.deepEqual(textoDitado(trechos(['Ranking de', true], [' lojas', false])), { texto: 'Ranking de lojas', parcial: true });
  assert.deepEqual(textoDitado(trechos(['ranking', true], ['ranking de', true], ['Ranking de lojas', true])), { texto: 'Ranking de lojas', parcial: false });
  assert.equal(textoDitado(trechos(['eclipse', true], ['', true], ['eclipses em dezembro', true])).texto, 'eclipse eclipses em dezembro');
  assert.equal(textoDitado(null).texto, '');
});

test('erro do servidor: a mensagem diz se foi narração ou transcrição, e o motivo', async () => {
  assert.match(MENSAGENS[erroDoServico(503, 'transcrever', 'COTA')], /transcrição.*cota/); assert.match(MENSAGENS[erroDoServico(503, 'falar', 'CHAVE_RECUSADA')], /narração.*chave/);
  assert.match(MENSAGENS[erroDoServico(503, 'falar', 'ACESSO')], /acesso/); assert.match(MENSAGENS[erroDoServico(503, 'transcrever', 'constructor')], /brabus-v2-voz/);
  for (const m of Object.values(MENSAGENS)) assert.doesNotMatch(m, /desligad/i);
  const e = estudio({ fetch: async () => ({ ok: false, status: 503, json: async () => ({ codigo: 'COTA' }) }) });
  await e.voz.falar('Oi.'); assert.deepEqual(e.erros, ['FALAR_COTA']);
});

const semTipos = typeof modulo.stripTypeScriptTypes === 'function';
test('Edge Function: código do ElevenLabs, modelo reserva só quando o modelo é recusado, e log sem dado', { skip: semTipos ? false : 'este Node não remove tipos do TypeScript' }, async () => {
  let atender, respostas = [], acesso = () => Response.json({ scope: { is_master: true } }), chave = 'chave-secreta-ficticia';
  const modelos = [], logs = [];
  const env = { SUPABASE_URL: 'https://exemplo.invalid', SUPABASE_ANON_KEY: 'anon' };
  const Deno = { env: { get: (k) => (k === 'ELEVENLABS_API_KEY' ? chave : env[k]) }, serve: (f) => { atender = f; } };
  const buscar = async (url, o) => {
    if (url.includes('/rpc/')) return acesso();
    modelos.push(o.body instanceof FormData ? o.body.get('model_id') : JSON.parse(o.body).model_id);
    const [status, corpo] = respostas.shift(); if (!status) throw new Error('rede');
    return new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status });
  };
  new Function('Deno', 'fetch', 'console', modulo.stripTypeScriptTypes(ler('supabase/functions/brabus-v2-voz-2/index.ts')))(Deno, buscar, { error: (x) => logs.push(x), log: (x) => logs.push(x) });
  const pedir = async (acao, ...fila) => {
    respostas = fila; modelos.length = logs.length = 0;
    const corpo = acao === 'falar' ? { acao, texto: 'texto-sigiloso' } : { acao, audio_base64: 'QUJD' };
    const r = await atender(new Request('https://exemplo.invalid/f', { method: 'POST', headers: { Origin: 'http://localhost', Authorization: 'Bearer token-sigiloso' }, body: JSON.stringify(corpo) }));
    return Object.assign({ status: r.status }, await r.json());
  };
  const detalhe = (code, type) => ({ detail: { code, type, message: 'mensagem-sigilosa' } });
  const casos = [
    [401, detalhe('invalid_api_key', 'authentication_error'), 503, 'CHAVE_RECUSADA'], [401, { detail: { status: 'quota_exceeded', message: 'mensagem-sigilosa' } }, 503, 'COTA'],
    [401, { detail: { status: 'missing_permissions' } }, 503, 'SEM_PERMISSAO'], [402, detalhe('insufficient_credits', 'payment_required'), 503, 'COTA'],
    [403, detalhe('forbidden'), 503, 'SEM_PERMISSAO'], [429, detalhe('rate_limit_exceeded'), 503, 'OCUPADO'], [400, detalhe('invalid_audio'), 502, 'RECUSADO'],
    [500, '<html>mensagem-sigilosa</html>', 502, 'FORA'], [401, { detail: { code: 'mensagem-sigilosa: xi' } }, 503, 'CHAVE_RECUSADA'], [401, '', 503, 'CHAVE_RECUSADA'], [0, '', 502, 'FORA']
  ];
  for (const acao of ['transcrever', 'falar']) for (const [doFornecedor, corpo, status, codigo] of casos) {
    const r = await pedir(acao, [doFornecedor, corpo]);
    assert.deepEqual([r.status, r.codigo], [status, codigo], acao + ' ' + doFornecedor); assert.equal(modelos.length, 1, 'sem nova tentativa');
    assert.equal(logs.length, 1); assert.deepEqual(Object.keys(JSON.parse(logs[0])), ['acao', 'status', 'codigo']);
    assert.doesNotMatch(logs[0] + JSON.stringify(r), /sigilos|secreta|QUJD/);
  }
  const recusado = [403, detalhe('model_access_denied', 'authorization_error')];
  assert.equal((await pedir('transcrever', recusado, [200, { text: 'ok' }])).texto, 'ok'); assert.deepEqual(modelos, ['scribe_v1', 'scribe_v2']);
  assert.equal((await pedir('transcrever', recusado, recusado)).codigo, 'MODELO'); assert.equal(modelos.length, 2);
  assert.equal((await pedir('transcrever', recusado, [402, {}])).codigo, 'COTA'); assert.equal(modelos.length, 2);
  assert.equal((await pedir('falar', recusado)).codigo, 'MODELO'); assert.equal(modelos.length, 1);
  chave = ''; assert.equal((await pedir('transcrever')).codigo, 'CHAVE_AUSENTE'); chave = 'x';
  for (const [resposta, status, codigo] of [[500, 503, 'ACESSO'], [400, 403, undefined], [401, 401, undefined]]) {
    acesso = () => new Response('', { status: resposta }); const r = await pedir('falar');
    assert.deepEqual([r.status, r.codigo, modelos.length], [status, codigo, 0]);
  }
  acesso = () => { throw new Error('rede'); }; assert.equal((await pedir('falar')).codigo, 'ACESSO');
});

test('Edge Function: um prazo só para o pedido inteiro, menor que a espera do front-end', { skip: semTipos ? false : 'este Node não remove tipos do TypeScript' }, async () => {
  let atender; const prazos = [], sinais = [], logs = [], controle = new AbortController();
  const Sinal = { timeout: (ms) => { prazos.push(ms); return controle.signal; } };
  const Deno = { env: { get: () => 'https://exemplo.invalid' }, serve: (f) => { atender = f; } };
  const buscar = async (url, o) => {
    sinais.push(o.signal);
    if (url.includes('/rpc/')) return Response.json({ scope: { is_master: true } });
    if (sinais.length === 2) return Response.json({ detail: { code: 'unsupported_model' } }, { status: 400 });
    controle.abort(); throw controle.signal.reason; // o prazo vence durante a segunda tentativa
  };
  new Function('Deno', 'fetch', 'console', 'AbortSignal', modulo.stripTypeScriptTypes(ler('supabase/functions/brabus-v2-voz-2/index.ts')))(Deno, buscar, { error: (x) => logs.push(JSON.parse(x).codigo) }, Sinal);
  const r = await atender(new Request('https://exemplo.invalid/f', { method: 'POST', headers: { Origin: 'http://localhost', Authorization: 'Bearer x' }, body: JSON.stringify({ acao: 'transcrever', audio_base64: 'QUJD' }) }));
  assert.equal((await r.json()).codigo, 'DEMORA'); assert.match(MENSAGENS.TRANSCREVER_DEMORA, /demorou/);
  assert.equal(prazos.length, 1); assert.ok(prazos[0] <= ESPERA_MS - 5000, 'sobra tempo para a resposta chegar');
  assert.equal(sinais.length, 3); assert.ok(sinais.every((x) => x === controle.signal), 'acesso e as duas tentativas dividem o prazo');
  assert.deepEqual(logs, ['unsupported_model', 'prazo_esgotado']);
});

test('o sinal % vem de uma fonte própria, só para esse caractere, e o resto segue em Titillium', () => {
  const css = ler('assets/css/brabus-v2.css'), regra = css.match(/@font-face\{font-family:"BV2 Porcento"[^}]+\}/)[0];
  assert.match(regra, /unicode-range:U\+25;/);
  assert.ok(fs.existsSync(new URL('../../assets/css/' + regra.match(/url\("([^"]+)"/)[1], import.meta.url)));
  assert.match(css, /font-family:"BV2 Porcento","Titillium Web"/);
});
