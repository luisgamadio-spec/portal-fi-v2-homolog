/* PORTAL-NEXT V2 — Brabus Resultados (21/12/2026). Substitui a tela do Resultado do Mês (rota e módulo continuam
   #/resultado-mes e resultadoMes). Contrato com a função do servidor "resultado-mes":
   brabus-banco-estrutura/supabase/brabus_resultados/CONTRATO.md.
   - A pessoa pede qualquer recorte (escrevendo ou falando); a função responde em fluxo (NDJSON): buscando, pedido,
     dados, apresentação, frases (com o áudio de cada uma) e fim. A tela não faz conta de negócio: só desenha o que
     recebe. As cenas apontam para os dados por referência; o número vem dos conjuntos, nunca do texto da IA.
   - 7 peças: numero, anel, linha_tempo, barras, comparativo, podio, tabela. Todas em 3D (fundo three.js; barras e pódio
     com prismas de frente, proporcionais) e em 2D (mesmos números e o mesmo tempo).
   - Uma cena por vez; a cena troca no começo da frase; legenda palavra por palavra pelo tempo de cada palavra.
   - "Baixar em PowerPoint": PptxGenJS do próprio Portal, baixado só no clique; gráficos nativos editáveis.
   - Microfone: o mesmo jeito da Brabus IA (toque para falar, toque de novo para enviar; Enter envia, Esc cancela; 1 s a
     60 s). O áudio vai para a função, que devolve a transcrição no evento "buscando".
   - "Resultado do mês até agora": toca a apresentação do Resultado do Mês (resultado-mes.js) e volta para cá. */
(function () {
  'use strict';

  var BASE_JS = (document.currentScript && document.currentScript.src) ? new URL('./', document.currentScript.src).href : 'assets/js/';
  var THREE_URL = BASE_JS + 'vendor/three-0.160.0/three.module.min.js';
  var PPTX_URL = BASE_JS + 'vendor/pptxgenjs-4.0.1/pptxgen.bundle.js';
  var LOGO_URL = new URL('../images/brabus-logo.png', BASE_JS).href;
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MEDIDA_NOME = { vendas: 'vendas', financiadas: 'financiadas', share: 'share', sem_financiamento: 'sem financiamento',
    producao: 'produção (R$)', receita: 'receita (R$)', retorno: 'retorno (R$)', seguro: 'seguro (R$)' };
  var COLUNA_NOME = { vendas: 'Vendas', financiadas: 'Financiadas', share: 'Share', sem_financiamento: 'Sem financ.' };
  var COLUNA_CURTA = { vendas: 'Vend.', financiadas: 'Fin.', share: 'Share', sem_financiamento: 'S/ fin.' };   // tabela no celular
  var QUEDA_FPS = 40;
  // 10 ms de silêncio: tocado dentro do toque, para o iPhone deixar a voz tocar depois (igual à Brabus IA)
  var SILENCIO = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

  // ------------------------------------------------------------------ utilitários
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pc(v) {
    if (v == null || isNaN(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (r === Math.round(r) ? String(Math.round(r)) : r.toFixed(1).replace('.', ',')) + '%';
  }
  var NF_INT = (function () { try { return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }); } catch (e) { return null; } })();   // 1 formatador (toLocaleString por quadro pesava no celular)
  function inteiro(v) { return v == null || isNaN(v) ? '—' : (NF_INT ? NF_INT.format(Math.round(v)) : Math.round(v).toLocaleString('pt-BR')); }
  /* brn início: números com a unidade do catálogo (conjuntos.unidades: código → {rotulo, unidade}) */
  var UNIDADES = {};
  function unidadeDe(m) { return UNIDADES[m] && UNIDADES[m].unidade; }
  // R$ sempre com o valor completo (Luis 24/12): nunca "mil"/"milhões". Números grandes e legenda sem centavos;
  // tabelas e PowerPoint com centavos (cent = true): R$ 136.000,00.
  var NF_CENT = (function () { try { return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); } catch (e) { return null; } })();
  function moeda(v, cent) {
    if (v == null || isNaN(v)) return '—'; var a = Math.abs(v);
    var txt = cent ? (NF_CENT ? NF_CENT.format(a) : a.toFixed(2).replace('.', ',')) : (a >= 1 ? inteiro(a) : a.toFixed(2).replace('.', ','));
    return (v < 0 ? '−' : '') + 'R$ ' + txt;
  }
  function pontosPp(v) { if (v == null || isNaN(v)) return '—'; var r = Math.round(v * 10) / 10; return (r > 0 ? '+' : (r < 0 ? '−' : '')) + String(Math.abs(r)).replace('.', ',') + ' p.p.'; }
  function decimal1(v) { if (v == null || isNaN(v)) return '—'; var r = Math.round(v * 10) / 10; return String(r).replace('.', ','); }
  var FIN_RS = /^(producao|receita|retorno|seguro|var_receita|ticket_medio|retorno_medio_rs|parcela_media|parcela|seguro_medio|balao|est_receita)$/;   /* fin */
  function fmt(medida, v, cent) {
    var u = unidadeDe(medida) || (FIN_RS.test(medida) ? 'R$' : null);
    if (medida === 'share' || u === '%') return pc(v);
    if (u === 'R$') return moeda(v, cent);
    if (u === 'pontos') return pontosPp(v);
    if (u === 'meses' || u === 'dias' || u === 'pts') return decimal1(v);
    return inteiro(v);
  }
  function curto(rot) { var w = String(rot || '').split(/\s+/)[0] || ''; return w.length > 7 ? w.slice(0, 6) + '.' : w; }
  function registrarUnidades(conj) {
    var u = conj && conj.unidades; if (!u || typeof u !== 'object') return;
    Object.keys(u).forEach(function (k) {
      UNIDADES[k] = u[k];
      if (['vendas', 'financiadas', 'share', 'sem_financiamento'].indexOf(k) >= 0) return;
      var r = String(u[k].rotulo || k);
      MEDIDA_NOME[k] = r.charAt(0).toLowerCase() + r.slice(1);
      COLUNA_NOME[k] = r.charAt(0).toUpperCase() + r.slice(1);
      COLUNA_CURTA[k] = curto(COLUNA_NOME[k]);
    });
  }
  /* brn fim */
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function saida(x) { x = clamp01(x); return 1 - Math.pow(1 - x, 3); }
  function suave(x) { x = clamp01(x); return x * x * (3 - 2 * x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function ambiente() { return (window.NX_ENVIRONMENT && window.NX_ENVIRONMENT.name === 'AUTHORIZED_PRODUCTION') ? 'producao' : 'homolog'; }
  function reduzMovimento() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function temWebGL() {
    try { var c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
    catch (e) { return false; }
  }
  function aparelhoFraco() { var m = navigator.deviceMemory, n = navigator.hardwareConcurrency; return (m && m < 3) || (n && n < 4); }
  function noop() {}
  function nomeCurto(n) {   // nome em maiúsculas vira "Nome Sobrenome"
    if (!n) return '';
    if (n !== n.toUpperCase()) return n;
    var ps = n.toLowerCase().split(/\s+/).filter(Boolean).map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); });
    return ps.length > 2 ? ps[0] + ' ' + ps[ps.length - 1] : ps.join(' ');
  }
  // destaque com empate: se o item em destaque tem o maior valor, todos os que têm esse mesmo valor ficam em destaque
  function listaDestaques(c) { var r = {}; (Array.isArray(c && c.destaques) ? c.destaques : []).forEach(function (k) { r[String(k)] = true; }); return Object.keys(r).length ? r : null; }
  function destaquesBarras(lista, med, dest, c) {
    var srv = listaDestaques(c); if (srv) return srv;
    var r = {}; if (dest == null) return r;
    dest = String(dest); r[dest] = true;
    var vals = lista.map(function (it) { return num(it[med]); }), max = Math.max.apply(null, vals.filter(function (v) { return v != null; }).concat([-Infinity]));
    var alvo = lista.filter(function (it) { return String(it.chave) === dest; })[0];
    if (alvo && num(alvo[med]) === max) lista.forEach(function (it) { if (num(it[med]) === max) r[String(it.chave)] = true; });
    return r;
  }
  // ranking (tabela/pódio): a linha em destaque (ou a 1ª) e, se ela está no empate do topo, todas as empatadas
  function destaquesRanking(linhas, dest, c) {
    var srv = listaDestaques(c); if (srv) return srv;
    var r = {}, base = dest != null ? linhas.filter(function (it) { return String(it.chave) === String(dest); }) : linhas.slice(0, 1);
    base.forEach(function (it) { r[String(it.chave)] = true; });
    if (base.some(function (it) { return it.empatado; })) linhas.forEach(function (it) { if (it.empatado) r[String(it.chave)] = true; });
    return r;
  }
  // nome de vendedor/loja: nunca quebra no meio da palavra. Se uma palavra não cabe, "Nome S." e, em último caso, reticências;
  // o nome inteiro fica no title/aria-label
  function nomeAttr(nome, completo) { var c = completo || nome; return ' data-nome="1" title="' + esc(c) + '" aria-label="' + esc(c) + '"'; }
  function nomeCompleto(it, nomes) {
    var ch = String(it && it.chave == null ? '' : it && it.chave);
    if (/^V\d+$/.test(ch) && nomes && nomes[ch]) { var n = String(nomes[ch]); return n === n.toUpperCase() ? n.toLowerCase().replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); }) : n; }
    return nomeItem(it, nomes);
  }
  function palavraNaoCabe(e) {
    var w = e.clientWidth; if (!w) return false;
    var rg = document.createRange(), txt = e.textContent, re = /\S+/g, m, no = e.firstChild;
    if (!no || no.nodeType !== 3) return e.scrollWidth > w + 1;
    while ((m = re.exec(txt))) { rg.setStart(no, m.index); rg.setEnd(no, m.index + m[0].length); if (rg.getBoundingClientRect().width > w + 0.5) return true; }
    return e.scrollWidth > w + 1;
  }
  function ajustarNomes(raiz) {
    if (!raiz) return;
    raiz.querySelectorAll('[data-nome]').forEach(function (e) {
      if (e.hidden || !palavraNaoCabe(e)) return;
      var ps = e.textContent.trim().split(/\s+/);
      if (ps.length > 1) { e.textContent = ps[0] + ' ' + ps[ps.length - 1].charAt(0) + '.'; if (!palavraNaoCabe(e)) return; }
      e.classList.add('brNomeCorta');
    });
  }
  function hojeBR() { var d = new Date(); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }

  // ------------------------------------------------------------------ referências aos conjuntos (CONTRATO: caminho com pontos;
  // um segmento depois de uma lista escolhe o item pela chave)
  function caminho(ref) { return typeof ref === 'string' ? ref : (ref && typeof ref.ref === 'string' ? ref.ref : null); }
  function resolver(conj, ref) {
    var c = caminho(ref); if (!c) return undefined;
    var atual = conj;
    var partes = c.split('.');
    for (var i = 0; i < partes.length; i++) {
      if (atual == null) return undefined;
      var p = partes[i];
      if (Array.isArray(atual)) {
        var achou = null;
        for (var k = 0; k < atual.length; k++) if (atual[k] && String(atual[k].chave) === p) { achou = atual[k]; break; }
        if (!achou && /^\d+$/.test(p)) achou = atual[+p];
        atual = achou;
      } else atual = atual[p];
    }
    return atual;
  }
  // o nome de quem o dado é: o rótulo mais perto no caminho (ex.: comparacao.a.total -> comparacao.a.rotulo)
  function rotuloDe(conj, ref) {
    var c = caminho(ref); if (!c) return '';
    var partes = c.split('.'), nome = '';
    for (var i = 1; i <= partes.length; i++) {
      var o = resolver(conj, partes.slice(0, i).join('.'));
      if (o && !Array.isArray(o) && typeof o === 'object' && o.rotulo) nome = o.rotulo;
    }
    return nome;
  }
  var PARTICULAS = /^(d[aeo]s?|e)$/i, SUFIXOS = /^(filho|f[ií]lho|junior|j[uú]nior|jr\.?|neto|sobrinho|segundo)$/i;
  function nomeInicial(n) {   // "FABIO DONIZETE DE OLIVEIRA FRANÇA" -> "Fabio F." (o sufixo Filho/Junior/Neto não conta como sobrenome)
    if (!n) return '';
    var ps = String(n).split(/\s+/).filter(Boolean).map(function (p) { return n === n.toUpperCase() ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p; });
    var sob = ps.slice(1).filter(function (p) { return !PARTICULAS.test(p) && !SUFIXOS.test(p); });
    return sob.length ? ps[0] + ' ' + sob[sob.length - 1].charAt(0).toUpperCase() + '.' : ps[0];
  }
  function trocaMarcadores(texto, nomes, curto) {
    /* R7 (juiz R6, d04): "é William S.." — o ponto da inicial e o do fim da frase viram um só */
    return String(texto == null ? '' : texto).replace(/\[V(\d+)\](\.?)/g, function (m, n, p) {
      var nome = nomes && nomes['V' + n];
      var r = nome ? (curto ? nomeInicial(nome) : nomeCurto(nome)) : 'Vendedor ' + n;
      return p && /\.$/.test(r) ? r : r + p;
    });
  }
  function nomeItem(item, nomes) {
    if (!item) return '';
    var ch = String(item.chave == null ? '' : item.chave);
    if (/^V\d+$/.test(ch)) return nomes && nomes[ch] ? nomeCurto(nomes[ch]) : 'Vendedor ' + ch.slice(1);
    return trocaMarcadores(item.rotulo || ch, nomes);
  }

  // ------------------------------------------------------------------ transporte (função do servidor resultado-mes)
  function classifica(code, status) {
    if (code === '42501' || status === 403) return 'PERMISSION_DENIED';
    if (status === 401) return 'SESSION_EXPIRED';
    if (status === 429 || code === '54000') return 'LIMIT';
    if (status === 400 || status === 404 || code === '22023' || code === 'P0002') return 'VALIDATION';
    return 'BACKEND_ERROR';
  }
  function abrirChamada(body, signal) {
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) return Promise.reject({ state: 'BACKEND_ERROR', message: 'Configuração real ausente neste ambiente.' });
    if (!window.NX_AUTH || typeof window.NX_AUTH.getAccessToken !== 'function') return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão indisponível.' });
    return window.NX_AUTH.getAccessToken().then(function (token) {
      if (!token) return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão expirada.' });
      return fetch(cfg.supabaseUrl + '/functions/v1/resultado-mes', {
        method: 'POST', signal: signal,
        headers: { 'Content-Type': 'application/json', 'apikey': cfg.supabasePublishableKey, 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(body || {})
      }).then(function (resp) {
        if (resp.ok) return resp;
        return resp.json().catch(function () { return null; }).then(function (b) {
          var st = classifica(b && b.code, resp.status);
          if (st === 'SESSION_EXPIRED' && window.NX_AUTH_CORE && window.NX_AUTH_CORE.reportSessionExpired) window.NX_AUTH_CORE.reportSessionExpired();
          var msg = (st === 'VALIDATION' || st === 'LIMIT' || st === 'PERMISSION_DENIED') && b && (b.message || b.erro || b.mensagem) ? (b.message || b.erro || b.mensagem)
            : 'Não foi possível carregar agora. Tente novamente.';
          return Promise.reject({ state: st, message: msg });
        });
      }, function (e) {
        if (e && e.name === 'AbortError') return Promise.reject({ state: 'ABORTED' });
        return Promise.reject({ state: 'BACKEND_ERROR', rede: true, message: 'Sem conexão. Confira o sinal e tente de novo.' });
      });
    });
  }
  function chamarJson(body) { return abrirChamada(body).then(function (r) { return r.json(); }); }
  // fluxo NDJSON: uma linha JSON por evento; lê com ReadableStream (sem ele, lê tudo de uma vez)
  function chamarFluxo(body, aoEvento, signal) {
    return abrirChamada(body, signal).then(function (resp) {
      var buf = '';
      function linhas(txt, final) {
        buf += txt;
        var partes = buf.split('\n'); buf = final ? '' : partes.pop();
        partes.forEach(function (l) {
          l = l.trim(); if (!l) return;
          var ev = null; try { ev = JSON.parse(l); } catch (e) { return; }
          aoEvento(ev);
        });
      }
      if (!resp.body || typeof resp.body.getReader !== 'function' || typeof TextDecoder === 'undefined') {
        return resp.text().then(function (t) { linhas(t, true); });
      }
      var leitor = resp.body.getReader(), dec = new TextDecoder();
      function ler() {
        return leitor.read().then(function (r) {
          if (r.done) { linhas(dec.decode(), true); return; }
          linhas(dec.decode(r.value, { stream: true }), false);
          return ler();
        });
      }
      return ler();
    });
  }
  var provider = {
    contexto: function () { return chamarJson({ acao: 'contexto', ambiente: ambiente() }); },
    pedir: function (dados, aoEvento, signal) { return chamarFluxo(Object.assign({ acao: 'pedir', ambiente: ambiente() }, dados), aoEvento, signal); },
    exportou: function (pedidoId, slides) { return chamarJson({ acao: 'exportou', ambiente: ambiente(), pedido_id: pedidoId, slides: slides }).catch(noop); },
    uso: function (evento) { return chamarJson({ acao: 'uso', ambiente: ambiente(), evento: evento }).catch(noop); },
    salarioTela: function (pedidoId) { return chamarJson({ acao: 'salario_tela', ambiente: ambiente(), pedido_id: pedidoId }); },   /* brn */
    detalhe: function (pedidoId, caminho) { return chamarJson({ acao: 'detalhe', ambiente: ambiente(), pedido_id: pedidoId, caminho: caminho }); },   /* fin: nível seguinte da tabela */
    completa: function (pedidoId) { return chamarJson({ acao: 'completa', ambiente: ambiente(), pedido_id: pedidoId }); }   /* layout_v6: a análise completa, só quando a pessoa toca */
  };

  // ------------------------------------------------------------------ legenda: trechos de até ~58 letras, palavra por palavra
  // palavras: [{texto, inicio_ms, fim_ms}] relativos ao começo do segmento
  function palavrasEstimadas(texto, dur) {
    var ps = String(texto || '').split(/\s+/).filter(Boolean), pesos = ps.map(function (p) { return p.length + 3; });
    var soma = pesos.reduce(function (a, b) { return a + b; }, 0) || 1, acc = 0;
    return ps.map(function (p, i) { var ini = dur * acc / soma; acc += pesos[i]; return { texto: p, inicio_ms: ini, fim_ms: dur * acc / soma }; });
  }
  function trechosDe(palavras) {
    var grupos = [], atual = [], tam = 0, LIM = 58;
    palavras.forEach(function (p, i) {
      atual.push(p); tam += String(p.texto).length + 1;
      var quebra = /[,:;.]$/.test(p.texto) && tam > 26;
      if ((quebra || tam > LIM) && i < palavras.length - 1) { grupos.push(atual); atual = []; tam = 0; }
    });
    if (atual.length) grupos.push(atual);
    return grupos.map(function (g) { return { palavras: g, inicio: g[0].inicio_ms, fim: g[g.length - 1].fim_ms }; });
  }

  // ------------------------------------------------------------------ 3D (three.js): fundo + prismas de frente (barras e pódio)
  function Palco3D(canvas) { this.canvas = canvas; this.ok = false; this.itens = []; this.anel = 0; }
  Palco3D.prototype.iniciar = function () {
    var self = this;
    return import(THREE_URL).then(function (THREE) {
      self.T = THREE;
      var r = new THREE.WebGLRenderer({ canvas: self.canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.setClearColor(0x000000, 0); self.r = r;
      self.cena = new THREE.Scene(); self.cena.fog = new THREE.Fog(0x000000, 14, 34);
      self.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
      self.cena.add(new THREE.AmbientLight(0xffffff, 0.55));
      var luz = new THREE.DirectionalLight(0xffffff, 1.4); luz.position.set(4, 9, 7); self.cena.add(luz);
      // poeira fina vermelha e branca, quase parada (estilo do filme)
      var n = 420, pos = new Float32Array(n * 3), cor = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 40; pos[i * 3 + 1] = Math.random() * 16 - 3; pos[i * 3 + 2] = -Math.random() * 30 + 4;
        var v = Math.random() < 0.18;
        cor[i * 3] = v ? 0.88 : 0.7; cor[i * 3 + 1] = v ? 0.09 : 0.7; cor[i * 3 + 2] = v ? 0.18 : 0.72;
      }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cor, 3));
      self.poeira = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.05, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }));
      self.cena.add(self.poeira);
      self.cena.add(new THREE.GridHelper(60, 60, 0x2a2a2a, 0x161616));
      var linha = new THREE.Mesh(new THREE.PlaneGeometry(60, 0.03), new THREE.MeshBasicMaterial({ color: 0xe0182d }));
      linha.rotation.x = -Math.PI / 2; linha.position.set(0, 0.01, -6); self.cena.add(linha);
      // anel vermelho da abertura (decorativo, sem dado)
      self.toro = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.03, 12, 180), new THREE.MeshBasicMaterial({ color: 0xe0182d, transparent: true, opacity: 0 }));
      self.toro.position.set(0, 3.1, -3); self.cena.add(self.toro);
      self.toro2 = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.012, 8, 180), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
      self.toro2.position.set(0, 3.1, -3.4); self.cena.add(self.toro2);
      // prismas: cena própria desenhada por cima, com câmera ORTOGRÁFICA de frente — o tamanho na tela é exatamente
      // proporcional ao número; o volume vem de girar o prisma em torno do próprio comprimento.
      self.frente = new THREE.Scene();
      self.frente.add(new THREE.AmbientLight(0xffffff, 0.62));
      var lf = new THREE.DirectionalLight(0xffffff, 1.5); lf.position.set(-3, 6, 9); self.frente.add(lf);
      self.camO = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
      self.grupo = new THREE.Group(); self.frente.add(self.grupo);
      self.ok = true;
      return self;
    });
  };
  var COR3D = { vermelho: [0xe0182d, 0x5a0610], branco: [0xf2f2f2, 0x111111], cinza: [0x8c8c8c, 0x0a0a0a] };
  // itens: [{chave, valor, cor, pos}] ; forma: 'colunas' (de pé) ou 'deitadas' (celular) ; quadro: frações da tela
  Palco3D.prototype.definir = function (itens, forma, quadro) {
    var T = this.T, self = this;
    this.limpar();
    var max = Math.max.apply(null, itens.map(function (x) { return x.valor || 0; }).concat([0])) || 1;
    this.forma = forma; this.quadro = quadro;
    this.itens = itens.map(function (x) {
      var c = COR3D[x.cor] || COR3D.branco;
      var m = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: c[0], roughness: 0.38, metalness: 0.1, emissive: c[1] }));
      m.userData = { item: x, frac: Math.max(0, x.valor || 0) / max };
      self.grupo.add(m);
      return m;
    });
    this.layout();
  };
  Palco3D.prototype.limpar = function () {
    var g = this.grupo; if (!g) return;
    while (g.children.length) { var m = g.children.pop(); if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }
    this.itens = [];
  };
  Palco3D.prototype.tamanho = function (w, h) {
    if (!this.ok) return;
    this.w = w; this.h = h;
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.layout();
  };
  Palco3D.prototype.layout = function () {
    if (!this.ok || !this.itens.length || !this.w) return;
    var w = this.w, h = this.h, asp = w / h, q = this.quadro, o = this.camO, self = this, hw, hh, cx, cy;
    var poss = this.itens.map(function (m) { return m.userData.item.pos; });
    var pMin = Math.min.apply(null, poss), pMax = Math.max.apply(null, poss);
    var esp = q.espessura || 0.9;
    if (this.forma === 'colunas') {
      // largura: as colunas ocupam de q.x0 a q.x1 da largura da tela (com no mínimo q.minLarg unidades visíveis)
      var larg = (pMax - pMin) + esp * 1.39;
      hw = Math.max(larg / (2 * (q.x1 - q.x0)), q.minLarg || 0); hh = hw / asp;
      cx = (pMin + pMax) / 2;
      cy = 2 * hh * q.base - hh;                   // y = 0 (a base) cai em q.base da altura
      this.alt = 2 * hh * (q.base - q.topo);       // a maior coluna chega a q.topo
      this.itens.forEach(function (m) {
        m.rotation.set(0, 0.6, 0, 'XYZ'); m.scale.set(esp, 0.001, esp);
        m.position.set(m.userData.item.pos, 0, 0);
      });
    } else {
      // deitadas: linhas de q.y0 a q.y1 da altura; começam em q.x0 e a maior chega a q.x1 da largura
      var alturaPilha = (pMax - pMin) + esp;
      hh = alturaPilha / (2 * (q.y1 - q.y0)); hw = hh * asp;
      cx = hw * (1 - 2 * q.x0);
      this.alt = 2 * hw * (q.x1 - q.x0);
      cy = 2 * hh * q.y0 - hh - pMin + esp / 2;     // a borda de cima da 1ª linha (pos mínima) cai em q.y0
      this.itens.forEach(function (m) {
        m.rotation.set(0.55, 0, -Math.PI / 2, 'XYZ'); m.scale.set(esp * 0.62, 0.001, esp * 0.62);
        m.userData.y0 = -m.userData.item.pos; m.position.set(0, m.userData.y0, 0);
      });
    }
    this.hw = hw; this.hh = hh; this.cx = cx; this.cy = cy;
    o.left = -hw; o.right = hw; o.top = hh; o.bottom = -hh; o.updateProjectionMatrix();
    o.position.set(cx, cy, 20); o.lookAt(cx, cy, 0);
  };
  // modo: 'fundo' | 'abertura' | 'prismas' ; p = progresso do crescimento (0..1)
  Palco3D.prototype.desenhar = function (modo, p, tempo, foco) {
    if (!this.ok) return;
    var self = this;
    this.poeira.rotation.y = tempo * 0.00002; this.poeira.position.y = Math.sin(tempo * 0.0003) * 0.15;
    this.cam.position.set(Math.sin(tempo * 0.00012) * 1.2, 3.2, 12); this.cam.lookAt(0, 2.2, -4);
    var alvoAnel = modo === 'abertura' ? 1 : 0;
    this.anel += (alvoAnel - this.anel) * 0.06;
    this.toro.material.opacity = 0.7 * this.anel; this.toro2.material.opacity = 0.3 * this.anel;
    this.toro.rotation.set(0.35 + Math.sin(tempo * 0.0004) * 0.1, tempo * 0.0005, 0); this.toro2.rotation.set(-0.25, -tempo * 0.0003, 0.2);
    this.toro.visible = this.toro2.visible = this.anel > 0.01;
    this.r.autoClear = true; this.r.render(this.cena, this.cam);
    if (modo !== 'prismas' || !this.itens.length) return;
    var n = this.itens.length;
    this.itens.forEach(function (m, i) {
      var ini = 0.02 + i * (0.36 / Math.max(1, n)), k = saida((p - ini) / 0.5), tam = Math.max(0.001, self.alt * m.userData.frac * k);
      m.scale.y = tam;
      if (self.forma === 'colunas') m.position.y = tam / 2;
      else m.position.set(tam / 2, m.userData.y0, 0);
    });
    this.r.autoClear = false; this.r.clearDepth(); this.r.render(this.frente, this.camO); this.r.autoClear = true;
  };
  // posição na tela (px) da base e da ponta de cada prisma
  Palco3D.prototype.projetar = function () {
    if (!this.ok) return [];
    var T = this.T, cam = this.camO, w = this.w, h = this.h, col = this.forma === 'colunas';
    return this.itens.map(function (m) {
      var x = m.userData.item.pos;
      var base = col ? new T.Vector3(x, 0, 0) : new T.Vector3(0, m.userData.y0, 0);
      var topo = col ? new T.Vector3(x, m.scale.y, 0) : new T.Vector3(m.scale.y, m.userData.y0, 0);
      base.project(cam); topo.project(cam);
      return { item: m.userData.item, bx: (base.x + 1) / 2 * w, by: (1 - base.y) / 2 * h, tx: (topo.x + 1) / 2 * w, ty: (1 - topo.y) / 2 * h };
    });
  };
  Palco3D.prototype.destruir = function () {
    if (!this.ok) return;
    this.limpar();
    this.cena.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    this.r.dispose(); this.ok = false;
  };

  // ------------------------------------------------------------------ 3D de pontos (br-pontos.js): "o carro é feito dos resultados"
  // 22/12/2026 (pedido do Luis): milhares de pontos formam uma picape ou um SUV (desenhos originais) e os MESMOS pontos viram
  // as barras e o anel de cada resposta. Mesma interface do Palco3D: a geometria das barras continua calculada aqui
  // (ortográfica de frente, altura na tela proporcional ao número) e o motor só preenche os retângulos; números, rótulos
  // e legenda seguem em HTML por cima. Se o motor não carregar, a tela volta ao Palco3D; abaixo de 40 qps, ao 2D.
  var PONTOS_URL = BASE_JS + 'br-pontos/br-pontos.js?v=d72468e014';
  var FAMILIA_SUV = /eclipse|outlander|pajero|asx|vitara/i;
  var TANQUE = !/[?&]br3d=anel\b/.test(location.search);   // ?br3d=anel volta ao anel de pontos
  if (!TANQUE) document.documentElement.classList.add('brSemTanque');
  function PalcoPontos(canvas) { this.canvas = canvas; this.raizTela = canvas.parentNode && canvas.parentNode.parentNode; this.ok = false; this.pontos = true; this.itens = []; this.p = 0; this.carroTipo = 'picape'; this.shareCarro = null; this.estadoAtual = null; this.abriu = false; }
  PalcoPontos.prototype.iniciar = function () {
    var self = this;
    return import(PONTOS_URL).then(function (M) {
      var box = document.createElement('div'); box.className = 'brPontos'; box.setAttribute('aria-hidden', 'true');
      box.style.cssText = 'position:absolute;inset:0;z-index:0';   // o CSS do motor (.brp) põe position:relative; aqui o palco ocupa a área toda
      self.canvas.parentNode.insertBefore(box, self.canvas); self.canvas.style.display = 'none'; self.box = box;
      var palco = M.criarPalco(box, { fundo: true, rotulos: false, duracao: 900, easing: 'out', meta: QUEDA_FPS, reduzido: reduzMovimento() });
      var q = palco.qualidade && palco.qualidade();
      if (!q || q.modo === '2d' || q.gpu === 'sem WebGL') { palco.destruir(); box.remove(); self.canvas.style.display = ''; throw new Error('pontos sem WebGL'); }
      self.palco = palco; self.ok = true;
      palco.on('qualidade', function (x) { if (x && x.modo === '2d') self.pediu2d = true; });
      return self;
    });
  };
  PalcoPontos.prototype.tamanho = function (w, h) { this.w = w; this.h = h; if (!this.ok) return; this.palco.tamanho(w, h); this.layout(); this.formarBarras(); this.adiarEnquadrar(); };
  // o carro cabe na área livre: à direita do texto (computador) ou acima dele (celular); nada de ponto atrás das letras
  PalcoPontos.prototype.enquadrar = function () {
    var raiz = this.raizTela; if (!this.ok || !raiz || typeof this.palco.enquadrar !== 'function') return;
    if (['pronto', 'buscando', 'atualizando', 'abertura', 'erro', 'limite', 'carregando'].indexOf(this.estadoAtual) < 0) return;
    var pr = this.box.getBoundingClientRect(), W = pr.width, H = pr.height; if (!W || !H) return;
    var cena = raiz.querySelector('.brCena'), bloco = cena && cena.firstElementChild, fx = raiz.querySelector('.brFaixa');
    var topo = this.lugar === 'cena' ? 8 : (fx && fx.textContent.trim() ? fx.getBoundingClientRect().bottom - pr.top + 8 : 70);   /* layout_v6: a caixa já é o palco */
    var b = bloco ? bloco.getBoundingClientRect() : null;
    if (!b || !b.width) { this.palco.enquadrar(); return; }
    if (raiz.classList.contains('brCelular')) this.palco.enquadrar({ x: 0, y: topo, w: W, h: Math.max(64, b.top - pr.top - 10 - topo) });   // tela baixa com A+: o carro diminui, não invade o texto
    else { var x0 = Math.min(W * 0.48, Math.max(W * 0.38, direitaDoTexto(bloco, b.right) - pr.left + 24)); this.palco.enquadrar({ x: x0, y: topo, w: Math.max(240, W - x0 - 24), h: Math.max(200, H - topo - 16) }); }
  };
  // 22/12: onde termina, à direita, o que está escrito ou desenhado no bloco (textos, logo, ícones) — o carro começa depois
  function direitaDoTexto(bloco, padrao) {
    var dir = -1e9, rg = document.createRange(), tw = document.createTreeWalker(bloco, NodeFilter.SHOW_TEXT), n;
    while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; rg.selectNodeContents(n); [].forEach.call(rg.getClientRects(), function (r) { if (r.width > 0) dir = Math.max(dir, r.right); }); }
    [].forEach.call(bloco.querySelectorAll('img, svg'), function (e) { var r = e.getBoundingClientRect(); if (r.width > 0) dir = Math.max(dir, r.right); });
    return dir > -1e9 ? dir : padrao;
  }
  /* layout_v6: a caixa dos pontos ocupa só o lugar dela: 'palco' (peças de antes), 'cena' (a zona do palco, estados sem resposta),
     um elemento (o slot do carro ou das barras, na grade da cena) ou null (cena sem pontos: some) */
  PalcoPontos.prototype.posicionar = function (alvo) {
    if (!this.ok || !this.box) return;
    var b = this.box, pal = b.parentNode;
    if (!alvo) { b.style.visibility = 'hidden'; this.lugar = null; return; }
    if (typeof alvo === 'string') b.style.opacity = '';
    var r;
    if (alvo === 'palco') r = { left: 0, top: 0, width: pal.clientWidth, height: pal.clientHeight };
    else {
      var el = alvo === 'cena' ? pal.querySelector('.brCena') : alvo, pr = pal.getBoundingClientRect(), q = el.getBoundingClientRect ? el.getBoundingClientRect() : el;
      r = { left: q.left - pr.left, top: q.top - pr.top, width: q.width, height: q.height };
    }
    var ch = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(',');
    // sempre as 4 medidas (inset:auto apagaria left/top quando o lugar não muda: a caixa ia parar no canto do palco)
    b.style.right = 'auto'; b.style.bottom = 'auto'; b.style.visibility = '';
    b.style.left = Math.round(r.left) + 'px'; b.style.top = Math.round(r.top) + 'px'; b.style.width = Math.round(r.width) + 'px'; b.style.height = Math.round(r.height) + 'px';
    if (ch !== this.lugarCh) { this.lugarCh = ch; if (this.palco) this.palco.tamanho(); }
    this.lugar = typeof alvo === 'string' ? alvo : 'slot';
  };
  PalcoPontos.prototype.carroNoSlot = function (slot, pct) {
    if (!this.ok) return;
    var vez = this.vez = (this.vez || 0) + 1, self = this;
    this.posicionar(slot); this.palco.buscando(false);
    var W = this.box.clientWidth, H = this.box.clientHeight, box = this.box;
    box.style.transition = 'none'; box.style.opacity = '0';
    var mostra = function () { if (self.vez !== vez) return; box.style.transition = 'opacity .25s ease'; box.style.opacity = ''; };
    var falta = 2, um = function () { if (--falta <= 0) mostra(); };
    var pe = this.palco.enquadrar({ x: W * 0.03, y: H * 0.05, w: W * 0.94, h: H * 0.9 });   // o carro inteiro dentro do slot, com folga nas bordas
    if (pe && pe.then) pe.then(um, um); else um();
    setTimeout(mostra, 1600);
    this.palco.share(0, { animar: false });
    this.palco.carro(this.carroTipo).then(function () { um(); if (self.vez === vez && self.ok) self.palco.share(pct, { animar: true }); }, um);
    this.formou = 'carro';
  };
  PalcoPontos.prototype.barrasNoSlot = function (slot, itens) {
    if (!this.ok) return;
    var vez = this.vez = (this.vez || 0) + 1, self = this, box = this.box;
    this.posicionar(slot); this.palco.buscando(false);
    if (!itens.length) { box.style.opacity = ''; return; }
    // os pontos viajam do desenho anterior até as barras: essa viagem passaria da borda do slot (pontos cortados),
    // então ela acontece escondida e as barras aparecem já formadas
    box.style.transition = 'none'; box.style.opacity = '0';
    var mostra = function () { if (self.vez !== vez) return; box.style.transition = 'opacity .25s ease'; box.style.opacity = ''; };
    var pr = this.palco.formar('barras', { itens: itens, tocavel: false }, { dur: 700 }); this.formou = 'barras6';
    // só aparece depois do tempo da viagem (a promessa pode resolver antes, quando uma viagem anterior é interrompida)
    var t0 = Date.now(), depois = function () { setTimeout(mostra, Math.max(0, 850 - (Date.now() - t0))); };
    if (pr && pr.then) pr.then(depois, depois); else depois();
    setTimeout(mostra, 1500);
  };
  PalcoPontos.prototype.adiarEnquadrar = function () { var self = this; requestAnimationFrame(function () { requestAnimationFrame(function () { self.enquadrar(); }); }); };
  PalcoPontos.prototype.definir = function (itens, forma, quadro) {
    this.itens = itens.map(function (x) { return { item: x }; }); this.forma = forma; this.quadro = quadro;
    var max = Math.max.apply(null, itens.map(function (x) { return x.valor || 0; }).concat([0])) || 1;
    this.itens.forEach(function (m) { m.frac = Math.max(0, m.item.valor || 0) / max; });
    this.layout(); this.formarBarras();
  };
  PalcoPontos.prototype.limpar = function () { this.itens = []; };
  // a mesma conta do Palco3D.layout, em px: X(x) e Y(y) levam do mundo (câmera ortográfica) para a tela
  PalcoPontos.prototype.layout = function () {
    if (!this.itens.length || !this.w) return;
    var w = this.w, h = this.h, asp = w / h, q = this.quadro, hw, hh, cx, cy;
    var poss = this.itens.map(function (m) { return m.item.pos; }), pMin = Math.min.apply(null, poss), pMax = Math.max.apply(null, poss);
    var esp = q.espessura || 0.9;
    if (this.forma === 'colunas') {
      hw = Math.max(((pMax - pMin) + esp * 1.39) / (2 * (q.x1 - q.x0)), q.minLarg || 0); hh = hw / asp;
      cx = (pMin + pMax) / 2; cy = 2 * hh * q.base - hh; this.alt = 2 * hh * (q.base - q.topo);
    } else {
      hh = ((pMax - pMin) + esp) / (2 * (q.y1 - q.y0)); hw = hh * asp;
      cx = hw * (1 - 2 * q.x0); this.alt = 2 * hw * (q.x1 - q.x0); cy = 2 * hh * q.y0 - hh - pMin + esp / 2;
    }
    this.esp = esp;
    this.X = function (x) { return ((x - cx) / hw + 1) / 2 * w; };
    this.Y = function (y) { return (1 - (y - cy) / hh) / 2 * h; };
  };
  // retângulo na tela de cada barra com o tamanho t (no mundo)
  PalcoPontos.prototype.ret = function (m, t) {
    var e = this.esp, X = this.X, Y = this.Y, p = m.item.pos;
    if (this.forma === 'colunas') { var a = X(p - e * 0.695), b = X(p + e * 0.695), top = Y(t), base = Y(0); return { x: a, y: top, w: b - a, h: base - top }; }
    var y1 = Y(-p + e * 0.38), y2 = Y(-p - e * 0.38), x0 = X(0), x1 = X(t); return { x: x0, y: y1, w: x1 - x0, h: y2 - y1 };
  };
  PalcoPontos.prototype.formarBarras = function () {
    if (!this.ok || !this.itens.length || !this.X) return;
    var self = this;
    this.palco.buscando(false);
    this.palco.formar('barras', { itens: this.itens.map(function (m, i) {
      var r = self.ret(m, self.alt * m.frac), it = m.item;
      return { id: String(it.chave != null ? it.chave : i), x: r.x, y: r.y, w: Math.max(2, r.w), h: Math.max(2, r.h), cor: it.cor === 'vermelho' ? 'vermelho' : (it.cor === 'cinza' ? 'cinza' : 'branco'), destaque: it.cor === 'vermelho' };
    }) });
    this.formou = 'barras';
  };
  // o crescimento dos rótulos acompanha o mesmo ritmo do Palco3D (os pontos migram em ~0,9–1,5 s)
  PalcoPontos.prototype.desenhar = function (modo, p) { this.p = p; if (this.pediu2d && this.aoPedir2d) { var f = this.aoPedir2d; this.aoPedir2d = null; f(); } };
  PalcoPontos.prototype.projetar = function () {
    if (!this.X) return [];
    var self = this, n = this.itens.length, col = this.forma === 'colunas';
    return this.itens.map(function (m, i) {
      var ini = 0.02 + i * (0.36 / Math.max(1, n)), k = saida((self.p - ini) / 0.5), t = Math.max(0.001, self.alt * m.frac * k), p = m.item.pos;
      return col ? { item: m.item, bx: self.X(p), by: self.Y(0), tx: self.X(p), ty: self.Y(t) } : { item: m.item, bx: self.X(0), by: self.Y(-p), tx: self.X(t), ty: self.Y(-p) };
    });
  };
  // ---- o que a tela pede ao palco de pontos
  PalcoPontos.prototype.tipoPorFamilia = function (fam) {
    this.carroTipo = fam && FAMILIA_SUV.test(String(fam)) ? 'suv' : 'picape';
    if (this.ok && this.carroTipo === 'suv' && this.palco.precarregar) this.palco.precarregar('suv');   // o SUV só é baixado quando a resposta pede
  };
  PalcoPontos.prototype.mostrarCarro = function () {
    if (!this.ok) return;
    if (this.shareCarro != null) this.palco.share(this.shareCarro, { animar: false });
    this.palco.carro(this.carroTipo); this.formou = 'carro';
  };
  PalcoPontos.prototype.estado = function (e) {
    if (!this.ok || e === this.estadoAtual) return;
    this.estadoAtual = e; this.vez = (this.vez || 0) + 1;
    if (['pronto', 'buscando', 'atualizando', 'abertura', 'erro', 'limite', 'carregando', 'escolha'].indexOf(e) >= 0) this.posicionar('cena');   /* layout_v6 */
    this.adiarEnquadrar();
    if (e === 'abertura' && !this.abriu) { this.abriu = true; this.formou = 'carro'; this.palco.abrir({ carro: this.carroTipo }); return; }
    if (e === 'buscando' || e === 'atualizando') { this.mostrarCarro(); this.palco.buscando(true); return; }
    if (e === 'pronto' || e === 'erro' || e === 'limite') { this.palco.buscando(false); if (!this.abriu) { this.abriu = true; this.palco.abrir({ carro: this.carroTipo, instantaneo: reduzMovimento() }); } else this.mostrarCarro(); }
  };
  // cena de uma resposta: barras/pódio já formados em definir(); anel atrás do mostrador; texto puro = nuvem discreta
  PalcoPontos.prototype.cena = function (spec, x, temPrismas, raiz) {
    if (!this.ok) return;
    var vez = this.vez = (this.vez || 0) + 1, self = this;
    this.palco.buscando(false);
    if (temPrismas) return;
    /* fin: o carro-tanque enche com a produção do período contra a do mês anterior fechado (cheio se passar de 100%) */
    if (spec && spec.peca === 'resumo' && TANQUE && x.tanquePct != null) {
      var dq = raiz.querySelector('.brDialProd svg'), pq = this.box.getBoundingClientRect();
      if (dq && dq.getBoundingClientRect().width > 20) {
        var qq = dq.getBoundingClientRect(), fo = qq.height * 0.08;
        this.palco.enquadrar({ x: Math.max(6, qq.left - pq.left - qq.width * 0.06), y: qq.top - pq.top - fo, w: Math.min(pq.width - 12, qq.width * 1.12), h: qq.height + 2 * fo });
        this.palco.share(0, { animar: false });
        var pctT = x.tanquePct;
        this.palco.carro(this.carroTipo).then(function () { if (self.vez === vez && self.ok) self.palco.share(pctT, { animar: true }); });
        this.formou = 'carro'; return;
      }
    }
    if (spec && spec.peca === 'anel') {
      var d = spec.dados || {}, sh = num(resolver(x.conj, d.share)), dial = raiz.querySelector('.brDial'), pr = this.box.getBoundingClientRect();
      var ant = d.anterior ? num(resolver(x.conj, d.anterior)) : null, tanque = dial && dial.querySelector('svg');
      if (sh != null) this.shareCarro = sh;
      if (tanque && sh != null && TANQUE) {   // o carro-tanque: o share enche o carro de vermelho, de baixo para cima
        var q = tanque.getBoundingClientRect(), folga = q.height * 0.08;   // o carro pode passar um pouco do quadro, por cima e por baixo (só espaço preto ali)
        var x0 = Math.max(6, q.left - pr.left - q.width * 0.06), x1 = Math.min(pr.width - 6, q.right - pr.left + q.width * 0.06);   // e dos lados, até 6 px da borda
        var y0 = q.top - pr.top - folga, y1 = q.bottom - pr.top + folga, tit = raiz.querySelector('.brCena .brTitulo h2');
        if (tit && tit.getBoundingClientRect().height) y0 = Math.max(y0, tit.getBoundingClientRect().bottom - pr.top + 10);   // 22/12: título nunca encosta no carro
        this.palco.enquadrar({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        this.palco.share(0, { animar: false });
        this.palco.carro(this.carroTipo).then(function () { if (self.vez === vez && self.ok) self.palco.share(sh, { anterior: ant, animar: true }); });
        this.formou = 'carro'; return;
      }
      if (dial && sh != null) {
        var r = dial.getBoundingClientRect();
        this.palco.formar('anel', { cx: r.left - pr.left + r.width / 2, cy: r.top - pr.top + r.height / 2, r: r.width * 54 / 128, pct: sh }); this.formou = 'anel'; return;
      }
    }
    // "Novos e Seminovos" (comparativo com share): dois carros-tanque lado a lado, cada um cheio pelo próprio share
    if (spec && spec.peca === 'comparativo' && TANQUE && typeof this.palco.tanques === 'function') {
      var dc = spec.dados || {}, LA = resolver(x.conj, dc.a) || {}, LB = resolver(x.conj, dc.b) || {}, shs = [num(LA.share), num(LB.share)];
      var dls = raiz.querySelectorAll('.brCompLados .brDial'), pb = this.box.getBoundingClientRect();
      if (dls.length === 2 && shs[0] != null && shs[1] != null) {
        var regs = [].map.call(dls, function (dl, i) { var q = (dl.querySelector('svg') || dl).getBoundingClientRect(); return { x: q.left - pb.left, y: q.top - pb.top, w: q.width, h: q.height, share: shs[i] }; });
        if (regs[0].w > 20 && regs[1].w > 20) { this.palco.tanques(regs, { carro: this.carroTipo }); this.formou = 'tanques'; return; }
      }
    }
    // "Share mês a mês": as colunas viram pontos (vermelho = share, embaixo de cada mês; cinza = vendas); a linha e os números seguem nítidos
    if (spec && spec.peca === 'linha_tempo') {
      var area = raiz.querySelector('.brGraf'), sv = area && area.querySelector('svg.brSvg');
      if (sv && sv.getAttribute('data-y0')) {
        var pl = this.box.getBoundingClientRect(), sr = sv.getBoundingClientRect(), ox = sr.left - pl.left, oy = sr.top - pl.top, y0 = +sv.getAttribute('data-y0'), its = [];
        var larg = +sv.getAttribute('data-larg') || 10;
        [].forEach.call(sv.querySelectorAll('.brPonto'), function (c, i) {
          var cx = +c.getAttribute('cx'), cy = +c.getAttribute('cy'), serie = c.classList.contains('brSerieB') ? 1 : 0, duas = sv.getAttribute('data-duas') === '1';
          var w = duas ? larg * 0.8 : larg, xx = duas ? cx + (serie ? 1 : -1) * w * 0.62 - w / 2 : cx - w / 2;
          if (y0 - cy > 1) its.push({ id: 's' + i, x: ox + xx, y: oy + cy, w: w, h: y0 - cy, cor: serie ? 'branco' : 'vermelho', destaque: c.classList.contains('brPontoDest'), tocavel: false });
        });
        [].forEach.call(sv.querySelectorAll('.brCol'), function (r, i) {
          var h = +r.getAttribute('height');
          if (h > 1) its.push({ id: 'c' + i, x: ox + (+r.getAttribute('x')), y: oy + (+r.getAttribute('y')), w: +r.getAttribute('width'), h: h, cor: r.classList.contains('brColDest') ? 'branco' : 'cinza' });
        });
        if (its.length) { area.classList.add('brColPontos'); this.palco.formar('barras', { itens: its, tocavel: false }); this.formou = 'linha'; return; }
      }
    }
    if (this.formou !== 'nuvem') { this.palco.formar('nuvem'); this.formou = 'nuvem'; }
  };
  PalcoPontos.prototype.destruir = function () {
    if (!this.ok) return;
    this.ok = false; try { this.palco.destruir(); } catch (e) {}
    if (this.box) this.box.remove(); this.canvas.style.display = '';
  };

  // ------------------------------------------------------------------ mostrador de share (SVG)
  var RAIO = 54, CIRC = 2 * Math.PI * RAIO;
  function dialHtml(cls) {
    return '<div class="brDial ' + (cls || '') + '"><svg viewBox="0 0 128 128" aria-hidden="true">' +
      '<circle class="brDialFundo" cx="64" cy="64" r="' + RAIO + '"/>' +
      '<circle class="brDialArco" cx="64" cy="64" r="' + RAIO + '" stroke-dasharray="' + CIRC.toFixed(1) + '" stroke-dashoffset="' + CIRC.toFixed(1) + '" transform="rotate(-90 64 64)"/>' +
      '</svg><div class="brDialValor"><b data-v>0%</b><small>share</small></div></div>';
  }
  function setDial(el, v, fim) {   /* layout_v6: o arco anda, o número já aparece pronto (fim) */
    if (!el) return;
    el.querySelector('.brDialArco').setAttribute('stroke-dashoffset', (CIRC * (1 - clamp01((v || 0) / 100))).toFixed(1));
    el.querySelector('[data-v]').textContent = pc(fim != null ? fim : v);
  }
  // ícone na tela (icones.js do Portal); no PowerPoint vai em palavra, porque o slide não leva SVG
  function seta(a, b) { return a == null || b == null ? '' : (a > b ? window.NX_ICONE('sobe') : (a < b ? window.NX_ICONE('desce') : '=')); }
  function setaTexto(a, b) { return a == null || b == null ? '' : (a > b ? '(sobe)' : (a < b ? '(cai)' : '(igual)')); }

  // ------------------------------------------------------------------ peças
  // Cada peça monta o DOM em el e devolve { atualizar(t), prismas?: {itens, forma, quadro, rotulos(pts)} }.
  // t = ms desde o começo da cena (para a animação de entrada).
  var PECAS = {};

  PECAS.numero = function (el, c, x) {
    var d = c.dados || {}, v = num(resolver(x.conj, d.valor)), ant = d.comparar_com ? num(resolver(x.conj, d.comparar_com)) : null;
    var perc = d.formato === 'percentual' || /share$/.test(caminho(d.valor) || '');
    var moe = d.formato === 'moeda' || unidadeDe(String(caminho(d.valor) || '').split('.').pop()) === 'R$';   /* brn */
    var f = function (val) { return moe ? moeda(val) : (perc ? pc(val) : inteiro(val)); };
    var nF = v == null ? 1 : f(v).length, tam = nF > 5 ? ' style="white-space:nowrap;font-size:min(clamp(40px,' + Math.floor(160 / nF) + 'vw,230px),' + Math.floor(220 / nF) + 'vh)"' : '';   /* brn: R$ cabe na tela */
    el.innerHTML = '<div class="brNumero">' + tituloHtml(c) + '<b class="brGigante" data-n' + tam + '>' + f(0) + '</b>' +
      '<span class="brSub">' + esc(trocaMarcadores(d.rotulo || '', x.nomes)) + '</span>' +
      (ant != null ? '<p class="brContra"><span>contra ' + f(ant) + '</span><i class="' + (v < ant ? 'brCaiu' : '') + '">' + seta(v, ant) + '</i></p>' : '') + '</div>';
    var b = el.querySelector('[data-n]'), contra = el.querySelector('.brContra');
    return { atualizar: function (t) {
      var k = saida(t / 1100);
      b.textContent = v == null ? '—' : f(v); void k;   /* layout_v6: sem contagem */
      if (contra) contra.style.opacity = String(saida((t - 900) / 500));
    } };
  };

  PECAS.anel = function (el, c, x) {
    var d = c.dados || {}, sh = num(resolver(x.conj, d.share)), vd = num(resolver(x.conj, d.vendas)), fi = num(resolver(x.conj, d.financiadas));
    var ant = d.anterior ? num(resolver(x.conj, d.anterior)) : null;
    el.innerHTML = '<div class="brAnel">' + tituloHtml({ titulo: tituloAnel(c, x) }) + '<div class="brAnelCorpo">' +
      '<div class="brPar">' + (vd != null ? '<div class="brStat"><b data-v>0</b><span>vendas</span></div>' : '') +
      (fi != null ? '<div class="brStat"><b data-f>0</b><span>financiadas</span></div>' : '') + '</div>' +
      '<div class="brAnelDial">' + dialHtml('brDialGigante brDialVermelho') +
      (ant != null ? '<p class="brContra"><span>antes ' + pc(ant) + '</span><i class="' + (sh < ant ? 'brCaiu' : '') + '">' + seta(sh, ant) + '</i></p>' : '') + '</div></div></div>';
    var bv = el.querySelector('[data-v]'), bf = el.querySelector('[data-f]'), dial = el.querySelector('.brDial'), dw = el.querySelector('.brAnelDial'), contra = el.querySelector('.brContra');
    return { atualizar: function (t) {
      var k = saida(t / 1000);
      if (bv) bv.textContent = inteiro(vd); void k;   /* layout_v6: sem contagem */
      if (bf) bf.textContent = inteiro(fi);
      var s = saida((t - 500) / 1100);
      dw.style.opacity = String(saida((t - 350) / 400));
      setDial(dial, (sh || 0) * s, sh || 0);
      if (contra) contra.style.opacity = String(saida((t - 1500) / 400));
    } };
  };

  // rótulos de ponto que cruzam outro rótulo (coluna, mês ou outro ponto): primeiro trocam de lado (acima ↔ abaixo do ponto);
  // se ainda cruzarem, some o menos importante (o destaque e o último mês ficam sempre)
  function desembaralharRotulos(area, n, H) {
    function caixa(el) { try { var b = el.getBBox(); return b && b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; } catch (e) { return null; } }
    function cruza(a, o) { return a.x < o.x + o.w - 1 && o.x < a.x + a.w - 1 && a.y < o.y + o.h - 1 && o.y < a.y + a.h - 1; }
    function peso(t) { var k = t.getAttribute('data-pn').split(':'); return t.classList.contains('brPontoNumDest') ? 0 : (+k[1] === n - 1 ? 1 : 2); }
    var fixos = [].slice.call(area.querySelectorAll('.brColNum, .brMesRot')).map(caixa).filter(Boolean), postos = [];
    var ts = [].slice.call(area.querySelectorAll('.brPontoNum')).sort(function (a, b) { return peso(a) - peso(b); });
    ts.forEach(function (t) {
      var py = +t.getAttribute('data-py'), y0 = +t.getAttribute('y'), lados = [y0, y0 < py ? py + 20 : py - 10];
      for (var j = 0; j < lados.length; j++) {
        t.setAttribute('y', lados[j].toFixed(1)); var b = caixa(t);
        if (b && b.y >= 0 && b.y + b.h <= H && !fixos.concat(postos).some(function (o) { return cruza(b, o); })) { postos.push(b); return; }
      }
      t.setAttribute('y', y0.toFixed(1));
      if (peso(t) < 2) { var b0 = caixa(t); if (b0) postos.push(b0); } else t.style.display = 'none';
    });
  }

  // linha do tempo (SVG desenhado no tamanho real da área: nada esticado)
  PECAS.linha_tempo = function (el, c, x) {
    var d = c.dados || {}, sa = resolver(x.conj, d.serie) || [], sb = d.serie_b ? (resolver(x.conj, d.serie_b) || []) : null;
    var medidas = Array.isArray(d.medidas) && d.medidas.length ? d.medidas : ['share'];
    var linhaMed = medidas.indexOf('share') >= 0 ? 'share' : medidas[0];
    var colunas = !sb && medidas.indexOf('vendas') >= 0 && linhaMed !== 'vendas';
    var nomeA = rotuloDe(x.conj, d.serie) || '', nomeB = sb ? rotuloDe(x.conj, d.serie_b) : '';
    el.innerHTML = '<div class="brLinha">' + tituloHtml(c) +
      '<div class="brLegLinha">' + (sb ? '<span class="brLegA"><i></i>' + esc(nomeA) + '</span><span class="brLegB"><i></i>' + esc(nomeB) + '</span>'
        : '<span class="brLegA"><i></i>' + esc(MEDIDA_NOME[linhaMed]) + '</span>' + (colunas ? '<span class="brLegCol"><i></i>vendas</span>' : '')) + '</div>' +
      '<div class="brGraf"></div></div>';
    var area = el.querySelector('.brGraf');
    var W = Math.max(200, area.clientWidth), H = Math.max(150, area.clientHeight);
    var n = sa.length, cel = x.celular;
    var padL = 8, padR = 8, padT = 30, padB = 30;
    var slot = (W - padL - padR) / Math.max(1, n);
    var xs = function (i) { return padL + slot * (i + 0.5); };
    var vals = sa.map(function (it) { return num(it[linhaMed]); }).concat(sb ? sb.map(function (it) { return num(it[linhaMed]); }) : []).filter(function (v) { return v != null; });
    var maxV = Math.max.apply(null, vals.concat([1]));
    var topo = linhaMed === 'share' ? Math.max(60, Math.ceil((maxV + 5) / 10) * 10) : maxV * 1.15;
    // com colunas de vendas: a linha do share fica na faixa de cima e as colunas na de baixo (como no PowerPoint), sem cruzar rótulos
    var plotH = H - padT - padB, rotH = cel ? 18 : 20, faixaLinha = colunas ? plotH * 0.56 : plotH;
    var yLinha = function (v) { return padT + faixaLinha * (1 - v / topo); };
    var maxCol = colunas ? Math.max.apply(null, sa.map(function (it) { return it.vendas || 0; }).concat([1])) : 1;
    var altCol = colunas ? Math.max(20, plotH - faixaLinha - 8 - rotH - 6) : 0;
    // quais pontos ganham o número: todos no computador; no celular, destaque + maior + menor + último (e os 2 lados com 2 séries)
    function marcados(serie) {
      var idx = serie.map(function (_, i) { return i; });
      if (!cel || n <= 5) return idx;
      var vs = serie.map(function (it) { return num(it[linhaMed]); });
      var iMax = vs.indexOf(Math.max.apply(null, vs.filter(function (v) { return v != null; })));
      var iMin = vs.indexOf(Math.min.apply(null, vs.filter(function (v) { return v != null; })));
      var iDest = serie.map(function (it) { return String(it.chave); }).indexOf(String(c.destaque));
      return idx.filter(function (i) { return i === iMax || i === iMin || i === iDest || i === n - 1; });
    }
    var svg = '<svg class="brSvg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" data-y0="' + yLinha(0).toFixed(1) + '" data-larg="' + Math.min(sb ? 12 : 16, slot * (sb ? 0.22 : 0.3)).toFixed(1) + '" data-duas="' + (sb ? 1 : 0) + '">';
    svg += '<line class="brEixo" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (H - padB) + '" y2="' + (H - padB) + '"/>';
    if (colunas) sa.forEach(function (it, i) {
      var hc = altCol * (it.vendas || 0) / maxCol, dest = String(it.chave) === String(c.destaque);
      svg += '<rect class="brCol' + (dest ? ' brColDest' : '') + '" data-c="' + i + '" x="' + (xs(i) - Math.min(16, slot * 0.32)).toFixed(1) + '" width="' + Math.min(32, slot * 0.64).toFixed(1) +
        '" y="' + (H - padB - hc).toFixed(1) + '" height="' + hc.toFixed(1) + '"/>' +
        '<text class="brColNum" data-cn="' + i + '" x="' + xs(i).toFixed(1) + '" y="' + (H - padB - hc - 5).toFixed(1) + '">' + inteiro(it.vendas) + '</text>';
    });
    function caminhoSerie(serie) {
      return serie.map(function (it, i) { var v = num(it[linhaMed]); return v == null ? null : (xs(i).toFixed(1) + ',' + yLinha(v).toFixed(1)); }).filter(Boolean).join(' ');
    }
    var series = [{ s: sa, cls: 'brSerieA' }].concat(sb ? [{ s: sb, cls: 'brSerieB' }] : []);
    series.forEach(function (S, si) {
      svg += '<polyline class="brPoli ' + S.cls + '" data-p="' + si + '" points="' + caminhoSerie(S.s) + '"/>';
      var mk = marcados(S.s);
      S.s.forEach(function (it, i) {
        var v = num(it[linhaMed]); if (v == null) return;
        var dest = String(it.chave) === String(c.destaque);
        svg += '<circle class="brPonto ' + S.cls + (dest ? ' brPontoDest' : '') + '" data-pt="' + si + ':' + i + '" cx="' + xs(i).toFixed(1) + '" cy="' + yLinha(v).toFixed(1) + '" r="' + (dest ? 6 : 4) + '"/>';
        if (mk.indexOf(i) >= 0) {
          var outro = sb ? num((si === 0 ? sb : sa)[i] && (si === 0 ? sb : sa)[i][linhaMed]) : null;
          var vizA = i > 0 ? num(S.s[i - 1][linhaMed]) : null, vizB = i < n - 1 ? num(S.s[i + 1][linhaMed]) : null;
          var vale = !sb && vizA != null && vizB != null && v < vizA && v < vizB;   // ponto num vale: rótulo embaixo, fora das linhas que descem até ele
          var abaixo = vale || (outro != null && (v < outro || (v === outro && si === 1)));
          svg += '<text class="brPontoNum ' + S.cls + (dest ? ' brPontoNumDest' : '') + '" data-pn="' + si + ':' + i + '" data-py="' + yLinha(v).toFixed(1) + '" x="' + xs(i).toFixed(1) + '" y="' + (abaixo ? yLinha(v) + 20 : yLinha(v) - 10).toFixed(1) + '">' + fmt(linhaMed, v) + '</text>';
        }
      });
    });
    sa.forEach(function (it, i) { svg += '<text class="brMesRot' + (String(it.chave) === String(c.destaque) ? ' brMesDest' : '') + '" x="' + xs(i).toFixed(1) + '" y="' + (H - 9) + '">' + esc(it.rotulo || it.chave) + '</text>'; });
    svg += '</svg>';
    area.innerHTML = svg;
    desembaralharRotulos(area, n, H);
    var polis = area.querySelectorAll('.brPoli'), pontos = area.querySelectorAll('.brPonto'), pnums = area.querySelectorAll('.brPontoNum');
    var cols = area.querySelectorAll('.brCol'), cnums = area.querySelectorAll('.brColNum');
    var comp = []; polis.forEach(function (pl) { var L = 0; try { L = pl.getTotalLength(); } catch (e) { L = W * 2; } comp.push(L); pl.style.strokeDasharray = L + ' ' + L; pl.style.strokeDashoffset = L; });
    return { atualizar: function (t) {
      var kc = saida(t / 900);
      cols.forEach(function (r, i) { r.style.transform = 'scaleY(' + saida((t - i * 45) / 700) + ')'; });
      cnums.forEach(function (r) { r.style.opacity = String(saida((t - 600) / 400)); });
      polis.forEach(function (pl, i) { pl.style.strokeDashoffset = String(comp[i] * (1 - saida((t - 250 - i * 200) / 1400))); });
      pontos.forEach(function (p) {
        var k = p.getAttribute('data-pt').split(':'), at = 250 + (+k[0]) * 200 + 1400 * (+k[1] + 0.5) / Math.max(1, n);
        p.style.opacity = String(saida((t - at) / 200));
      });
      pnums.forEach(function (p) {
        var k = p.getAttribute('data-pn').split(':'), at = 250 + (+k[0]) * 200 + 1400 * (+k[1] + 0.5) / Math.max(1, n);
        p.style.opacity = String(saida((t - at - 100) / 300));
      });
      return kc;
    } };
  };

  // barras: 1 série (até 8) ou 2 séries lado a lado (serie_b, ex.: Bandeirantes × Gastão por departamento)
  PECAS.barras = function (el, c, x) {
    var d = c.dados || {}, med = d.medida || 'vendas';
    var sa = (resolver(x.conj, d.serie) || []).slice(0, 8), sb = d.serie_b ? (resolver(x.conj, d.serie_b) || []).slice(0, 8) : null;
    var nomeA = sb ? rotuloDe(x.conj, d.serie) : '', nomeB = sb ? rotuloDe(x.conj, d.serie_b) : '';
    var cats = sa.map(function (it) {
      var b = sb ? sb.filter(function (o) { return String(o.chave) === String(it.chave); })[0] : null;
      return { chave: it.chave, nome: nomeItem(it, x.nomes), completo: nomeCompleto(it, x.nomes), a: num(it[med]), b: b ? num(b[med]) : null };
    });
    var max = Math.max.apply(null, cats.map(function (k) { return Math.max(k.a || 0, k.b || 0); }).concat([0])) || 1;
    var dests = sb ? {} : destaquesBarras(sa, med, c.destaque, c);
    var corA = function (k) { return sb || dests[String(k.chave)] ? 'vermelho' : 'branco'; };
    var legenda = sb ? '<div class="brLegLinha"><span class="brLegA"><i></i>' + esc(nomeA) + '</span><span class="brLegB"><i></i>' + esc(nomeB) + '</span></div>' : '';
    var usar3d = x.tres && x.palco3d && x.palco3d.ok;
    if (!usar3d) {
      var largN = Math.max.apply(null, cats.map(function (k) { return Math.max(fmt(med, k.a).length, k.b != null ? fmt(med, k.b).length : 0); }).concat([4]));   /* brn */
      el.innerHTML = '<div class="brBarras2d' + (x.celular ? ' brDeitadas' : ' brEmPe') + (sb ? ' brDuplas' : '') + '" style="--br-num-w:' + Math.max(64, largN * 13 + 12) + 'px">' + tituloHtml(c) + legenda + '<div class="brBarrasCorpo">' + cats.map(function (k) {
        var cls = dests[String(k.chave)] ? ' brDest' : '';
        var barra = function (v, lado) { return '<div class="brB2Lado' + lado + '"><div class="brTrilho" style="--f:' + ((v || 0) / max).toFixed(4) + '"><i></i><b>' + fmt(med, v) + '</b></div></div>'; };
        return '<div class="brB2' + cls + '"><span class="brB2Nome"' + nomeAttr(k.nome, k.completo) + '>' + esc(k.nome) + '</span><div class="brB2Valores">' + barra(k.a, ' brLadoA') + (sb ? barra(k.b, ' brLadoB') : '') + '</div></div>';
      }).join('') + '</div><p class="brMedida">' + esc(MEDIDA_NOME[med] || med) + '</p></div>';
      var trs = el.querySelectorAll('.brTrilho');
      return { atualizar: function (t) {
        trs.forEach(function (tr, k) {
          var f = parseFloat(tr.style.getPropertyValue('--f')) || 0, kk = saida((t - k * 70) / 900);
          tr.firstChild.style.transform = (x.celular ? 'scaleX(' : 'scaleY(') + (f * kk) + ')';
          tr.lastChild.style.opacity = String(saida((t - 500 - k * 70) / 400));
        });
      } };
    }
    // 3D: o DOM só leva o título e os rótulos; os prismas são do Palco3D
    el.innerHTML = '<div class="brBarras3d">' + tituloHtml(c) + legenda + '<p class="brMedida brMedida3d">' + esc(MEDIDA_NOME[med] || med) + '</p></div>';
    var itens = [];
    cats.forEach(function (k, i) {
      if (sb) {
        var g = x.celular ? i * 2.3 : i * 3.2;
        itens.push({ chave: k.chave, lado: 'a', valor: k.a, nome: k.nome, cor: 'vermelho', pos: g });
        itens.push({ chave: k.chave, lado: 'b', valor: k.b, nome: k.nome, cor: 'branco', pos: g + (x.celular ? 0.95 : 1.25) });
      } else itens.push({ chave: k.chave, valor: k.a, nome: k.nome, completo: k.completo, cor: corA(k), pos: i * (x.celular ? 1.0 : 1.5), dest: !!dests[String(k.chave)] });
    });
    var quadro = x.celular ? { y0: x.q.topoFrac + 0.04, y1: x.q.baseFrac - 0.05, x0: 0.37, x1: 0.80, espessura: sb ? 0.6 : 0.62 }
      : { x0: 0.06, x1: 0.94, topo: x.q.topoFrac + 0.06, base: x.q.baseFrac - 0.07, espessura: sb ? 0.75 : 0.9, minLarg: 5.2 };
    return {
      prismas: { itens: itens, forma: x.celular ? 'deitadas' : 'colunas', quadro: quadro },
      rotulosHtml: itens.map(function (it, i) {
        var cls = it.cor === 'vermelho' && !sb ? ' brRotDest' : '';
        var mostrarNome = !sb || it.lado === 'a';
        return '<div class="brRot brRotNome' + cls + (sb ? ' brRotCat' : '') + '" data-i="' + i + '"' + (mostrarNome ? '' : ' hidden') + ' title="' + esc(it.completo || it.nome) + '">' + esc(it.nome) + '</div>' +
          '<div class="brRot brRotNum' + cls + (sb ? (it.lado === 'a' ? ' brRotA' : ' brRotB') : '') + '" data-n="' + i + '">' + fmt(med, it.valor) + '</div>';
      }).join(''),
      posicionar: function (pts, raiz, p, w, h) {
        var nomes = raiz.querySelectorAll('.brRotNome'), nums = raiz.querySelectorAll('.brRotNum'), cel = x.celular;
        pts.forEach(function (q, i) {
          var nm = nomes[i], nu = nums[i], op = String(saida((p - 0.05 - i * 0.03) / 0.3));
          if (nu) nu.style.opacity = op;
          if (nm) nm.style.opacity = op;
          if (cel) {
            if (nm && !nm.hidden) {
              var yNome = sb ? (q.by + pts[i + 1].by) / 2 : q.by;
              nm.style.transform = 'translate(' + (q.bx - 10).toFixed(1) + 'px,' + yNome.toFixed(1) + 'px) translate(-100%,-50%)';
            }
            if (nu) nu.style.transform = 'translate(' + Math.min(w - nu.offsetWidth - 6, q.tx + 8).toFixed(1) + 'px,' + q.ty.toFixed(1) + 'px) translate(0,-50%)';
          } else {
            if (nu) nu.style.transform = 'translate(' + q.tx.toFixed(1) + 'px,' + (q.ty - 8).toFixed(1) + 'px) translate(-50%,-100%)';
            if (nm && !nm.hidden) {
              var xNome = sb ? (q.bx + pts[i + 1].bx) / 2 : q.bx;
              nm.style.transform = 'translate(' + xNome.toFixed(1) + 'px,' + (q.by + 10).toFixed(1) + 'px) translate(-50%,0)';
            }
          }
        });
      }
    };
  };

  PECAS.comparativo = function (el, c, x) {
    var d = c.dados || {}, A = resolver(x.conj, d.a) || {}, B = resolver(x.conj, d.b) || {};
    var medidas = Array.isArray(d.medidas) && d.medidas.length ? d.medidas : ['vendas', 'share'];
    var nomes = [rotuloDe(x.conj, d.a) || 'A', rotuloDe(x.conj, d.b) || 'B'], lados = [A, B];
    var dC = listaDestaques(c) || (c.destaque === 'a' || c.destaque === 'b' ? (function () { var o = {}; o[c.destaque] = true; return o; })() : {});
    var eDest = function (i) { return !!dC[i ? 'b' : 'a']; };
    var temShare = medidas.indexOf('share') >= 0, outras = medidas.filter(function (m) { return m !== 'share'; });
    var maxM = {}; outras.forEach(function (m) { maxM[m] = Math.max(num(A[m]) || 0, num(B[m]) || 0) || 1; });
    el.innerHTML = '<div class="brComp' + (temShare && TANQUE ? ' brCompTanque' : '') + '">' + tituloHtml(c) + '<div class="brCompLados">' + lados.map(function (L, i) {
      return '<div class="brLado' + (eDest(i) ? ' brLadoDest' : '') + '" data-l="' + i + '"><h3' + nomeAttr(nomes[i]) + '>' + esc(nomes[i]) + '</h3>' +
        (temShare ? dialHtml('brDialMedio' + (eDest(i) ? ' brDialVermelho' : '')) : '') +
        '<div class="brCompLinhas">' + outras.map(function (m) {
          return '<div class="brCompLinha"><p><span>' + esc(MEDIDA_NOME[m] || m) + '</span><b data-m="' + m + '">0</b></p><div class="brTrilho brTrilhoH"><i data-b="' + m + '"></i></div></div>';
        }).join('') + '</div></div>';
    }).join('') + '</div></div>';
    var blocos = [0, 1].map(function (i) { var b = el.querySelector('[data-l="' + i + '"]'); return { L: lados[i], b: b, dial: b.querySelector('.brDial') }; });
    return { atualizar: function (t) {
      blocos.forEach(function (o, i) {
        var k = saida((t - i * 120) / 1100);
        if (o.dial) setDial(o.dial, (num(o.L.share) || 0) * saida((t - 200 - i * 120) / 1200), num(o.L.share) || 0);
        outras.forEach(function (m) {
          var v = num(o.L[m]) || 0;
          o.b.querySelector('[data-m="' + m + '"]').textContent = fmt(m, v);   /* layout_v6: sem contagem */
          o.b.querySelector('[data-b="' + m + '"]').style.transform = 'scaleX(' + (v / maxM[m]) * k + ')';
        });
      });
    } };
  };

  // pódio: os 3 primeiros (ordem 2º-1º-3º); altura proporcional à medida; empate primeiro, desempate depois
  PECAS.podio = function (el, c, x) {
    var d = c.dados || {}, med = d.medida || 'financiadas', itens = (resolver(x.conj, d.serie) || []).slice(0, 6);
    var rk = resolver(x.conj, String(caminho(d.serie) || '').replace(/\.itens$/, '')) || {};
    var empatados = itens.filter(function (it) { return it.empatado; });
    var titulo = empatados.length >= 2 ? 'Empate em ' + fmt(med, empatados[0][med]) + ' ' + (MEDIDA_NOME[med] || med) : (c.titulo || '');
    var ordem = itens.length === 3 ? [1, 0, 2] : itens.map(function (_, i) { return i; });
    var max = Math.max.apply(null, itens.map(function (it) { return num(it[med]) || 0; }).concat([0])) || 1;
    var dests = destaquesRanking(itens, null, c);
    var cartao = function (it, pos) {
      if (it.posicao != null) pos = it.posicao - 1;
      return '<span class="brPosN">' + (pos + 1) + 'º</span><b class="brPodNome"' + nomeAttr(nomeItem(it, x.nomes), nomeCompleto(it, x.nomes)) + '>' + esc(nomeItem(it, x.nomes)) + '</b>' +
        '<em>' + fmt(med, it[med]) + ' ' + esc(MEDIDA_NOME[med] || med) + '</em>' +
        '<small>' + inteiro(it.vendas) + ' vendas · ' + pc(it.share) + '</small>' + (it.empatado ? '<span class="brSelo">EMPATE</span>' : '');
    };
    var cab = '<div class="brTitulo"><h2' + (empatados.length >= 2 ? ' class="brTituloEmpate"' : '') + '>' + esc(titulo) + '</h2>' +
      (empatados.length >= 2 ? '<p class="brSubTitulo">desempate pelo maior share</p>' : '') + '</div>';
    var usar3d = x.tres && x.palco3d && x.palco3d.ok && itens.length <= 3;
    if (!usar3d) {
      el.innerHTML = '<div class="brPodio' + (itens.length > 3 ? ' brPodioMuitos' : '') + '">' + cab + '<div class="brPodioCorpo">' + ordem.map(function (i) {
        var it = itens[i];
        return '<div class="brDegrau brPos' + (i === 0 ? 1 : i + 1) + (dests[String(it.chave)] ? ' brDest' : '') + '" data-i="' + i + '"><div class="brCartao">' + cartao(it, i) + '</div>' +
          '<div class="brBloco" style="--f:' + ((num(it[med]) || 0) / max).toFixed(4) + '"></div></div>';
      }).join('') + '</div></div>';
      var degs = el.querySelectorAll('.brDegrau');
      return { atualizar: function (t) {
        degs.forEach(function (g, k) {
          var i = +g.getAttribute('data-i'), at = Math.max(0, (itens.length - 1 - i)) * 220;
          g.style.opacity = String(saida((t - at) / 450));
          g.querySelector('.brBloco').style.transform = 'scaleY(' + saida((t - at) / 800) + ')';
        });
      } };
    }
    el.innerHTML = '<div class="brPodio brPodio3d">' + cab + '</div>';
    var pr = ordem.map(function (i, k) { return { chave: itens[i].chave, valor: num(itens[i][med]) || 0, cor: dests[String(itens[i].chave)] ? 'vermelho' : 'branco', pos: k * 2.2, idx: i }; });
    var quadro = { x0: x.celular ? 0.12 : 0.28, x1: x.celular ? 0.88 : 0.72, topo: x.q.topoFrac + (x.celular ? 0.25 : 0.24), base: x.q.baseFrac - 0.03, espessura: 1.1, minLarg: 3.6 };
    return {
      prismas: { itens: pr, forma: 'colunas', quadro: quadro },
      rotulosHtml: pr.map(function (q, k) {
        var it = itens[q.idx];
        return '<div class="brRot brRotPod' + (dests[String(it.chave)] ? ' brRotDest' : '') + '" data-k="' + k + '">' + cartao(it, q.idx) + '</div>';
      }).join(''),
      posicionar: function (pts, raiz, p, w, h) {
        var rs = raiz.querySelectorAll('.brRotPod');
        // largura do cartão = distância real entre as colunas (no celular estreito as colunas ficam mais perto que w/3)
        var xs = pts.map(function (q) { return q.tx; }).sort(function (a, b) { return a - b; }), passo = Infinity;
        for (var j = 1; j < xs.length; j++) passo = Math.min(passo, xs[j] - xs[j - 1]);
        pts.forEach(function (q, k) {
          var r = rs[k]; if (!r) return;
          var at = (2 - pr[k].idx) * 0.09;
          r.style.opacity = String(saida((p - at) / 0.25));
          var larg = Math.min(w / 3 - 8, passo - 8, 260);
          r.style.width = larg + 'px';
          r.style.transform = 'translate(' + q.tx.toFixed(1) + 'px,' + (q.ty - 10).toFixed(1) + 'px) translate(-50%,-100%)';
        });
      }
    };
  };

  PECAS.tabela = function (el, c, x) {
    var d = c.dados || {}, linhas = (resolver(x.conj, d.serie) || []).slice(0, 6);
    var cols = (Array.isArray(d.colunas) && d.colunas.length ? d.colunas : ['vendas', 'financiadas', 'share']).filter(function (k) { return COLUNA_NOME[k]; });
    var dests = destaquesRanking(linhas, c.destaque, c);
    el.innerHTML = '<div class="brTabela">' + tituloHtml(c) + '<table><thead><tr><th scope="col"><span class="brSr">Nome</span></th>' +
      cols.map(function (k) { return '<th scope="col"><span class="brColLonga">' + COLUNA_NOME[k] + '</span><abbr class="brColCurta" title="' + COLUNA_NOME[k] + '">' + COLUNA_CURTA[k] + '</abbr></th>'; }).join('') + '</tr></thead><tbody>' +
      linhas.map(function (it, i) {
        var eh = !!dests[String(it.chave)];
        return '<tr class="' + (eh ? 'brLinhaDest' : '') + '"><th scope="row"><span class="brTabNome"' + nomeAttr(nomeItem(it, x.nomes), nomeCompleto(it, x.nomes)) + '>' + esc(nomeItem(it, x.nomes)) + '</span>' + (it.empatado ? '<span class="brSelo">EMPATE</span>' : '') + '</th>' +
          cols.map(function (k) { return '<td>' + fmt(k, it[k], true) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    var trs = el.querySelectorAll('tbody tr');
    return { atualizar: function (t) { trs.forEach(function (r, i) { var k = saida((t - i * 140) / 450); r.style.opacity = String(k); r.style.transform = 'translateY(' + ((1 - k) * 10).toFixed(1) + 'px)'; }); } };
  };

  /* fin início (23/12, Luis): a resposta em reais. "resumo" abre com produção e receita em números grandes e, embaixo, retorno,
     seguro e retorno médio, cada um com a variação em R$ e em % contra o período que o servidor diz. "detalhe" é a tabela
     completa (ordenável, com a linha de total), que abre o nível seguinte ao tocar numa linha: loja → vendedores → contratos.
     Nos contratos, só os últimos 8 caracteres do chassi; nada de cliente. Número que não existe no corte: "não disponível". */
  var FIN_NOME = { producao: 'Produção', receita: 'Receita', retorno: 'Retorno', seguro: 'Seguro', retorno_medio_pct: 'Retorno médio',
    retorno_medio_rs: 'Retorno médio por contrato', ticket_medio: 'Ticket médio', contratos: 'Contratos', parcela_media: 'Parcela média',
    prazo_medio: 'Prazo médio', vendas: 'Vendas', share: 'Share', financiadas: 'Financiadas', chassi8: 'Chassi', data: 'Data', modelo: 'Modelo',
    banco: 'Banco', plano: 'Plano', parcela: 'Parcela', prazo: 'Prazo', vendedor: 'Vendedor', loja: 'Loja', penetracao_pct: 'Penetração do seguro',
    var_receita: 'Var. receita', seguro_contratos: 'Com seguro', seguro_medio: 'Seguro médio', penetracao_seguro_pct: 'Penetração do seguro',
    balao: 'Balão', mes: 'Mês', contrato: 'Contrato', departamento: 'Departamento', familia: 'Modelo' };
  function finNome(k) { return (UNIDADES[k] && UNIDADES[k].rotulo) || FIN_NOME[k] || k; }
  function finFmt(k, v, cent) {
    if (k === 'data' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(8, 10) + '/' + v.slice(5, 7);
    if (typeof v === 'string') return esc(v);
    if (v == null || isNaN(v)) return '—';
    var u = unidadeDe(k);
    if (k === 'var_receita') return (v > 0 ? '+' : '') + moeda(v, cent);
    if (u === 'R$' || FIN_RS.test(k)) return moeda(v, cent);
    if (u === '%' || /_pct$|^share$/.test(k)) return cent ? (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + '%' : pc(v);   /* tabela: sempre 1 casa */
    if (u === 'meses' || /^prazo/.test(k)) return decimal1(v) + (u === 'meses' || /^prazo/.test(k) ? ' meses' : '');
    return inteiro(v);
  }
  function finVar(k, it) {
    var a = num(it['ant_' + k]), v = num(it[k]), d = num(it['var_' + k]), p = num(it['varpct_' + k]);
    if (d == null && a != null && v != null) d = v - a;
    if (d == null) return '';
    var sobe = d > 0, cai = d < 0, sinal = sobe ? '+' : (cai ? '−' : '');
    var dTxt = /_pct$|^share$/.test(k) ? pontosPp(d) : sinal + finFmt(k, Math.abs(d)).replace(/^−/, '');
    return '<span class="brFinVar' + (cai ? ' brCaiu' : '') + '">' + seta(v, a) + '<span>' + dTxt + (p != null && !/_pct$|^share$/.test(k) ? ' (' + (p > 0 ? '+' : (p < 0 ? '−' : '')) + pc(Math.abs(p)) + ')' : '') + '</span></span>';
  }
  PECAS.resumo = function (el, c, x) {
    var d = c.dados || {}, it = resolver(x.conj, d.base) || {}, nd = {};
    (Array.isArray(d.indisponivel) ? d.indisponivel : []).forEach(function (k) { nd[k] = 1; });
    var grandes = d.grandes || ['producao', 'receita'], menores = d.menores || ['retorno', 'seguro', 'retorno_medio_pct'];
    var bloco = function (k, grande) {
      var semDado = nd[k] || it[k] == null;
      return '<div class="brFinItem' + (grande ? ' brFinGrande' : '') + '"><span class="brFinRot">' + esc(finNome(k)) + (k === 'retorno_medio_pct' ? ' <small>(com seguro)</small>' : '') + '</span>' +
        '<b class="brFinValor" data-k="' + esc(k) + '">' + (semDado ? 'não disponível' : finFmt(k, 0)) + '</b>' + (semDado ? '' : finVar(k, it)) + '</div>';
    };
    var tq = d.tanque && num(resolver(x.conj, d.tanque.valor)) != null && num(resolver(x.conj, d.tanque.base)) ? d.tanque : null;
    el.innerHTML = '<div class="brFin">' + tituloHtml(c) +
      '<div class="brFinGrandes">' + grandes.map(function (k) { return bloco(k, true); }).join('') + '</div>' +
      (tq ? '<div class="brFinTanque">' + dialHtml('brDialMedio brDialVermelho brDialProd') + '<p class="brFinTanqueLeg"></p></div>' : '') +
      '<div class="brFinMenores">' + menores.map(function (k) { return bloco(k, false); }).join('') + '</div>' +
      (d.contra ? '<p class="brFinContra">' + esc(d.contra) + '</p>' : '') + '</div>';
    if (tq) {
      var pv = num(resolver(x.conj, tq.valor)), pb = num(resolver(x.conj, tq.base)), pct = pv / pb * 100;
      var leg = el.querySelector('.brFinTanqueLeg'), dv = el.querySelector('.brDialProd');
      leg.textContent = (tq.legenda || 'Produção contra a do mês anterior fechado') + ': ' + pc(pct) + (pct > 100 ? ' — passou ' + pc(pct - 100) : '');
      if (dv) { var sm = dv.querySelector('small'); if (sm) sm.textContent = ''; }
      x.tanquePct = Math.min(100, pct);
    }
    var vals = [].map.call(el.querySelectorAll('[data-k]'), function (b) { var k = b.getAttribute('data-k'); return { b: b, k: k, v: nd[k] ? null : num(it[k]) }; });
    var dial = el.querySelector('.brDialProd');
    return { atualizar: function (t) {
      var q = saida(t / 1100);
      vals.forEach(function (o) { if (o.v == null) return; o.b.textContent = finFmt(o.k, o.v); });   /* layout_v6: sem contagem */
      if (dial && x.tanquePct != null) setDial(dial, x.tanquePct * q, x.tanquePct);
    } };
  };
  function finAchatar(l) {
    if (!l || typeof l !== 'object') return {};
    if (!l.valores) return l;
    var it = { chave: l.chave, rotulo: l.rotulo, abre: l.abre, estimativa: l.estimativa };
    Object.keys(l.valores).forEach(function (k) { it[k] = l.valores[k]; });
    Object.keys(l.anterior || {}).forEach(function (k) { it['ant_' + k] = l.anterior[k]; });
    Object.keys(l.variacao || {}).forEach(function (k) { var vr = l.variacao[k]; if (vr && typeof vr === 'object') { if (vr.abs != null) it['var_' + k] = vr.abs; if (vr.pct != null) it['varpct_' + k] = vr.pct; } });
    return it;
  }
  PECAS.detalhe = function (el, c, x) {
    var d = c.dados || {};
    var nivel0 = { titulo: c.titulo || 'Detalhe', corte: d.corte || '', linhas: (resolver(x.conj, d.serie) || []).map(finAchatar),
      total: d.total ? finAchatar(resolver(x.conj, d.total)) : null, colunas: d.colunas || ['contratos', 'producao', 'ticket_medio', 'retorno', 'retorno_medio_pct', 'seguro', 'receita', 'share'],
      indisponivel: d.indisponivel || [], caminho: [], nomes: x.nomes, destaques: [].concat(c.destaques || [], c.destaque ? [c.destaque] : []).map(String) };
    var pilha = [nivel0], ord = { k: d.ordem_natural ? null : (d.ordem || 'receita'), desc: !d.crescente }, ocupado = false;
    var pedidoId = x.sessao && (x.sessao.pedidoId || x.sessao.pedido_id);
    /* 24/12: a cena é remontada quando a tela muda de tamanho (girar o celular, redimensionar a janela); o nível aberto e a ordem
       ficam guardados na sessão desta resposta e voltam iguais (uma resposta nova começa do nível 0) */
    var memDet = x.sessao ? (x.sessao.detEstado = x.sessao.detEstado || {}) : null, chaveDet = 'det:' + (c.titulo || '') + ':' + (d.serie || '');
    if (memDet && memDet[chaveDet]) { pilha = memDet[chaveDet].pilha; ord = memDet[chaveDet].ord; }
    function nomeLin(it) {
      var N = pilha[pilha.length - 1];
      if (it.sem_chassi) return 'sem chassi ligado';
      if (it.chassi8) return 'Chassi ' + String(it.chassi8).slice(-8);
      if (N && N.corte === 'contrato') return String(it.rotulo || '');
      return nomeItem(it, (N && N.nomes) || x.nomes);
    }
    function desenhar() {
      if (memDet) memDet[chaveDet] = { pilha: pilha, ord: ord };
      var N = pilha[pilha.length - 1], nd = {}; (N.indisponivel || []).forEach(function (k) { nd[k] = 1; });
      var cols = N.colunas.filter(function (k) { return k !== 'chassi8'; });
      var linhas = ord.k == null ? N.linhas.slice() : N.linhas.slice().sort(function (a, b) {
        var va = a[ord.k], vb = b[ord.k];
        if (typeof va === 'string' || typeof vb === 'string') return (ord.desc ? -1 : 1) * String(va || '').localeCompare(String(vb || ''), 'pt-BR');
        return (ord.desc ? -1 : 1) * ((num(va) == null ? -Infinity : va) - (num(vb) == null ? -Infinity : vb));
      });
      var cel = function (k, it) { return nd[k] ? '<td data-r="' + esc(finNome(k)) + '" class="brND">não disponível</td>' : '<td data-k="' + esc(k) + '" data-r="' + esc(finNome(k)) + '"' + ((num(it[k]) || 0) < 0 ? ' class="brNeg"' : '') + '>' + finFmt(k, it[k], true) + '</td>'; };
      /* layout_v6 (25/12, Luis): no celular, cartões compactos (loja, receita, variação e contratos); tocar abre o resto;
         se os 8 não couberem com a letra legível, a lista ROLA com o total fixo embaixo (exceção só desta tabela no celular) */
      var compacto = !!(x.tela && x.tela.celular);
      var migalha = pilha.map(function (n, i) { return i < pilha.length - 1 ? '<button type="button" class="brDetMig" data-n="' + i + '">' + esc(n.titulo) + '</button>' : '<span>' + esc(n.titulo) + '</span>'; }).join('<i aria-hidden="true">›</i>');
      /* layout_v6: o título vai para a zona do título; a tabela nunca rola: o que não cabe vai para a página seguinte */
      if (x.tela) x.tela.tituloCena(N.titulo);
      el.innerHTML = '<div class="brDet' + (compacto ? ' brDetCompacto' : '') + '">' + (x.tela ? '' : '<div class="brTitulo"><h2>' + esc(N.titulo) + '</h2></div>') +
        '<div class="brDetBarra">' + (pilha.length > 1 ? '<nav class="brDetNav" aria-label="Níveis">' + migalha + '</nav>' : '<span></span>') +
        '<div class="brDetPag" hidden><button type="button" class="brDetPg" data-pg="-1" aria-label="Linhas anteriores">‹</button><span class="brDetPgTxt" aria-live="polite"></span><button type="button" class="brDetPg" data-pg="1" aria-label="Próximas linhas">›</button></div></div>' +
        '<div class="brDetCorpo"><table><thead><tr><th scope="col">' + esc(finNome(N.corte) || 'Nome') + '</th>' +
        cols.map(function (k) { return '<th scope="col"><button type="button" class="brDetOrd' + (ord.k === k ? ' brDetOrdAtiva' : '') + '" data-k="' + esc(k) + '" aria-sort="' + (ord.k === k ? (ord.desc ? 'descending' : 'ascending') : 'none') + '">' + esc(finNome(k)) + (ord.k === k ? (ord.desc ? ' ↓' : ' ↑') : '') + '</button></th>'; }).join('') +
        '</tr></thead><tbody>' + linhas.map(function (it, i) {
          var abre = !!it.abre && !!pedidoId;
          var dst = false;   /* 25/12: sem destaque sem explicação (a revisão não achou o motivo do vermelho) */
          if (compacto) return '<tr class="brDetCartao" tabindex="0" aria-expanded="false" data-i="' + N.linhas.indexOf(it) + '"><th scope="row"><span class="brTabNome">' + esc(nomeLin(it)) + '</span></th>' +
            cols.map(function (k) { return cel(k, it); }).join('') + (abre ? '<td class="brDetVer"><button type="button" class="brDetVerBtn">Ver vendedores ›</button></td>' : '') + '</tr>';
          return '<tr' + (abre || dst ? ' class="' + (abre ? 'brDetAbre' : '') + (dst ? ' brDetDest' : '') + '"' : '') + (abre ? ' tabindex="0" role="button" aria-label="Abrir ' + esc(nomeLin(it)) + '" data-i="' + N.linhas.indexOf(it) + '"' : '') + '><th scope="row"><span class="brTabNome">' + esc(nomeLin(it)) + '</span>' +
            (abre ? '<span class="brDetSeta" aria-hidden="true">›</span>' : '') + '</th>' + cols.map(function (k) { return cel(k, it); }).join('') + '</tr>';
        }).join('') + '</tbody>' +
        (N.total ? '<tfoot><tr><th scope="row">Total</th>' + cols.map(function (k) { return cel(k, N.total); }).join('') + '</tr></tfoot>' : '') +
        '</table></div>' + (N.nota ? '<p class="brNotaCena">' + esc(N.nota) + '</p>' : '') + '<p class="brDetMsg" hidden></p></div>';
      el.__pag = { p: 0 };
      [].forEach.call(el.querySelectorAll('.brDetPg'), function (b) { b.addEventListener('click', function () { var e = el.__pag; e.p = Math.max(0, Math.min(e.n - 1, e.p + (+b.getAttribute('data-pg')))); encaixarDet(el, true); }); });
      [].forEach.call(el.querySelectorAll('.brDetOrd'), function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-k'); ord = { k: k, desc: ord.k === k ? !ord.desc : true }; desenhar(); }); });
      [].forEach.call(el.querySelectorAll('.brDetMig'), function (b) { b.addEventListener('click', function () { pilha = pilha.slice(0, +b.getAttribute('data-n') + 1); desenhar(); }); });
      [].forEach.call(el.querySelectorAll('.brDetCartao'), function (tr) {   // cartão compacto: tocar abre/fecha o resto
        var alterna = function () { var a = !tr.classList.contains('brDetAberto'); tr.classList.toggle('brDetAberto', a); tr.setAttribute('aria-expanded', a ? 'true' : 'false'); };
        tr.addEventListener('click', alterna);
        tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alterna(); } });
        var vb = tr.querySelector('.brDetVerBtn'); if (vb) vb.addEventListener('click', function (e) { e.stopPropagation(); abrir(N.linhas[+tr.getAttribute('data-i')]); });
      });
      [].forEach.call(el.querySelectorAll('.brDetAbre'), function (tr) {
        var ir = function () { abrir(N.linhas[+tr.getAttribute('data-i')]); };
        tr.addEventListener('click', ir);
        tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } });
      });
      ajustarNomes(el);
      encaixarDet(el);
    }
    var aoMudarDet = function () { if (!el.isConnected) { window.removeEventListener('resize', aoMudarDet); return; } encaixarDet(el); };
    window.addEventListener('resize', aoMudarDet);
    // a nota e os avisos da cena entram depois da peça e encolhem o espaço: refaz o encaixe quando a altura da peça muda
    if (window.ResizeObserver) {
      var altAnt = -1, pend = 0;
      var ro = new ResizeObserver(function () {
        if (!el.isConnected) { ro.disconnect(); return; }
        var a = Math.round(el.getBoundingClientRect().height); if (Math.abs(a - altAnt) < 2) return; altAnt = a;
        cancelAnimationFrame(pend); pend = requestAnimationFrame(function () { encaixarDet(el); });
      });
      ro.observe(el); if (el.parentElement) ro.observe(el.parentElement);
    }
    setTimeout(function () { if (el.isConnected) encaixarDet(el); }, 400);
    function abrir(it) {
      if (ocupado || !it || !pedidoId || !provider.detalhe) return;
      var N = pilha[pilha.length - 1], cam = N.caminho.concat([{ corte: N.corte, chave: it.chave }]);
      var msg = el.querySelector('.brDetMsg'); ocupado = true; if (msg) { msg.hidden = false; msg.textContent = 'Abrindo ' + nomeLin(it); encaixarDet(el); }
      provider.detalhe(pedidoId, cam).then(function (r) {
        ocupado = false;
        if (!r || r.erro || r.recusa || !Array.isArray(r.linhas)) { if (msg) { msg.hidden = false; msg.textContent = (r && (r.texto || r.mensagem)) || 'Não foi possível abrir este nível agora.'; encaixarDet(el); } return; }
        var corteN = r.nivel === 'contrato' ? 'contrato' : (r.corte || it.abre);
        var notaN = r.nivel === 'contrato' ? (r.n > (r.linhas || []).length ? 'Mostrando ' + inteiro(r.linhas.length) + ' de ' + inteiro(r.n) + ' contratos.' : '') + ' Contrato pelos 8 últimos caracteres do chassi.' : '';
        pilha.push({ titulo: r.titulo || nomeLin(it), corte: corteN, linhas: r.linhas.map(finAchatar), total: r.total ? finAchatar(r.total) : null,
          colunas: r.colunas || N.colunas, indisponivel: r.indisponivel || [], caminho: cam, nota: (r.nota || notaN).trim(), nomes: r.nomes || {}, destaques: [] });
        ord = { k: r.ordem || (corteN === 'contrato' ? 'producao' : (ord.k || 'receita')), desc: true };
        desenhar();
      }, function () { ocupado = false; if (msg) { msg.hidden = false; msg.textContent = 'Não foi possível abrir este nível agora.'; encaixarDet(el); } });
    }
    desenhar();
    return { atualizar: noop, interativa: true };
  };
  /* layout_v6: a tabela de detalhe nunca rola nem corta: mostra as linhas (cartões, no celular) que cabem inteiras e
     divide o resto em páginas (‹ 1–5 de 8 ›); o total fica sempre embaixo */
  function encaixarDet(el, manter) {
    var det = el.querySelector('.brDet'), corpo = el.querySelector('.brDetCorpo'), pag = el.querySelector('.brDetPag'); if (!det || !corpo) return;
    var rows = [].slice.call(corpo.querySelectorAll('tbody tr')), n = rows.length, est = el.__pag || (el.__pag = { p: 0 });
    var foot = corpo.querySelector('tfoot'), head = corpo.querySelector('thead tr');
    var nCols = head ? head.children.length - 1 : 0;
    det.classList.remove('brDetCartoes'); det.style.removeProperty('--det-cols');
    if (det.classList.contains('brDetCompacto')) { rows.forEach(function (r) { r.hidden = false; }); if (foot) foot.hidden = false; pag.hidden = true; return; }   // celular: todas as lojas, a lista rola
    var mostraCols = function (g) {
      var vis = {}; g.forEach(function (j) { vis[j] = 1; });
      [].forEach.call(corpo.querySelectorAll('tr'), function (tr) { for (var j = 1; j < tr.children.length; j++) tr.children[j].hidden = !vis[j - 1]; });
    };
    var mostraLinhas = function (per, p) { rows.forEach(function (r, i) { r.hidden = i < p * per || i >= (p + 1) * per; }); if (foot) foot.hidden = false; };
    var apertado = function () {
      return [].some.call(corpo.querySelectorAll('td, th'), function (c) {
        if (c.hidden || !c.offsetParent || !c.clientWidth) return false;
        var rg = document.createRange(); rg.selectNodeContents(c); var w = rg.getBoundingClientRect().width, cs = getComputedStyle(c);
        return w > c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.5;
      });
    };
    var largo = function () { var tb = corpo.querySelector('table'); return !!tb && Math.max(tb.scrollWidth, tb.getBoundingClientRect().width) > corpo.clientWidth + 1; };
    var cabe = function () { return corpo.scrollHeight <= corpo.clientHeight + 1.5 && det.scrollHeight <= det.clientHeight + 1.5 && el.scrollHeight <= el.clientHeight + 1.5; };   // 1 px de arredondamento não é corte
    var texto = function () {
      var tx = pag.querySelector('.brDetPgTxt'), G = est.grupos.length, gi = Math.floor(est.p / est.pagsL), li = est.p % est.pagsL, partes = [];
      if (est.pagsL > 1) partes.push('Linhas ' + inteiro(li * est.per + 1) + '–' + inteiro(Math.min(n, (li + 1) * est.per)) + ' de ' + inteiro(n));
      if (G > 1) partes.push('Colunas ' + (gi + 1) + ' de ' + G);
      tx.textContent = partes.join(' · ');
      pag.querySelector('[data-pg="-1"]').disabled = est.p <= 0; pag.querySelector('[data-pg="1"]').disabled = est.p >= est.n - 1;
    };
    if (!manter || !est.grupos) {
      var chaves = head ? [].slice.call(head.children, 1).map(function (th) { var b = th.querySelector('[data-k]'); return b ? b.getAttribute('data-k') : ''; }) : [];
      var prio = ['receita', 'var_receita'], ordem = [];
      prio.forEach(function (k) { var j = chaves.indexOf(k); if (j >= 0) ordem.push(j); });
      for (var j0 = 0; j0 < nCols; j0++) if (ordem.indexOf(j0) < 0) ordem.push(j0);
      var grupos = null;
      mostraLinhas(n, 0);
      for (var k = nCols; k >= 1 && !grupos; k--) {
        var gs = []; for (var a = 0; a < ordem.length; a += k) gs.push(ordem.slice(a, a + k).sort(function (x, y) { return x - y; }));
        if (gs.every(function (g) { mostraCols(g); return !apertado() && !largo(); })) grupos = gs;
      }
      if (!grupos) grupos = ordem.map(function (j) { return [j]; });
      est.grupos = grupos; est.per = n; est.pagsL = 1; est.n = grupos.length; est.p = 0;
      pag.hidden = grupos.length <= 1;
      mostraCols(grupos[0]); mostraLinhas(n, 0);
      if (!cabe() && n > 1) {
        pag.hidden = false;
        for (var per = n - 1; per >= 1; per--) {
          est.per = per; est.pagsL = Math.ceil(n / per); est.n = est.pagsL * grupos.length; mostraLinhas(per, 0); texto();
          if (cabe()) break;
        }
      }
      est.p = Math.min(manter ? (est.p || 0) : 0, est.n - 1);
    }
    pag.hidden = est.n <= 1;
    var gi = Math.floor(est.p / est.pagsL), li = est.p % est.pagsL;
    mostraCols(est.grupos[gi]); mostraLinhas(est.per, li); texto();
  }
  /* fin fim */

  /* brn início: salário em bloco próprio. Os valores vêm de brn_salario_tela (o banco confere quem pode ver e registra a
     abertura sem valor); ficam só na memória desta tela: nunca vão para a voz, a IA, o PowerPoint ou o servidor de cache. */
  var LOJA_ROT = { ABC: 'ABC', ALPHAVILLE: 'Alphaville', 'ANALIA FRANCO': 'Anália Franco', BANDEIRANTES: 'Bandeirantes', 'BARRA FUNDA': 'Barra Funda', EUROPA: 'Europa', GASTAO: 'Gastão', NACOES: 'Nações' };
  var PERFIL_ROT = { VENDEDOR: 'Vendedor', GERENTE: 'Gerente', ANALISTA: 'Analista', GESTOR_FI: 'Gestor F&I' };
  function htmlSalario(r) {
    if (!r || !r.permitido) return '<p class="brLimiteMsg">' + esc((r && r.mensagem) || 'Não liberado para o seu perfil.') + '</p>';
    var comp = r.competencia || {}, fonte = String(comp.fonte || '');
    var selo = fonte === 'oficial' ? 'Oficial · fechamento' : (fonte === 'estimativa' ? 'Estimativa · prévia, pode mudar' : (fonte === 'teste' ? 'Dados fictícios · conta de teste' : fonte));
    var linhas = Array.isArray(r.linhas) ? r.linhas : [], det = linhas.some(function (l) { return l.comissao_principal != null; }), ag = r.agregado || {};
    var grupos = Array.isArray(ag.grupos) ? ag.grupos : [];
    return '<p class="brSalSelo brSal_' + esc(fonte) + '">' + esc(selo) + (comp.nome ? ' · ' + esc(comp.nome) : (r.rotulo ? ' · ' + esc(r.rotulo) : '')) + '</p>' +
      '<div class="brSalTabela"><table><thead><tr><th scope="col">Pessoa</th><th scope="col" class="brSalLoja">Loja</th>' +
      (det ? '<th scope="col" class="brSalDet">Principal</th><th scope="col" class="brSalDet">SPF</th>' : '') + '<th scope="col">Comissão</th></tr></thead><tbody>' +
      linhas.map(function (l) {
        var nm = nomeCurto(l.nome || '');
        return '<tr><th scope="row"><span class="brTabNome"' + nomeAttr(nm, l.nome) + '>' + esc(nm) + '</span><small>' + esc(PERFIL_ROT[l.perfil] || l.perfil || '') +
          (l.departamento ? ' · ' + esc({ NOVOS: 'Novos', SEMINOVOS: 'Seminovos' }[l.departamento] || l.departamento) : '') + '</small></th><td class="brSalLoja">' + esc(LOJA_ROT[l.loja] || l.loja || '—') + '</td>' +
          (det ? '<td class="brSalDet">' + moeda(l.comissao_principal) + '</td><td class="brSalDet">' + moeda(l.comissao_spf) + '</td>' : '') + '<td><b>' + moeda(l.comissao) + '</b></td></tr>';
      }).join('') + '</tbody></table></div><p class="brSalDica" hidden></p>' +
      (grupos.length ? '<p class="brSalGrupos">' + grupos.map(function (g) { return esc(LOJA_ROT[g.chave] || PERFIL_ROT[g.chave] || g.chave) + ' ' + moeda(g.total); }).join(' · ') + '</p>' : '') +
      '<p class="brSalAgreg">Total ' + moeda(ag.total) + ' · ' + inteiro(ag.n) + ' pessoas · média ' + moeda(ag.media) + ' · mediana ' + moeda(ag.mediana) + '</p>' +
      '<p class="brSalNota">' + esc(r.nota || 'Totais e médias só com as pessoas que o seu perfil pode ver.') +
      (r.empate_topo ? ' Empate no topo: ' + inteiro(r.empate_topo.pessoas) + ' pessoas com o mesmo valor.' : '') + '</p>';
  }
  /* a tabela mostra só linhas inteiras: a altura visível é cortada no fim da última linha que cabe, e embaixo aparece
     quantas pessoas ainda estão na rolagem (refeito quando a janela muda de tamanho) */
  function encaixarSalario(el) {
    var box = el.querySelector('.brSalTabela'), dica = el.querySelector('.brSalDica'); if (!box) return;
    box.style.maxHeight = '';
    var lim = box.clientHeight, rows = box.querySelectorAll('tbody tr'), head = box.querySelector('thead');
    if (box.scrollHeight <= lim + 1) { box.classList.remove('brSalRola'); if (dica) dica.hidden = true; return; }
    var alt = function (e) { return e.getBoundingClientRect().height; };   // altura exata (com fração), não a arredondada
    var h = head ? alt(head) : 0, n = 0;
    for (var i = 0; i < rows.length; i++) { if (h + alt(rows[i]) > lim - 2) break; h += alt(rows[i]); n++; }
    if (n < 1 && rows.length) { h += alt(rows[0]); n = 1; }
    box.style.maxHeight = Math.floor(h) + 'px'; box.classList.add('brSalRola'); box.scrollTop = 0;
    var faltam = rows.length - n;
    if (dica) { dica.hidden = faltam <= 0; dica.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Role a tabela para ver ' + (faltam === 1 ? 'a outra pessoa' : 'as outras ' + inteiro(faltam) + ' pessoas') + '</span>'; }
  }
  /* Salário FORA desta versão para todos os perfis (Luis, 22/12): o bloco acima fica guardado e desligado.
     Para religar: SALARIO_NA_TELA = true (e SALARIO_LIGADO = true na função resultado-mes). */
  var SALARIO_NA_TELA = false;
  if (!SALARIO_NA_TELA) PECAS.salario = function (el) { el.innerHTML = '<div class="brAviso"><p>Salário ainda não está disponível aqui.</p></div>'; return { atualizar: noop }; };
  else PECAS.salario = function (el, c, x) {
    var s = x.sessao || {}, res = (x.conj && x.conj.resumo) || {};
    el.innerHTML = '<div class="brSalario">' + tituloHtml(c) + '<div class="brSalCorpo"><p class="brMiudo">' +
      (res.permitido ? 'Carregando os valores…' : esc(res.mensagem || 'Não liberado para o seu perfil.')) + '</p></div></div>';
    var corpo = el.querySelector('.brSalCorpo');
    if (!res.permitido || s.pedidoId == null) return { atualizar: noop };
    var aoMudar = function () { if (!el.isConnected) { window.removeEventListener('resize', aoMudar); return; } encaixarSalario(el); };
    var mostrar = function (r) { if (!el.isConnected) return; corpo.innerHTML = htmlSalario(r); ajustarNomes(el); encaixarSalario(el); window.addEventListener('resize', aoMudar); };
    if (s.salario) mostrar(s.salario);
    else {
      s.salarioP = s.salarioP || provider.salarioTela(s.pedidoId);
      s.salarioP.then(function (r) { s.salario = r; mostrar(r); }).catch(function (e) {
        if (el.isConnected) corpo.innerHTML = '<p class="brMiudo">' + esc((e && e.message) || 'Não foi possível abrir os valores agora.') + '</p>';
      });
    }
    return { atualizar: noop };
  };
  /* brn fim */
  // nome com hífen (ex.: "HPE-S") não se parte no hífen
  function escT(s) { return esc(s).replace(/(\S*\w-\w\S*)/g, '<span class="brSemQuebra">$1</span>'); }
  // forma_v5: o título do share diz o departamento ("Eclipse Cross · Novos e Seminovos", "· Novos", "· Seminovos") em vez de "no período"
  function deptoAnel(c, x) {
    var f = x.filtros || {}, nomeD = function (k) { return k === 'NOVOS' ? 'Novos' : k === 'SEMINOVOS' ? 'Seminovos' : null; };
    if (f.departamento && nomeD(f.departamento)) return nomeD(f.departamento);
    var cam = caminho((c.dados || {}).share) || '', m = /por_departamento\.(NOVOS|SEMINOVOS)/.exec(cam);
    if (m) return nomeD(m[1]);
    var base = cam.replace(/(^|\.)total\.share$/, ''), L = base ? resolver(x.conj, base) : x.conj;
    var deps = ((L && L.por_departamento) || []).filter(function (it) { return (it.vendas || 0) > 0 && nomeD(it.chave); }).map(function (it) { return it.chave; });
    if (deps.length === 1) return nomeD(deps[0]);
    return deps.length >= 2 ? 'Novos\u00a0e\u00a0Seminovos' : null;   // sem quebra no meio: a linha quebra depois do "·"
  }
  function tituloAnel(c, x) {
    var t = String(c.titulo || '').replace(/\s+no per[ií]odo$/i, '');
    if (!t) return '';
    if (/\b(Novos|Seminovos)\b/.test(t)) return t.replace(/\s+em\s+(Novos|Seminovos)\b/, ' · $1');
    var dep = deptoAnel(c, x);
    return dep ? t + ' · ' + dep : t;
  }
  function tituloHtml(c) { return c && c.titulo ? '<div class="brTitulo"><h2>' + escT(c.titulo) + '</h2></div>' : ''; }
  // conferência interna: a soma dos meses tem de bater com o total do período (só aviso no console, nada na tela)
  function difereSoma(conj, ref) {
    var cam = caminho(ref); if (!cam || !/(^|\.)por_mes$/.test(cam)) return false;
    var lista = resolver(conj, cam) || [], tot = resolver(conj, cam.replace(/por_mes$/, 'total'));
    if (!tot && cam.indexOf('.') > 0) { var pai = resolver(conj, cam.replace(/\.por_mes$/, '')); if (pai && pai.vendas != null) tot = pai; }
    if (!tot || !lista.length) return false;
    var sv = 0, sf = 0; lista.forEach(function (m) { sv += m.vendas || 0; sf += m.financiadas || 0; });
    return (tot.vendas != null && sv !== tot.vendas) || (tot.financiadas != null && sf !== tot.financiadas);
  }
  function conferirSomas(conj) {
    ['por_mes', 'comparacao.a.por_mes', 'comparacao.b.por_mes'].forEach(function (cam) {
      try { if (resolver(conj, cam) && difereSoma(conj, { ref: cam })) console.warn('[Brabus Resultados] soma de ' + cam + ' difere do total do período'); } catch (e) {}
    });
  }

  // ------------------------------------------------------------------ cenas da tela (abertura, buscando, aviso)
  function cenaAbertura(el, cena, texto, idx) {
    var tipo = /marca/.test(cena) ? 'marca' : (/recorte|periodo|pe[cç]a/.test(cena) ? 'recortes' : (/ppt|power|apresent/.test(cena) ? 'ppt' : (/falar|escrever|pergunt|voz/.test(cena) ? 'falar' : ['marca', 'recortes', 'ppt', 'falar'][Math.min(3, idx)])));
    if (tipo === 'marca') {
      el.innerHTML = '<div class="brAbre"><img class="brLogoGrande" src="' + LOGO_URL + '" alt=""><i class="brRisco"></i><h2 class="brMarcaGrande">Resultados</h2></div>';
      var r = el.querySelector('.brRisco'), h = el.querySelector('.brMarcaGrande');
      return { atualizar: function (t) { r.style.transform = 'scaleX(' + saida(t / 900) + ')'; h.style.opacity = String(saida((t - 300) / 600)); h.style.letterSpacing = lerp(0.2, 0.04, saida(t / 1400)) + 'em'; } };
    }
    if (tipo === 'recortes') {
      var ws = ['Período', 'Modelo', 'Loja', 'Departamento'];
      el.innerHTML = '<div class="brRecortes"><p class="brMiudo">Últimos 12 meses</p>' + ws.map(function (w) { return '<span class="brRecorte">' + w + '</span>'; }).join('') + '</div>';
      var sp = el.querySelectorAll('.brRecorte');
      return { atualizar: function (t) { sp.forEach(function (s, i) { var k = saida((t - 500 - i * 420) / 380); s.style.opacity = String(k); s.style.transform = 'translateY(' + ((1 - k) * 14).toFixed(1) + 'px)'; }); } };
    }
    if (tipo === 'ppt') {
      el.innerHTML = '<div class="brPptIcone"><div class="brSlide"><i></i><i></i><i></i></div><div class="brSlide brSlide2"><i></i><i></i><i></i></div><p class="brMiudo">Apresentação · PowerPoint</p></div>';
      var ss = el.querySelectorAll('.brSlide');
      return { atualizar: function (t) { ss.forEach(function (s, i) { var k = saida((t - i * 500) / 600); s.style.opacity = String(k); s.style.transform = 'translate(' + (i * 22 * k).toFixed(1) + 'px,' + (i * 16 * k).toFixed(1) + 'px)'; }); } };
    }
    el.innerHTML = '<div class="brFalarIcone"><div class="brCampoFalso"><span>como foi o Eclipse Cross…</span><i class="brMicFalso"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></i></div><p class="brMiudo">Escreva ou fale</p></div>';
    var cf = el.querySelector('.brCampoFalso');
    return { atualizar: function (t) { cf.style.opacity = String(saida(t / 500)); cf.style.transform = 'scale(' + lerp(0.94, 1, saida(t / 700)) + ')'; } };
  }

  // ------------------------------------------------------------------ a tela
  /* layout_v6 início (24/12, pedido do Luis): UMA ideia por cena, zonas fixas que nunca se cruzam, números prontos.
     Zonas, de cima para baixo (grade do .brPalco + .brDock): cabeçalho | título e período | palco | legenda | controles | pedido.
     O palco usa só o que sobra; o conteúdo encolhe (--k) até caber; lista que não cabe vira outra página da mesma cena.
     Uma grade só (3 colunas iguais no computador; 1 coluna no celular), três tamanhos de letra por cena:
     --br-f-num (número grande / frase), --br-f-tit (título e legenda) e --br-f-rot (rótulo, período, variação). */
  var FIN6 = /^fin_(producao|retorno|porque|ritmo|lojas|acao)$/;
  function sinalRs(v) { v = num(v); if (v == null) return '—'; var r = Math.round(v); return (r > 0 ? '+' : (r < 0 ? '−' : '')) + moeda(Math.abs(r)); }
  function sinalPct(v) { v = num(v); if (v == null) return ''; var r = Math.round(v * 10) / 10; return (r > 0 ? '+' : (r < 0 ? '−' : '')) + pc(Math.abs(r)); }
  function var6(vrs, vpct, pp) {   // "▼ −R$ 711.893 (−7,9%)" ou "▼ −0,2 p.p."
    var d = num(pp != null ? pp : vrs); if (d == null) return '';
    var cai = Math.round(d * 10) < 0, sobe = Math.round(d * 10) > 0;
    var txt = pp != null ? pontosPp(d) : sinalRs(d) + (num(vpct) != null ? ' (' + sinalPct(vpct) + ')' : '');
    return '<span class="br6Var' + (cai ? ' br6Cai' : (sobe ? ' br6Sobe' : '')) + '">' + (cai ? window.NX_ICONE('desce') : (sobe ? window.NX_ICONE('sobe') : '')) + '<span>' + esc(txt) + '</span></span>';
  }
  function item6(rot, valor, varHtml, sub) {
    // sem variação mas com subtítulo: a linha da variação fica reservada (no computador), para os subtítulos das colunas baterem
    return '<div class="br6Item br6U"><span class="br6Rot">' + rot + '</span><b class="br6Num">' + esc(valor) + '</b>' + (varHtml || (sub ? '<span class="br6Var br6VarVazio" aria-hidden="true">\u00a0</span>' : '')) + (sub ? '<span class="br6Sub">' + esc(sub) + '</span>' : '') + '</div>';
  }
  // barras divergentes: o zero fica onde a maior queda e a maior alta cabem (nunca no meio à toa)
  function escala6(vals) {
    var mn = Math.min.apply(null, vals.concat([0])), mx = Math.max.apply(null, vals.concat([0])), amp = (mx - mn) || 1;
    return { zero: -mn / amp, f: function (v) { return Math.abs(v) / amp; } };
  }
  function linhas6(lista, cor, tot) {   // [{rot, v, dest}] -> linhas de barra (rótulo | trilho | valor), o mesmo desenho em porque, lojas e ritmo
    var e = escala6(lista.map(function (l) { return l.v || 0; }));
    return '<div class="br6Linhas" style="--zero:' + e.zero.toFixed(4) + '">' + lista.map(function (l, i) {
      var v = l.v || 0, w = e.f(v), neg = v < 0, esq = neg ? e.zero - w : e.zero;
      var pos = neg ? 'right:' + ((1 - e.zero) * 100).toFixed(3) + '%' : 'left:' + (esq * 100).toFixed(3) + '%';
      return '<div class="br6Linha br6U' + (l.dest ? ' br6Dest' : '') + '" data-l="' + i + '"><span class="br6Rot br6RotLinha">' + esc(l.rot).replace(/\(([^)]*)\)/g, '<span class="br6Nw br6Par">($1)</span>') + '</span>' +
        '<div class="br6Trilho"><i class="br6Barra' + (neg ? ' br6Neg' : '') + (Math.round(v) === 0 ? ' br6Zero' : '') + '" data-cor="' + (cor ? cor(l, v) : (neg ? 'vermelho' : 'branco')) + '" style="' + pos + ';width:' + Math.max(0.4, w * 100).toFixed(3) + '%"></i></div>' +
        '<b class="br6Val' + (neg ? ' br6Cai' : '') + '">' + esc(l.txt != null ? l.txt : sinalRs(v)) + '</b></div>';
    }).join('') + (tot || '') + '</div>';
  }
  // a faixa das barras: do 1º ao último trilho visível, só na coluna do meio (nunca cobre rótulo nem valor)
  function faixaBarras6(raiz) {
    var ts = [].filter.call(raiz.querySelectorAll('.br6Linha:not([hidden]) .br6Trilho'), function (e) { return e.getBoundingClientRect().height > 0; });
    if (!ts.length) return null;
    var a = ts[0].getBoundingClientRect(), z = ts[ts.length - 1].getBoundingClientRect(), f = 6;
    return { left: a.left - f, top: a.top - f, width: a.width + 2 * f, height: z.bottom - a.top + 2 * f };
  }
  function itensBarras6(raiz, s) {   // retângulos das barras (px dentro da faixa), para os pontos formarem as mesmas barras
    return [].map.call(raiz.querySelectorAll('.br6Linha:not([hidden]) .br6Barra'), function (b, i) {
      var r = b.getBoundingClientRect();
      return { id: 'b' + i, x: r.left - s.left, y: r.top - s.top, w: Math.max(2, r.width), h: Math.max(2, r.height), cor: b.getAttribute('data-cor') || 'branco', tocavel: false };
    }).filter(function (q) { return q.w > 0 && q.h > 0; });
  }
  var PECAS6 = {};
  // a base do carro é o mês anterior INTEIRO (a variação da cena é contra o mesmo intervalo): a legenda diz isso
  function legCarro6(c) {
    var l = String(c.legenda || (pc(c.pct) + ' da produção do mês anterior')).trim();
    return /inteiro|fechado/.test(l) ? l : l + ' inteiro';
  }
  PECAS6.fin_producao = function (d) {
    var p = d.producao || {}, r = d.receita || {}, c = d.carro && num(d.carro.pct) != null ? d.carro : null;
    return { html: '<div class="br6 br6Prod' + (c ? '' : ' br6SemCarro') + '">' +
        item6('Produção', moeda(p.valor), var6(p.var_rs, p.var_pct)) + item6('Receita', moeda(r.valor), var6(r.var_rs, r.var_pct)) +
        (c ? '<figure class="br6Carro br6U br6Opc"><div class="br6Slot br6SlotCarro" data-slot><div class="br6Medidor" style="--p:' + clamp01(c.pct / 100).toFixed(4) + '"><i></i></div></div>' +
          '<figcaption class="br6Rot br6Leg">' + esc(legCarro6(c)) + '</figcaption></figure>' : '') + '</div>',
      pontos: c ? { tipo: 'carro', pct: Math.min(100, Math.max(0, c.pct)) } : null };
  };
  PECAS6.fin_retorno = function (d) {
    var cols = (d.colunas || []).slice(0, 3);
    return { html: '<div class="br6 br6Tres">' + cols.map(function (c) {
      if (c.chave === 'retorno_medio') {
        var pp = num(c.var_pp), cai = pp != null && Math.round(pp * 10) < 0, sobe = pp != null && Math.round(pp * 10) > 0;
        var apoio = '<span class="br6Var br6VarTexto' + (cai ? ' br6Cai' : (sobe ? ' br6Sobe' : '')) + '">' + (cai ? window.NX_ICONE('desce') : (sobe ? window.NX_ICONE('sobe') : '')) +
          '<span><span class="br6Nw">' + esc(pc(c.pct)) + '</span> da produção' + (pp != null ? ' <span class="br6Nw">(' + esc(pontosPp(pp)) + ')</span>' : '') + '</span></span>';
        return item6('Retorno médio por contrato' + (c.nota ? ', ' + esc(c.nota) : ''), num(c.por_contrato_rs) != null ? moeda(c.por_contrato_rs) : pc(c.pct), apoio);
      }
      if (c.simbolico) return item6(esc(c.rotulo || finNome(c.chave)), moeda(c.valor, true), var6(c.var_rs, c.var_pct));   // o aviso do SPF simbólico vai para o painel
      return item6(esc(c.rotulo || finNome(c.chave)), moeda(c.valor), var6(c.var_rs, c.var_pct));
    }).join('') + '</div>' };
  };
  PECAS6.fin_porque = function (d) {
    var ps = (d.partes || []).map(function (p) { return { rot: p.rotulo || finNome(p.chave), v: num(p.valor_rs) || 0 }; });
    var tot = '<i class="br6Regra" aria-hidden="true"></i><div class="br6Total"><span class="br6Rot br6RotLinha">Variação da receita</span><span class="br6TotVazio"></span><b class="br6Val' + ((num(d.total_rs) || 0) < 0 ? ' br6Cai' : '') + '">' + esc(sinalRs(d.total_rs)) + '</b></div>';
    return { html: '<div class="br6 br6Barras">' + linhas6(ps, null, tot) + '</div>', pontos: { tipo: 'barras' } };
  };
  PECAS6.fin_lojas = function (d) {
    var dest = {}; (d.destaques || []).forEach(function (k) { dest[String(k)] = 1; });
    var temVar = (d.serie || []).every(function (s) { return num(s.var_rs) != null; });
    var ls = (d.serie || []).map(function (s) { var v = temVar ? num(s.var_rs) : num(s.valor); return { rot: s.rotulo || LOJA_ROT[s.chave] || s.chave, v: v || 0, dest: !!dest[String(s.chave)], txt: temVar ? sinalRs(v) : moeda(v) }; });
    return { html: '<div class="br6 br6Barras br6Lojas">' + linhas6(ls, function (l, v) { return v < 0 ? 'vermelho' : 'branco'; }) + '</div>', pontos: { tipo: 'barras' } };
  };
  PECAS6.fin_ritmo = function (d) {
    var m = d.media_dia_util || {}, a = m.atual || {}, c = m.comparado || {}, sf = d.sem_dias_fortes || {}, fortes = d.dias_fortes || [];
    var dRec = num(a.receita) != null && num(c.receita) != null ? a.receita - c.receita : null;
    var motivos = fortes.map(function (x) { return x.motivo; }).filter(function (x, i, l) { return x && l.indexOf(x) === i; });
    var datas = fortes.map(function (x) { return x.rotulo; });
    var pj = d.projecao || null, mf = (pj && pj.mes_fechado) || {};
    if (d.fechamento) {   // rodada 3: só o fechamento — receita no fechamento | contra (o do mês comparado) | seguro no fechamento
      var fe3 = d.fechamento, a3 = fe3.atual || {}, c3 = fe3.comparado || {};
      var dias3 = function (jan) { var l = fortes.filter(function (q) { return q.janela === jan && (num(q.contratos) || 0) > 0; }).map(function (q) { return q.rotulo; }); return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : (l[0] || ''); };
      var sub3 = function (o, jan) { var ds = dias3(jan); return (ds ? ds + ', ' : '') + (num(o.contratos) != null ? inteiro(o.contratos) + (o.contratos === 1 ? ' contrato' : ' contratos') : ''); };
      var temC3 = num(c3.receita) != null && (num(c3.contratos) || 0) > 0;
      var cols3r = [item6('Receita no fechamento', moeda(a3.receita), temC3 ? var6(num(fe3.var_receita) != null ? fe3.var_receita : a3.receita - c3.receita, num(fe3.var_pct_receita)) : '', sub3(a3, 'atual'))];
      cols3r.push(temC3 ? item6('Contra', moeda(c3.receita), '', sub3(c3, 'comparado')) : item6('Contra', '—', '', 'sem fechamento no mesmo período'));
      if (num(a3.seguro) != null) {
        var dS3 = num(fe3.var_seguro) != null ? fe3.var_seguro : (num(c3.seguro) != null ? a3.seguro - c3.seguro : null);
        cols3r.push(item6('Seguro no fechamento', moeda(a3.seguro), temC3 && dS3 != null ? var6(dS3, num(c3.seguro) ? dS3 / c3.seguro * 100 : null) : '', temC3 && num(c3.seguro) != null ? 'contra ' + moeda(c3.seguro) : ''));
      }
      return { html: '<div class="br6 br6Tres br6Ritmo">' + cols3r.join('') + '</div>' };
    }
    if (d.fechamento && d.fora) {   // rodada 2: fechamento da comissão | por dia útil fora dele | projeção do mês (com a ressalva)
      var fe = d.fechamento, fa = fe.atual || {}, fc = fe.comparado || {}, fo = d.fora, foa = fo.atual || {}, foc = fo.comparado || {};
      var diaDe = function (jan) { var x = fortes.filter(function (q) { return q.janela === jan && (q.competencia || q.forte); })[0]; return x ? x.rotulo : ''; };
      var dA = diaDe('atual'), dC = diaDe('comparado');
      var subF = (dA ? dA + ', ' : '') + inteiro(fa.contratos) + ' contratos' + (num(fc.contratos) ? ' · contra ' + (dC ? dC + ', ' : '') + inteiro(fc.contratos) + ' contratos (' + moeda(fc.receita) + ')' : ' · sem fechamento no mesmo período');
      var dDia = num(foa.receita_dia_util) != null && num(foc.receita_dia_util) != null ? foa.receita_dia_util - foc.receita_dia_util : null;
      var dPj2 = pj && num(pj.receita) != null && num(mf.receita) != null ? pj.receita - mf.receita : null;
      var colsF = [
        item6('Fechamento da comissão', moeda(fa.receita), num(fc.receita) ? var6(fe.var_receita, num(fe.var_pct_receita)) : '', subF),
        item6('Por dia útil, fora dele', moeda(foa.receita_dia_util), dDia != null ? var6(dDia, num(fo.var_pct_receita_dia_util)) : '',
          (num(foc.receita_dia_util) != null ? 'contra ' + moeda(foc.receita_dia_util) + ' · ' : '') + inteiro(foa.dias_uteis) + ' e ' + inteiro(foc.dias_uteis) + ' dias úteis'),
        pj && num(pj.receita) != null ? item6('Projeção do mês', moeda(pj.receita), dPj2 != null ? var6(dPj2, num(pj.var_pct_receita)) : '',
          String(pj.ressalva || 'ainda falta o fim do mês') + (num(mf.receita) != null ? '; ' + (mf.rotulo || 'o mês anterior') + ' fechou ' + moeda(mf.receita) : '')) : ''
      ];
      return { html: '<div class="br6 br6Tres br6Ritmo">' + colsF.join('') + '</div>' };
    }
    if (pj && num(pj.receita) != null) {   // com projeção: dia útil | sem os dias fortes | projeção do mês (com a ressalva)
      var dPj = num(mf.receita) != null ? pj.receita - mf.receita : null;
      var fora = fortes.map(function (x) { return x.rotulo + (x.contratos != null ? ' (' + inteiro(x.contratos) + ' contratos)' : ''); });
      var cols3 = [
        item6('Receita por dia útil', moeda(a.receita), dRec != null ? var6(dRec, c.receita ? dRec / c.receita * 100 : null) : '', c.receita != null ? 'contra ' + moeda(c.receita) : ''),
        num(sf.var_pct_receita) != null ? item6('Sem os dias fortes', sinalPct(sf.var_pct_receita), '',
          (fora.length ? 'fora ' + (fora.length > 1 ? fora.slice(0, -1).join(', ') + ' e ' + fora[fora.length - 1] : fora[0]) + '; ' : '') + (num(d.var_pct_receita) != null ? 'com eles, ' + sinalPct(d.var_pct_receita) : '')) : '',
        item6('Projeção do mês', moeda(pj.receita), dPj != null ? var6(dPj, num(pj.var_pct_receita)) : '',
          String(pj.ressalva || 'ainda falta o fim do mês') + (num(mf.receita) != null ? '; ' + (mf.rotulo || 'o mês anterior') + ' fechou ' + moeda(mf.receita) : ''))
      ];
      return { html: '<div class="br6 br6Tres br6Ritmo">' + cols3.join('') + '</div>' };
    }
    var cols = [
      item6('Receita por dia útil', moeda(a.receita), dRec != null ? var6(dRec, c.receita ? dRec / c.receita * 100 : null) : '', c.receita != null ? 'contra ' + moeda(c.receita) : ''),
      fortes.length ? item6('Dias fortes', datas.length > 1 ? datas.slice(0, -1).join(', ') + ' e ' + datas[datas.length - 1] : datas[0], '',
        fortes.map(function (x) { return inteiro(x.contratos); }).join(' e ') + ' contratos' + (motivos.length === 1 ? ', ' + motivos[0] : '')) : '',
      num(sf.var_pct_receita) != null ? item6('Sem os fechamentos', sinalPct(sf.var_pct_receita), '', num(d.var_pct_receita) != null ? 'com eles, ' + sinalPct(d.var_pct_receita) : '') : ''
    ];
    return { html: '<div class="br6 br6Tres br6Ritmo">' + cols.join('') + '</div>' };
  };
  function rotLimpo6(r, nomes, curto) { r = trocaMarcadores(String(r || ''), nomes, curto).replace(/^R\$\s+(de|em)\s+/i, ''); return r.charAt(0).toUpperCase() + r.slice(1); }
  function varN6(dv, pct, fmt) {   // variação de um número inteiro (contratos, vendas) no mesmo desenho do var6
    if (fmt !== 'inteiro') return var6(dv, pct);
    var d = num(dv); if (d == null) return '';
    var r = Math.round(d), cai = r < 0, sobe = r > 0;
    var txt = (sobe ? '+' : (cai ? '−' : '')) + inteiro(Math.abs(r)) + (num(pct) != null ? ' (' + sinalPct(pct) + ')' : '');
    return '<span class="br6Var' + (cai ? ' br6Cai' : (sobe ? ' br6Sobe' : '')) + '">' + (cai ? window.NX_ICONE('desce') : (sobe ? window.NX_ICONE('sobe') : '')) + '<span>' + esc(txt) + '</span></span>';
  }
  PECAS6.numero = function (d, o) {   // número | contra | (share): as mesmas 3 colunas da cena 2
    var s = (o && o.sessao) || {}, conj = s.conj || {}, nomes = s.nomes;
    var v = num(resolver(conj, d.valor)), ant = d.comparar_com ? num(resolver(conj, d.comparar_com)) : null;
    var perc = d.formato === 'percentual' || /share$/.test(caminho(d.valor) || '');
    var moe = d.formato === 'moeda' || unidadeDe(String(caminho(d.valor) || '').split('.').pop()) === 'R$';
    var fmt = moe ? 'moeda' : (perc ? 'percentual' : 'inteiro');
    var f = function (x) { return fmt === 'moeda' ? moeda(x, Math.abs(x) > 0 && Math.abs(x) < 1) : (fmt === 'percentual' ? pc(x) : inteiro(x)); };
    var cs = [];
    var dv = v != null && ant != null ? v - ant : null, pct = dv != null && ant ? dv / Math.abs(ant) * 100 : null;
    cs.push(item6(esc(rotLimpo6(d.rotulo, nomes, o && o.curto) || 'Total'), v == null ? '—' : f(v), dv == null ? '' : (fmt === 'percentual' ? var6(null, null, dv) : varN6(dv, pct, fmt)), ''));
    if (ant != null) {
      var pai = String(caminho(d.comparar_com) || '').split('.').slice(0, -1).join('.'), po = pai ? resolver(conj, pai) : null;
      var rotA = d.projecao ? 'Mês anterior fechado' : 'Contra';
      cs.push(item6(rotA, f(ant), '', d.projecao && po && typeof po === 'object' && !Array.isArray(po) && po.rotulo ? String(po.rotulo) : ''));
    }
    if (num(d.share) != null) cs.push(item6('Share', pc(d.share), num(d.ant_share) != null ? var6(null, null, d.share - d.ant_share) : '', num(d.ant_share) != null ? 'contra ' + pc(d.ant_share) : ''));
    return { html: '<div class="br6 br6Tres br6Numero">' + cs.join('') + '</div>' };
  };
  PECAS6.barras = function (d, o) {   // barras em R$ por loja (ex.: seguro no grupo): rótulo | barra | valor
    var s = (o && o.sessao) || {}, conj = s.conj || {}, serie = resolver(conj, d.serie) || [], m = String(d.medida || 'valor');
    var dest = {}; (o && o.spec && o.spec.destaques || []).forEach(function (k) { dest[String(k)] = 1; });
    var ls = serie.map(function (it) { var v = num(it[m]); return { rot: it.rotulo || LOJA_ROT[it.chave] || nomeItem(it, s.nomes), v: v || 0, dest: !!dest[String(it.chave)], txt: /^var_/.test(m) ? sinalRs(v) : moeda(v) }; });
    return { html: '<div class="br6 br6Barras br6Lojas">' + linhas6(ls, function (l, v) { return v < 0 ? 'vermelho' : 'branco'; }) + '</div>', pontos: { tipo: 'barras' } };
  };
  function peca6(spec, s) {   // a cena vai para o layout_v6? (as fin_*, o número; barras só em R$ por loja)
    if (!spec) return false;
    if (FIN6.test(spec.peca) || spec.peca === 'numero' || RX.test(spec.peca)) return true;   /* raio-x */
    if (spec.peca === 'barras') { var d = spec.dados || {}, sr = resolver((s && s.conj) || {}, d.serie); return Array.isArray(sr) && sr.length > 0 && /seguro|receita|retorno|producao/.test(String(d.medida || '')); }
    return false;
  }
  function nw6(h) {   // h já escapado: valores, porcentagens e datas inteiros numa linha
    /* R4: a data por extenso ("1 a 23 de dezembro de 2026", agora no texto da ação) também fica inteira numa linha */
    return String(h).replace(/\d{1,2}(?:\s?(?:a|–|-)\s?\d{1,2})?\s+de\s+(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+\d{4})?|(?:[\u2212-]\s?)?R\$\s?\d[\d.]*(?:,\d+)?|[\u2212+-]?\d[\d.]*(?:,\d+)?\s?(?:%|p\.p\.)|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g, function (m) { return '<span class="br6Nw">' + m + '</span>'; });
  }
  PECAS6.fin_acao = function (d, o) {   // o título já diz "Ação sugerida": a frase começa no verbo
    var f = trocaMarcadores(String(d.frase || ''), o && o.sessao && o.sessao.nomes, o && o.curto).replace(/^A[çc][ãa]o sugerida:\s*/i, '');
    f = f.charAt(0).toUpperCase() + f.slice(1);
    var fs6 = f.replace(/([.!?])\s+(?=[A-ZÀ-Ú0-9])/g, '$1\u0001').split('\u0001').map(function (x) { return x.trim(); }).filter(Boolean);
    if (!(o && o.partir) && fs6.length > 1 && fs6[0].length <= 160)
      return { porFrase: false, html: '<div class="br6 br6Acao"><p class="br6Frase br6U">' + nw6(esc(fs6[0])) + '</p><p class="br6Estim br6U">' + nw6(esc(fs6.slice(1).join(' '))) + '</p></div>' };
    var porFrase = f.length > 160;
    var fr = o && o.partir ? f.replace(/([.;!?])\s+/g, '$1\u0001').split('\u0001') : (porFrase ? f.replace(/([.!?])\s+(?=[A-ZÀ-Ú0-9])/g, '$1\u0001').split('\u0001') : [f]);
    fr = fr.map(function (x) { return x.trim(); }).filter(Boolean);
    return { porFrase: porFrase && fr.length > 1, html: '<div class="br6 br6Acao">' + fr.map(function (x) { return '<p class="br6Frase br6U">' + nw6(esc(x)) + '</p>'; }).join('') + '</div>' };
  };

  /* raio-x início (26/12, pedido do Luis): uma cena por bloco (veredito, volume, dinheiro, planos, perfil, versões, lojas e vendedores,
     leitura, ação, tabela no fim) nas mesmas zonas e na mesma grade do layout_v6. Todo texto e todo número vêm prontos da função
     (montados dos números do banco e conferidos lá): a tela só desenha. Tocar numa linha com "toque" (versão, plano, loja, vendedor)
     abre o raio-x dela dentro do recorte. Três tamanhos por cena, como no v6: rótulo (--br-f-rot), título/valor (--br-f-tit) e
     número ou frase grande (--br-f-num / --br-f-frase). */
  var RX = /^rx_(veredito|numeros|lista|frases|aviso)$/;
  function varRx(t, sinal) {   // a variação pronta da função ("+5 (+12,2%)", "−R$ 4.501 (−8,1%)", "+1,2 p.p."), com a seta e a cor do v6
    if (!t) return '';
    var cai = sinal === 'cai', sobe = sinal === 'sobe';
    return '<span class="br6Var' + (cai ? ' br6Cai' : (sobe ? ' br6Sobe' : '')) + '">' + (cai ? window.NX_ICONE('desce') : (sobe ? window.NX_ICONE('sobe') : '')) + '<span>' + nw6(esc(t)) + '</span></span>';
  }
  function itemRx(it, nomes, curto) {   // o item6 do v6, com o apoio ("contra R$ 187.500 · média 3 meses R$ 186.000") sem quebrar valor
    var sub = it.apoio ? trocaMarcadores(it.apoio, nomes, curto) : '', vh = varRx(it.var_txt, it.sinal);
    return '<div class="br6Item br6U"><span class="br6Rot">' + esc(trocaMarcadores(it.rotulo, nomes, curto)) + '</span><b class="br6Num">' + esc(String(it.valor_txt == null ? '—' : it.valor_txt)) + '</b>' +
      (vh || (sub ? '<span class="br6Var br6VarVazio" aria-hidden="true">\u00a0</span>' : '')) + (sub ? '<span class="br6Sub">' + nw6(esc(sub)) + '</span>' : '') + '</div>';
  }
  function notaRx(d, nomes, curto) {   // a frase de honestidade da cena ("entrada estimada…", "em 38 de 46 contratos", "dezembro ainda não tem…") fica NA cena
    return (d.notas || []).filter(Boolean).map(function (n) { return '<p class="rxNota br6U">' + nw6(esc(trocaMarcadores(n, nomes, curto))) + '</p>'; }).join('');
  }
  PECAS6.rx_veredito = function (d, o) {
    var nomes = o && o.sessao && o.sessao.nomes, curto = o && o.curto;
    var rotS = d.rotulo || { bem: 'Está bem', mal: 'Está mal', estavel: 'Estável' }[d.sinal] || '';   /* rx2: a palavra pronta do banco (veredito.rotulo) */
    return { html: '<div class="br6 rx rxVeredito">' + (rotS ? '<p class="br6Rot rxSinal rxSinal_' + esc(d.sinal) + '">' + esc(rotS) + '</p>' : '') +
      '<p class="rxFrase br6U">' + nw6(esc(trocaMarcadores(d.frase || '', nomes, curto))) + '</p>' +
      ((d.itens || []).length ? '<div class="rxChaves">' + d.itens.map(function (it) {
        return '<div class="rxChave br6U"><span class="br6Rot">' + esc(trocaMarcadores(it.rotulo, nomes, curto)) + '</span><b class="rxValor">' + esc(it.valor_txt) + '</b>' + varRx(it.var_txt, it.sinal) +
          (it.apoio ? '<span class="rxApoio">' + nw6(esc(trocaMarcadores(it.apoio, nomes, curto))) + '</span>' : '') + '</div>'; }).join('') + '</div>' : '') +
      notaRx(d, nomes, curto) + '</div>' };
  };
  PECAS6.rx_numeros = function (d, o) {
    var nomes = o && o.sessao && o.sessao.nomes, curto = o && o.curto;
    return { html: '<div class="br6 br6Tres rx rxNumeros">' + (d.itens || []).map(function (it) { return itemRx(it, nomes, curto); }).join('') + notaRx(d, nomes, curto) + '</div>' };
  };
  PECAS6.rx_lista = function (d, o) {
    var nomes = o && o.sessao && o.sessao.nomes, curto = o && o.curto, cel = o && o.celular;
    var cols = (d.colunas || []).filter(function (c) { return cel ? c.celular !== false : c.so_celular !== true; }).slice(0, cel ? 3 : 6);
    // celular: a grade começa igual à de antes; colunasRx6 (no encaixe) troca pela largura medida de cada coluna (em 312 px úteis, zoom de
    // 125%, três colunas iguais cortavam "−R$ 53.644")
    var gt = 'minmax(0, ' + (cel ? '1.3' : '1.7') + 'fr)' + cols.map(function () { return ' minmax(0, 1fr)'; }).join('');
    var marca = function (m) { return '<span class="rxMarca rxMarca_' + esc(m.tipo || '') + '">' + esc(m.texto || '') + '</span>'; };
    var linha = function (l, i) {
      var tag = l.toque ? 'button type="button"' : 'div', fim = l.toque ? 'button' : 'div';
      return '<' + tag + ' class="rxLinha br6U' + (l.toque ? ' rxToque' : '') + (l.total ? ' rxTotal' : '') + '" data-rx="' + i + '"' + (l.total ? '' : ' data-rot="' + esc(l.rotulo || '') + '"') + (l.toque ? ' aria-label="Abrir o raio-x de ' + esc(trocaMarcadores(l.rotulo, nomes, false)) + '"' : '') + '>' +
        '<span class="rxRot"><span class="rxNome"' + (/\[V\d+\]/.test(l.rotulo || '') ? ' data-nome="1"' : '') + '>' + esc(trocaMarcadores(l.rotulo, nomes, curto)) + (l.toque ? '<span class="rxSeta" aria-hidden="true">›</span>' : '') + '</span>' +
          ((l.marcas || []).length ? '<span class="rxMarcas">' + l.marcas.map(marca).join('') + '</span>' : '') + '</span>' +
        cols.map(function (c) { var v = (l.valores || {})[c.chave], s = (l.sinais || {})[c.chave]; return '<span class="rxV' + (s === 'cai' ? ' br6Cai' : '') + '" data-r="' + esc(c.rotulo) + '">' + esc(v == null ? '—' : v) + '</span>'; }).join('') +
        '</' + fim + '>';
    };
    var linhas = (d.linhas || []).map(linha).join('');
    var tot = d.total ? linha(Object.assign({ total: true }, d.total), -1) : '';
    return { html: '<div class="br6 rx rxLista" style="--rx-cols:' + esc(gt) + '">' +
      '<div class="rxLinha rxCab" aria-hidden="true"><span class="rxRot">' + esc(d.coluna_nome || '') + '</span>' + cols.map(function (c) { return '<span class="rxV">' + esc(c.rotulo) + '</span>'; }).join('') + '</div>' +
      (linhas || (d.vazio ? '<p class="rxNota br6U">' + esc(d.vazio) + '</p>' : '')) + tot + notaRx(d, nomes, curto) + '</div>' };
  };
  /* R3 (Eclipse, 390×664 com zoom de 125%): uma frase longa (o fechamento da comissão) não cabia no palco e, sendo um bloco só, não
     virava página. Quando a cena não cabe, cada frase se divide nas orações (";" fora dos parênteses e ponto final) e cada pedaço vira
     um bloco: a cena passa a ter páginas, como a lista */
  function partesRx6(t) {
    var out = [], cur = '', nv = 0, s = String(t || '');
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i); if (ch === '(') nv++; else if (ch === ')') nv = Math.max(0, nv - 1);
      cur += ch;
      /* R4 (Bandeirantes, 390×664 com zoom de 125%): a ação rx4 é uma frase só, sem ";" nem ponto: os dois-pontos também dividem */
      if (nv === 0 && (ch === ';' || ch === ':' || (ch === '.' && !/\d/.test(s.charAt(i - 1) || '') )) && /\s/.test(s.charAt(i + 1) || '') && cur.trim().length > 40) { out.push(cur.trim()); cur = ''; }
    }
    if (cur.trim()) { if (out.length && cur.trim().length <= 40) out[out.length - 1] += ' ' + cur.trim(); else out.push(cur.trim()); }
    return out;
  }
  PECAS6.rx_frases = function (d, o) {
    var nomes = o && o.sessao && o.sessao.nomes, curto = o && o.curto, grande = d.estilo === 'acao', partir = o && o.partir;
    return { html: '<div class="br6 rx rxFrases' + (grande ? ' rxAcao' : '') + '">' + (d.frases || []).map(function (f, i) {
      var ps = partir ? partesRx6(f.texto || '') : [f.texto || ''];
      return ps.map(function (pt, j) {
        return '<div class="rxF br6U' + (j ? ' rxFCont' : '') + '">' + (grande ? '' : '<span class="br6Rot rxNum"' + (j ? ' aria-hidden="true" style="visibility:hidden"' : '') + '>' + (i + 1) + '</span>') + '<p class="rxFTx">' + nw6(esc(trocaMarcadores(pt, nomes, curto))) + '</p>' +
          (f.apoio && j === ps.length - 1 ? '<p class="rxNota">' + nw6(esc(trocaMarcadores(f.apoio, nomes, curto))) + '</p>' : '') + '</div>';
      }).join(''); }).join('') + notaRx(d, nomes, curto) + '</div>' };
  };
  PECAS6.rx_aviso = function (d, o) {
    var nomes = o && o.sessao && o.sessao.nomes;
    return { html: '<div class="br6 rx rxFrases rxAvisoBloco"><div class="rxF br6U"><span class="br6Rot rxNum">' + esc(d.rotulo || 'Não disponível') + '</span><p class="rxFTx">' + nw6(esc(trocaMarcadores(d.texto || '', nomes))) + '</p></div></div>' };
  };
  /* raio-x fim (peças) */

  /* encaixe: o conteúdo do palco cabe inteiro (sem rolar, sem cortar). Primeiro encolhe o número (--k até 0,5);
     se ainda não couber e for lista, divide em páginas (a mesma cena mostra uma página de cada vez) */
  function excede6(raiz, folga) {
    folga = folga || 1;   // scrollHeight é inteiro: 1 px de arredondamento não é corte
    if (raiz.scrollHeight > raiz.clientHeight + folga || raiz.scrollWidth > raiz.clientWidth + folga) return true;
    var els = raiz.querySelectorAll('.br6Num, .br6Val, .br6Frase, .br6Rot, .br6Var, .br6Sub, .rxV, .rxValor, .rxNome, .rxMarca');   /* raio-x: valores e nomes da lista */
    for (var i = 0; i < els.length; i++) { var e = els[i]; if (e.offsetParent && e.scrollWidth > e.clientWidth + folga) return true; }
    return false;
  }
  function piso6(raiz) {   // o menor --k em que número, valor e frase ainda ficam na letra mínima
    var ov = raiz.closest('.brOverlay'), min = ov && !ov.classList.contains('brCelular') && innerWidth >= 900 ? 16 : 14, p = 0.42;
    [].forEach.call(raiz.querySelectorAll('.br6Num, .br6Val, .br6Frase, .rxFrase, .rxFTx, .rxLinha:not(.rxCab) .rxV'), function (e) { var f = parseFloat(getComputedStyle(e).fontSize); if (f > 0) p = Math.max(p, min / f + 0.002); });
    return Math.min(1, p);
  }
  function encaixar6(raiz) {
    raiz.style.setProperty('--k', '1');
    if (!excede6(raiz)) return 1;
    var lo = piso6(raiz), hi = 1;
    raiz.style.setProperty('--k', String(lo));
    if (excede6(raiz)) return lo;
    for (var n = 0; n < 8; n++) { var m = (lo + hi) / 2; raiz.style.setProperty('--k', m.toFixed(3)); if (excede6(raiz)) hi = m; else lo = m; }
    raiz.style.setProperty('--k', lo.toFixed(3));
    return lo;
  }
  function soltas6(raiz) { return [].filter.call(raiz.querySelectorAll('.br6U'), function (l) { return !l.classList.contains('br6Fixo'); }); }
  function toksFala6(fala) { return (String(fala || '').replace(/\u00a0/g, ' ').match(/R\$\s?\d[\d.]*(?:,\d+)?|\d[\d.]*(?:,\d+)?\s?%/g) || []).map(function (x) { return x.replace(/\s/g, '').replace(/\.+$/, ''); }); }   /* "R$ 128.972." no fim da frase: o ponto final não é do número */
  /* raio-x no celular estreito (312 px úteis com zoom de 125%): se a lista não cabe na largura nem na letra mínima, sai a coluna da
     direita para a esquerda cujo valor a voz NÃO fala nesta cena, até caber (a coluna falada nunca sai) */
  function colunasRx6(raiz, linhas, n) {   // largura de cada coluna de valor: o maior valor (em --k = 1, escala com --k) e a maior palavra do cabeçalho
    var vis = linhas.map(function (l) { var h = l.hidden; l.hidden = false; return h; });
    raiz.style.setProperty('--k', '1');
    var mede = function (c, w) { var a = c.style.width, b = c.style.justifySelf; c.style.width = w; c.style.justifySelf = 'start'; var r = c.getBoundingClientRect().width; c.style.width = a; c.style.justifySelf = b; return Math.ceil(r) + 1; };
    var out = [];
    for (var i = 0; i < n; i++) {
      var wv = 0, wh = 0;
      linhas.forEach(function (l) { var c = l.querySelectorAll('.rxV')[i]; if (!c || c.style.display === 'none') return; if (l.classList.contains('rxCab')) wh = Math.max(wh, mede(c, 'min-content')); else wv = Math.max(wv, mede(c, 'max-content')); });
      out.push('max(calc(var(--k, 1) * ' + wv + 'px), ' + wh + 'px)');
    }
    linhas.forEach(function (l, j) { l.hidden = vis[j]; });
    return out;
  }
  function estreitarRx6(raiz) {
    if (!raiz.classList.contains('rxLista') || !raiz.closest('.brCelular') || raiz.getAttribute('data-estreita')) return;
    raiz.setAttribute('data-estreita', '1');
    var cab = raiz.querySelector('.rxCab'), n = cab ? cab.querySelectorAll('.rxV').length : 0;
    if (n < 2) return;
    var linhas = [].slice.call(raiz.querySelectorAll('.rxLinha')), fora = [], larg = colunasRx6(raiz, linhas, n);
    var grade = function () { var g = 'minmax(0, 1fr)'; for (var j = 0; j < n; j++) if (fora.indexOf(j) < 0) g += ' ' + larg[j]; raiz.style.setProperty('--rx-cols', g); };
    grade();
    var largo = function () {
      var vis = linhas.map(function (l) { var h = l.hidden; l.hidden = false; return h; });   // mede todas as linhas (as de outras páginas também)
      raiz.style.setProperty('--k', String(piso6(raiz)));
      var r = raiz.scrollWidth > raiz.clientWidth + 1 || [].some.call(raiz.querySelectorAll('.rxV, .rxNome, .rxMarca, .rxRot'), function (e) { return e.offsetParent && e.scrollWidth > e.clientWidth + 1; });
      raiz.style.setProperty('--k', '1'); linhas.forEach(function (l, i) { l.hidden = vis[i]; });
      return r;
    };
    if (!largo()) return;
    var toks = toksFala6(raiz.getAttribute('data-fala'));
    var falada = function (i) { return linhas.some(function (l) { var c = l.querySelectorAll('.rxV')[i]; var tx = c ? c.textContent.replace(/[\s\u00a0]/g, '') : ''; return tx && toks.some(function (k) { return tx.indexOf(k) >= 0; }); }); };
    for (var i = n - 1; i >= 0; i--) {
      if (falada(i)) continue;
      fora.push(i);
      linhas.forEach(function (l) { var c = l.querySelectorAll('.rxV')[i]; if (c) { c.style.display = 'none'; c.setAttribute('data-fora', '1'); } });
      grade();
      if (!largo()) return;
    }
  }
  function fixarFalados6(raiz, fala) {   // número dito pela voz nesta cena: o bloco dele nunca sai da tela enquanto a cena dura
    if (raiz.classList.contains('rxLista')) raiz.setAttribute('data-fala', String(fala || ''));
    /* juiz R2 (a03): a voz fala de uma loja, pessoa, plano ou versão da lista ("Nações é quem mais vende", "Destaque: Europa"): a linha
       dela fica presa na tela a cena inteira, em todas as páginas (antes ela podia estar numa página que só entrava depois da fala) */
    var fl = String(fala || '');
    [].forEach.call(raiz.querySelectorAll('.rxLinha.br6U[data-rot]'), function (l) {
      var r = l.getAttribute('data-rot'); if (!r || r.length < 2) return;
      var re = new RegExp('(^|[^\\p{L}\\d])' + r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}\\d])', 'u');
      if (re.test(fl)) l.classList.add('br6Fixo');
    });
    var toks = toksFala6(fala);
    if (!toks.length) return;
    /* 26/12 (lojas, 360×600): o mesmo número em dois blocos (receita e financiadas, as duas −25,5%) prendia os dois e a cena virava
       páginas, tirando a receita da tela enquanto a voz a dizia. Agora fica preso só o necessário para cobrir os números falados:
       primeiro o bloco que tem mais deles; outro bloco só se tiver um número que ainda não está preso */
    var cand = [].map.call(raiz.querySelectorAll('.br6U'), function (u, i) { var tx = u.textContent.replace(/[\s\u00a0]/g, ''); return { u: u, i: i, ks: toks.filter(function (k) { return tx.indexOf(k) >= 0; }) }; })
      .filter(function (c) { return c.ks.length; }).sort(function (a, b) { return (b.ks.length - a.ks.length) || (a.i - b.i); });
    var cobre = {};
    cand.forEach(function (c) { if (c.ks.some(function (k) { return !cobre[k]; })) { c.u.classList.add('br6Fixo'); c.ks.forEach(function (k) { cobre[k] = 1; }); } });
  }
  function paginar6(raiz) {   // quantas unidades (linha, número, carro) por página cabem; devolve as páginas [[i0, i1), ...] (sobre as soltas)
    [].forEach.call(raiz.querySelectorAll('.br6U'), function (l) { l.hidden = false; });
    estreitarRx6(raiz);
    var ls = soltas6(raiz), n = ls.length;
    // 25/12: o carro encolhe ANTES dos números (número grande primeiro; o carro, inteiro, fica menor)
    var opc0 = raiz.querySelector('.br6Opc'), so0 = opc0 && opc0.querySelector('[data-slot]');
    if (opc0 && so0) {
      raiz.style.setProperty('--k', '1');
      if (excede6(raiz)) {
        var w00 = so0.clientWidth;
        for (var kk0 = 1; kk0 >= 0.54; kk0 -= 0.15) {
          raiz.style.setProperty('--k', String(kk0));
          for (var h0 = 0.8; h0 >= 0.24; h0 -= 0.08) {
            so0.style.aspectRatio = 'auto'; so0.style.flex = '0 0 auto'; so0.style.height = Math.max(44, Math.round(w00 / 1.9 * h0)) + 'px'; opc0.style.minHeight = '0';
            if (!excede6(raiz)) return [[0, n]];
          }
        }
        so0.style.aspectRatio = ''; so0.style.flex = ''; so0.style.height = ''; opc0.style.minHeight = '';
      }
    }
    encaixar6(raiz);
    if (!excede6(raiz)) return [[0, n]];
    var opc = raiz.querySelector('.br6Opc'), so = opc && opc.querySelector('[data-slot]');
    if (opc && so) {
      var w0 = so.clientWidth;
      for (var hh = 0.8; hh >= 0.35; hh -= 0.15) {
        so.style.aspectRatio = 'auto'; so.style.flex = '0 0 auto'; so.style.height = Math.max(48, Math.round(w0 / 1.9 * hh)) + 'px'; opc.style.minHeight = '0';
        encaixar6(raiz); if (!excede6(raiz)) return [[0, n]];
      }
      opc.classList.remove('br6U'); opc.style.display = 'none'; opc.setAttribute('data-fora', '1');
      ls = soltas6(raiz); n = ls.length;
      encaixar6(raiz); if (!excede6(raiz)) return [[0, n]];
    }
    if (n === 0) {   // tudo é falado (fixo) e não cabe junto: vira outra página da mesma cena, na ordem da fala (se sobrar bloco não falado, ele sai antes; ver abaixo)
      var fx6 = [].slice.call(raiz.querySelectorAll('.br6U.br6Fixo'));
      if (fx6.length + n < 2) return [[0, n]];
      fx6.forEach(function (l) { l.classList.remove('br6Fixo'); });
      ls = soltas6(raiz); n = ls.length;
    }
    for (var por = n - 1; por >= 1; por--) {
      var pags = Math.ceil(n / por), per = Math.ceil(n / pags), r = [], todas = true;
      for (var p = 0; p < pags; p++) r.push([p * per, Math.min(n, (p + 1) * per)]);
      for (var p2 = pags - 1; p2 >= 0 && todas; p2--) { mostrarPagina6(raiz, r[p2]); encaixar6(raiz); if (excede6(raiz)) todas = false; }
      if (todas) return r;
    }
    // nem 1 bloco cabe junto do bloco falado (fixo): os outros saem da cena (o valor deles segue na legenda); o falado nunca sai
    if (raiz.querySelector('.br6Fixo')) {
      ls.forEach(function (l) { l.hidden = true; });
      encaixar6(raiz);
      if (!excede6(raiz)) { ls.forEach(function (l) { l.classList.remove('br6U'); l.style.display = 'none'; l.setAttribute('data-fora', '1'); }); return [[0, 0]]; }
      /* R3 (lojas, 390×664 com zoom de 125%): as 2 linhas faladas (destaque e preocupação) não cabiam junto com o cabeçalho das colunas
         e viravam páginas, tirando da tela a loja que a voz dizia. Antes de virar página, sai o cabeçalho (a legenda diz o que é o número) */
      var cabF = raiz.querySelector('.rxLinha.rxCab');
      if (cabF && raiz.classList.contains('rx') && raiz.querySelectorAll('.br6U.br6Fixo').length >= 2) {
        cabF.style.display = 'none'; cabF.setAttribute('data-fora', '1'); encaixar6(raiz);
        if (!excede6(raiz)) { ls.forEach(function (l) { l.classList.remove('br6U'); l.style.display = 'none'; l.setAttribute('data-fora', '1'); }); return [[0, 0]]; }
        cabF.style.display = ''; cabF.removeAttribute('data-fora');
      }
      // raio-x em tela muito baixa (312×531, zoom de 125%): nem os falados cabem juntos. Os não falados saem e os falados viram
      // páginas da mesma cena, na ordem da fala (antes a cena ficava passando da legenda o tempo todo)
      if (raiz.classList.contains('rx') && raiz.classList.contains('br6Enxuto') && raiz.querySelectorAll('.br6U.br6Fixo').length >= 2) {
        ls.forEach(function (l) { l.hidden = false; l.classList.remove('br6U'); l.style.display = 'none'; l.setAttribute('data-fora', '1'); });
        [].forEach.call(raiz.querySelectorAll('.br6U.br6Fixo'), function (l) { l.classList.remove('br6Fixo'); });
        return paginar6(raiz);
      }
      ls.forEach(function (l) { l.hidden = false; });
    }
    if (!raiz.classList.contains('br6Enxuto')) { ls.forEach(function (l) { l.hidden = false; }); raiz.classList.add('br6Enxuto'); return paginar6(raiz); }
    var um = []; for (var q = 0; q < n; q++) um.push([q, q + 1]);
    if (!raiz.classList.contains('br6SemPar') && raiz.querySelector('.br6Par') && um.some(function (pg) { mostrarPagina6(raiz, pg); encaixar6(raiz); return excede6(raiz); })) raiz.classList.add('br6SemPar');
    mostrarPagina6(raiz, um[0]); return um;
  }
  function mostrarPagina6(raiz, pag) {
    soltas6(raiz).forEach(function (l, i) { l.hidden = i < pag[0] || i >= pag[1]; });
    /* R3 (Bandeirantes, 390×664 com zoom de 125%): a página só com a nota da lista mostrava o cabeçalho sem nenhuma linha, e as colunas
       do cabeçalho se encavalavam ("Modelo" × "Vendas"). Página sem linha da lista: o cabeçalho sai junto */
    var cab = raiz.querySelector('.rxLinha.rxCab');
    if (cab) cab.hidden = ![].some.call(raiz.querySelectorAll('.rxLinha:not(.rxCab)'), function (l) { return !l.hidden && l.style.display !== 'none'; });
  }

  /* legenda: cada trecho cabe em 2 linhas na largura da zona, medido com a letra da própria legenda (negrito, o mais largo) */
  var MEDIDOR6 = null;
  function legLinhas(el) { var v = parseInt(getComputedStyle(el).getPropertyValue('--br-leg-linhas'), 10); return v > 0 ? v : 2; }
  function mede6(el) {
    var cs = getComputedStyle(el);
    if (!MEDIDOR6) MEDIDOR6 = document.createElement('canvas').getContext('2d');
    MEDIDOR6.font = '700 ' + cs.fontSize + ' ' + cs.fontFamily;
    return function (s) { return MEDIDOR6.measureText(s).width; };
  }
  function contaLinhas6(larg, esp, W, i0, i1) {   // quantas linhas as palavras [i0, i1) ocupam na largura W (quebra gulosa, como o navegador)
    var linhas = 0, l = 0;
    for (var i = i0; i < i1; i++) { var w = larg[i]; if (!linhas) { linhas = 1; l = w; } else if (l + esp + w > W) { linhas++; l = w; } else l += esp + w; }
    return linhas;
  }
  /* layout_v6 (25/12, revisão): a legenda nunca para no meio da frase. A zona da legenda cresce para a legenda inteira da cena
     (ajustarLegenda6); só quando nem assim cabe, ela vira trechos que terminam no fim de uma frase (ou de uma oração, se uma frase
     sozinha não couber), no ritmo da voz */
  function trechosPorLargura(palavras, el) {
    if (!el || !el.clientWidth) return trechosDe(palavras);
    var W = el.clientWidth - 2, m = mede6(el), N = legLinhas(el), esp = m(' ');
    var larg = palavras.map(function (p) { return m(p.texto); });
    var cabe = function (a, b) { return contaLinhas6(larg, esp, W, a, b) <= N; };
    var cortes = function (re, a, b) { var out = [], i0 = a; for (var i = a; i < b; i++) if (re.test(palavras[i].texto) || i === b - 1) { out.push([i0, i + 1]); i0 = i + 1; } return out; };
    var uni = [];
    cortes(/[.!?]["”)]?$/, 0, palavras.length).forEach(function (f) {
      if (cabe(f[0], f[1])) { uni.push(f); return; }
      cortes(/[,;:]$/, f[0], f[1]).forEach(function (c) {
        if (cabe(c[0], c[1])) { uni.push(c); return; }
        var cj = [], j0 = c[0]; for (var j = c[0]; j < c[1]; j++) if (j === c[1] - 1 || /^(e|mas|ou)$/i.test(palavras[j + 1].texto)) { cj.push([j0, j + 1]); j0 = j + 1; }
        cj.forEach(function (d) {
          if (cabe(d[0], d[1])) { uni.push(d); return; }
          var i0 = d[0]; for (var i = d[0] + 1; i <= d[1]; i++) { if (i === d[1] || !cabe(i0, i + 1)) { uni.push([i0, i]); i0 = i; } }
        });
      });
    });
    var gr = [], g = null;
    uni.forEach(function (u) { if (g && cabe(g[0], u[1])) g[1] = u[1]; else { if (g) gr.push(g); g = [u[0], u[1]]; } });
    if (g) gr.push(g);
    return gr.map(function (x) { var ps = palavras.slice(x[0], x[1]); return { palavras: ps, inicio: ps[0].inicio_ms, fim: ps[ps.length - 1].fim_ms }; });
  }
  /* avisos: os de SPF de R$ 1,00 viram um só (com as lojas); o resto, sem repetir */
  function avisosUnicos(lista) {
    var spf = [], outros = [], visto = {};
    lista.forEach(function (a) {
      a = String(a || '').replace(/^\u26a0\s*/, '').trim(); if (!a) return;
      var m = /^([^:]+):\s*R\$\s*0,70 de seguro/.exec(a);
      if (m && /SPF de R\$ 1,00/.test(a)) { if (spf.indexOf(m[1]) < 0) spf.push(m[1]); return; }
      if (!visto[a]) { visto[a] = 1; outros.push(a); }
    });
    if (spf.length) outros.unshift((spf.length > 1 ? spf.slice(0, -1).join(', ') + ' e ' + spf[spf.length - 1] : spf[0]) + ': R$ 0,70 de seguro em ' + (spf.length > 1 ? '1 contrato cada' : '1 contrato') +
      '. É um SPF de R$ 1,00, que conta como seguro pela regra do SPF R$ 1,00 e entra líquido de 70%. Não é valor errado.');
    return outros;
  }
  /* layout_v6 fim */

  function Tela(raiz, opcoes) {
    this.raiz = raiz; this.op = opcoes || {};
    this.ctx = null; this.segs = []; this.i = -1; this.tSeg = 0; this.tocando = false; this.mudo = false;
    this.modo2d = false; this.estado = 'carregando'; this.anterior = null; this.sessao = null; this.cenaChave = null;
    this.players = null; this.vez = 0;
  }
  /* painel_v1 início: peças do painel de comando (ícones, cartão, controles, catálogo) */
  var PLACEHOLDER_CURTO = 'Escreva ou fale o pedido';
  var PLACEHOLDER_LONGO = 'Escreva o pedido ou toque no microfone para falar';
  var PN_T = ' fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  // ícones que o icones.js do Portal não tem, no mesmo traço (viewBox 16, traço 1.6, pontas redondas)
  var PN_ICONES = {
    carro: '<path d="M1.8 10.6V8.4l1.5-3.1c.2-.4.6-.6 1-.6h4.6c.4 0 .7.2.9.5l1.7 2.6 2.1.5c.4.1.6.4.6.8v1.5"' + PN_T + '/><path d="M1.8 10.6h12.4M6.6 4.8v3.3M1.8 8.1h9.6"' + PN_T + '/><circle cx="4.6" cy="11" r="1.5"' + PN_T + '/><circle cx="11.4" cy="11" r="1.5"' + PN_T + '/>',
    loja: '<path d="M2 6.2h12M2.6 6.2l1-3.7h8.8l1 3.7M3.2 6.2v7.3h9.6V6.2M6.5 13.5V10h3v3.5"' + PN_T + '/>',
    moeda: '<circle cx="8" cy="8" r="6"' + PN_T + '/><path d="M10 5.9H7.2a1.15 1.15 0 0 0 0 2.3h1.6a1.15 1.15 0 0 1 0 2.3H6M8 4.6v1.3M8 10.5v1.3"' + PN_T + '/>',
    parcela: '<rect x="2" y="3.5" width="12" height="9" rx="1.5"' + PN_T + '/><path d="M2 6.5h12M4.5 10h3"' + PN_T + '/>',
    lupa: '<circle cx="7" cy="7" r="4.5"' + PN_T + '/><path d="M10.4 10.4L14 14"' + PN_T + '/>',
    lista: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8"' + PN_T + '/><circle cx="2.6" cy="4" r=".6"' + PN_T + '/><circle cx="2.6" cy="8" r=".6"' + PN_T + '/><circle cx="2.6" cy="12" r=".6"' + PN_T + '/>',
    repetir: '<path d="M2.8 8a5.2 5.2 0 1 0 1.5-3.7M2.6 2.4v2.8h2.8"' + PN_T + '/>',
    baixar: '<path d="M8 2.5v7.5M4.8 7l3.2 3.2L11.2 7M3 13.5h10"' + PN_T + '/>',
    voltar: '<path d="M3.5 3v10M13 3.4L6.5 8l6.5 4.6z"' + PN_T + '/>',
    pausar: '<path d="M5.5 3v10M10.5 3v10"' + PN_T + '/>',
    tocar: '<path d="M4.5 2.8L13 8l-8.5 5.2z"' + PN_T + '/>',
    som: '<path d="M2.5 6v4h2.7L9 13V3L5.2 6z"' + PN_T + '/><path data-som d="M11.3 5.6a3.4 3.4 0 0 1 0 4.8"' + PN_T + '/>',
    cubo: '<path d="M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9z"' + PN_T + '/><path d="M2.6 4.9L8 8l5.4-3.1M8 8v6.2"' + PN_T + '/>',
    plano: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"' + PN_T + '/><path d="M5 10.5V8.5M8 10.5V5.5M11 10.5V7"' + PN_T + '/>',
    novos: '<path d="M8 1.8l1.7 3.6 3.9.5-2.9 2.7.7 3.9L8 10.6l-3.4 1.9.7-3.9-2.9-2.7 3.9-.5z"' + PN_T + '/>',
    seminovos: '<path d="M13.2 8A5.2 5.2 0 1 1 8 2.8c1.7 0 3.2.8 4.1 2M12.4 2.2v2.8H9.6"' + PN_T + '/>',
    dois: '<rect x="1.8" y="4" width="5.4" height="8" rx="1.2"' + PN_T + '/><rect x="8.8" y="4" width="5.4" height="8" rx="1.2"' + PN_T + '/>',
    desce: '<path d="M2 4.5l4.5 4.5 3-3 4.5 4.5M14 7.5v4h-4"' + PN_T + '/>',    // no painel, a seta de linha (o "desce" do Portal é um triângulo cheio)
    sobe: '<path d="M2 11.5l4.5-4.5 3 3L14 5.5M14 9.5v-4h-4"' + PN_T + '/>',
    reserva: '<path d="M2.5 13.5h11M4.5 11V8M8 11V4M11.5 11V6.5"' + PN_T + '/>',   // sem o icones.js: o gráfico de barras
    info: '<circle cx="8" cy="8" r="6"' + PN_T + '/><path d="M8 7.2v4M8 4.9v.1"' + PN_T + '/>',   /* layout_v6: critérios e avisos */
    fechar: '<path d="M4 4l8 8M12 4l-8 8"' + PN_T + '/>'
  };
  function iconePainel(nome) {
    if (PN_ICONES[nome]) return '<svg class="brPnIco" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' + PN_ICONES[nome] + '</svg>';
    if (window.NX_ICONE && window.NX_ICONE_NOMES && window.NX_ICONE_NOMES.indexOf(nome) >= 0) return window.NX_ICONE(nome, 'brPnIco');
    return '<svg class="brPnIco" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' + PN_ICONES.reserva + '</svg>';
  }
  function botaoControle(acao, icone, legenda, rotulo, extra) {
    return '<button type="button" class="brBtn brPnBtn' + extra + '" data-a="' + acao + '" aria-label="' + rotulo + '">' + iconePainel(icone) + '<span class="brPnBtnRot" aria-hidden="true">' + legenda + '</span></button>';
  }
  function trocarControle(b, icone, legenda, rotulo) {
    b.innerHTML = iconePainel(icone) + '<span class="brPnBtnRot" aria-hidden="true">' + legenda + '</span>';
    b.setAttribute('aria-label', rotulo);
  }
  // um cartão do painel: ícone no alto, título curto, linha de contexto menor; texto à esquerda, até 2 linhas, nunca cortado
  function cartaoPainel(x, attr, extra) {
    var titulo = x.titulo || x.rotulo || '', ctx = x.contexto || '';
    return '<button type="button" class="brPnCartao' + (extra || '') + '" ' + attr + '>' + iconePainel(x.icone || 'grafico') +
      '<span class="brPnTit">' + esc(titulo) + '</span>' + (ctx ? '<span class="brPnCtx">' + esc(ctx) + '</span>' : '') + '</button>';
  }
  // "Ver tudo que posso perguntar": por assunto, com perguntas reais da lista das 50 (modelo sempre com o departamento)
  var PN_CATALOGO = [
    { assunto: 'Vendas', icone: 'grafico', ex: ['Quantas vendas e financiadas o grupo tem este mês?', 'Novos contra Seminovos este ano, mês a mês', 'Eclipse Cross Novos mês a mês este ano', 'Valor total vendido em carros este mês'] },
    { assunto: 'Financiamento', icone: 'parcela', ex: ['Qual o share por loja comparado ao mês passado?', 'Tendência do share nos últimos 6 meses por loja', 'Mix de planos de Novos este mês', 'Qual banco mais financiou este mês?'] },
    { assunto: 'Retorno', icone: 'moeda', ex: ['Como foi a produção do grupo?', 'Quanto de retorno fez cada vendedor?', 'Retorno médio por loja', 'Qual vendedor tem o maior retorno por carro?'] },
    { assunto: 'Parcela', icone: 'parcela', ex: ['Qual a parcela média do Eclipse Cross Novos nos últimos 6 meses?', 'Qual a entrada média do Outlander Novos?', 'Prazo médio dos contratos da Triton Novos', 'Ticket médio de Novos e de Seminovos'] },
    { assunto: 'Lojas', icone: 'loja', ex: ['Qual loja mais cresceu em receita?', 'Bandeirantes de março a junho contra a Gastão', 'Quantos financiamentos faltam para a loja bater 40%?', 'O que explica a variação do share por loja este mês?'] },
    { assunto: 'Equipe', icone: 'pessoas', ex: ['Quem vende e não financia em dezembro?', 'Quem menos financiou este mês?', 'Ranking de financiadas por vendedor no mês passado', 'Quem mais vendeu nos últimos 60 dias?'] },
    { assunto: 'Onde perdemos', icone: 'desce', ex: ['O que explica o share de Novos por loja contra o mês passado?', 'Por que o share de Seminovos caiu?', 'Quantos clientes tiveram proposta recusada este mês?', 'Quantas faturadas ainda não foram pagas?'] }
  ];
  /* painel_v1 fim */

  Tela.prototype.montar = function () {
    var self = this;
    this.raiz.innerHTML =
      '<div class="brPalco" data-estado="carregando">' +
        '<canvas class="brCanvas" aria-hidden="true"></canvas>' +
        '<header class="brTopo"><img class="brLogo" src="' + LOGO_URL + '" alt="Grupo Brabus Mitsubishi"><h1 class="brMarca"><span class="brSr">Brabus </span>Resultados</h1>' +
          '<button type="button" class="brFechar" data-a="fechar" aria-label="Fechar o Brabus Resultados"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>' +
        /* layout_v6: zona do título e do período (nunca dentro do palco) + o botão discreto dos critérios e avisos */
        '<div class="brZTit"><div class="brZTitTxt"><h2 class="brZTitH"></h2><p class="brFaixa" aria-live="polite"></p></div>' +
          '<div class="brZTitBtns"><button type="button" class="brCritBtn" data-a="criterios" aria-haspopup="dialog" hidden>' + iconePainel('info') + '<span class="brRotLongo">Critérios e avisos</span><span class="brRotCurto">Critérios</span></button>' +
          '<button type="button" class="brIdxBtn" data-a="indice" aria-haspopup="dialog" hidden>' + iconePainel('lista') + '<span>Índice</span></button></div></div>' +   /* raio-x: índice dos blocos */
        '<div class="brCena"></div>' +
        '<div class="brRotulos" aria-hidden="true"></div>' +
        '<div class="brLegenda" aria-live="off"><p></p></div>' +
        /* painel_v1 início: controles do mesmo tamanho, ícone + legenda embaixo (o "2D" também vira ícone) */
        '<div class="brControles brPnControles" role="group" aria-label="Controles da apresentação">' +
          botaoControle('voltar', 'voltar', 'Voltar', 'Voltar à frase anterior', '') +
          botaoControle('pausa', 'pausar', 'Pausar', 'Pausar', ' brBtnPrincipal') +
          botaoControle('repetir', 'repetir', 'Repetir', 'Repetir do início', '') +
          botaoControle('som', 'som', 'Som', 'Som ligado', '') +
          botaoControle('modo', 'plano', '2D', 'Ver em 2D', '') +
        '</div>' +
        /* painel_v1 fim */
      '</div>' +
      /* painel_v1 início: o PAINEL DE COMANDO (sugestões, próximos passos, campo e contador na mesma largura) */
      '<div class="brDock"><div class="brPainel">' +
        '<div class="brPosAcoes" hidden>' +
          '<div class="brPnGrade brPnProximos" role="group" aria-label="Próximos passos"></div>' +
          '<div class="brPnPar">' +
            '<button type="button" class="brPnAcao brVerRaiox" data-a="raiox" hidden>' + iconePainel('lupa') + '<span class="brRotLongo">Ver o raio-x</span><span class="brRotCurto">Raio-x</span></button>' +   /* raio-x */
            '<button type="button" class="brPnAcao brRepetir" data-a="repetir">' + iconePainel('repetir') + '<span>Repetir</span></button>' +
            '<button type="button" class="brPnAcao brCompleta" data-a="completa" hidden>' + iconePainel('som') + '<span class="brRotLongo">Ouvir a análise completa</span><span class="brRotCurto">Ouvir tudo</span></button>' +   /* layout_v6 */
            '<button type="button" class="brPnAcao brPpt" data-a="ppt">' + iconePainel('baixar') + '<span class="brRotLongo">Baixar em PowerPoint</span><span class="brRotCurto">PowerPoint</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="brExemplos brPnGrade" role="group" aria-label="Sugestões de pedido"></div>' +
        '<div class="brPnGrade brPnLimite" role="group" aria-label="O que posso mostrar"></div>' +
        '<form class="brPergunta" autocomplete="off"><label class="brSr" for="brTexto">Seu pedido</label>' +
          '<input id="brTexto" type="text" maxlength="200" enterkeyhint="send" placeholder="' + PLACEHOLDER_CURTO + '" aria-label="Peça um resultado: escreva ou toque no microfone para falar">' +
          '<span class="brMicArea"><button type="button" class="brMic" data-a="mic" aria-label="Pedir por voz" aria-pressed="false" title="Toque para falar, toque de novo para enviar">' +
            '<svg viewBox="0 0 24 24" data-i="mic"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>' +
            '<svg viewBox="0 0 24 24" data-i="enviar"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg></button></span>' +
          '<button type="submit" class="brEnviar" aria-label="Enviar pedido"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>' +
        '<div class="brVoz" hidden><span class="brVozStatus"></span><span class="brVozTempo"></span><button type="button" class="brVozCancelar" data-a="micCancelar">Cancelar</button></div>' +
        '<p class="brVozAviso" role="status" hidden></p>' +
        '<div class="brPnRodape">' +
          '<button type="button" class="brPnTudo" data-a="tudo" aria-haspopup="dialog">' + iconePainel('lista') + '<span class="brRotLongo">Ver tudo que posso perguntar</span><span class="brRotCurto">Ver tudo</span></button>' +
          '<p class="brRestam" aria-live="polite"></p>' +
        '</div>' +
      '</div></div>' +
      '<div class="brPnCatalogo" role="dialog" aria-modal="true" aria-labelledby="brPnCatTitulo" hidden></div>' +
      /* layout_v6: critérios e avisos saem da cena e ficam neste painel */
      '<div class="brCrit" role="dialog" aria-modal="true" aria-labelledby="brCritTitulo" hidden><div class="brCritCaixa">' +
        '<div class="brCritTopo"><h2 id="brCritTitulo">Critérios e avisos</h2><button type="button" class="brCritFechar" data-a="fecharCriterios" aria-label="Fechar critérios e avisos">' + iconePainel('fechar') + '</button></div>' +
        '<div class="brCritCorpo"></div></div></div>' +
      /* raio-x: índice clicável dos blocos (pula para a cena) */
      '<div class="brIdx" role="dialog" aria-modal="true" aria-labelledby="brIdxTitulo" hidden><div class="brCritCaixa">' +
        '<div class="brCritTopo"><h2 id="brIdxTitulo">Índice do raio-x</h2><button type="button" class="brCritFechar" data-a="fecharIndice" aria-label="Fechar o índice">' + iconePainel('fechar') + '</button></div>' +
        '<div class="brIdxCorpo"></div></div></div>';
      /* painel_v1 fim */
    this.palco = this.raiz.querySelector('.brPalco');
    this.palco.appendChild(this.raiz.querySelector('.brPosAcoes'));   /* layout_v6 (25/12): fim da resposta na zona dos controles */
    this.cenaEl = this.raiz.querySelector('.brCena');
    this.rotEl = this.raiz.querySelector('.brRotulos');
    this.legEl = this.raiz.querySelector('.brLegenda p');
    this.titEl = this.raiz.querySelector('.brZTitH'); this.critBtn = this.raiz.querySelector('.brCritBtn');   /* layout_v6 */
    this.idxBtn = this.raiz.querySelector('.brIdxBtn');   /* raio-x */
    this.faixaEl = this.raiz.querySelector('.brFaixa');
    this.canvas = this.raiz.querySelector('.brCanvas');
    this.input = this.raiz.querySelector('#brTexto');
    this.raiz.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b || !self.raiz.contains(b)) return;
      self.acao(b.getAttribute('data-a'), b, e);
    });
    this.raiz.querySelector('.brPergunta').addEventListener('submit', function (e) {
      e.preventDefault(); var t = self.input.value.trim(); if (!t) return;
      self.pedir({ texto: t }, t);
    });
    this.aoRedimensionar = function () { self.redimensionar(); };
    window.addEventListener('resize', this.aoRedimensionar);
    // o palco muda de altura quando o rodapé muda (exemplos, PowerPoint, teclado do celular): a cena se refaz no tamanho novo
    if (window.ResizeObserver) { this.ro = new ResizeObserver(function () { self.redimensionar(); }); this.ro.observe(this.palco); }
    var forca = this.op.modo;
    var motivo = forca === '2d' ? 'escolha' : (forca === '3d' ? null : (reduzMovimento() ? 'menos_movimento' : (!temWebGL() ? 'sem_webgl' : (aparelhoFraco() ? 'aparelho_fraco' : null))));
    if (motivo) this.usar2d(motivo, true); else this.preparar3d();
    this.redimensionar();
    this.voz = new Microfone(this);
    this.loop();
    this.carregarContexto();
  };
  Tela.prototype.preparar3d = function () {
    var self = this;
    // 22/12/2026: o palco padrão é o de pontos; ?br3d=prismas (ou opção palco:'prismas') volta aos prismas de antes
    var prismas = this.op.palco === 'prismas' || /[?&]br3d=prismas/.test(location.search + location.hash);
    this.palco3d = prismas ? new Palco3D(this.canvas) : new PalcoPontos(this.canvas);
    this.medindo = this.op.modo === '3d' ? null : { ini: null, quadros: 0 };
    var iniciado = function () {
      self.ultW = null; self.redimensionar(); self.cenaChave = null;
      self.raiz.classList.toggle('brComPontos', !!(self.palco3d && self.palco3d.pontos && self.palco3d.ok));
      if (self.palco3d && self.palco3d.pontos) { self.palco3d.aoPedir2d = function () { self.usar2d('lento', false); }; self.palco3d.estado(self.estado); }
      // 22/12 (forma_v4): o SUV é preparado enquanto a pessoa lê a abertura (em tempo ocioso), para a 1ª troca não dar tranco
      var p3 = self.palco3d;
      setTimeout(function () {
        if (self.palco3d !== p3 || !p3 || !p3.ok || !p3.palco || !p3.palco.precarregar) return;
        (window.requestIdleCallback || function (f) { return setTimeout(f, 50); })(function () { if (self.palco3d === p3) p3.palco.precarregar('suv'); }, { timeout: 4000 });
      }, 2200);
    };
    this.palco3d.iniciar().then(iniciado).catch(function (e) {
      if (self.palco3d && self.palco3d.pontos && !self.modo2d) {   // sem o motor de pontos: os prismas de antes
        console.warn('[brabus-resultados] pontos indisponíveis; volta aos prismas', e);
        self.palco3d = new Palco3D(self.canvas);
        return self.palco3d.iniciar().then(iniciado);
      }
      throw e;
    }).catch(function (e) {
      console.error('[brabus-resultados] 3D indisponível', e); self.usar2d('sem_webgl', true);
    });
  };
  Tela.prototype.usar2d = function (motivo, silencioso) {
    this.modo2d = true; this.palco.classList.add('br2d'); this.raiz.classList.remove('brComPontos');
    var b = this.raiz.querySelector('[data-a="modo"]'); if (b) trocarControle(b, 'cubo', '3D', 'Ver em 3D');   /* painel_v1 */
    if (this.palco3d) { this.palco3d.destruir(); this.palco3d = null; }
    this.cenaChave = null;
    if (!silencioso) provider.uso('versao_2d');
  };
  Tela.prototype.usar3d = function () {
    if (!temWebGL()) return;
    this.modo2d = false; this.palco.classList.remove('br2d');
    var b = this.raiz.querySelector('[data-a="modo"]'); if (b) trocarControle(b, 'plano', '2D', 'Ver em 2D');   /* painel_v1 */
    this.cenaChave = null; this.semQueda = true;
    this.preparar3d();
  };
  Tela.prototype.redimensionar = function () {
    var w = this.palco.clientWidth, h = this.palco.clientHeight;
    if (w === this.ultW && h === this.ultH && this.cenaChave) return;
    this.ultW = w; this.ultH = h;
    // 22/12: a mesma regra do CSS (computador = largura >= 900 e tela deitada); antes, 768 x 1024 tinha o texto de celular e o carro de computador
    this.celular = w < 700 || w / h < 0.9 || !!(window.matchMedia && !window.matchMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)').matches);
    this.raiz.classList.toggle('brCelular', this.celular);
    /* painel_v1 início: a orientação de fala vai dentro do campo, no tamanho que cabe inteiro */
    if (this.input) {
      var inp = this.input, csI = getComputedStyle(inp), livre = inp.clientWidth - parseFloat(csI.paddingLeft) - parseFloat(csI.paddingRight) - 2;
      if (!MEDIDOR6) MEDIDOR6 = document.createElement('canvas').getContext('2d');
      MEDIDOR6.font = csI.fontWeight + ' ' + csI.fontSize + ' ' + csI.fontFamily;
      var ph = [PLACEHOLDER_LONGO, PLACEHOLDER_CURTO, 'Faça um pedido', 'Pedido'].filter(function (x) { return !(livre > 0) || MEDIDOR6.measureText(x).width <= livre; })[0] || 'Pedido';
      if (inp.placeholder !== ph) inp.placeholder = ph;
    }
    /* painel_v1 fim */
    if (this.palco3d) this.palco3d.tamanho(w, h);
    this.cenaChave = null;   // remonta a cena no tamanho novo
  };
  Tela.prototype.medirFps = function (agora) {
    var m = this.medindo;
    if (!m || this.modo2d || !this.palco3d || !this.palco3d.ok || this.semQueda) return;
    if (m.ini == null) { m.ini = agora; m.quadros = 0; return; }
    m.quadros++;
    if (agora - m.ini >= 2000) {
      var fps = m.quadros * 1000 / (agora - m.ini); this.fpsMedido = Math.round(fps); this.medindo = null;
      if (fps < QUEDA_FPS) this.usar2d('lento', false);
    }
  };

  // ---------------- contexto + abertura
  Tela.prototype.carregarContexto = function () {
    var self = this;
    this.setEstado('carregando');
    this.cenaFixa('<div class="brAviso"><p class="brMiudo">Carregando…</p></div>');
    provider.contexto().then(function (ctx) {
      if (self.morto) return;
      self.ctx = ctx || {};
      provider.uso('abriu');
      self.faixa(ctx.importacao ? 'Números até a importação de ' + ctx.importacao : '');
      self.montarExemplos(ctx.exemplos || []);
      self.atualizarRestam(ctx.perguntas_restantes);
      if (ctx.voz_liberada === false) self.semVoz = true;
      self.tocarAbertura();
    }).catch(function (e) {
      if (self.morto) return;
      self.setEstado('erro');
      self.cenaFixa('<div class="brAviso"><h2>Brabus Resultados</h2><p>' + esc((e && e.message) || 'Não foi possível abrir agora.') + '</p><button type="button" class="brBotao" data-a="recarregar">Tentar de novo</button></div>');
    });
  };
  Tela.prototype.tocarAbertura = function () {
    var ab = (this.ctx && this.ctx.abertura) || {}, legs = (ab.legendas || []).slice().sort(function (a, b) { return a.inicio_ms - b.inicio_ms; });
    if (!legs.length) { this.pronto(); return; }
    var audio = ab.audio_url && !this.semVoz ? this.novoAudio(ab.audio_url) : null;
    var segs = legs.map(function (l, k) {
      var dur = Math.max(400, l.fim_ms - l.inicio_ms);
      var prox = legs[k + 1], ate = prox ? prox.inicio_ms - l.inicio_ms : dur + 900;   // o tempo até a próxima legenda conta na cena
      return { tipo: 'abertura', cena: l.cena || ('abertura_' + k), idx: k, texto: l.texto, palavras: palavrasEstimadas(l.texto, dur), dur: Math.max(dur, ate),
        falaDur: dur, audio: audio, audioIni: l.inicio_ms, compartilhado: true };
    });
    this.sessao = { tipo: 'abertura', fluxoFim: true };
    this.iniciarSegs(segs, 'abertura');
  };
  Tela.prototype.pronto = function () {
    this.pararAudio();
    this.setEstado('pronto');
    this.segs = []; this.i = -1;
    this.limparPrismas();
    this.faixa(this.ctx && this.ctx.importacao ? 'Números até a importação de ' + this.ctx.importacao : '');
    var at = this.ctx && this.ctx.atualizando;
    this.cenaFixa('<div class="brPronto"><img class="brLogoMedio" src="' + LOGO_URL + '" alt=""><h2>O que você quer ver?</h2><p>Escreva ou fale o seu pedido. Os números vão até a importação de ' + esc((this.ctx && this.ctx.importacao) || '—') + '.</p>' +
      (at ? '<p class="brAvisoAtualizando" role="status">' + esc(at.mensagem || ('Os números estão sendo atualizados com a importação de ' + (at.importacao || '') + '. Tente em instantes.')) + '</p>' : '') + '</div>');
    this.legEl.innerHTML = '';
  };

  // ---------------- dock: exemplos, restam
  Tela.prototype.montarExemplos = function (exemplos) {
    var self = this, box = this.raiz.querySelector('.brExemplos');
    this.exemplos = exemplos;
    /* painel_v1 início: 4 cartões (ícone, título, contexto); o servidor manda {titulo, contexto, icone, texto|acao}; o formato antigo {rotulo} continua valendo */
    exemplos = exemplos.slice(0, 4); this.exemplos = exemplos;
    box.innerHTML = exemplos.map(function (ex, k) { return cartaoPainel(ex, 'data-ex="' + k + '"'); }).join('');
    box.setAttribute('data-n', exemplos.length);
    /* painel_v1 fim */
    box.querySelectorAll('[data-ex]').forEach(function (b) {
      b.addEventListener('click', function () {
        var ex = self.exemplos[+b.getAttribute('data-ex')];
        if (ex.acao === 'resultado_mes' || ex.acao === 'atual') self.tocarResultadoMes();
        else self.pedir({ texto: ex.texto || ex.rotulo }, ex.texto || ex.rotulo);
      });
    });
  };
  Tela.prototype.atualizarRestam = function (n) {
    if (n == null) return;
    this.restam = n;
    var el = this.raiz.querySelector('.brRestam');
    var lim = this.ctx && this.ctx.limite_dia;
    /* painel_v1: "Restam 10 perguntas hoje", pequeno, à direita, dentro do painel */
    el.textContent = (n > 0 ? (n === 1 ? 'Resta 1 pergunta hoje' : 'Restam ' + n + ' perguntas hoje') : 'Perguntas de hoje usadas. O resultado do mês continua liberado') +
      (this.semVoz ? ' · voz pausada, só legenda' : '');
    this.raiz.querySelector('.brPergunta').classList.toggle('brEsgotado', n <= 0);
    this.input.disabled = n <= 0;
  };
  Tela.prototype.faixa = function (txt, importacao) {
    // linha 1: título · período; linha 2 (no celular) ou continuação (no computador): de qual importação são os números
    // juiz R2 (a04): o raio-x de vendedor chega com o marcador ("Raio-x · [V1] · Novos"); a faixa mostra o nome, como as outras partes da tela
    var nomesF = (this.sessao && this.sessao.nomes) || {};
    this.faixaEl.innerHTML = '<span class="brFaixaTxt">' + String(txt || '').split(' · ').map(function (p) { return '<span class="brFaixaP">' + escT(trocaMarcadores(p, nomesF, false)) + '</span>'; }).join(' · ') + '</span>' +
      (importacao ? '<span class="brFaixaImp">números da importação de ' + esc(importacao) + '</span>' : '');
    this.raiz.classList.toggle('brComImp', !!importacao);
    this.ajustarFaixa();
  };
  // a cena começa logo abaixo da faixa, pela altura real dela (título · período longo pode ocupar 3 linhas no celular)
  Tela.prototype.ajustarFaixa = function () {
    var f = this.faixaEl; if (!f) return;
    var fim = f.textContent.trim() && f.offsetHeight ? Math.ceil(f.offsetTop + f.offsetHeight + 10) : 0;
    this.raiz.style.setProperty('--br-cena-topo', fim + 'px');
  };
  // de qual importação são os números desta resposta: o campo que o servidor manda em cada evento; senão o dos conjuntos
  function importacaoDe(s) { return (s && (s.importacao || (s.conj && s.conj.importacao))) || ''; }
  Tela.prototype.setEstado = function (e) {
    if (e !== 'limite') this.raiz.querySelectorAll('.brChip.brRepetido').forEach(function (b) { b.classList.remove('brRepetido'); });
    this.estado = e; this.palco.setAttribute('data-estado', e); this.raiz.setAttribute('data-estado', e);
    if (this.palco3d && this.palco3d.pontos && this.palco3d.ok && !this.modo2d) this.palco3d.estado(e); };
  Tela.prototype.cenaFixa = function (html) {
    this.limparPrismas(); this.ajustarFaixa();
    this.cenaEl.className = 'brCena'; this.cenaEl.innerHTML = html; this.rotEl.innerHTML = ''; this.atualizarCena = null; this.cenaChave = 'fixa';
    this.palco.removeAttribute('data-peca');
  };
  Tela.prototype.limparPrismas = function () { if (this.palco3d && this.palco3d.ok) this.palco3d.limpar(); this.prismas = null; };

  // ---------------- pedido (fluxo NDJSON)
  Tela.prototype.pedir = function (dados, textoMostrado) {
    if (this.critBtn) this.critBtn.hidden = true; var bC0 = this.raiz.querySelector('.brCompleta'); if (bC0) bC0.hidden = true;   /* layout_v6 */
    if (this.idxBtn) this.idxBtn.hidden = true; var bR0 = this.raiz.querySelector('.brVerRaiox'); if (bR0) bR0.hidden = true; this.fecharIndice(true);   /* raio-x */
    var self = this;
    if (this.restam != null && this.restam <= 0 && !dados.audio_base64 && !dados.forcar) { /* o servidor confere o limite; a tela só avisa */ }
    if (this.sessao && this.sessao.ctrl) { try { this.sessao.ctrl.abort(); } catch (e) {} }
    if (this.sessao && this.sessao.blobs) { var velhos = this.sessao.blobs; this.sessao.blobs = null; setTimeout(function () { velhos.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }); }, 1000); }
    this.pararAudio(); this.voz.pararSeGravando(true);
    this.prepararPlayers();   // dentro do toque: libera a voz no iPhone
    var s = { tipo: 'pedido', texto: textoMostrado || '', ctrl: typeof AbortController === 'function' ? new AbortController() : null, apresentacao: null, conj: null, nomes: null,
      frases: [], fluxoFim: false, pedido: null, pedidoId: null, inicio: performance.now(), marcas: {} };
    this.sessao = s; this.segs = []; this.i = -1; this.tocando = false;
    this.input.value = ''; this.input.blur();
    this.raiz.querySelector('.brPosAcoes').hidden = true;
    this.fecharCatalogo(true);   /* painel_v1 */
    this.mostrarBuscando(s);
    var corpo = Object.assign({ anterior: this.anterior, raiox_tela: true }, dados);
    provider.pedir(corpo, function (ev) { if (self.sessao === s) self.evento(s, ev); }, s.ctrl ? s.ctrl.signal : undefined).then(function () {
      if (self.sessao !== s) return;
      if (!s.terminou) { s.fluxoFim = true; self.talvezTerminar(); }
    }).catch(function (e) {
      if (self.sessao !== s || (e && e.state === 'ABORTED')) return;
      self.mostrarErro((e && e.message) || 'Não foi possível responder agora.');
    });
  };
  function htmlBuscando(s) {
    return '<div class="brBuscando"><p class="brMiudo">Buscando os números…</p><i class="brVarredura"><b></b></i>' +
      '<p class="brPedidoTexto">' + (s.texto ? '“' + esc(s.texto) + '”' : '<span class="brOuvindo">Pedido por voz</span>') + '</p><p class="brResumo">' + esc(s.resumo || '') + '</p></div>';
  }
  // áudio dentro do próprio evento da frase (base64 ou data URL) vira um endereço local; sem ele, vale o audio_url como antes
  function audioDoEvento(ev, s) {
    var a = ev.audio && typeof ev.audio === 'object' ? ev.audio : null;
    var b64 = ev.audio_base64 || (a && (a.base64 || a.dados)), mime = ev.audio_mime || (a && a.mime) || 'audio/mpeg';
    if (b64 && typeof b64 === 'string') {
      try {
        var m = /^data:([^;,]+)?(;base64)?,/.exec(b64); if (m) { if (m[1]) mime = m[1]; b64 = b64.slice(m[0].length); }
        var bin = atob(b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        var url = URL.createObjectURL(new Blob([u8], { type: mime })); (s.blobs = s.blobs || []).push(url); return url;
      } catch (e) { /* base64 inválido: cai no audio_url */ }
    }
    return ev.audio_url || (a && a.url) || null;
  }
  // abertura falada do pedido (tema e período, sintetizada junto com a busca): chega antes dos números, sem cena própria
  // preâmbulo (contrato: evento "preambulo"): frase curta sem números, tocada na cena de busca antes da frase 0
  function ehAberturaPedido(ev) { return ev.tipo === 'preambulo' || ev.abertura === true || ev.cena === 'abertura'; }
  function primeiroSegReal(segs) { for (var k = 0; k < segs.length; k++) if (!segs[k].abertura) return k; return 0; }
  Tela.prototype.mostrarBuscando = function (s) {
    this.setEstado('buscando');
    this.legEl.innerHTML = '';
    this.faixa(this.ctx && this.ctx.importacao ? 'Números até a importação de ' + this.ctx.importacao : '');
    this.cenaFixa(htmlBuscando(s));
    s.marcas.buscando = performance.now() - s.inicio;
  };
  Tela.prototype.evento = function (s, ev) {
    var t = ev && ev.tipo, agora = performance.now() - s.inicio;
    if (s.atualizando) return;   // depois do aviso de atualização nada desta resposta entra na tela
    if (t && s.marcas[t] == null) s.marcas[t] = agora;
    if (ev && ev.importacao) s.importacao = ev.importacao;
    if (t === 'buscando') {
      if (ev.texto) { s.texto = ev.texto; var p = this.cenaEl.querySelector('.brPedidoTexto'); if (p) p.textContent = '“' + ev.texto + '”'; }
    } else if (t === 'pedido') {
      s.pedido = ev.pedido || null;
      if (ev.pedido_id != null) s.pedidoId = ev.pedido_id;   /* brn */
      if (this.palco3d && this.palco3d.pontos && this.palco3d.ok) {   // Eclipse Cross, Outlander, Pajero: a picape vira SUV
        this.palco3d.tipoPorFamilia(s.pedido && s.pedido.filtros && s.pedido.filtros.familia);
        if (this.estado === 'buscando') this.palco3d.mostrarCarro();
      }
      var r = this.cenaEl.querySelector('.brResumo'); if (r && ev.resumo) r.textContent = ev.resumo;
      s.resumo = ev.resumo || '';
    } else if (t === 'atualizando') {
      s.atualizando = true; s.terminou = true; s.fluxoFim = true;
      this.mostrarAtualizando(ev.importacao || s.importacao || '', ev.mensagem);
      if (ev.perguntas_restantes != null && (this.restam == null || ev.perguntas_restantes >= this.restam)) this.atualizarRestam(ev.perguntas_restantes);
    /* painel_v1 início: modelo sem departamento: o servidor pergunta (contrato proposto: tipo "pergunta", motivo "departamento") */
    } else if (t === 'pergunta') {
      s.terminou = true; s.fluxoFim = true;
      this.mostrarEscolha(s, ev);
    /* painel_v1 fim */
    } else if (t === 'limite') {
      s.terminou = true; s.fluxoFim = true;
      this.mostrarLimite(ev);
    } else if (t === 'dados') {
      s.conj = ev.conjuntos || {}; s.nomes = ev.nomes || null;
      registrarUnidades(s.conj);   /* brn */
      conferirSomas(s.conj);
      if (s.pedido) this.anterior = s.pedido;   // a próxima pergunta completa este recorte
    } else if (t === 'apresentacao') {
      s.apresentacao = ev.apresentacao || null; s.origem = ev.origem;
      /* R4: o aviso do dia vazio (aviso_periodo) fica no subtítulo, uma vez só */
      if (s.apresentacao) { this.faixa(trocaMarcadores([s.apresentacao.titulo, s.apresentacao.periodo, s.apresentacao.contra, avisoFaixa6(s.apresentacao.aviso_periodo)].filter(Boolean).join(' · '), s.nomes, false), '');   /* raio-x de vendedor: "[V1]" vira o nome */ if (this.critBtn) this.critBtn.hidden = false; }   /* layout_v6 */
      if (this.idxBtn) this.idxBtn.hidden = !(s.apresentacao && Array.isArray(s.apresentacao.indice) && s.apresentacao.indice.length);   /* raio-x */
    } else if (t === 'frase' || t === 'preambulo') {
      if (t === 'preambulo' && s.frases.some(function (f) { return !f.abertura; })) return;   // chegou depois da frase 0: não toca
      var pal = Array.isArray(ev.palavras) && ev.palavras.length ? ev.palavras : palavrasEstimadas(ev.texto, ev.duracao_ms || 3000);
      var ab = ehAberturaPedido(ev);
      if (!ab && typeof ev.cena === 'number' && s.apresentacao) this.cenasMudas(s, ev.cena);   /* layout_v6 */
      if (!ab && !String(ev.texto || '').trim()) pal = [];
      var seg = { tipo: 'frase', cena: ab ? 'abertura_pedido' : ev.cena, abertura: ab, indice: ev.indice, texto: ev.texto, palavras: pal, muda: !ab && (!!ev.sem_voz || !String(ev.texto || '').trim()),
        dur: Math.max(600, ev.duracao_ms || (pal.length ? pal[pal.length - 1].fim_ms + 250 : (num(((s.apresentacao && s.apresentacao.cenas) || [])[ev.cena] && s.apresentacao.cenas[ev.cena].duracao_ms) || 4500))), audioUrl: audioDoEvento(ev, s) };
      if (!ab && s.apresentacao && typeof ev.cena === 'number') {   /* layout_v6: a legenda da cena (completa) */
        var spL = (s.apresentacao.cenas || [])[ev.cena], pL = palavrasDaLegenda(spL, seg.palavras, seg.dur);
        if (pL !== seg.palavras) { seg.legEstatica = !!pL.estatica; seg.palavras = pL; seg.trechos = null; if (pL.length && !seg.muda) seg.dur = Math.max(seg.dur, pL[pL.length - 1].fim_ms + 500); }
      }
      s.frases.push(seg);
      if (this.estado === 'buscando') { this.iniciarSegs(s.frases, 'tocando'); }
      else if (this.estado === 'aguardando') { this.segs = s.frases; this.avancar(); }
      this.prepararAudioSeguinte();
    } else if (t === 'fim') {
      s.pedidoId = ev.pedido_id; s.fluxoFim = true; s.reaproveitado = ev.reaproveitado;
      if (Array.isArray(ev.proximos)) s.proximos = ev.proximos;   /* painel_v1: os 3 próximos passos */
      if (ev.raiox && ev.raiox.raiox) s.ofertaRaiox = ev.raiox;   /* raio-x: pergunta direta oferece o raio-x do mesmo recorte */
      if (ev.perguntas_restantes != null) this.atualizarRestam(ev.perguntas_restantes);
      if (s.apresentacao && s.frases) { var nAntes = s.frases.length; this.cenasMudas(s, 1e9); if (s.frases.length > nAntes && this.estado === 'aguardando') { this.avancar(); return; } }   /* layout_v6 */
      this.talvezTerminar();
    } else if (t === 'erro') {
      s.terminou = true; s.fluxoFim = true;
      this.mostrarErro(ev.mensagem || 'Não foi possível responder agora.');
    }
  };
  Tela.prototype.mostrarLimite = function (ev) {
    var self = this;
    this.pararAudio(); this.setEstado('limite'); this.legEl.innerHTML = '';
    var rot = { janela: 'Fora da janela de dados', permissao: 'Não liberado para o seu perfil', tema: 'Fora do tema', limite_diario: 'Limite do dia', sem_numero: 'Número não disponível', periodo: 'Qual período?', loja: 'Qual loja?', salario: 'Ainda não disponível' }[ev.motivo] || 'Aviso';   /* brn: sem_numero; período não entendido */
    var sug = Array.isArray(ev.sugestoes) ? ev.sugestoes : [];
    /* painel_v1 início: o mesmo desenho do painel: a mensagem na cena e 2 cartões do que ele pode mostrar no lugar das sugestões */
    var ico = { janela: 'cronometro', permissao: 'cadeado', tema: 'aviso', limite_diario: 'ampulheta', sem_numero: 'lupa', periodo: 'cronometro', loja: 'loja', salario: 'ampulheta' }[ev.motivo] || 'aviso';
    this.cenaFixa('<div class="brLimite brLimite_' + esc(ev.motivo || '') + '"><p class="brMiudo">' + iconePainel(ico) + ' ' + rot + '</p><p class="brLimiteMsg">' + esc(ev.mensagem || '') + '</p>' +
      (sug.length ? '<p class="brPnLimiteDica">Posso mostrar:</p>' : '') + '</div>');
    var box = this.raiz.querySelector('.brPnLimite');
    sug = sug.slice(0, 2);
    box.innerHTML = sug.map(function (x, k) { return cartaoPainel({ titulo: x.titulo || x.rotulo, contexto: x.contexto || '', icone: x.icone || (k ? 'pessoas' : 'grafico') }, 'data-sug="' + k + '"'); }).join('');
    box.setAttribute('data-n', sug.length);
    box.querySelectorAll('[data-sug]').forEach(function (b) {
      b.addEventListener('click', function () { var x = sug[+b.getAttribute('data-sug')]; self.pedir({ texto: x.texto || x.rotulo }, x.texto || x.rotulo); });
    });
    /* painel_v1 fim */
    if (ev.perguntas_restantes != null) this.atualizarRestam(ev.perguntas_restantes);
    else if (ev.motivo === 'limite_diario') this.atualizarRestam(0);
  };
  // a base de números está sendo refeita depois de uma importação: sem número antigo, sem voz, sem mexer no "Restam N"
  Tela.prototype.mostrarAtualizando = function (importacao, mensagem) {
    this.pararAudio(); this.segs = []; this.i = -1; this.tocando = false; this.limparPrismas();
    this.setEstado('atualizando'); this.legEl.innerHTML = '';
    this.faixa('Números em atualização');
    this.cenaFixa('<div class="brAviso brAtualizando"><p class="brMiudo">Atualizando os números</p><i class="brVarredura"><b></b></i><p>' + (mensagem ? esc(mensagem) :
      importacao ? 'Os números estão sendo atualizados com a importação de ' + esc(importacao) + '. Tente em instantes.' : 'Os números estão sendo atualizados com a última importação. Tente em instantes.') + '</p></div>');
  };
  Tela.prototype.mostrarErro = function (msg) {
    this.pararAudio(); this.setEstado('erro'); this.legEl.innerHTML = '';
    this.cenaFixa('<div class="brAviso"><p class="brMiudo">Não deu certo</p><p>' + esc(msg) + '</p></div>');
  };

  /* painel_v1 início: fim da apresentação (3 próximos passos), pergunta Novos ou Seminovos, catálogo */
  Tela.prototype.montarProximos = function (s) {
    var self = this, box = this.raiz.querySelector('.brPnProximos');
    var lista = Array.isArray(s.proximos) && s.proximos.length ? s.proximos : (this.exemplos || []).filter(function (ex) {
      return String(ex.texto || ex.titulo || ex.rotulo || '').toLowerCase() !== String(s.texto || '').toLowerCase(); });
    lista = lista.slice(0, s.ofertaRaiox ? 2 : 3); this.proximos = lista;   /* raio-x: com o botão "Ver o raio-x", 2 sugestões (a fileira dos botões do fim não aperta) */
    box.innerHTML = lista.map(function (x, k) { return cartaoPainel(x, 'data-prox="' + k + '"'); }).join('');
    box.setAttribute('data-n', lista.length);
    box.querySelectorAll('[data-prox]').forEach(function (b) {
      b.addEventListener('click', function () {
        var x = self.proximos[+b.getAttribute('data-prox')];
        if (x.acao === 'resultado_mes' || x.acao === 'atual') self.tocarResultadoMes();
        else self.pedir({ texto: x.texto || x.titulo || x.rotulo }, x.texto || x.titulo || x.rotulo);
      });
    });
  };
  Tela.prototype.mostrarEscolha = function (s, ev) {
    var self = this;
    this.pararAudio(); this.setEstado('escolha'); this.legEl.innerHTML = '';
    if (this.palco3d && this.palco3d.pontos && this.palco3d.ok && !this.modo2d) {   // o carro parado ao fundo, sem a varredura da busca; SUV se o modelo é SUV
      if (ev.modelo && typeof this.palco3d.tipoPorFamilia === 'function') this.palco3d.tipoPorFamilia(ev.modelo);
      this.palco3d.estado('pronto');
    }
    var ops = Array.isArray(ev.opcoes) && ev.opcoes.length ? ev.opcoes : [
      { valor: 'NOVOS', rotulo: 'Novos', contexto: 'Só 0 km', icone: 'novos' },
      { valor: 'SEMINOVOS', rotulo: 'Seminovos', contexto: 'Só usados', icone: 'seminovos' },
      { valor: 'OS_DOIS', rotulo: 'Os dois', contexto: 'Lado a lado e o total', icone: 'dois' }];
    var pergunta = ev.mensagem || ((ev.modelo || 'Esse modelo') + ' de Novos, de Seminovos ou os dois?');
    /* brn: a pergunta tem um áudio curto, o mesmo para todos (não gasta pergunta nem crédito) */
    var uPerg = audioDoEvento(ev, s);
    if (uPerg && !this.semVoz && !this.mudo) { try { var aP = this.novoAudio(uPerg); this.audioAtual = aP; var pr = aP.play(); if (pr && pr.catch) pr.catch(noop); } catch (e) { /* sem voz: fica o texto */ } }
    this.cenaFixa('<div class="brPnEscolha">' + (ev.modelo ? '<p class="brMiudo">' + esc(ev.modelo) + '</p>' : '') +
      '<h2 class="brPnEscTit">' + esc(pergunta) + '</h2>' +
      '<div class="brPnEscGrade" role="group" aria-label="Escolha o departamento">' + ops.map(function (o, k) {
        return '<button type="button" class="brPnEscCartao" data-dep="' + k + '">' + iconePainel(o.icone || (k === 0 ? 'novos' : k === 1 ? 'seminovos' : 'dois')) +
          '<span class="brPnEscRot">' + esc(o.rotulo) + '</span>' + (o.contexto ? '<span class="brPnCtx">' + esc(o.contexto) + '</span>' : '') + '</button>'; }).join('') + '</div>' +
      '<p class="brPnEscDica">Também dá para responder falando ou escrevendo.</p></div>');
    this.cenaEl.querySelectorAll('[data-dep]').forEach(function (b) {
      b.addEventListener('click', function () {
        var o = ops[+b.getAttribute('data-dep')], base = ev.texto || s.texto || '';
        self.pedir({ texto: base, departamento: o.valor }, base + ' · ' + o.rotulo);
      });
    });
    if (ev.perguntas_restantes != null) this.atualizarRestam(ev.perguntas_restantes);
  };
  Tela.prototype.abrirCatalogo = function () {
    var self = this, c = this.raiz.querySelector('.brPnCatalogo'); if (!c) return;
    var perfil = String((this.ctx && this.ctx.perfil) || '').toUpperCase();
    var grupos = PN_CATALOGO.map(function (g) {
      return { assunto: g.assunto, icone: g.icone, ex: g.ex.map(function (x) { return typeof x === 'string' ? { t: x } : x; })
        .filter(function (x) { return !x.perfis || !perfil || x.perfis.indexOf(perfil) >= 0; }) }; });
    this.catLista = grupos;
    c.innerHTML = '<div class="brPnCatCaixa">' +
      '<header class="brPnCatTopo"><h2 id="brPnCatTitulo">Tudo que posso perguntar</h2>' +
        '<button type="button" class="brPnCatFechar" data-a="fecharTudo">' + iconePainel('fechar') + '<span>Fechar</span></button></header>' +
      '<p class="brPnCatSub">Toque numa pergunta para pedir. Quando citar um modelo, diga se é Novos ou Seminovos.</p>' +
      '<div class="brPnCatGrade">' + grupos.map(function (g, gi) {
        return '<section class="brPnCatGrupo"><h3>' + iconePainel(g.icone) + '<span>' + esc(g.assunto) + '</span></h3><ul>' +
          g.ex.map(function (x, xi) { return '<li><button type="button" class="brPnCatEx" data-cat="' + gi + ':' + xi + '">' + esc(x.t) + '</button></li>'; }).join('') + '</ul></section>'; }).join('') +
      '</div></div>';
    c.querySelectorAll('[data-cat]').forEach(function (b) {
      b.addEventListener('click', function () { var k = b.getAttribute('data-cat').split(':'), x = self.catLista[+k[0]].ex[+k[1]]; self.pedir({ texto: x.t }, x.t); });
    });
    c.hidden = false; this.raiz.classList.add('brCatAberto');
    if (this.tocando) this.pausar();
    if (!this.aoTeclaCat) {
      this.aoTeclaCat = function (e) { if ((e.key === 'Escape' || e.key === 'Esc') && !c.hidden) { e.preventDefault(); self.fecharCatalogo(); } };
      this.raiz.addEventListener('keydown', this.aoTeclaCat);
    }
    var f = c.querySelector('.brPnCatFechar'); if (f) f.focus();
  };
  Tela.prototype.fecharCatalogo = function (silencioso) {
    var c = this.raiz.querySelector('.brPnCatalogo'); if (!c || c.hidden) return;
    c.hidden = true; this.raiz.classList.remove('brCatAberto');
    if (!silencioso) { var b = this.raiz.querySelector('.brPnTudo'); if (b) b.focus(); }
  };
  /* painel_v1 fim */

  // ---------------- reprodução: segmentos (abertura = 1 áudio para todas as legendas; pedido = 1 áudio por frase)
  Tela.prototype.iniciarSegs = function (segs, estado) {
    this.segs = segs; this.i = -1; this.setEstado(estado);
    this.tocando = true; this.palco.classList.remove('brPausado'); this.setIcone(true);
    this.raiz.querySelector('.brPosAcoes').hidden = true;
    this.avancar();
  };
  Tela.prototype.avancar = function () {
    var prox = this.i + 1;
    if (prox >= this.segs.length) {
      if (this.sessao && !this.sessao.fluxoFim) { this.setEstado('aguardando'); return; }   // a próxima frase ainda vem
      this.terminar(); return;
    }
    this.entrarSeg(prox, true);
  };
  Tela.prototype.entrarSeg = function (k, tocar) {
    var seg = this.segs[k], ant = this.segs[this.i];
    this.i = k; this.tSeg = 0;
    var ss = this.sessao; if (ss && ss.marcas && ss.tipo === 'pedido' && ss.marcas.primeira_frase == null) ss.marcas.primeira_frase = performance.now() - ss.inicio;
    if (this.estado === 'aguardando') this.setEstado('tocando');
    // a especificação da cena é lida no começo da frase (a apresentação pode ter chegado completa depois da 1ª)
    if (seg.tipo === 'frase' && this.sessao && this.sessao.apresentacao) seg.spec = (this.sessao.apresentacao.cenas || [])[seg.cena] || seg.spec || null;
    var novaCena = !ant || ant.cena !== seg.cena || k === 0;
    if (novaCena) { this.cenaChave = null; this.tCenaIni = this.tempoGlobal(k); }
    this.legChave = null;
    // áudio
    if (seg.compartilhado && seg.audio) {
      this.audioAtual = seg.audio;
      if (!ant || ant.audio !== seg.audio || Math.abs(seg.audio.currentTime * 1000 - seg.audioIni) > 350) { try { seg.audio.currentTime = seg.audioIni / 1000; } catch (e) {} }
      if (tocar && this.tocando) this.tocarAudio(seg.audio);
    } else {
      if (this.audioAtual && this.audioAtual !== seg.audioEl) { try { this.audioAtual.pause(); } catch (e) {} }
      this.audioAtual = null;
      if (seg.audioUrl && !this.semVoz) {
        var el = seg.audioEl && seg.audioEl.brUrl === seg.audioUrl ? seg.audioEl : this.carregarAudioSeg(seg);
        this.audioAtual = el;
        try { el.currentTime = 0; } catch (e) {}
        if (tocar && this.tocando) this.tocarAudio(el);
      }
    }
    this.prepararAudioSeguinte();
  };
  Tela.prototype.tempoGlobal = function (k) { var t = 0; for (var j = 0; j < k; j++) t += this.segs[j].dur; return t; };
  Tela.prototype.prepararPlayers = function () {
    if (!this.players) this.players = [new Audio(), new Audio()];
    this.players.forEach(function (p) { p.preload = 'auto'; p.src = SILENCIO; var r = p.play(); if (r && r.catch) r.catch(noop); });
    this.vez = 0;
  };
  Tela.prototype.carregarAudioSeg = function (seg) {
    if (!this.players) this.players = [new Audio(), new Audio()];
    var p = this.players[this.vez++ % 2];
    p.src = seg.audioUrl; p.preload = 'auto'; p.muted = this.mudo; p.brUrl = seg.audioUrl;
    seg.audioEl = p;
    return p;
  };
  Tela.prototype.prepararAudioSeguinte = function () {   // a próxima frase já carrega enquanto a atual toca
    var prox = this.segs[this.i + 1];
    if (prox && prox.tipo === 'frase' && prox.audioUrl && !(prox.audioEl && prox.audioEl.brUrl === prox.audioUrl) && !this.semVoz && this.players && this.players[(this.vez) % 2] !== this.audioAtual) this.carregarAudioSeg(prox);
  };
  Tela.prototype.novoAudio = function (url) { var a = new Audio(); a.preload = 'auto'; a.src = url; a.muted = this.mudo; return a; };
  Tela.prototype.tocarAudio = function (a) {
    var s = this.sessao;   // medição: do toque até a 1ª voz tocando
    if (s && s.marcas && s.tipo === 'pedido' && s.marcas.primeira_voz == null) {
      var f = function () { a.removeEventListener('playing', f); if (s.marcas.primeira_voz == null) s.marcas.primeira_voz = performance.now() - s.inicio; };
      a.addEventListener('playing', f);
    }
    a.muted = this.mudo; var r = a.play(); if (r && r.catch) r.catch(function () { /* sem permissão para tocar: segue só com a legenda */ }); };
  Tela.prototype.pararAudio = function () {
    if (this.audioAtual) { try { this.audioAtual.pause(); } catch (e) {} }
    this.audioAtual = null;
  };
  Tela.prototype.loop = function () {
    var self = this;
    var passo = function (agora) {
      if (self.morto) return;
      var dt = self.ultimo != null ? Math.min(agora - self.ultimo, 100) : 0;
      self.ultimo = agora;
      self.medirFps(agora);
      var seg = self.segs[self.i];
      if (seg && self.tocando && (self.estado === 'tocando' || self.estado === 'abertura')) {
        var a = self.audioAtual;
        if (a && !a.paused && !a.ended && a.readyState >= 2) self.tSeg = a.currentTime * 1000 - (seg.compartilhado ? seg.audioIni : 0);
        else self.tSeg += dt;
        var fimSeg = seg.compartilhado ? seg.dur : Math.max(seg.dur, a && isFinite(a.duration) && !a.ended && !a.paused ? a.duration * 1000 : 0);
        if (self.tSeg >= fimSeg) self.avancar();
      }
      self.desenhar(agora);
      self.raf = requestAnimationFrame(passo);
    };
    this.raf = requestAnimationFrame(passo);
  };
  Tela.prototype.desenhar = function (agora) {
    var seg = this.segs[this.i], est = this.estado;
    var emCena = seg && (est === 'tocando' || est === 'abertura' || est === 'aguardando' || est === 'fim');
    if (emCena) {
      var chave = (seg.tipo === 'abertura' ? 'ab:' + seg.cena : 'c:' + seg.cena + ':' + JSON.stringify(seg.spec || null).length) + ':' + (this.modo2d ? '2d' : '3d') + ':' + (this.celular ? 'c' : 'd') + ':' + (this.palco3d && this.palco3d.ok ? 1 : 0);
      if (chave !== this.cenaChave) { this.cenaChave = chave; this.montarCena(seg); }
    }
    var tCena = emCena ? Math.max(0, this.tempoGlobal(this.i) + this.tSeg - (this.tCenaIni || 0)) : 0;
    if (est === 'fim') tCena = 1e6;
    if (emCena && this.atualizarCena) this.atualizarCena(tCena);
    if (this.palco3d && this.palco3d.ok && !this.modo2d) {
      var modo = emCena && this.prismas ? 'prismas' : (est === 'abertura' ? 'abertura' : 'fundo');
      var p = clamp01(tCena / 1800);
      this.palco3d.desenhar(modo, p, agora || 0);
      if (modo === 'prismas' && this.prismas && this.prismas.posicionar) this.prismas.posicionar(this.palco3d.projetar(), this.rotEl, p, this.palco3d.w, this.palco3d.h);
    }
    if (emCena) this.legenda(seg); else if (this.legChave !== 'vazia' && est !== 'buscando') { this.legEl.innerHTML = ''; this.legChave = 'vazia'; }
  };
  // quadro útil da cena (frações da altura do palco), para os prismas não invadirem título, legenda e controles
  Tela.prototype.quadroCena = function () {
    var H = this.palco.clientHeight || 1, pr = this.palco.getBoundingClientRect(), cr = this.cenaEl.getBoundingClientRect();
    var tit = this.cenaEl.querySelector('.brTitulo, .brLegLinha'), titB = tit ? tit.getBoundingClientRect().bottom : cr.top;
    var leg = this.cenaEl.querySelector('.brLegLinha'); if (leg) titB = Math.max(titB, leg.getBoundingClientRect().bottom);
    return { topoFrac: (titB - pr.top + 6) / H, baseFrac: (cr.bottom - pr.top) / H };
  };
  /* layout_v6: o título da cena fica na zona do título (nunca dentro do palco) */
  Tela.prototype.tituloCena = function (txt) {
    if (!this.titEl) return;
    txt = trocaMarcadores(String(txt || ''), this.sessao && this.sessao.nomes, false);   /* R5 (juiz R4, a04): "[V1]" nunca sai cru */
    var ap = this.sessao && this.sessao.apresentacao;
    if (ap && ap.contra) txt = txt.replace(/(\S)\s*·?\s*\bcontra\s+[^·]*$/i, '$1');   // a faixa já diz "contra ..."; R5: título que começa com "Contra" fica (a04)
    if (this.titEl.textContent !== txt) this.titEl.textContent = txt;
    this.raiz.classList.toggle('brSemTitulo', !txt && !this.faixaEl.textContent.trim());
  };
  // duração da cena (soma das frases da mesma cena): a lista que vira páginas troca de página no meio dela
  Tela.prototype.duracaoCena = function (k) {
    var c = this.segs[k] && this.segs[k].cena, j = this.tempoInicioCena(k), t = 0;
    for (var i = 0; i < this.segs.length; i++) if (this.segs[i].cena === c && this.tempoGlobal(i) >= j) t += this.segs[i].dur;
    return t || 4500;
  };
  Tela.prototype.ajustarLegenda6 = function (seg) {
    var le = this.legEl, ce = this.cenaEl; if (!le || !ce) return;
    var nomes = this.sessao && this.sessao.nomes, cs = getComputedStyle(ce);
    var W = ce.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2, m = mede6(le), esp = m(' ');
    var lh = (parseFloat(getComputedStyle(le).fontSize) || 18) * 1.3, maxL = 0;
    this.segs.forEach(function (x) {
      if (x.cena !== seg.cena || x.abertura || x.tipo === 'abertura' || !x.palavras || !x.palavras.length) return;
      var ps = x.palavras, larg = [], i = 0;
      while (i < ps.length) {   // "R$" fica junto do número, como na legenda
        var w = trocaMarcadores(ps[i].texto, nomes, false);
        if (/(^|[^\wÀ-ú])[−-]?R\$$/.test(w) && i + 1 < ps.length) { w += ' ' + trocaMarcadores(ps[i + 1].texto, nomes, false); i++; }
        larg.push(m(w)); i++;
      }
      maxL = Math.max(maxL, contaLinhas6(larg, esp, W, 0, larg.length));
    });
    var z = le.parentNode, alt = ce.getBoundingClientRect().height + (z ? z.getBoundingClientRect().height : 0);
    var teto = Math.max(1, Math.floor((alt * 0.4 - 14) / lh)), L = Math.min(maxL, teto);
    this.raiz.classList.toggle('brSemLeg', L === 0);
    this.raiz.style.setProperty('--br-leg-linhas', String(Math.max(1, L)));
  };
  Tela.prototype.montarCena = function (seg) {
    this.limparPrismas(); this.rotEl.innerHTML = ''; this.atualizarCena = null; this.ajustarFaixa();
    if (seg.tipo === 'abertura' || seg.abertura) { this.raiz.classList.remove('brSemLeg'); this.raiz.style.removeProperty('--br-leg-linhas'); }
    else this.ajustarLegenda6(seg);
    var el = this.cenaEl, p3 = this.palco3d && this.palco3d.pontos && this.palco3d.ok && !this.modo2d ? this.palco3d : null;
    this.raiz.classList.remove('brCena6');
    if (seg.tipo === 'abertura') {
      this.tituloCena('');
      el.className = 'brCena brCenaAbertura'; this.palco.setAttribute('data-peca', 'abertura');
      var r = cenaAbertura(el, seg.cena, seg.texto, seg.idx); this.atualizarCena = r.atualizar;
      if (p3) { p3.posicionar('cena'); p3.adiarEnquadrar(); }   // cada cena da abertura: o carro ao lado do texto, dentro do palco
      return;
    }
    var s = this.sessao || {};
    if (seg.abertura) {   // abertura falada do pedido: a cena "Buscando os números…" continua; só a legenda acompanha a voz
      this.palco.removeAttribute('data-peca');
      if (!el.querySelector('.brBuscando')) { el.className = 'brCena'; el.innerHTML = htmlBuscando(s); }
      if (p3) p3.posicionar('cena');
      return;
    }
    var spec = seg.spec || ((s.apresentacao && s.apresentacao.cenas) || [])[seg.cena];
    if (peca6(spec, s)) { this.montarCena6(seg, spec); return; }
    if (!spec || !PECAS[spec.peca]) { this.tituloCena(''); el.className = 'brCena'; el.innerHTML = '<div class="brAviso"><p>' + esc(trocaMarcadores(seg.texto, s.nomes)) + '</p></div>'; return; }
    el.className = 'brCena brPeca_' + spec.peca; this.palco.setAttribute('data-peca', spec.peca);
    el.innerHTML = '';
    var x = { conj: s.conj || {}, nomes: s.nomes, celular: this.celular, tres: !this.modo2d, palco3d: this.palco3d, q: null, filtros: (s.pedido && s.pedido.filtros) || {}, sessao: s, tela: spec.peca === 'detalhe' ? this : null };   /* brn: sessao; layout_v6: tela */
    // o quadro depende do título já montado: monta, mede e (se 3D) monta os prismas
    x.q = { topoFrac: 0.2, baseFrac: 0.75 };
    var r2 = PECAS[spec.peca](el, spec, x);
    /* layout_v6: o título da peça sobe para a zona do título; nota e avisos vão para o painel "Critérios e avisos" */
    var tt = el.querySelector('.brTitulo'); if (tt) { this.tituloCena(tt.textContent.trim()); tt.parentNode.removeChild(tt); } else this.tituloCena(spec.titulo || '');
    if (spec.peca === 'detalhe' && p3) p3.posicionar(null);   // a tabela não tem pontos por trás
    else if (p3) p3.posicionar('palco');
    if (r2.prismas && this.palco3d && this.palco3d.ok) {
      x.q = this.quadroCena();
      r2 = PECAS[spec.peca](el, spec, x);   // de novo, com o quadro medido
      var t2 = el.querySelector('.brTitulo'); if (t2) t2.parentNode.removeChild(t2);
      this.palco3d.definir(r2.prismas.itens, r2.prismas.forma, r2.prismas.quadro);
      this.rotEl.innerHTML = r2.rotulosHtml || '';
      this.prismas = r2;
    }
    this.atualizarCena = r2.atualizar || null;
    ajustarNomes(el); ajustarNomes(this.rotEl);
    if (spec.peca === 'detalhe') { this.raiz.classList.add('brCena6'); return; }
    if (p3) p3.cena(spec, x, !!r2.prismas, this.cenaEl);
  };
  /* layout_v6: as peças da resposta em reais. Monta, encaixa no palco (encolhe o número; lista vira páginas) e põe os pontos
     (carro ou barras) exatamente no slot reservado na grade: o canvas nunca passa por baixo de texto */
  Tela.prototype.montarCena6 = function (seg, spec) {
    var self = this, el = this.cenaEl, s = this.sessao || {}, p3 = this.palco3d && this.palco3d.pontos && this.palco3d.ok && !this.modo2d ? this.palco3d : null;
    this.tituloCena(spec.titulo || '');
    el.className = 'brCena brCena6 brPeca_' + spec.peca; this.palco.setAttribute('data-peca', spec.peca); this.raiz.classList.add('brCena6');
    var r, raiz, slot, pags, pagAtual = 0, cel6 = this.celular;
    var temNome6 = /\[V\d+\]/.test(JSON.stringify(spec.dados || {}));
    // 1º inteiro, com os nomes como vêm; se não couber: nomes "Diego F."; se ainda não couber (ação): uma frase por página
    var tenta = function (op) {
      r = PECAS6[spec.peca](spec.dados || {}, { celular: cel6, sessao: s, spec: spec, curto: !!op.curto, partir: !!op.partir });
      el.innerHTML = r.html; raiz = el.firstElementChild; slot = raiz.querySelector('[data-slot]'); raiz.classList.toggle('br6Com3d', !!p3);
      raiz.setAttribute('data-nomes', temNome6 ? (op.curto ? 'curto' : 'completo') : '');
      /* R4: cena sem voz com legenda (resposta sem áudio): a linha que a legenda cita também fica presa na tela */
      if (!seg.muda || String(seg.texto || '').trim()) fixarFalados6(raiz, (((s.apresentacao && s.apresentacao.cenas) || [])[seg.cena] || {}).fala || seg.texto);
      pags = paginar6(raiz);
      if (r.porFrase && pags.length < soltas6(raiz).length) { pags = soltas6(raiz).map(function (u, i) { return [i, i + 1]; }); }
      return pags.length === 1 && !excede6(raiz);
    };
    var ok6 = tenta({});
    if (!ok6 && temNome6) ok6 = tenta({ curto: true });
    if (RX.test(spec.peca)) {   /* raio-x: as linhas com toque abrem o raio-x delas (delegado: vale para a página que estiver na tela) */
      el.onclick = function (e) {
        var b = e.target.closest && e.target.closest('.rxToque'); if (!b || !el.contains(b)) return;
        var l = ((spec.dados || {}).linhas || [])[+b.getAttribute('data-rx')]; if (l && l.toque) self.pedirRaiox(l.toque);
      };
    } else el.onclick = null;
    if (!ok6 && spec.peca === 'fin_acao') ok6 = tenta({ curto: temNome6, partir: true });
    if (!ok6 && spec.peca === 'rx_frases') ok6 = tenta({ curto: temNome6, partir: true });   // R3: frase longa vira pedaços (e páginas)
    mostrarPagina6(raiz, pags[0]); encaixar6(raiz);
    // cena sem voz que virou páginas: cada página fica pelo menos 3,5 s (sem voz, esticar não atrasa nada)
    if (pags.length > 1 && seg.muda) seg.dur = Math.max(seg.dur, pags.length * 3500);
    else if (pags.length > 1 && !seg.compartilhado) {
      var ult6 = this.i; while (ult6 + 1 < this.segs.length && this.segs[ult6 + 1].cena === seg.cena) ult6++;
      var falta6 = pags.length * 3000 - this.duracaoCena(this.i); if (falta6 > 0) this.segs[ult6].dur += falta6;
    }
    var dur = this.duracaoCena(this.i);
    var pontos = function () {
      if (!p3) return;
      if (r.pontos && r.pontos.tipo === 'carro' && slot && slot.offsetParent && slot.getBoundingClientRect().height > 8) { p3.carroNoSlot(slot, r.pontos.pct); return; }
      var fx = r.pontos && r.pontos.tipo === 'barras' ? faixaBarras6(raiz) : null;
      if (fx) { p3.barrasNoSlot(fx, itensBarras6(raiz, fx)); return; }
      p3.posicionar(null);
    };
    if (p3) pontos(); else if (this.palco3d && this.palco3d.pontos && this.palco3d.ok) this.palco3d.posicionar(null);
    raiz.style.opacity = '0';
    var chk6 = -1e9, refeitos6 = 0;
    this.atualizarCena = function (t) {
      raiz.style.opacity = String(saida(t / 260));   // o bloco inteiro aparece de uma vez; o número já vem pronto
      if (refeitos6 < 3 && Math.abs(t - chk6) >= 250) {
        chk6 = t;
        if (raiz.isConnected && excede6(raiz)) {
          refeitos6++;
          pags = paginar6(raiz);
          if (r.porFrase && pags.length < soltas6(raiz).length) { pags = soltas6(raiz).map(function (u, i) { return [i, i + 1]; }); }
          pagAtual = self.estado === 'fim' ? 0 : Math.min(pags.length - 1, Math.floor(t / (dur / pags.length)));
          mostrarPagina6(raiz, pags[pagAtual]); encaixar6(raiz); pontos();
          if (pags.length > 1) raiz.setAttribute('data-paginas', String(pags.length)); else raiz.removeAttribute('data-paginas');
        }
      }
      if (pags.length > 1 && self.estado !== 'fim') {
        var k = Math.min(pags.length - 1, Math.floor(t / (dur / pags.length)));
        if (k !== pagAtual) { pagAtual = k; mostrarPagina6(raiz, pags[k]); encaixar6(raiz); pontos(); }
      }
    };
    if (pags.length > 1) raiz.setAttribute('data-paginas', String(pags.length));
    if (window.ResizeObserver) {
      var alt6 = el.clientHeight, larg6 = el.clientWidth, pend6 = 0;
      var ro6 = new ResizeObserver(function () {
        if (!raiz.isConnected) { ro6.disconnect(); return; }
        if (Math.abs(el.clientHeight - alt6) < 2 && Math.abs(el.clientWidth - larg6) < 2) return;
        alt6 = el.clientHeight; larg6 = el.clientWidth;
        cancelAnimationFrame(pend6); pend6 = requestAnimationFrame(function () {
          if (!raiz.isConnected || !excede6(raiz)) return;
          pags = paginar6(raiz);
          if (r.porFrase && pags.length < soltas6(raiz).length) { pags = soltas6(raiz).map(function (u, i) { return [i, i + 1]; }); }
          pagAtual = Math.min(pagAtual, pags.length - 1); mostrarPagina6(raiz, pags[pagAtual]); encaixar6(raiz); pontos();
          if (pags.length > 1) raiz.setAttribute('data-paginas', String(pags.length)); else raiz.removeAttribute('data-paginas');
        });
      });
      ro6.observe(el);
    }
  };
  Tela.prototype.legenda = function (seg) {
    var fala = seg.tipo === 'abertura' ? seg.falaDur : seg.dur;
    if (this.tSeg > fala + 600 && seg.tipo === 'abertura') { if (this.legChave !== 'vazia') { this.legEl.innerHTML = ''; this.legChave = 'vazia'; } return; }
    if (!seg.palavras || !seg.palavras.length) { if (this.legChave !== 'vazia') { this.legEl.innerHTML = ''; this.legChave = 'vazia'; } return; }   /* layout_v6: cena sem fala */
    var nomes = this.sessao && this.sessao.nomes;
    /* layout_v6: o trecho cabe em 2 linhas na largura real da zona da legenda (refeito quando a largura muda) */
    var lw = this.legEl.clientWidth;
    if (!seg.palJuntas) {
      var pj = []; seg.palavras.forEach(function (p) { var u = pj[pj.length - 1]; if (u && /(^|[^\wÀ-ú])[−-]?R\$$/.test(u.texto)) { u.texto += '\u00a0' + p.texto; u.fim_ms = p.fim_ms; } else pj.push({ texto: p.texto, inicio_ms: p.inicio_ms, fim_ms: p.fim_ms }); });
      seg.palavras = pj; seg.palJuntas = true; seg.trechos = null;
    }
    if (!seg.trechos || seg.trechosW !== lw + '|' + legLinhas(this.legEl)) {
      seg.trechosW = lw + '|' + legLinhas(this.legEl);
      var temNome = seg.palavras.some(function (p) { return /\[V\d+\]/.test(p.texto); }), le = this.legEl;
      var monta = function (curto) { return trechosPorLargura(seg.palavras.map(function (p) { return { texto: trocaMarcadores(p.texto, nomes, curto), inicio_ms: p.inicio_ms, fim_ms: p.fim_ms }; }), le); };
      /* R4 (juiz R3): na legenda, o vendedor sai sempre pelo primeiro nome e a inicial do sobrenome, como na voz */
      seg.trechos = monta(true); seg.nomesCurtos = temNome;
      seg.temNome = temNome; this.legChave = null;
    }
    this.legEl.setAttribute('data-trechos', String(seg.trechos.length)); this.legEl.setAttribute('data-nomes', seg.temNome ? (seg.nomesCurtos ? 'curto' : 'completo') : '');
    var tr = seg.trechos, t = this.estado === 'fim' ? 1e9 : this.tSeg, j = 0;
    for (var k = 0; k < tr.length; k++) if (t >= tr[k].inicio) j = k;
    var chave = this.i + ':' + j;
    if (chave !== this.legChave) {
      this.legChave = chave;
      this.legEl.innerHTML = tr[j].palavras.map(function (w) { return '<span>' + esc(w.texto) + '</span>'; }).join(' ');
      this.legSpans = this.legEl.querySelectorAll('span'); this.legPal = tr[j].palavras;
    }
    for (var w = 0; w < this.legPal.length; w++) {
      if (seg.muda || seg.legEstatica) { this.legSpans[w].className = 'brPalDita'; continue; }   // sem voz: a frase aparece inteira (não há voz para acompanhar)
      var dita = t >= this.legPal[w].inicio_ms, atual = dita && t < this.legPal[w].fim_ms + 80;
      this.legSpans[w].className = atual ? 'brPalAtual' : (dita ? 'brPalDita' : '');
    }
  };
  /* layout_v6: as palavras da legenda da cena (spec.legenda, com valores completos). Cena com voz: as palavras da fala seguem a voz;
     o que a legenda tiver a mais entra depois, no ritmo de leitura (300 ms por palavra), e a cena espera. Cena muda: a legenda inteira
     no tempo da cena. Ação sugerida: a frase já está no palco, a legenda não repete */
  var AVISO6 = /sobrep[õo]e|não soma|crit[ée]rio|aviso|SPF simb[óo]lico|R\$\s?1,00|ainda pode receber carga/i;
  /* R4: no subtítulo, o aviso do dia vazio na forma curta ("24/12 ainda sem venda"): a faixa fica numa linha em 1366×600 (com 2 linhas,
     o veredito não cabe no palco); o texto inteiro está em Critérios e avisos */
  function avisoFaixa6(a) { var t = String(a || '').trim().replace(/\.$/, ''); var m = /^O dia (\d{1,2}\/\d{1,2}) ainda não tem venda/.exec(t); return m ? m[1] + ' ainda sem venda' : t; }
  function frases6(t) { return String(t || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9"“(])/).filter(Boolean); }
  function semAvisos6(t) { return frases6(t).filter(function (f) { return !AVISO6.test(f); }).join(' '); }
  function avisosDaLegenda6(t) { return frases6(t).filter(function (f) { return AVISO6.test(f); }); }
  function palavrasDaLegenda(spec, pal, dur) {
    if (spec && spec.peca === 'detalhe' && !pal.length) return [];
    var leg = semAvisos6((spec && spec.legenda) || '').trim(); if (!leg || (spec && spec.peca === 'fin_acao')) return spec && spec.peca === 'fin_acao' && !pal.length ? [] : pal;
    var ws = leg.split(/\s+/), norm = function (w) { return String(w || '').toLowerCase().replace(/[.,;:!?()]/g, ''); };
    if (pal.length && ws.length <= pal.length) return pal;
    var casa = pal.length > 0 && pal.every(function (p, i) { return norm(p.texto) === norm(ws[i]); });
    if (casa) {
      var out = pal.map(function (p, i) { return { texto: ws[i], inicio_ms: p.inicio_ms, fim_ms: p.fim_ms }; }), t0 = pal[pal.length - 1].fim_ms + 150;
      ws.slice(pal.length).forEach(function (w, i) { out.push({ texto: w, inicio_ms: t0 + i * 300, fim_ms: t0 + i * 300 + 260 }); });
      return out;
    }
    var est;
    if (!pal.length) est = palavrasEstimadas(leg, Math.max(600, dur - 300));   // cena sem voz: a frase de explicação inteira, no tempo que a cena tem (não estica)
    else est = palavrasEstimadas(leg, Math.max(dur, ws.length * 300));   // a voz diz outra coisa (fala curta): a legenda fica parada, no ritmo de leitura
    est.estatica = true; return est;
  }
  /* layout_v6: cenas sem fala entram como trechos mudos (duracao_ms, padrão 4500) na ordem das cenas */
  Tela.prototype.cenasMudas = function (s, ate) {
    var cenas = (s.apresentacao && s.apresentacao.cenas) || [], tem = {};
    s.frases.forEach(function (f) { if (!f.abertura) tem[f.cena] = 1; });
    var ultima = -1; s.frases.forEach(function (f) { if (!f.abertura && typeof f.cena === 'number') ultima = Math.max(ultima, f.cena); });
    for (var c = ultima + 1; c < Math.min(ate, cenas.length); c++) {
      if (tem[c]) continue;
      var dm = Math.max(1200, num(cenas[c].duracao_ms) || 4500), pm = palavrasDaLegenda(cenas[c], [], dm);
      s.frases.push({ tipo: 'frase', cena: c, indice: c, texto: '', palavras: pm, dur: dm, audioUrl: null, muda: true });
    }
  };
  /* layout_v6: painel "Critérios e avisos" (critérios, avisos sem repetir, notas das cenas, importação) */
  Tela.prototype.abrirCriterios = function () {
    var s = this.sessao || {}, ap = s.apresentacao || {}, box = this.raiz.querySelector('.brCrit'), corpo = box.querySelector('.brCritCorpo');
    var notas = [], avs = [].concat(ap.avisos || []), crit = [].concat(ap.criterios || []).map(function (x) { return trocaMarcadores(x, s.nomes); });
    (ap.cenas || []).forEach(function (c) { if (c.nota) notas.push(trocaMarcadores(c.nota, s.nomes)); ((c.dados && c.dados.colunas) || []).forEach(function (k) { if (k && k.simbolico) avs.push((k.rotulo || finNome(k.chave)) + ': só SPF simbólico de R$ 1,00 no período.'); }); avs = avs.concat(c.aviso ? [c.aviso] : [], c.avisos || [], avisosDaLegenda6(c.legenda)); });
    avs = avisosUnicos(avs.map(function (a) { return trocaMarcadores(a, s.nomes); }));
    var imp = importacaoDe(s), fonte = ap.fonte || '';
    var lista = function (tit, l) { return l.length ? '<section><h3>' + esc(tit) + '</h3><ul>' + l.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>' : ''; };
    corpo.innerHTML = lista('Avisos', avs) + lista('Critérios', crit.concat(fonte ? ['Fonte: ' + fonte + '.'] : [], imp && fonte.indexOf(imp) < 0 ? ['Números da importação de ' + imp + '.'] : [])) +
      lista('Como contei', notas.filter(function (n, i) { return notas.indexOf(n) === i; })) || '<p>Sem avisos nesta resposta.</p>';
    if (this.tocando) { this.pausar(); this.critPausou = true; }
    box.hidden = false; var f = box.querySelector('.brCritFechar'); if (f) f.focus();
    var self = this; this.aoTeclaCrit = function (e) { if ((e.key === 'Escape' || e.key === 'Esc') && !box.hidden) { e.preventDefault(); e.stopPropagation(); self.fecharCriterios(); } };
    document.addEventListener('keydown', this.aoTeclaCrit, true);
  };
  Tela.prototype.fecharCriterios = function () {
    var box = this.raiz.querySelector('.brCrit'); box.hidden = true;
    if (this.aoTeclaCrit) document.removeEventListener('keydown', this.aoTeclaCrit, true);
    if (this.critBtn) this.critBtn.focus();
    if (this.critPausou) { this.critPausou = false; this.continuar(); }
  };
  /* raio-x: índice clicável (Volume, Dinheiro, Planos, Perfil, Versões, Lojas, Leitura): pula para a 1ª frase da cena do bloco */
  Tela.prototype.abrirIndice = function () {
    var self = this, s = this.sessao || {}, ap = s.apresentacao || {}, box = this.raiz.querySelector('.brIdx'), corpo = box && box.querySelector('.brIdxCorpo');
    if (!box || !Array.isArray(ap.indice) || !ap.indice.length) return;
    var atual = this.segs[this.i] && this.segs[this.i].cena;
    corpo.innerHTML = '<ol class="brIdxLista">' + ap.indice.map(function (x, k) {
      return '<li><button type="button" class="brIdxItem' + (x.cena === atual ? ' brIdxAtual' : '') + '" data-idx="' + k + '"' + (x.cena === atual ? ' aria-current="true"' : '') + '>' +
        '<span class="brIdxRot">' + esc(x.rotulo) + '</span>' + (x.resumo ? '<span class="brIdxRes">' + esc(trocaMarcadores(x.resumo, s.nomes, true)) + '</span>' : '') + '</button></li>'; }).join('') + '</ol>';
    corpo.querySelectorAll('[data-idx]').forEach(function (b) { b.addEventListener('click', function () { self.irParaCena(ap.indice[+b.getAttribute('data-idx')].cena); }); });
    if (this.tocando) { this.pausar(); this.idxPausou = true; }
    box.hidden = false; var f = corpo.querySelector('.brIdxAtual') || corpo.querySelector('button'); if (f) f.focus();
    this.aoTeclaIdx = function (e) { if ((e.key === 'Escape' || e.key === 'Esc') && !box.hidden) { e.preventDefault(); e.stopPropagation(); self.fecharIndice(); } };
    document.addEventListener('keydown', this.aoTeclaIdx, true);
  };
  Tela.prototype.fecharIndice = function (silencioso) {
    var box = this.raiz && this.raiz.querySelector('.brIdx'); if (!box || box.hidden) return;
    box.hidden = true;
    if (this.aoTeclaIdx) document.removeEventListener('keydown', this.aoTeclaIdx, true);
    if (silencioso) { this.idxPausou = false; return; }
    if (this.idxBtn) this.idxBtn.focus();
    if (this.idxPausou) { this.idxPausou = false; this.continuar(); }
  };
  Tela.prototype.irParaCena = function (cena) {
    var k = -1; for (var j = 0; j < this.segs.length; j++) if (this.segs[j].cena === cena && !this.segs[j].abertura) { k = j; break; }
    var s = this.sessao;
    if (k < 0 && s && s.segsResposta) { this.segs = s.segsResposta; s.segsResposta = null; for (var j2 = 0; j2 < this.segs.length; j2++) if (this.segs[j2].cena === cena) { k = j2; break; } }
    if (k < 0) return;   // a cena ainda não chegou (a resposta ainda está vindo)
    this.idxPausou = false; this.fecharIndice(true);
    this.irPara(k);
  };
  /* raio-x: tocar numa versão, plano, loja ou vendedor (ou no botão "Ver o raio-x") faz um pedido novo, com o filtro a mais e ref_pedido */
  Tela.prototype.pedirRaiox = function (x) {
    if (!x || !x.raiox) return;
    var t = String(x.texto || x.titulo || 'raio-x');
    this.pedir({ texto: t, raiox: x.raiox }, t);
  };
  /* layout_v6: "Ouvir a análise completa": a função grava a fala_completa só quando a pessoa toca ({pedido_id} → {audio_url, legendas}) */
  Tela.prototype.ouvirCompleta = function (b) {
    var self = this, s = this.sessao; if (!s || !s.pedidoId || this.completaOcupada) return;
    this.completaOcupada = true; if (b) b.setAttribute('aria-busy', 'true');
    provider.completa(s.pedidoId).then(function (r) {
      self.completaOcupada = false; if (b) b.removeAttribute('aria-busy');
      if (self.sessao !== s || !r) return;
      var pal = [];
      (r.legendas || []).forEach(function (l) {
        var ps = String(l.texto || '').split(/\s+/).filter(Boolean);
        if (ps.length <= 1) pal.push({ texto: l.texto, inicio_ms: l.inicio_ms, fim_ms: l.fim_ms });
        else palavrasEstimadas(l.texto, (l.fim_ms - l.inicio_ms) || ps.length * 300).forEach(function (p) { pal.push({ texto: p.texto, inicio_ms: p.inicio_ms + l.inicio_ms, fim_ms: p.fim_ms + l.inicio_ms }); });
      });
      if (!pal.length) return;
      var ult = self.segs[self.segs.length - 1] || {};
      s.segsResposta = s.segsResposta || self.segs;
      var seg = { tipo: 'frase', cena: ult.cena, spec: ult.spec, texto: pal.map(function (p) { return p.texto; }).join(' '), palavras: pal, dur: Math.max(1000, r.duracao_ms || pal[pal.length - 1].fim_ms + 300), audioUrl: r.audio_url || null, completa: true };
      self.iniciarSegs([seg], 'tocando');
      provider.uso('ouviu_completa');
    }, function () { self.completaOcupada = false; if (b) b.removeAttribute('aria-busy'); });
  };
  Tela.prototype.talvezTerminar = function () {
    if (this.estado === 'aguardando') this.terminar();
    else if (this.estado === 'buscando' && this.sessao && this.sessao.fluxoFim && !this.sessao.frases.length && !this.sessao.terminou) this.mostrarErro('A resposta veio vazia. Tente pedir de outro jeito.');
  };
  Tela.prototype.terminar = function () {
    var s = this.sessao;
    this.tocando = false; this.setIcone(false); this.pararAudio();
    if (s && s.tipo === 'abertura') { this.pronto(); return; }
    if (s && s.segsResposta) { this.segs = s.segsResposta; s.segsResposta = null; this.i = this.segs.length - 1; this.cenaChave = null; }   /* layout_v6 */
    this.setEstado('fim');
    if (s && s.apresentacao && s.conj) { this.montarProximos(s); this.raiz.querySelector('.brPosAcoes').hidden = false; }   /* painel_v1 */
    var bC = this.raiz.querySelector('.brCompleta'); if (bC) bC.hidden = !(s && s.apresentacao && s.apresentacao.fala_completa && s.pedidoId);   /* layout_v6 */
    var bPpt = this.raiz.querySelector('.brPpt'); if (bPpt) bPpt.hidden = !!(s && s.conj && s.conj.tipo === 'salario');   /* brn: salário nunca vai para o PowerPoint */
    var bRx = this.raiz.querySelector('.brVerRaiox'); if (bRx) bRx.hidden = !(s && s.ofertaRaiox);   /* raio-x */
    if (s) s.marcas.fim_tela = performance.now() - s.inicio;
  };
  Tela.prototype.setIcone = function (tocando) {
    var b = this.raiz.querySelector('[data-a="pausa"]');
    /* painel_v1: ícone + legenda, sem title (a legenda já está na tela) */
    trocarControle(b, tocando ? 'pausar' : 'tocar', tocando ? 'Pausar' : 'Tocar', tocando ? 'Pausar' : 'Continuar');
  };
  Tela.prototype.pausar = function () { this.tocando = false; this.palco.classList.add('brPausado'); this.setIcone(false); if (this.audioAtual) this.audioAtual.pause(); };
  Tela.prototype.continuar = function () {
    if (this.estado === 'fim') { this.repetir(); return; }
    this.tocando = true; this.palco.classList.remove('brPausado'); this.setIcone(true);
    var seg = this.segs[this.i];
    if (this.audioAtual && seg) { try { this.audioAtual.currentTime = ((seg.compartilhado ? seg.audioIni : 0) + this.tSeg) / 1000; } catch (e) {} this.tocarAudio(this.audioAtual); }
  };
  Tela.prototype.irPara = function (k) {
    if (!this.segs.length) return;
    k = Math.max(0, Math.min(k, this.segs.length - 1));
    if (this.estado === 'fim') this.setEstado(this.sessao && this.sessao.tipo === 'abertura' ? 'abertura' : 'tocando');
    this.raiz.querySelector('.brPosAcoes').hidden = true;
    this.tocando = true; this.palco.classList.remove('brPausado'); this.setIcone(true);
    this.pararAudio();
    var antI = this.i; this.i = -1;
    // a cena é remontada se mudou ou se voltou ao começo
    if (antI !== k) this.cenaChave = null;
    this.entrarSeg(k, true);
    this.cenaChave = null; this.tCenaIni = this.tempoInicioCena(k);
  };
  Tela.prototype.tempoInicioCena = function (k) {   // começo da cena a que a frase k pertence
    var j = k; while (j > 0 && this.segs[j - 1].cena === this.segs[k].cena) j--;
    return this.tempoGlobal(j);
  };
  Tela.prototype.voltar = function () { var k0 = primeiroSegReal(this.segs), k = this.i < 0 ? k0 : (this.tSeg > 1500 ? this.i : this.i - 1); this.irPara(Math.max(k0, k)); };
  Tela.prototype.repetir = function () { provider.uso('repetiu'); this.irPara(primeiroSegReal(this.segs)); };

  Tela.prototype.acao = function (a, b, e) {
    if (a === 'fechar') { if (this.op.aoFechar) this.op.aoFechar(); }
    else if (a === 'pausa') { this.tocando ? this.pausar() : this.continuar(); }
    else if (a === 'voltar') this.voltar();
    else if (a === 'repetir') this.repetir();
    else if (a === 'som') { this.mudo = !this.mudo; /* painel_v1 */ var rs = b.querySelector('.brPnBtnRot'); if (rs) rs.textContent = this.mudo ? 'Mudo' : 'Som'; b.setAttribute('aria-label', this.mudo ? 'Som desligado' : 'Som ligado'); this.palco.classList.toggle('brMudo', this.mudo); if (this.audioAtual) this.audioAtual.muted = this.mudo; b.setAttribute('aria-pressed', this.mudo ? 'true' : 'false'); }
    else if (a === 'modo') { this.modo2d ? this.usar3d() : this.usar2d('escolha', false); }
    else if (a === 'ppt') this.baixarPpt(b);
    else if (a === 'mic') this.voz.clicar(e);
    else if (a === 'micCancelar') this.voz.parar(true);
    else if (a === 'recarregar') this.carregarContexto();
    /* painel_v1 início */
    else if (a === 'tudo') this.abrirCatalogo();
    else if (a === 'fecharTudo') this.fecharCatalogo();
    else if (a === 'criterios') this.abrirCriterios();   /* layout_v6 */
    else if (a === 'fecharCriterios') this.fecharCriterios();
    else if (a === 'completa') this.ouvirCompleta(b);
    else if (a === 'indice') this.abrirIndice();   /* raio-x */
    else if (a === 'fecharIndice') this.fecharIndice();
    else if (a === 'raiox') { var of = this.sessao && this.sessao.ofertaRaiox; if (of) this.pedirRaiox(of); }
    /* painel_v1 fim */
  };

  // ---------------- "Como foi o mês?": a apresentação 3D ao vivo, por cima do Brabus Resultados, e volta.
  // Substitui a edição antiga do Resultado do Mês neste atalho. Só MASTER. Sem salário.
  Tela.prototype.tocarResultadoMes = function () {
    var self = this;
    var ctx = window.NX_AUTH_CORE && window.NX_AUTH_CORE.getContext();
    if (!ctx || ctx.isMaster !== true) { this.mostrarErro('Esta apresentação é exclusiva do perfil MASTER.'); return; }
    if (!window.NX_BRABUS_3D || typeof window.NX_BRABUS_3D.abrir !== 'function') { this.mostrarErro('A apresentação do mês não está disponível agora.'); return; }
    this.pausar(); this.pararAudio();
    this.camadaRm = { sair: function () { if (window.NX_BRABUS_3D) window.NX_BRABUS_3D.fechar(); } };
    window.NX_BRABUS_3D.abrir({ aoFechar: function () { self.camadaRm = null; self.pronto(); } }).catch(function (e) {
      self.camadaRm = null;
      self.mostrarErro((e && e.message) || 'Não foi possível abrir a apresentação do mês.');
    });
  };

  // Edição antiga do Resultado do Mês, mantida no arquivo e fora do atalho do mês.
  Tela.prototype.tocarResultadoMesAntigo = function () {
    var self = this, N = window.NX_RM_NUCLEO;
    if (!N || !N.Apresentacao) { this.mostrarErro('O resultado do mês não está disponível agora.'); return; }
    this.pausar(); this.pararAudio();
    var camada = document.createElement('div');
    camada.className = 'rmOverlay brCamadaRm'; camada.setAttribute('role', 'dialog'); camada.setAttribute('aria-modal', 'true'); camada.setAttribute('aria-label', 'Resultado do mês até agora');
    document.body.appendChild(camada);
    var ap = null;
    var sair = function () { if (ap) ap.destruir(); if (camada.parentNode) camada.parentNode.removeChild(camada); self.camadaRm = null; self.pronto(); };
    this.camadaRm = { sair: sair };
    camada.innerHTML = '<div class="rmPalco rmMsg"><img class="rmLogo" src="' + LOGO_URL + '" alt="Grupo Brabus Mitsubishi"><h1>Resultado do mês</h1><p>Carregando…</p></div>';
    var tentar = function (n) {
      N.provider.atual().then(function (d) {
        if (!camada.parentNode) return;
        if (d && d.gerando && n < 20) { setTimeout(function () { tentar(n + 1); }, 3000); return; }
        if (!d || !d.edicao || !d.edicao.fatos) { sair(); self.mostrarErro('Ainda não há uma edição pronta do resultado do mês.'); return; }
        ap = new N.Apresentacao(camada, d, { aoFechar: sair, aoTerminar: function () { setTimeout(sair, 900); }, autoplay: true, modo: self.modo2d ? '2d' : self.op.modo });
        ap.montar();
        window.NX_RESULTADO_MES_ATUAL = ap;
      }).catch(function (e) { sair(); self.mostrarErro((e && e.message) || 'Não foi possível carregar o resultado do mês.'); });
    };
    tentar(0);
  };

  // ---------------- PowerPoint (PptxGenJS, carregado só no clique)
  var pptxCarregando = null;
  function carregarPptx() {
    if (window.PptxGenJS) return Promise.resolve(window.PptxGenJS);
    if (pptxCarregando) return pptxCarregando;
    pptxCarregando = new Promise(function (ok, falha) {
      var s = document.createElement('script'); s.src = PPTX_URL; s.async = true;
      s.onload = function () { window.PptxGenJS ? ok(window.PptxGenJS) : falha(new Error('PptxGenJS ausente')); };
      s.onerror = function () { pptxCarregando = null; falha(new Error('Não consegui baixar o gerador de PowerPoint.')); };
      document.head.appendChild(s);
    });
    return pptxCarregando;
  }
  function logoDataUrl() {
    return new Promise(function (ok) {
      var img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = function () {
        try { var c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); ok({ data: c.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight }); }
        catch (e) { ok(null); }
      };
      img.onerror = function () { ok(null); };
      img.src = LOGO_URL;
    });
  }
  Tela.prototype.baixarPpt = function (botao) {
    var self = this, s = this.sessao;
    if (!s || !s.apresentacao || !s.conj || s.conj.tipo === 'salario') return;   /* brn */
    var rot = botao.innerHTML; botao.disabled = true; botao.classList.add('brOcupado');
    botao.lastChild.textContent = 'Gerando o PowerPoint…';
    Promise.all([carregarPptx(), logoDataUrl()]).then(function (r) {
      var res = montarPpt(r[0], r[1], s, self.ctx || {});
      return res.pptx.writeFile({ fileName: res.nome, compression: true }).then(function () { return res; });
    }).then(function (res) {
      self.ultimoPpt = { slides: res.slides, nome: res.nome };
      if (s.pedidoId != null) provider.exportou(s.pedidoId, res.slides);   // o servidor grava o uso "exportou_pptx" junto
      botao.innerHTML = rot; botao.disabled = false; botao.classList.remove('brOcupado');
    }).catch(function (e) {
      console.error('[brabus-resultados] PowerPoint', e);
      botao.innerHTML = rot; botao.disabled = false; botao.classList.remove('brOcupado');
      self.voz.aviso('Não consegui gerar o PowerPoint agora. Tente de novo.');
    });
  };
  // 1 cena = 1 slide 16:9; gráficos nativos editáveis; fala nas anotações; nomes só os que vieram em "nomes"
  function montarPpt(PptxGenJS, logo, s, ctx) {
    var ap = s.apresentacao, conj = s.conj, nomes = s.nomes;
    var P = new PptxGenJS(); P.layout = 'LAYOUT_WIDE'; P.author = 'Portal F&I'; P.company = 'Grupo Brabus'; P.title = 'Brabus Resultados — ' + trocaMarcadores(ap.titulo || '', nomes, false);
    // todo texto do arquivo em português do Brasil (idioma de revisão e de números)
    var addSlideOrig = P.addSlide.bind(P);
    P.addSlide = function (o) {
      var sl = addSlideOrig(o), addT = sl.addText.bind(sl), addTb = sl.addTable.bind(sl);
      sl.addText = function (tx, op) {
        if (Array.isArray(tx)) tx.forEach(function (r) { if (r && typeof r === 'object') r.options = Object.assign({ lang: 'pt-BR' }, r.options || {}); });
        return addT(tx, Object.assign({ lang: 'pt-BR' }, op || {}));
      };
      sl.addTable = function (rows, op) {
        rows.forEach(function (lin) { lin.forEach(function (cel) { if (cel && typeof cel === 'object') cel.options = Object.assign({ lang: 'pt-BR' }, cel.options || {}); }); });
        return addTb(rows, Object.assign({ lang: 'pt-BR' }, op || {}));
      };
      return sl;
    };
    var W = 13.333, PRETO = '000000', BRANCO = 'F4F4F4', VERM = 'E0182D', CINZA = '9A9A9A', ESCURO = '1A1A1A';
    var TIT = 'Arial Narrow', TXT = 'Arial';
    var fonte = ap.fonte || ('Portal F&I, importação de ' + (importacaoDe(s) || ctx.importacao || ''));
    var logoW = 1.7, logoH = logo ? logoW * logo.h / logo.w : 0;
    P.defineSlideMaster({ title: 'BR', background: { color: PRETO },
      objects: [].concat(logo ? [{ image: { x: 0.5, y: 0.35, w: logoW, h: logoH, data: logo.data } }] : [],
        [{ rect: { x: 0.5, y: 7.02, w: W - 1, h: 0.012, fill: { color: '333333' } } },
         { text: { text: fonte, options: { x: 0.5, y: 7.07, w: 8, h: 0.3, fontFace: TXT, fontSize: 10, color: CINZA, lang: 'pt-BR' } } }]),
      slideNumber: { x: W - 1.0, y: 7.07, w: 0.5, h: 0.3, fontFace: TXT, fontSize: 10, color: CINZA, align: 'right' } });
    var slides = 0;
    // capa
    var capa = P.addSlide({ masterName: 'BR' }); slides++;
    capa.addText('BRABUS RESULTADOS', { x: 0.5, y: 2.1, w: W - 1, h: 1.0, fontFace: TIT, fontSize: 54, bold: true, color: BRANCO, charSpacing: 2 });
    capa.addShape(P.ShapeType.rect, { x: 0.55, y: 3.15, w: 2.6, h: 0.06, fill: { color: VERM }, line: { color: VERM } });
    capa.addText('“' + (ap.pedido || s.texto || '') + '”', { x: 0.5, y: 3.45, w: W - 1, h: 0.9, fontFace: TXT, fontSize: 24, color: BRANCO });
    capa.addText(trocaMarcadores([ap.titulo, ap.periodo, String(ap.aviso_periodo || '').replace(/\.$/, '')].filter(Boolean).join(' · '), nomes, false), { x: 0.5, y: 4.35, w: W - 1, h: 0.5, fontFace: TXT, fontSize: 16, color: CINZA });
    capa.addText('Gerado em ' + hojeBR(), { x: 0.5, y: 4.85, w: W - 1, h: 0.4, fontFace: TXT, fontSize: 14, color: CINZA });
    capa.addNotes('Pedido: ' + (ap.pedido || s.texto || '') + '\n' + fonte);
    (ap.cenas || []).forEach(function (c) {
      var sl = P.addSlide({ masterName: 'BR' }); slides++;
      var d = c.dados || {};
      var titulo = c.titulo || ap.titulo || '';
      if (c.peca === 'podio') {
        var its = resolver(conj, d.serie) || [], emp = its.filter(function (i) { return i.empatado; });
        if (emp.length >= 2) titulo = 'Empate em ' + fmt(d.medida || 'financiadas', emp[0][d.medida || 'financiadas']) + ' ' + (MEDIDA_NOME[d.medida || 'financiadas'] || '');
      }
      sl.addText(String(trocaMarcadores(titulo, nomes, false)).toUpperCase(), { x: 0.5, y: 0.95, w: W - 1, h: 0.75, fontFace: TIT, fontSize: 34, bold: true, color: BRANCO });
      sl.addText(trocaMarcadores([ap.titulo, ap.periodo].filter(Boolean).join(' · '), nomes, false), { x: 0.5, y: 1.62, w: W - 1, h: 0.4, fontFace: TXT, fontSize: 14, color: CINZA });
      sl.addShape(P.ShapeType.rect, { x: 0.55, y: 2.05, w: 1.2, h: 0.05, fill: { color: VERM }, line: { color: VERM } });
      var area = { x: 0.6, y: 2.35, w: W - 1.2, h: 4.45 };
      pptPeca(P, sl, c, conj, nomes, area, { PRETO: PRETO, BRANCO: BRANCO, VERM: VERM, CINZA: CINZA, ESCURO: ESCURO, TIT: TIT, TXT: TXT });
      sl.addNotes(trocaMarcadores(c.fala || '', nomes));
    });
    var base = String(trocaMarcadores(ap.titulo || 'apresentacao', nomes, false)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    var d0 = new Date(), nome = 'brabus-resultados-' + base + '-' + d0.getFullYear() + ('0' + (d0.getMonth() + 1)).slice(-2) + ('0' + d0.getDate()).slice(-2) + '.pptx';
    return { pptx: P, slides: slides, nome: nome };
  }
  // Formatos dos gráficos. O arquivo guarda o código de formato na notação fixa do Office (como o Excel): o ponto é a
  // casa decimal e o PowerPoint em português mostra vírgula (44,8%). Para inteiros, o ponto de milhar vai escrito no
  // próprio código ("1.211" em qualquer idioma do Office).
  var FMT_INT = '[>=1000000]#"."###"."##0;[>=1000]#"."##0;0', FMT_PCT = '0.0"%"', FMT_PCT_EIXO = '0"%"';
  function fmtCod(m) { var u = unidadeDe(m) || (FIN_RS.test(m) ? 'R$' : null); return m === 'share' || u === '%' ? FMT_PCT : (u === 'R$' ? '[>=1000000]"R$ "#"."###"."##0.00;[>=1000]"R$ "#"."##0.00;"R$ "0.00' : FMT_INT); }   /* brn */
  /* raio-x no PowerPoint: os mesmos textos prontos da tela (valores com o formato da função), um slide por cena */
  function pptRx(P, sl, c, nomes, A, K) {
    var d = c.dados || {}, tx = function (t) { return trocaMarcadores(String(t == null ? '' : t), nomes); };
    var y = A.y, notas = (d.notas || []).filter(Boolean).map(tx);
    var grade = function (itens, y0, colN) {
      var n = Math.min(colN, Math.max(1, itens.length)), lw = A.w / n, alt = 1.45;
      itens.forEach(function (it, i) {
        var x = A.x + (i % n) * lw, yy = y0 + Math.floor(i / n) * alt;
        sl.addText(tx(it.rotulo).toUpperCase(), { x: x, y: yy, w: lw - 0.2, h: 0.32, fontFace: K.TXT, fontSize: 12, color: K.CINZA });
        sl.addText(String(it.valor_txt == null ? '—' : it.valor_txt), { x: x, y: yy + 0.3, w: lw - 0.2, h: 0.55, fontFace: K.TIT, fontSize: 28, bold: true, color: K.BRANCO });
        var lin = [it.var_txt, tx(it.apoio)].filter(Boolean).join(' · ');
        if (lin) sl.addText(lin, { x: x, y: yy + 0.85, w: lw - 0.2, h: 0.45, fontFace: K.TXT, fontSize: 11, color: it.sinal === 'cai' ? 'FF4052' : K.CINZA, valign: 'top' });
      });
      return y0 + Math.ceil(itens.length / n) * alt;
    };
    if (c.peca === 'rx_veredito') {
      var rotS = (d.rotulo || { bem: 'Está bem', mal: 'Está mal', estavel: 'Estável' }[d.sinal] || '').toUpperCase();
      if (rotS) { sl.addText(rotS, { x: A.x, y: y, w: A.w, h: 0.35, fontFace: K.TXT, fontSize: 14, bold: true, color: d.sinal === 'mal' ? 'FF4052' : K.BRANCO }); y += 0.4; }
      sl.addText(tx(d.frase), { x: A.x, y: y, w: A.w, h: 1.5, fontFace: K.TIT, fontSize: 28, bold: true, color: K.BRANCO, valign: 'top' }); y += 1.6;
      if ((d.itens || []).length) y = grade(d.itens, y, 3);
    } else if (c.peca === 'rx_numeros') {
      y = grade(d.itens || [], y, (d.itens || []).length > 6 ? 4 : 3);
    } else if (c.peca === 'rx_lista') {
      var cols = (d.colunas || []).filter(function (k) { return k.so_celular !== true; }).slice(0, 6), cab = { fill: { color: K.ESCURO }, color: K.CINZA, fontFace: K.TXT, fontSize: 11, bold: true };
      var rows = [[{ text: tx(d.coluna_nome || ''), options: cab }].concat(cols.map(function (k) { return { text: k.rotulo, options: Object.assign({ align: 'right' }, cab) }; }))];
      var lins = (d.linhas || []).slice(0, 14), mais = Math.max(0, (d.linhas || []).length - 14);
      var lin = function (l, tot) {
        var op = { fontFace: K.TXT, fontSize: 11, color: K.BRANCO, bold: !!tot, fill: { color: tot ? K.ESCURO : K.PRETO } };
        var mk = (l.marcas || []).map(function (m) { return m.texto; }).join(', ');
        rows.push([{ text: tx(l.rotulo) + (mk ? '  (' + mk + ')' : ''), options: op }].concat(cols.map(function (k) { var v = (l.valores || {})[k.chave], si = (l.sinais || {})[k.chave];
          return { text: v == null ? '—' : String(v), options: Object.assign({}, op, { align: 'right', color: si === 'cai' ? 'FF4052' : op.color }) }; })));
      };
      lins.forEach(function (l) { lin(l, false); }); if (d.total) lin(d.total, true);
      if (lins.length || d.total) { var wN = 3.2, wC = (A.w - wN) / Math.max(1, cols.length);
        sl.addTable(rows, { x: A.x, y: y - 0.2, w: A.w, colW: [wN].concat(cols.map(function () { return wC; })), border: { type: 'solid', pt: 0.5, color: '333333' }, rowH: 0.27, autoPage: false });
        y += 0.27 * rows.length; }
      else if (d.vazio) { sl.addText(tx(d.vazio), { x: A.x, y: y, w: A.w, h: 0.5, fontFace: K.TXT, fontSize: 16, color: K.BRANCO }); y += 0.6; }
      if (mais) notas.unshift('E mais ' + inteiro(mais) + ' linhas na tela do Portal.');
    } else if (c.peca === 'rx_frases' || c.peca === 'rx_aviso') {
      var fs = c.peca === 'rx_aviso' ? [{ texto: (d.rotulo ? d.rotulo + ': ' : '') + (d.texto || '') }] : (d.frases || []);
      var runs = []; fs.forEach(function (f, i) { runs.push({ text: (d.estilo === 'acao' || fs.length === 1 ? '' : (i + 1) + '. ') + tx(f.texto), options: { fontSize: d.estilo === 'acao' ? 24 : 20, bold: d.estilo === 'acao', color: K.BRANCO, breakLine: true, paraSpaceAfter: 10 } });
        if (f.apoio) runs.push({ text: tx(f.apoio), options: { fontSize: 12, color: K.CINZA, breakLine: true, paraSpaceAfter: 14 } }); });
      sl.addText(runs, { x: A.x, y: y, w: A.w, h: A.h - 0.6, fontFace: K.TXT, valign: 'top' }); y = A.y + A.h - 0.6;
    }
    if (notas.length) sl.addText(notas.join('  ·  '), { x: A.x, y: Math.min(y + 0.1, A.y + A.h - 0.45), w: A.w, h: 0.45, fontFace: K.TXT, fontSize: 11, color: K.CINZA, valign: 'top' });
  }
  function pptPeca(P, sl, c, conj, nomes, A, K) {
    var d = c.dados || {};
    if (c.peca === 'salario') return;   /* brn: salário nunca vai para o PowerPoint */
    if (RX.test(c.peca)) { pptRx(P, sl, c, nomes, A, K); return; }   /* raio-x: um slide por bloco, com os mesmos textos da tela */
    if (c.peca === 'resumo') {   /* fin: produção e receita grandes; retorno, seguro e retorno médio com a variação */
      var itR = resolver(conj, d.base) || {}, ndR = {}; (d.indisponivel || []).forEach(function (k) { ndR[k] = 1; });
      var vT = function (k) { return ndR[k] || itR[k] == null ? 'não disponível' : finFmt(k, itR[k], true); };
      var varT = function (k) { var dv = num(itR['var_' + k]), pv = num(itR['varpct_' + k]); if (dv == null) return ''; return (/_pct$/.test(k) ? pontosPp(dv) : (dv > 0 ? '+' : (dv < 0 ? '−' : '')) + moeda(Math.abs(dv), true)) + (pv != null && !/_pct$/.test(k) ? ' (' + (pv > 0 ? '+' : (pv < 0 ? '−' : '')) + pc(Math.abs(pv)) + ')' : ''); };
      (d.grandes || ['producao', 'receita']).forEach(function (k, i) {
        var xx = A.x + i * (A.w / 2);
        sl.addText(finNome(k).toUpperCase(), { x: xx, y: A.y, w: A.w / 2 - 0.2, h: 0.4, fontFace: K.TXT, fontSize: 16, color: K.CINZA, charSpacing: 2 });
        sl.addText(vT(k), { x: xx, y: A.y + 0.35, w: A.w / 2 - 0.2, h: 1.1, fontFace: K.TIT, fontSize: 54, bold: true, color: K.BRANCO });
        var vr = varT(k); if (vr) sl.addText(vr + (d.contra ? '' : ''), { x: xx, y: A.y + 1.45, w: A.w / 2 - 0.2, h: 0.4, fontFace: K.TXT, fontSize: 16, color: /^−/.test(vr) ? 'FF4052' : K.BRANCO });
      });
      var ms = d.menores || ['retorno', 'seguro', 'retorno_medio_pct'];
      ms.forEach(function (k, i) {
        var xx = A.x + i * (A.w / ms.length);
        sl.addText(finNome(k).toUpperCase() + (k === 'retorno_medio_pct' ? ' (COM SEGURO)' : ''), { x: xx, y: A.y + 2.2, w: A.w / ms.length - 0.2, h: 0.4, fontFace: K.TXT, fontSize: 13, color: K.CINZA });
        sl.addText(vT(k), { x: xx, y: A.y + 2.55, w: A.w / ms.length - 0.2, h: 0.7, fontFace: K.TIT, fontSize: 32, bold: true, color: K.BRANCO });
        var vr2 = varT(k); if (vr2) sl.addText(vr2, { x: xx, y: A.y + 3.25, w: A.w / ms.length - 0.2, h: 0.4, fontFace: K.TXT, fontSize: 14, color: /^−/.test(vr2) ? 'FF4052' : K.BRANCO });
      });
      if (d.contra) sl.addText(d.contra, { x: A.x, y: A.y + 3.85, w: A.w, h: 0.45, fontFace: K.TXT, fontSize: 13, color: K.CINZA });
      return;
    }
    if (c.peca === 'detalhe') {   /* fin: a tabela completa (até 14 linhas + total), nos mesmos valores da tela */
      var itsD = (resolver(conj, d.serie) || []).map(finAchatar), totD = d.total ? finAchatar(resolver(conj, d.total)) : null, ndD = {};
      (d.indisponivel || []).forEach(function (k) { ndD[k] = 1; });
      var kD = d.ordem_natural ? null : (d.ordem || 'receita');
      if (kD) itsD.sort(function (a, b) { return (d.crescente ? 1 : -1) * ((num(a[kD]) || 0) - (num(b[kD]) || 0)); });
      var mais = Math.max(0, itsD.length - 14); itsD = itsD.slice(0, 14);
      var colsD = (d.colunas || ['contratos', 'producao', 'retorno', 'seguro', 'receita', 'share']).slice(0, 8);
      var cabD = { fill: { color: K.ESCURO }, color: K.CINZA, fontFace: K.TXT, fontSize: 11, bold: true };
      var celD = function (k, it, op) { return { text: ndD[k] ? 'não disponível' : finFmt(k, it[k], true), options: Object.assign({}, op, { align: 'right' }) }; };
      var rowsD = [[{ text: finNome(d.corte) || '', options: cabD }].concat(colsD.map(function (k) { return { text: finNome(k), options: Object.assign({ align: 'right' }, cabD) }; }))];
      itsD.forEach(function (it) { var op = { fontFace: K.TXT, fontSize: 11, color: K.BRANCO, fill: { color: K.PRETO } }; rowsD.push([{ text: nomeItem(it, nomes), options: op }].concat(colsD.map(function (k) { return celD(k, it, op); }))); });
      if (totD) { var opT = { fontFace: K.TXT, fontSize: 11, color: K.BRANCO, bold: true, fill: { color: K.ESCURO } }; rowsD.push([{ text: 'Total', options: opT }].concat(colsD.map(function (k) { return celD(k, totD, opT); }))); }
      var wN = 2.2, wC = (A.w - wN) / colsD.length;
      sl.addTable(rowsD, { x: A.x, y: A.y - 0.2, w: A.w, colW: [wN].concat(colsD.map(function () { return wC; })), border: { type: 'solid', pt: 0.5, color: '333333' }, rowH: 0.27, autoPage: false });
      if (mais) sl.addText('E mais ' + inteiro(mais) + ' linhas na tela do Portal.', { x: A.x, y: A.y + 0.27 * rowsD.length, w: A.w, h: 0.3, fontFace: K.TXT, fontSize: 11, color: K.CINZA });
      return;
    }
    var base = { x: A.x, y: A.y, w: A.w, h: A.h, catAxisLabelColor: K.BRANCO, valAxisLabelColor: K.CINZA, catAxisLabelFontFace: K.TXT, valAxisLabelFontFace: K.TXT,
      catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, valGridLine: { color: '2A2A2A', size: 0.5 }, catAxisLineShow: true, catAxisLineColor: '444444', lang: 'pt-BR',
      showValue: true, dataLabelColor: K.BRANCO, dataLabelFontFace: K.TXT, dataLabelFontSize: 11, showLegend: false, legendColor: K.BRANCO, legendFontFace: K.TXT, legendFontSize: 12 };
    if (c.peca === 'numero') {
      var v = num(resolver(conj, d.valor)), perc = d.formato === 'percentual' || /share$/.test(caminho(d.valor) || '');
      var moeP = d.formato === 'moeda';   /* brn */
      sl.addText(v == null ? '—' : (moeP ? moeda(v, true) : (perc ? pc(v) : inteiro(v))), { x: A.x, y: A.y + 0.3, w: A.w, h: 2.2, fontFace: K.TIT, fontSize: 120, bold: true, color: K.BRANCO, align: 'center' });
      sl.addText(String(trocaMarcadores(d.rotulo || '', nomes)).toUpperCase(), { x: A.x, y: A.y + 2.6, w: A.w, h: 0.5, fontFace: K.TXT, fontSize: 18, color: K.CINZA, align: 'center', charSpacing: 3 });
      if (d.comparar_com) { var a2 = num(resolver(conj, d.comparar_com)); sl.addText('contra ' + (moeP ? moeda(a2, true) : (perc ? pc(a2) : inteiro(a2))) + ' ' + setaTexto(v, a2), { x: A.x, y: A.y + 3.15, w: A.w, h: 0.5, fontFace: K.TXT, fontSize: 18, color: v < a2 ? 'FF4052' : K.BRANCO, align: 'center' }); }
      return;
    }
    if (c.peca === 'anel') {
      var sh = num(resolver(conj, d.share)), vd = num(resolver(conj, d.vendas)), fi = num(resolver(conj, d.financiadas));
      var dados = vd != null && fi != null ? [fi, Math.max(0, vd - fi)] : [sh || 0, Math.max(0, 100 - (sh || 0))];
      sl.addChart(P.charts.DOUGHNUT, [{ name: 'Share', labels: ['Financiadas', vd != null ? 'Não financiadas' : 'Restante'], values: dados }],
        { x: A.x + 0.4, y: A.y, w: 4.6, h: 4.4, holeSize: 72, chartColors: [K.VERM, '333333'], showValue: false, showPercent: false, showLegend: false, dataBorder: { pt: 0, color: K.PRETO } });
      sl.addText(pc(sh), { x: A.x + 0.4, y: A.y + 1.7, w: 4.6, h: 0.9, fontFace: K.TIT, fontSize: 48, bold: true, color: K.BRANCO, align: 'center' });
      var linhas = [];
      if (vd != null) linhas.push({ text: inteiro(vd) + ' vendas', options: { fontSize: 36, bold: true, color: K.BRANCO, breakLine: true } });
      if (fi != null) linhas.push({ text: inteiro(fi) + ' financiadas', options: { fontSize: 36, bold: true, color: K.BRANCO, breakLine: true } });
      linhas.push({ text: 'share de ' + pc(sh), options: { fontSize: 22, color: 'FF4052', breakLine: true } });
      if (d.anterior) { var an = num(resolver(conj, d.anterior)); linhas.push({ text: 'antes ' + pc(an) + ' ' + setaTexto(sh, an), options: { fontSize: 18, color: K.CINZA } }); }
      sl.addText(linhas, { x: A.x + 5.6, y: A.y + 0.6, w: A.w - 5.8, h: 3.2, fontFace: K.TIT, valign: 'middle' });
      return;
    }
    if (c.peca === 'linha_tempo') {
      var sa = resolver(conj, d.serie) || [], sb = d.serie_b ? (resolver(conj, d.serie_b) || []) : null;
      var med = Array.isArray(d.medidas) && d.medidas.indexOf('share') >= 0 ? 'share' : ((d.medidas || [])[0] || 'share');
      var cats = sa.map(function (m) { return m.rotulo || m.chave; });
      var linhaS = [{ name: sb ? rotuloDe(conj, d.serie) : (MEDIDA_NOME[med] || med), labels: cats, values: sa.map(function (m) { return num(m[med]) || 0; }) }];
      if (sb) linhaS.push({ name: rotuloDe(conj, d.serie_b), labels: cats, values: sb.map(function (m) { return num(m[med]) || 0; }) });
      var cod = fmtCod(med);
      var opLinha = { chartColors: sb ? [K.VERM, K.BRANCO] : [K.VERM], lineSize: 3, lineDataSymbol: 'circle', lineDataSymbolSize: 8, dataLabelFormatCode: cod, dataLabelPosition: 't',
        valAxisLabelFormatCode: med === 'share' ? FMT_PCT_EIXO : FMT_INT };
      var comCol = !sb && Array.isArray(d.medidas) && d.medidas.indexOf('vendas') >= 0 && med !== 'vendas';
      var h = A.h - 0.35;
      if (comCol) {
        // dois gráficos empilhados: o share (linha) em cima e as vendas (colunas) embaixo; os rótulos não se cruzam
        var hS = h * 0.52, hV = h - hS - 0.1;
        sl.addChart(P.charts.LINE, linhaS, Object.assign({}, base, opLinha, { h: hS, valAxisMinVal: 0, catAxisHidden: true, catAxisLineShow: false,
          showValAxisTitle: true, valAxisTitle: 'Share', valAxisTitleColor: K.CINZA, valAxisTitleFontSize: 11 }));
        sl.addChart(P.charts.BAR, [{ name: 'vendas', labels: cats, values: sa.map(function (m) { return m.vendas || 0; }) }],
          Object.assign({}, base, { y: A.y + hS + 0.1, h: hV, barDir: 'col', chartColors: ['5A5A5A'], barGapWidthPct: 60, dataLabelFormatCode: FMT_INT, dataLabelPosition: 'outEnd',
            valAxisLabelFormatCode: FMT_INT, valAxisMinVal: 0, showValAxisTitle: true, valAxisTitle: 'Vendas', valAxisTitleColor: K.CINZA, valAxisTitleFontSize: 11 }));
      } else {
        sl.addChart(P.charts.LINE, linhaS, Object.assign({}, base, opLinha, { h: h, showLegend: !!sb, legendPos: 'b', valAxisMinVal: 0 }));
      }
      return;
    }
    if (c.peca === 'barras') {
      var m2 = d.medida || 'vendas', a1 = (resolver(conj, d.serie) || []).slice(0, 8), b1 = d.serie_b ? (resolver(conj, d.serie_b) || []).slice(0, 8) : null;
      var labs = a1.map(function (it) { return nomeItem(it, nomes); });
      var ser = [{ name: b1 ? rotuloDe(conj, d.serie) : (MEDIDA_NOME[m2] || m2), labels: labs, values: a1.map(function (it) { return num(it[m2]) || 0; }) }];
      if (b1) ser.push({ name: rotuloDe(conj, d.serie_b), labels: labs, values: a1.map(function (it) { var o = b1.filter(function (q) { return String(q.chave) === String(it.chave); })[0]; return o ? (num(o[m2]) || 0) : 0; }) });
      var cod2 = fmtCod(m2), dB = b1 ? {} : destaquesBarras(a1, m2, c.destaque, c);
      // 1 série: cor por barra (vermelho = destaque, com todas as empatadas no maior valor; as outras, cinza-claro)
      var cores = b1 ? [K.VERM, K.BRANCO] : a1.map(function (it) { return dB[String(it.chave)] ? K.VERM : 'BDBDBD'; }).concat(a1.length === 1 ? ['BDBDBD'] : []);
      sl.addChart(P.charts.BAR, ser, Object.assign({}, base, { barDir: 'col', barGrouping: 'clustered', barGapWidthPct: 50, chartColors: cores,
        dataLabelFormatCode: cod2, valAxisLabelFormatCode: m2 === 'share' ? FMT_PCT_EIXO : FMT_INT, valAxisMinVal: 0, showLegend: !!b1, legendPos: 'b' }));
      return;
    }
    if (c.peca === 'comparativo') {
      var A1 = resolver(conj, d.a) || {}, B1 = resolver(conj, d.b) || {}, meds = Array.isArray(d.medidas) && d.medidas.length ? d.medidas : ['vendas', 'share'];
      var nA = rotuloDe(conj, d.a) || 'A', nB = rotuloDe(conj, d.b) || 'B', larg = A.w / meds.length;
      meds.forEach(function (m, i) {
        var cd = fmtCod(m);
        sl.addChart(P.charts.BAR, [{ name: MEDIDA_NOME[m] || m, labels: [nA, nB], values: [num(A1[m]) || 0, num(B1[m]) || 0] }],
          Object.assign({}, base, { x: A.x + i * larg, w: larg - 0.2, barDir: 'col', chartColors: (function () { var dc = listaDestaques(c) || (c.destaque ? (function () { var o = {}; o[c.destaque] = true; return o; })() : { a: true }); return [dc.a ? K.VERM : K.BRANCO, dc.b ? K.VERM : K.BRANCO]; })(), varyColors: true,
            dataLabelFormatCode: cd, valAxisLabelFormatCode: cd, valAxisMinVal: 0, showTitle: true, title: String(MEDIDA_NOME[m] || m).toUpperCase(), titleColor: K.CINZA, titleFontFace: K.TXT, titleFontSize: 14, valAxisHidden: true, valGridLine: { style: 'none' } }));
      });
      return;
    }
    if (c.peca === 'podio' || c.peca === 'tabela') {
      var its2 = (resolver(conj, d.serie) || []).slice(0, 6), dR = destaquesRanking(its2, c.peca === 'podio' ? null : c.destaque, c);
      var cols = c.peca === 'podio' ? ['vendas', 'financiadas', 'share'] : ((Array.isArray(d.colunas) && d.colunas.length ? d.colunas : ['vendas', 'financiadas', 'share']).filter(function (k) { return COLUNA_NOME[k]; }));
      if (c.peca === 'podio' && d.medida === 'sem_financiamento') cols = ['vendas', 'financiadas', 'sem_financiamento', 'share'];
      var cab = { fill: { color: K.ESCURO }, color: K.CINZA, fontFace: K.TXT, fontSize: 13, bold: true };
      var rows = [[{ text: c.peca === 'podio' ? 'Posição' : '', options: cab }].concat(cols.map(function (k) { return { text: COLUNA_NOME[k], options: Object.assign({ align: 'right' }, cab) }; }))];
      its2.forEach(function (it, i) {
        var dest = !!dR[String(it.chave)];
        var op = { fontFace: K.TXT, fontSize: 16, color: dest ? 'FF4052' : K.BRANCO, bold: dest, fill: { color: K.PRETO }, lang: 'pt-BR' };
        rows.push([{ text: (c.peca === 'podio' ? (it.posicao || i + 1) + 'º  ' : '') + nomeItem(it, nomes) + (it.empatado ? '  (empate)' : ''), options: op }]
          .concat(cols.map(function (k) { return { text: fmt(k, it[k], true), options: Object.assign({}, op, { align: 'right' }) }; })));
      });
      sl.addTable(rows, { x: A.x, y: A.y, w: A.w, colW: [A.w - cols.length * 1.7].concat(cols.map(function () { return 1.7; })), border: { type: 'solid', pt: 0.5, color: '333333' }, rowH: 0.55 });
      if (c.peca === 'podio' && its2.filter(function (i) { return i.empatado; }).length >= 2) sl.addText('Desempate pelo maior share.', { x: A.x, y: A.y + 0.55 * (rows.length) + 0.15, w: A.w, h: 0.4, fontFace: K.TXT, fontSize: 14, color: K.CINZA });
    }
  }

  // ------------------------------------------------------------------ microfone: o mesmo jeito da Brabus IA
  // (toque para falar, toque de novo para enviar; Enter/Espaço envia, Esc cancela; mínimo 1 s, envio sozinho aos 60 s)
  var MAX_GRAVACAO_MS = 60000, MIN_GRAVACAO_MS = 1000, CHAVE_DICA = 'nx.br.voz.dicaVista';
  function Microfone(tela) {
    this.tela = tela; this.estado = 'repouso'; this.indisponivel = null; this.porPermissao = false; this.iniciando = false;
    this.rec = null; this.stream = null; this.partes = []; this.atalhoEm = 0;
    var self = this;
    this.btn = tela.raiz.querySelector('.brMic');
    var motivo = !window.isSecureContext ? 'O pedido por voz precisa de conexão segura (https).'
      : (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') ? 'Este navegador não dá acesso ao microfone. Use o campo de texto.'
      : (typeof window.MediaRecorder === 'undefined') ? 'Este navegador não grava áudio. Use o campo de texto.' : null;
    if (motivo) this.bloquear(motivo, false, false); else this.observarPermissao();
    this.teclas = function (e) { self.atalhos(e); };
    document.addEventListener('keydown', this.teclas, true);
    this.setEstado('repouso');
    this.dicaPrimeiraVez();
  }
  Microfone.prototype.mime = function () {
    var MR = window.MediaRecorder, op = ['audio/webm;codecs=opus', 'audio/mp4'];
    for (var i = 0; i < op.length; i++) { try { if (MR.isTypeSupported && MR.isTypeSupported(op[i])) return op[i]; } catch (e) {} }
    return '';
  };
  Microfone.prototype.atualizarBotao = function () {
    var b = this.btn, gravando = this.estado === 'ouvindo';
    var rot = this.indisponivel ? 'Pedido por voz indisponível' : (gravando ? 'Enviar pedido por voz' : 'Pedir por voz');
    b.classList.toggle('brMicGravando', gravando);
    b.setAttribute('aria-disabled', this.indisponivel ? 'true' : 'false');
    b.setAttribute('aria-pressed', gravando ? 'true' : 'false');
    b.setAttribute('aria-label', this.indisponivel ? rot + ': ' + this.indisponivel : rot);
    b.title = this.indisponivel || (gravando ? 'Enviar pedido (Enter) · Esc cancela' : 'Toque para falar, toque de novo para enviar');
  };
  Microfone.prototype.setEstado = function (e) {
    this.estado = e;
    var box = this.tela.raiz.querySelector('.brVoz'), st = this.tela.raiz.querySelector('.brVozStatus');
    box.hidden = e !== 'ouvindo';
    this.tela.raiz.classList.toggle('brGravando', e === 'ouvindo');
    st.textContent = '';
    if (e === 'ouvindo') {
      st.appendChild(document.createTextNode('Gravando… toque em '));
      var s = document.createElement('span'); s.className = 'brVozSeta'; s.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg>'; st.appendChild(s);
      st.appendChild(document.createTextNode(' para enviar'));
    }
    this.atualizarBotao();
  };
  Microfone.prototype.aviso = function (msg) {
    var a = this.tela.raiz.querySelector('.brVozAviso'); a.textContent = msg; a.hidden = false;
    clearTimeout(this.avisoT); this.avisoT = setTimeout(function () { a.hidden = true; a.textContent = ''; }, 6000);
  };
  Microfone.prototype.bloquear = function (msg, porPermissao, avisar) { this.indisponivel = msg; this.porPermissao = !!porPermissao; this.atualizarBotao(); if (avisar) this.aviso(msg); };
  Microfone.prototype.observarPermissao = function () {
    var self = this;
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') return;
    navigator.permissions.query({ name: 'microphone' }).then(function (st) {
      var aplica = function () {
        if (st.state === 'denied') self.bloquear('Permissão do microfone negada. Libere o microfone nas configurações do navegador.', true, false);
        else if (self.porPermissao) { self.indisponivel = null; self.porPermissao = false; self.atualizarBotao(); }
      };
      aplica(); st.onchange = aplica;
    }, noop);
  };
  Microfone.prototype.dicaPrimeiraVez = function () {
    if (this.indisponivel) return;
    var visto = true; try { visto = localStorage.getItem(CHAVE_DICA) === '1'; } catch (e) {}
    if (visto) return;
    var d = this.tela.raiz.querySelector('.brMicDica'); if (!d) return;   /* painel_v1: o balão saiu; a orientação está no campo */
    d.hidden = false;
    try { localStorage.setItem(CHAVE_DICA, '1'); } catch (e) {}
    this.dicaT = setTimeout(function () { d.hidden = true; }, 4000);
  };
  Microfone.prototype.atalhos = function (e) {
    if (this.estado !== 'ouvindo' || !this.rec) return;
    var k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'Spacebar' || k === 'Escape' || k === 'Esc') {
      e.preventDefault(); e.stopPropagation(); this.atalhoEm = Date.now();
      this.parar(k === 'Escape' || k === 'Esc');
    }
  };
  Microfone.prototype.clicar = function (e) {
    var d = this.tela.raiz.querySelector('.brMicDica'); if (d) d.hidden = true; clearTimeout(this.dicaT);   /* painel_v1 */
    if (e && e.detail === 0 && Date.now() - this.atalhoEm < 500) return;
    if (this.indisponivel) { this.aviso(this.indisponivel); return; }
    if (this.iniciando || this.estado === 'pensando') return;
    if (this.estado === 'ouvindo') { this.parar(false); return; }
    this.iniciar();
  };
  Microfone.prototype.iniciar = function () {
    var self = this, tela = this.tela;
    this.iniciando = true;
    tela.pausar(); tela.prepararPlayers();   // dentro do toque: libera a voz da resposta no iPhone
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      self.iniciando = false;
      if (tela.morto) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      var mime = self.mime(), rec;
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); } catch (e) { mime = ''; rec = new MediaRecorder(stream); }
      self.stream = stream; self.rec = rec; self.partes = []; self.descartar = false; self.inicio = Date.now();
      rec.ondataavailable = function (e) { if (e.data && e.data.size) self.partes.push(e.data); };
      rec.onstop = function () { self.finalizar(rec, mime); };
      rec.start(250);
      self.setEstado('ouvindo');
      var tempo = tela.raiz.querySelector('.brVozTempo');
      var relogio = function () { var s = Math.floor((Date.now() - self.inicio) / 1000); tempo.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2) + ' / 1:00'; };
      relogio(); self.relogio = setInterval(relogio, 250);
      self.timer = setTimeout(function () { self.parar(false); }, MAX_GRAVACAO_MS);
    }, function (err) {
      self.iniciando = false;
      var n = err && err.name;
      if (n === 'NotAllowedError' || n === 'SecurityError') self.bloquear('Permissão do microfone negada. Libere o microfone nas configurações do navegador para pedir por voz.', true, true);
      else if (n === 'NotFoundError' || n === 'OverconstrainedError') self.bloquear('Nenhum microfone encontrado neste dispositivo.', false, true);
      else self.aviso('Não consegui acessar o microfone agora. Tente de novo.');
    });
  };
  Microfone.prototype.soltar = function () { if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); }); this.stream = null; };
  Microfone.prototype.parar = function (descartar) {
    var rec = this.rec; if (!rec) return;
    clearTimeout(this.timer); clearInterval(this.relogio);
    this.descartar = !!descartar; this.duracao = Date.now() - this.inicio;
    if (!this.descartar && this.duracao >= MIN_GRAVACAO_MS) this.setEstado('pensando');
    try { if (rec.state !== 'inactive') rec.stop(); else this.finalizar(rec, ''); } catch (e) { this.finalizar(rec, ''); }
    this.soltar();
  };
  Microfone.prototype.pararSeGravando = function (descartar) { if (this.rec) this.parar(descartar); };
  Microfone.prototype.finalizar = function (rec, mime) {
    var self = this;
    if (this.rec !== rec) return;
    this.rec = null;
    var partes = this.partes; this.partes = [];
    if (this.descartar) { this.setEstado('repouso'); return; }
    if (this.duracao < MIN_GRAVACAO_MS) { this.setEstado('repouso'); this.aviso('Gravação muito curta. Fale por pelo menos 1 segundo.'); return; }
    var tipo = rec.mimeType || mime || (partes[0] && partes[0].type) || 'audio/webm';
    var blob = new Blob(partes, { type: tipo });
    if (!blob.size) { this.setEstado('repouso'); this.aviso('Não captei nenhum áudio. Tente de novo.'); return; }
    var leitor = new FileReader();
    leitor.onload = function () {
      self.setEstado('repouso');
      provider.uso('microfone');
      self.tela.pedir({ audio_base64: String(leitor.result), audio_mime: tipo }, '');
    };
    leitor.onerror = function () { self.setEstado('repouso'); self.aviso('Não consegui ler a gravação. Tente de novo.'); };
    leitor.readAsDataURL(blob);
  };
  Microfone.prototype.destruir = function () { document.removeEventListener('keydown', this.teclas, true); if (this.rec) this.parar(true); else this.soltar(); clearTimeout(this.dicaT); };

  Tela.prototype.destruir = function () {
    this.morto = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.sessao && this.sessao.ctrl) { try { this.sessao.ctrl.abort(); } catch (e) {} }
    this.pararAudio();
    if (this.players) this.players.forEach(function (p) { try { p.pause(); p.src = ''; } catch (e) {} });
    if (this.camadaRm) this.camadaRm.sair();
    if (this.voz) this.voz.destruir();
    if (this.palco3d) this.palco3d.destruir();
    window.removeEventListener('resize', this.aoRedimensionar);
    if (this.ro) this.ro.disconnect();
  };

  // ------------------------------------------------------------------ página (rota #/resultado-mes)
  var aberta = null;
  function fecharTudo(navegar) {
    if (aberta) { aberta.tela && aberta.tela.destruir(); if (aberta.raiz.parentNode) aberta.raiz.parentNode.removeChild(aberta.raiz); }
    aberta = null; document.body.classList.remove('brAberto');
    window.removeEventListener('hashchange', aoTrocarRota);
    if (navegar && window.NX_ROUTER) window.NX_ROUTER.navigate('landing');
  }
  function aoTrocarRota() { if (!/^#\/resultado-mes/.test(location.hash)) fecharTudo(false); }

  window.NX_BRABUS_RESULTADOS_PAGE = {
    // opcoes.modo: '3d' | '2d' (escolha explícita; sem ela, a tela decide pelo aparelho)
    render: function (outlet, opcoes) {
      fecharTudo(false);
      var ctxAbrir = window.NX_AUTH_CORE && window.NX_AUTH_CORE.getContext();
      // MASTER em homologação ou no desenvolvimento local: sempre a v2, que abre calada. A versão original responde e fala
      // sozinha ao abrir, então não entra nem se a v2 falhar: o erro sobe e o portal mostra o aviso dele.
      var ambiente = window.NX_ENVIRONMENT && window.NX_ENVIRONMENT.name;
      if (ctxAbrir && ctxAbrir.isMaster === true && !(opcoes && opcoes.classico) &&
          (ambiente === 'AUTHORIZED_HOMOLOGATION' || ambiente === 'LOCAL_DEV')) {
        if (!window.NX_BRABUS_V2) return Promise.reject(new Error('O Brabus Resultados não carregou.'));
        if (outlet) outlet.innerHTML = '<div class="nxPlaceholder"><p>Brabus Resultados aberto em tela cheia.</p><a class="nxDeferredHome" href="#/landing">Voltar para o início</a></div>';
        return window.NX_BRABUS_V2.abrir({
          aoFechar: function () { if (window.NX_ROUTER) window.NX_ROUTER.navigate('landing'); }
        });
      }
      if (ctxAbrir && ctxAbrir.isMaster === true && window.NX_BRABUS_AGENTE && !(opcoes && opcoes.classico)) {
        if (outlet) outlet.innerHTML = '<div class="nxPlaceholder"><p>Brabus Resultados aberto em tela cheia.</p><a class="nxDeferredHome" href="#/landing">Voltar para o início</a></div>';
        return window.NX_BRABUS_AGENTE.abrir({
          aoFechar: function () { if (window.NX_ROUTER) window.NX_ROUTER.navigate('landing'); },
          aoOutro: function (texto) {
            window.NX_BRABUS_AGENTE.fechar();
            window.NX_BRABUS_RESULTADOS_PAGE.render(outlet, { classico: true, pedido: texto });
          }
        });
      }
      if (outlet) outlet.innerHTML = '<div class="nxPlaceholder"><p>Brabus Resultados aberto em tela cheia.</p><a class="nxDeferredHome" href="#/landing">Voltar para o início</a></div>';
      var raiz = document.createElement('div');
      raiz.className = 'brOverlay'; raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-modal', 'true'); raiz.setAttribute('aria-label', 'Brabus Resultados');
      document.body.appendChild(raiz); document.body.classList.add('brAberto');
      aberta = { raiz: raiz, tela: null };
      window.addEventListener('hashchange', aoTrocarRota);
      raiz.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !(aberta && aberta.tela && aberta.tela.voz && aberta.tela.voz.estado === 'ouvindo')) fecharTudo(true); });
      var tela = new Tela(raiz, Object.assign({ aoFechar: function () { fecharTudo(true); } }, opcoes || {}));
      aberta.tela = tela;       tela.montar();
      if (opcoes && opcoes.pedido) tela.pedir({ texto: opcoes.pedido }, opcoes.pedido);
      if (window.NX_BR_ABRIR_MES) {
        window.NX_BR_ABRIR_MES = false;
      }
      window.NX_BR_ATUAL = tela;   // inspeção (tempos, fps) — sem dados além do que a tela já mostra
      return Promise.resolve();
    },
    fechar: function () { fecharTudo(false); }
  };
})();
