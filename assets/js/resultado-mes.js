/* PORTAL-NEXT V2 — Resultado do Mês (21/12/2026).
   Apresentação curta, visual (three.js) e com legendas sobre o resultado do GRUPO no mês: do dia 1 até a
   última importação, comparada ao mesmo período do mês anterior. Os números e as frases vêm prontos da
   função do servidor "resultado-mes" (o banco calcula os fatos; a tela não faz conta de negócio): esta tela
   só anima o que recebe. Sem número fixo no código.
   - Linha do tempo pelas legendas (inicio_ms/fim_ms); com áudio, segue o áudio (audio_inicio_ms + currentTime).
   - Versão 2D com os mesmos números e o mesmo tempo: menos movimento, sem WebGL, aparelho fraco, menos de
     40 quadros por segundo nos 2 primeiros segundos, ou escolha da pessoa.
   - Depois da apresentação: perguntas (atalhos + pergunta livre), respondidas pela mesma função.
   - three.js r160 servido pelo Portal (vendor/three-0.160.0), baixado só quando a apresentação abre. */
(function () {
  'use strict';

  var BASE_JS = (document.currentScript && document.currentScript.src) ? new URL('./', document.currentScript.src).href : 'assets/js/';
  var THREE_URL = BASE_JS + 'vendor/three-0.160.0/three.module.min.js';
  var LOGO_URL = new URL('../images/brabus-logo.png', BASE_JS).href;
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var LOJA_NOME = { 'ABC': 'ABC', 'ALPHAVILLE': 'Alphaville', 'ANALIA FRANCO': 'Anália Franco', 'BANDEIRANTES': 'Bandeirantes',
    'BARRA FUNDA': 'Barra Funda', 'EUROPA': 'Europa', 'GASTAO': 'Gastão', 'NACOES': 'Nações' };
  var DEP_NOME = { NOVOS: 'Novos', SEMINOVOS: 'Seminovos' };
  var FIM_EXTRA_MS = 1200;          // a voz não fala no encerramento: logo e, 1,2 s depois da última frase, Repetir/Fechar/perguntas
  var QUEDA_FPS = 40;               // abaixo disso nos 2 primeiros segundos: versão 2D

  // ------------------------------------------------------------------ utilitários
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pc(v) {
    if (v == null || isNaN(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (r === Math.round(r) ? String(Math.round(r)) : r.toFixed(1).replace('.', ',')) + '%';
  }
  function inteiro(v) { return Math.round(v || 0).toLocaleString('pt-BR'); }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function suave(x) { x = clamp01(x); return x * x * (3 - 2 * x); }
  function saida(x) { x = clamp01(x); return 1 - Math.pow(1 - x, 3); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lojaNome(k) { return LOJA_NOME[k] || (k ? k.charAt(0) + k.slice(1).toLowerCase() : ''); }
  function dataCurta(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; }
  function diasNoMes(iso) { var d = new Date(+iso.slice(0, 4), +iso.slice(5, 7), 0); return d.getDate(); }
  function ambiente() { return (window.NX_ENVIRONMENT && window.NX_ENVIRONMENT.name === 'AUTHORIZED_PRODUCTION') ? 'producao' : 'homolog'; }
  function reduzMovimento() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function temWebGL() {
    try { var c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
    catch (e) { return false; }
  }
  function aparelhoFraco() {
    var mem = navigator.deviceMemory, nucleos = navigator.hardwareConcurrency;
    return (mem && mem < 3) || (nucleos && nucleos < 4);
  }

  // ------------------------------------------------------------------ transporte (função do servidor)
  function classifica(code, status) {
    if (code === '42501' || status === 403) return 'PERMISSION_DENIED';
    if (status === 401) return 'SESSION_EXPIRED';
    if (status === 429 || code === '54000') return 'LIMIT';
    if (status === 400 || status === 404 || code === '22023' || code === 'P0002') return 'VALIDATION';
    return 'BACKEND_ERROR';
  }
  function chamar(body) {
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) return Promise.reject({ state: 'BACKEND_ERROR', message: 'Configuração real ausente neste ambiente.' });
    if (!window.NX_AUTH || typeof window.NX_AUTH.getAccessToken !== 'function') return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão indisponível.' });
    return window.NX_AUTH.getAccessToken().then(function (token) {
      if (!token) return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão expirada.' });
      return fetch(cfg.supabaseUrl + '/functions/v1/resultado-mes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': cfg.supabasePublishableKey, 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(body || {})
      }).then(function (resp) {
        return resp.json().catch(function () { return null; }).then(function (b) {
          if (!resp.ok) {
            var st = classifica(b && b.code, resp.status);
            if (st === 'SESSION_EXPIRED' && window.NX_AUTH_CORE && window.NX_AUTH_CORE.reportSessionExpired) window.NX_AUTH_CORE.reportSessionExpired();
            var msg = (st === 'VALIDATION' || st === 'LIMIT' || st === 'PERMISSION_DENIED') && b && (b.message || b.erro) ? (b.message || b.erro)
              : 'Não foi possível carregar agora. Tente novamente.';
            return Promise.reject({ state: st, message: msg });
          }
          return b;
        });
      }, function () { return Promise.reject({ state: 'BACKEND_ERROR', rede: true, message: 'Sem conexão. Confira o sinal e tente de novo.' }); });
    });
  }
  var provider = {
    atual: function () { return chamar({ acao: 'atual', ambiente: ambiente() }); },
    pergunta: function (dados) { return chamar(Object.assign({ acao: 'pergunta', ambiente: ambiente() }, dados)); },
    uso: function (edicaoId, evento) { return chamar({ acao: 'uso', ambiente: ambiente(), edicao_id: edicaoId, evento: evento }).catch(function () { /* uso não trava a tela */ }); }
  };

  // ------------------------------------------------------------------ legendas em trechos (no máximo 2 linhas no celular)
  // Frase longa é mostrada em trechos, quebrando em vírgula/dois-pontos; o tempo de cada palavra é proporcional.
  function trechos(leg) {
    var palavras = String(leg.texto || '').split(/\s+/).filter(Boolean);
    var n = palavras.length || 1, dur = Math.max(1, leg.fim_ms - leg.inicio_ms);
    var grupos = [], atual = [], tam = 0, LIM = 58;
    palavras.forEach(function (p, i) {
      atual.push(i); tam += p.length + 1;
      var quebra = /[,:;]$/.test(p) && tam > 26;
      if ((quebra || tam > LIM) && i < palavras.length - 1) { grupos.push(atual); atual = []; tam = 0; }
    });
    if (atual.length) grupos.push(atual);
    return grupos.map(function (g) {
      return { palavras: g.map(function (i) { return { texto: palavras[i], t: leg.inicio_ms + dur * i / n }; }),
               inicio: leg.inicio_ms + dur * g[0] / n, fim: leg.inicio_ms + dur * (g[g.length - 1] + 1) / n };
    });
  }
  function tempoDaPalavra(leg, regex, padrao) {   // instante (ms) em que uma palavra-chave é dita (sem áudio: proporcional)
    var ps = String(leg.texto || '').split(/\s+/), i;
    for (i = 0; i < ps.length; i++) if (regex.test(ps[i])) return leg.inicio_ms + (leg.fim_ms - leg.inicio_ms) * i / ps.length;
    return leg.inicio_ms + (leg.fim_ms - leg.inicio_ms) * (padrao == null ? 0.4 : padrao);
  }

  // ------------------------------------------------------------------ 3D (three.js): fundo e as 8 lojas
  function Palco3D(canvas, lojas, vencedora) {
    this.canvas = canvas; this.lojas = lojas; this.vencedora = vencedora; this.ok = false; this.rotulos = [];
  }
  Palco3D.prototype.iniciar = function () {
    var self = this;
    return import(THREE_URL).then(function (THREE) {
      self.T = THREE;
      var r = new THREE.WebGLRenderer({ canvas: self.canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      r.setClearColor(0x000000, 0);
      self.r = r;
      self.cena = new THREE.Scene();
      self.cena.fog = new THREE.Fog(0x000000, 14, 34);
      self.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
      self.cena.add(new THREE.AmbientLight(0xffffff, 0.55));
      var luz = new THREE.DirectionalLight(0xffffff, 1.4); luz.position.set(4, 9, 7); self.cena.add(luz);
      var luzV = new THREE.PointLight(0xe0182d, 18, 14); luzV.position.set(0, 4, 3); self.cena.add(luzV); self.luzV = luzV;
      // fundo: poeira fina vermelha e branca, quase parada (estilo do filme)
      var n = 420, pos = new Float32Array(n * 3), cor = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 40; pos[i * 3 + 1] = Math.random() * 16 - 3; pos[i * 3 + 2] = -Math.random() * 30 + 4;
        var vermelho = Math.random() < 0.18;
        cor[i * 3] = vermelho ? 0.88 : 0.7; cor[i * 3 + 1] = vermelho ? 0.09 : 0.7; cor[i * 3 + 2] = vermelho ? 0.18 : 0.72;
      }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cor, 3));
      self.poeira = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.05, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }));
      self.cena.add(self.poeira);
      // chão: grade escura com a linha vermelha do horizonte
      var grade = new THREE.GridHelper(60, 60, 0x2a2a2a, 0x161616); grade.position.y = 0; self.cena.add(grade); self.grade = grade;
      var linha = new THREE.Mesh(new THREE.PlaneGeometry(60, 0.03), new THREE.MeshBasicMaterial({ color: 0xe0182d }));
      linha.rotation.x = -Math.PI / 2; linha.position.set(0, 0.01, -6); self.cena.add(linha);
      // as 8 lojas: cena própria, desenhada por cima do fundo com câmera ORTOGRÁFICA de frente — assim o tamanho
      // de cada barra na tela é exatamente proporcional ao número (sem a perspectiva aumentar as da ponta).
      // O volume vem de girar cada prisma em torno do próprio comprimento, o que não muda o comprimento na tela.
      self.cenaLojas = new THREE.Scene();
      self.cenaLojas.add(new THREE.AmbientLight(0xffffff, 0.62));
      var luzL = new THREE.DirectionalLight(0xffffff, 1.5); luzL.position.set(-3, 6, 9); self.cenaLojas.add(luzL);
      var luzV2 = new THREE.PointLight(0xff3344, 10, 9); self.cenaLojas.add(luzV2); self.luzV2 = luzV2;
      self.camO = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
      self.grupoLojas = new THREE.Group(); self.cenaLojas.add(self.grupoLojas);
      var max = Math.max.apply(null, self.lojas.map(function (l) { return l.vendas; }).concat([1]));
      self.colunas = self.lojas.map(function (l) {
        var venc = l.chave === self.vencedora;
        var mat = new THREE.MeshStandardMaterial({ color: venc ? 0xe0182d : 0xf2f2f2, roughness: 0.38, metalness: 0.1,
          emissive: venc ? 0x5a0610 : 0x111111 });
        var m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1, 0.9), mat);
        m.userData = { frac: l.vendas / max, alvo: 4 * l.vendas / max, loja: l };
        m.scale.y = 0.001; m.position.y = 0.0005; self.grupoLojas.add(m);
        return m;
      });
      self.layout(false);
      self.ok = true;
      return self;
    });
  };
  // Enquadramento das lojas (câmera ortográfica): computador = 8 colunas em linha, com margem de 6% de cada lado;
  // celular (retrato) = 8 barras deitadas, empilhadas, nome à esquerda e número na ponta.
  Palco3D.prototype.layout = function (celular) {
    if (!this.colunas) return;
    this.celular = celular;
    var n = this.colunas.length, asp = this.aspecto || 1.7, self = this, hw, hh;
    if (!celular) {
      this.gap = 1.5;
      var largura = (n - 1) * this.gap + 1.25;              // 1,25 = largura do prisma girado na tela
      hw = largura / (2 * 0.88); hh = hw / asp;               // 6% de margem de cada lado
      this.alt = 0.98 * hh;                                   // a maior coluna vai de 74% a ~25% da altura da tela
      this.cx = 0; this.cy = 0.48 * hh;
    } else {
      this.gap = 1.0;
      var pilha = (n - 1) * this.gap + 0.7;
      hh = pilha / (2 * 0.5); hw = hh * asp;                  // a pilha ocupa metade da altura
      this.alt = 0.41 * 2 * hw;                               // a maior barra vai de 33% a 74% da largura
      this.cx = 0.34 * hw; this.cy = ((n - 1) * this.gap) / 2 + 0.06 * hh;
    }
    this.hw = hw; this.hh = hh;
    var o = this.camO; o.left = -hw; o.right = hw; o.top = hh; o.bottom = -hh; o.updateProjectionMatrix();
    o.position.set(this.cx, this.cy, 20); o.lookAt(this.cx, this.cy, 0);
    this.colunas.forEach(function (m, i) {
      m.userData.alvo = self.alt * m.userData.frac;
      if (celular) {
        m.rotation.set(0.55, 0, -Math.PI / 2, 'XYZ'); m.scale.set(0.5, 0.001, 0.5);
        m.userData.y0 = (n - 1 - i) * self.gap; m.userData.x0 = 0;
        m.position.set(0, m.userData.y0, 0);
      } else {
        m.rotation.set(0, 0.6, 0, 'XYZ'); m.scale.set(1, 0.001, 1);
        m.position.set((i - (n - 1) / 2) * self.gap, 0, 0);
      }
    });
  };
  Palco3D.prototype.tamanho = function (w, h) {
    if (!this.ok) return;
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.aspecto = w / h;
    this.layout(w / h < 0.9);
  };
  // modo: 'fundo' (só poeira e chão) ou 'lojas' (p = progresso da cena 0..1)
  Palco3D.prototype.desenhar = function (modo, p, tempo) {
    if (!this.ok) return;
    var cel = this.celular, self = this;
    this.poeira.rotation.y = tempo * 0.00002;
    this.poeira.position.y = Math.sin(tempo * 0.0003) * 0.15;
    // fundo em perspectiva (o mesmo em todas as cenas)
    this.cam.position.set(Math.sin(tempo * 0.00012) * 1.2, 3.2, 12);
    this.cam.lookAt(0, 2.2, -4);
    this.r.autoClear = true;
    this.r.render(this.cena, this.cam);
    if (modo !== 'lojas') return;
    this.colunas.forEach(function (m, i) {
      var ini = 0.04 + i * 0.045, k = saida((p - ini) / 0.32), tam = Math.max(0.001, m.userData.alvo * k);
      m.scale.y = tam;
      if (cel) m.position.set(m.userData.x0 + tam / 2, m.userData.y0, 0);
      else m.position.y = tam / 2;
    });
    var venc = this.colunas.filter(function (m) { return m.userData.loja.chave === self.vencedora; })[0];
    var foco = suave((p - 0.45) / 0.45);
    if (venc) {
      if (cel) this.luzV2.position.set(venc.scale.y + 0.6, venc.userData.y0 + 0.8, 2.5);
      else this.luzV2.position.set(venc.position.x + 0.8, venc.scale.y + 0.6, 2.5);
    }
    this.luzV2.intensity = 10 * foco;
    this.r.autoClear = false; this.r.clearDepth();
    this.r.render(this.cenaLojas, this.camO);
    this.r.autoClear = true;
  };
  // posição na tela (px) do começo e da ponta de cada barra, para os rótulos e para a conferência das medidas
  Palco3D.prototype.projetar = function (w, h) {
    if (!this.ok) return [];
    var T = this.T, cam = this.camO, cel = this.celular;
    return this.colunas.map(function (m) {
      var base = cel ? new T.Vector3(m.userData.x0, m.userData.y0, 0) : new T.Vector3(m.position.x, 0, 0);
      var topo = cel ? new T.Vector3(m.userData.x0 + m.scale.y, m.userData.y0, 0) : new T.Vector3(m.position.x, m.scale.y, 0);
      base.project(cam); topo.project(cam);
      return { loja: m.userData.loja, bx: (base.x + 1) / 2 * w, by: (1 - base.y) / 2 * h, tx: (topo.x + 1) / 2 * w, ty: (1 - topo.y) / 2 * h };
    });
  };
  Palco3D.prototype.destruir = function () {
    if (!this.ok) return;
    this.cena.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    this.r.dispose(); this.ok = false;
  };

  // ------------------------------------------------------------------ peças visuais (SVG/DOM)
  var RAIO = 54, CIRC = 2 * Math.PI * RAIO;
  function mostradorHtml(cls) {
    return '<div class="rmDial ' + (cls || '') + '"><svg viewBox="0 0 128 128" aria-hidden="true">' +
      '<circle class="rmDialFundo" cx="64" cy="64" r="' + RAIO + '"/>' +
      '<circle class="rmDialArco" cx="64" cy="64" r="' + RAIO + '" stroke-dasharray="' + CIRC.toFixed(1) + '" stroke-dashoffset="' + CIRC.toFixed(1) + '" transform="rotate(-90 64 64)"/>' +
      '</svg><div class="rmDialValor"><b data-v>0%</b><small data-l></small></div></div>';
  }
  function setDial(el, v, rotulo) {
    if (!el) return;
    var arco = el.querySelector('.rmDialArco');
    arco.setAttribute('stroke-dashoffset', (CIRC * (1 - clamp01((v || 0) / 100))).toFixed(1));
    el.querySelector('[data-v]').textContent = pc(v);
    if (rotulo != null) el.querySelector('[data-l]').textContent = rotulo;
  }

  // ------------------------------------------------------------------ a apresentação
  function Apresentacao(raiz, dados, opcoes) {
    this.raiz = raiz; this.d = dados; this.ed = dados.edicao; this.f = dados.edicao.fatos; this.op = opcoes || {};
    this.leg = (this.ed.legendas || []).slice().sort(function (a, b) { return a.inicio_ms - b.inicio_ms; });
    this.total = (this.leg.length ? this.leg[this.leg.length - 1].fim_ms : 3000) + FIM_EXTRA_MS;
    this.t = 0; this.tocando = false; this.cenaAtual = null; this.modo2d = false; this.fim = false;
    this.legTrechos = this.leg.map(trechos);
    this.lojas = Object.keys(this.f.lojas || {}).map(function (k) {
      var l = this.f.lojas[k];
      return { chave: k, nome: lojaNome(k), vendas: (l.atual || {}).vendas || 0, ant: (l.anterior || {}).vendas || 0, var: l.var_vendas || 0 };
    }, this);
    this.vencedora = this.f.explicacao && this.f.explicacao.loja_mais_cresceu;
  }
  Apresentacao.prototype.montar = function () {
    var self = this, ed = this.ed;
    this.raiz.innerHTML =
      '<div class="rmPalco" data-estado="inicio">' +
        '<canvas class="rmCanvas" aria-hidden="true"></canvas>' +
        '<div class="rmCena" aria-hidden="true"></div>' +
        '<div class="rmRotulos" aria-hidden="true"></div>' +
        '<div class="rmLegenda" aria-live="off"><p></p></div>' +
        '<div class="rmControles" role="group" aria-label="Controles da apresentação">' +
          '<button type="button" class="rmBtn" data-a="voltar" aria-label="Voltar à cena anterior" title="Voltar"><svg viewBox="0 0 24 24"><path d="M6 5v14M19 5l-9 7 9 7z"/></svg></button>' +
          '<button type="button" class="rmBtn rmBtnPrincipal" data-a="pausa" aria-label="Pausar" title="Pausar"><svg viewBox="0 0 24 24" data-i="pausa"><path d="M8 5v14M16 5v14"/></svg></button>' +
          '<button type="button" class="rmBtn" data-a="repetir" aria-label="Repetir do início" title="Repetir"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4"/></svg></button>' +
          '<button type="button" class="rmBtn" data-a="som" aria-label="Som" title="Som"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path data-som d="M16.5 8.5a5 5 0 0 1 0 7"/></svg></button>' +
          '<button type="button" class="rmBtn rmBtnTexto" data-a="modo" aria-label="Trocar entre 3D e 2D" title="3D ou 2D">2D</button>' +
        '</div>' +
        '<button type="button" class="rmFechar" data-a="fechar" aria-label="Fechar o Resultado do Mês"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '<div class="rmInicio">' +
          '<img class="rmLogo" src="' + LOGO_URL + '" alt="Grupo Brabus Mitsubishi">' +
          '<h1>Resultado do Mês</h1>' +
          '<p class="rmCorte">Números até a importação de ' + esc(dataCurta(ed.periodo && ed.periodo.importacao || ed.corte)) + '</p>' +
          '<button type="button" class="rmAssistir" data-a="assistir"><svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>Assistir</button>' +
          '<button type="button" class="rmLink" data-a="assistir2d">Ver sem animação</button>' +
        '</div>' +
        '<div class="rmFim" hidden></div>' +
      '</div>';
    this.palco = this.raiz.querySelector('.rmPalco');
    this.cenaEl = this.raiz.querySelector('.rmCena');
    this.rotulosEl = this.raiz.querySelector('.rmRotulos');
    this.legEl = this.raiz.querySelector('.rmLegenda p');
    this.canvas = this.raiz.querySelector('.rmCanvas');
    this.raiz.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b || !self.raiz.contains(b)) return;
      self.acao(b.getAttribute('data-a'), b);
    });
    this.audio = null;
    if (ed.audio_url) {
      this.audio = new Audio(); this.audio.preload = 'auto'; this.audio.src = ed.audio_url;
      this.audioInicio = ed.audio_inicio_ms || 0;
    }
    var som = this.raiz.querySelector('[data-a="som"]');
    if (!this.audio) { som.disabled = true; som.setAttribute('aria-label', 'Som: esta edição ainda não tem voz'); som.title = 'Esta edição ainda não tem voz'; som.classList.add('rmSemSom'); }
    this.aoRedimensionar = function () { self.redimensionar(); };
    window.addEventListener('resize', this.aoRedimensionar);
    // escolha do modo: 2D se a pessoa pediu, menos movimento, sem WebGL ou aparelho fraco
    var forca = this.op.modo;
    this.motivo2d = forca === '2d' ? 'escolha' : (forca === '3d' ? null : (reduzMovimento() ? 'menos_movimento' : (!temWebGL() ? 'sem_webgl' : (aparelhoFraco() ? 'aparelho_fraco' : null))));
    if (this.motivo2d) this.usar2d(this.motivo2d, true);
    else this.preparar3d();
    this.redimensionar();
    if (this.op.autoplay) this.comecar();   // atalho do Brabus Resultados: toca direto, sem a tela "Assistir"
  };
  Apresentacao.prototype.preparar3d = function () {
    var self = this;
    this.palco3d = new Palco3D(this.canvas, this.lojas, this.vencedora);
    this.pronto3d = this.palco3d.iniciar().then(function () { self.redimensionar(); }).catch(function (e) {
      console.error('[resultado-mes] 3D indisponível', e); self.usar2d('sem_webgl', true);
    });
  };
  Apresentacao.prototype.usar2d = function (motivo, silencioso) {
    this.modo2d = true; this.motivo2d = motivo;
    this.palco.classList.add('rm2d');
    var b = this.raiz.querySelector('[data-a="modo"]'); if (b) b.textContent = '3D';
    if (this.palco3d) { this.palco3d.destruir(); this.palco3d = null; }
    this.cenaAtual = null;   // remonta a cena atual no modo novo
    if (this.ed && !silencioso) provider.uso(this.ed.id, 'versao_2d');
    if (this.ed && silencioso && motivo !== 'escolha_inicial') { this.uso2dPendente = true; }
  };
  Apresentacao.prototype.usar3d = function () {
    if (!temWebGL()) return;
    this.modo2d = false; this.palco.classList.remove('rm2d');
    var b = this.raiz.querySelector('[data-a="modo"]'); if (b) b.textContent = '2D';
    this.cenaAtual = null; this.medindo = null; this.semQueda = true;   // escolha da pessoa: não cai sozinho para 2D
    this.preparar3d();
  };
  Apresentacao.prototype.redimensionar = function () {
    var w = this.palco.clientWidth, h = this.palco.clientHeight;
    this.celular = w < 700 || w / h < 0.9;
    this.palco.classList.toggle('rmCelular', this.celular);
    if (this.palco3d) this.palco3d.tamanho(w, h);
  };
  Apresentacao.prototype.acao = function (a) {
    if (a === 'assistir') { this.comecar(); }
    else if (a === 'assistir2d') { this.usar2d('escolha', false); this.comecar(); }
    else if (a === 'pausa') { this.tocando ? this.pausar() : this.tocar(); }
    else if (a === 'voltar') { this.voltar(); }
    else if (a === 'repetir') { this.repetir(); }
    else if (a === 'som') { if (this.audio) { this.audio.muted = !this.audio.muted; this.palco.classList.toggle('rmMudo', this.audio.muted); } }
    else if (a === 'modo') { this.modo2d ? this.usar3d() : this.usar2d('escolha', false); }
    else if (a === 'fechar') { if (this.op.aoFechar) this.op.aoFechar(); }
    else if (a === 'perguntas') { this.abrirPerguntas(); }
  };
  Apresentacao.prototype.comecar = function () {
    this.palco.setAttribute('data-estado', 'tocando');
    provider.uso(this.ed.id, 'abriu');
    if (this.uso2dPendente) { provider.uso(this.ed.id, 'versao_2d'); this.uso2dPendente = false; }
    this.medindo = this.modo2d || this.op.modo === '3d' ? null : { ini: null, quadros: 0 };
    this.t = 0; this.fim = false;
    this.tocar();
  };
  Apresentacao.prototype.tocar = function () {
    if (this.fim) return;
    this.tocando = true; this.ultimo = null; this.palco.classList.remove('rmPausado');
    this.setIcone(true);
    if (this.audio) {
      var alvo = (this.t - this.audioInicio) / 1000;
      if (alvo >= 0) { try { this.audio.currentTime = alvo; } catch (e) { /* ainda carregando */ } this.audio.play().catch(function () {}); }
    }
    this.loop();
  };
  Apresentacao.prototype.pausar = function () {
    this.tocando = false; this.palco.classList.add('rmPausado'); this.setIcone(false);
    if (this.audio) this.audio.pause();
  };
  Apresentacao.prototype.setIcone = function (tocando) {
    var b = this.raiz.querySelector('[data-a="pausa"]');
    b.setAttribute('aria-label', tocando ? 'Pausar' : 'Continuar'); b.title = tocando ? 'Pausar' : 'Continuar';
    b.innerHTML = tocando ? '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>';
  };
  Apresentacao.prototype.irPara = function (t) {
    this.t = Math.max(0, Math.min(t, this.total)); this.fim = false; this.cenaAtual = null;
    this.palco.setAttribute('data-estado', 'tocando'); this.raiz.querySelector('.rmFim').hidden = true;
    if (this.audio) { var a = (this.t - this.audioInicio) / 1000; if (a >= 0) { try { this.audio.currentTime = a; } catch (e) {} } else this.audio.pause(); }
    this.desenhar(performance.now());
  };
  Apresentacao.prototype.voltar = function () {
    var i = this.indice(this.t);
    var alvo = i < 0 ? 0 : (this.t - this.leg[i].inicio_ms > 1500 ? this.leg[i].inicio_ms : (i > 0 ? this.leg[i - 1].inicio_ms : 0));
    this.irPara(alvo);
    if (!this.tocando) this.tocar();
  };
  Apresentacao.prototype.repetir = function () {
    provider.uso(this.ed.id, 'repetiu');
    this.irPara(0); this.tocar();
  };
  Apresentacao.prototype.indice = function (t) {
    var i = -1; for (var k = 0; k < this.leg.length; k++) if (t >= this.leg[k].inicio_ms) i = k; return i;
  };
  Apresentacao.prototype.loop = function () {
    var self = this;
    if (this.raf) cancelAnimationFrame(this.raf);
    var passo = function (agora) {
      if (!self.tocando) { self.raf = null; return; }
      if (self.ultimo != null) {
        if (self.audio && !self.audio.paused && self.t >= self.audioInicio) self.t = self.audioInicio + self.audio.currentTime * 1000;
        else self.t += Math.min(agora - self.ultimo, 100);
        if (self.audio && self.audio.paused && self.t >= self.audioInicio && self.t < self.audioInicio + 500 && !self.audioTentou) { self.audioTentou = true; self.audio.currentTime = 0; self.audio.play().catch(function () {}); }
      }
      self.ultimo = agora;
      self.medirFps(agora);
      self.desenhar(agora);
      if (self.t >= self.total) { self.terminar(); return; }
      self.raf = requestAnimationFrame(passo);
    };
    this.raf = requestAnimationFrame(passo);
  };
  Apresentacao.prototype.medirFps = function (agora) {
    var m = this.medindo;
    if (!m || this.modo2d || !this.palco3d || !this.palco3d.ok || this.semQueda) return;
    if (m.ini == null) { m.ini = agora; m.quadros = 0; return; }
    m.quadros++;
    if (agora - m.ini >= 2000) {
      var fps = m.quadros * 1000 / (agora - m.ini);
      this.fpsMedido = Math.round(fps); this.medindo = null;
      if (fps < QUEDA_FPS) this.usar2d('lento', false);
    }
  };
  Apresentacao.prototype.terminar = function () {
    this.tocando = false; this.fim = true; this.setIcone(false);
    if (this.audio) this.audio.pause();
    provider.uso(this.ed.id, 'terminou');
    this.palco.setAttribute('data-estado', 'fim');
    this.legEl.innerHTML = '';
    if (this.op.aoTerminar) { this.op.aoTerminar(); return; }   // dentro do Brabus Resultados: volta para o campo de pedido
    this.mostrarFim();
  };

  // ------------------------------------------------------------------ desenho por quadro
  Apresentacao.prototype.desenhar = function (agora) {
    var t = this.t, i = this.indice(t), leg = this.leg[i];
    var cena = i < 0 ? 'abertura' : (t > this.leg[this.leg.length - 1].fim_ms + 250 ? 'encerramento' : (leg.cena || 'texto'));
    var chave = cena + ':' + i + ':' + (this.modo2d ? '2d' : '3d') + ':' + (this.celular ? 'c' : 'd');
    if (chave !== this.cenaAtual) { this.cenaAtual = chave; this.montarCena(cena, leg, i); }
    var p = leg ? clamp01((t - leg.inicio_ms) / Math.max(1, leg.fim_ms - leg.inicio_ms)) : clamp01(t / Math.max(1, (this.leg[0] || { inicio_ms: 1000 }).inicio_ms));
    if (this.atualizar) this.atualizar(t, p, leg);
    if (this.palco3d && this.palco3d.ok && !this.modo2d) {
      this.palco3d.desenhar(cena === 'lojas' ? 'lojas' : 'fundo', p, agora || 0);
      if (cena === 'lojas') this.rotulos3d(p);
    }
    this.legenda(t, i);
  };
  Apresentacao.prototype.legenda = function (t, i) {
    if (i < 0 || t > this.leg[i].fim_ms + 400) { if (this.legChave !== 'vazia') { this.legEl.innerHTML = ''; this.legChave = 'vazia'; } return; }
    var tr = this.legTrechos[i], j = 0;
    for (var k = 0; k < tr.length; k++) if (t >= tr[k].inicio) j = k;
    var chave = i + ':' + j;
    if (chave !== this.legChave) {
      this.legChave = chave;
      this.legEl.innerHTML = tr[j].palavras.map(function (w) { return '<span>' + esc(w.texto) + '</span>'; }).join(' ');
      this.legPal = tr[j].palavras; this.legSpans = this.legEl.querySelectorAll('span');
    }
    for (var w = 0; w < this.legPal.length; w++) {
      var dita = t >= this.legPal[w].t, atual = dita && (w === this.legPal.length - 1 || t < this.legPal[w + 1].t);
      this.legSpans[w].className = atual ? 'rmPalAtual' : (dita ? 'rmPalDita' : '');
    }
  };

  // cada cena: monta o DOM uma vez e define this.atualizar(t, p, leg)
  Apresentacao.prototype.montarCena = function (cena, leg, i) {
    var f = this.f, el = this.cenaEl, self = this, g = f.grupo || {}, ga = g.atual || {}, gb = g.anterior || {};
    var per = f.periodo || {}, ex = f.explicacao || {};
    var mesAtual = MESES[+String(per.fim || '').slice(5, 7) - 1] || '', mesAnt = MESES[+String(per.anterior_fim || '').slice(5, 7) - 1] || '';
    this.atualizar = null; this.rotulosEl.innerHTML = ''; el.className = 'rmCena rmCena_' + cena;
    this.palco.setAttribute('data-cena', cena);

    if (cena === 'abertura' || cena === 'encerramento') {
      el.innerHTML = '<div class="rmAbre"><img class="rmLogoGrande" src="' + LOGO_URL + '" alt=""><i class="rmLinha"></i>' +
        (cena === 'abertura' ? '<p class="rmMiudo">Números até a importação de ' + esc(dataCurta(per.importacao || per.fim)) + '</p>' : '') + '</div>';
      var linhaEl = el.querySelector('.rmLinha'), abre = el.querySelector('.rmAbre');
      this.atualizar = function (t, p) {
        var q = cena === 'abertura' ? clamp01(t / 900) : clamp01((t - self.leg[self.leg.length - 1].fim_ms) / 900);
        linhaEl.style.transform = 'scaleX(' + saida(q) + ')'; abre.style.opacity = String(saida(q * 1.6));
      };
      return;
    }
    if (cena === 'periodo') {
      var dias = diasNoMes(per.fim), ate = +String(per.fim).slice(8, 10), ticks = '';
      for (var d = 1; d <= dias; d++) ticks += '<i data-d="' + d + '"></i>';
      el.innerHTML = '<div class="rmPeriodo"><p class="rmMiudo">Resultado do mês · Grupo Brabus</p><h2 class="rmMes">' + esc(mesAtual) + '</h2>' +
        '<div class="rmRegua">' + ticks + '</div><p class="rmFaixa">1 a ' + ate + ' de ' + esc(mesAtual) + '</p></div>';
      var ts = el.querySelectorAll('.rmRegua i'), mes = el.querySelector('.rmMes');
      this.atualizar = function (t, p) {
        var acesos = Math.floor(saida(p * 1.35) * ate);
        for (var k = 0; k < ts.length; k++) ts[k].className = k < acesos ? 'rmAceso' : (k < ate ? '' : 'rmFuturo');
        mes.style.letterSpacing = lerp(0.12, 0.02, saida(p)) + 'em'; mes.style.opacity = String(saida(p * 3));
      };
      return;
    }
    if (cena === 'numeros') {
      el.innerHTML = '<div class="rmNumeros"><div class="rmPar"><div class="rmStat"><b data-n="v">0</b><span>vendas</span></div>' +
        '<div class="rmStat"><b data-n="f">0</b><span>financiadas</span></div></div>' +
        '<div class="rmShareGrande">' + mostradorHtml('rmDialVermelho rmDialGigante') + '</div></div>';
      var bv = el.querySelector('[data-n="v"]'), bf = el.querySelector('[data-n="f"]'), sg = el.querySelector('.rmShareGrande'), dial = sg.querySelector('.rmDial');
      var tShare = tempoDaPalavra(leg, /^share/i, 0.62);
      this.atualizar = function (t, p) {
        var q = clamp01((t - leg.inicio_ms) / Math.max(1, (tShare - leg.inicio_ms)));
        bv.textContent = inteiro(ga.vendas * saida(q * 1.1)); bf.textContent = inteiro(ga.financiadas * saida(q * 0.95));
        var s = saida((t - tShare + 300) / 900);
        sg.style.opacity = String(s); sg.style.transform = 'scale(' + lerp(0.55, 1, s) + ')';
        self.palco.classList.toggle('rmShareAberto', s > 0.02);
        setDial(dial, (ga.share || 0) * s, 'share');
      };
      return;
    }
    if (cena === 'comparacao_share') {
      var dirG = ex.share_do_grupo || (ga.share > gb.share ? 'subiu' : (ga.share < gb.share ? 'caiu' : 'se_manteve'));
      var dv = g.var_vendas || 0;
      el.innerHTML = '<div class="rmComp"><div class="rmVendasVar"><b>' + (dv > 0 ? '+' : (dv < 0 ? '−' : '')) + inteiro(Math.abs(dv)) + '</b><span>' + (Math.abs(dv) === 1 ? 'venda' : 'vendas') +
        ' vs ' + esc(mesAnt) + '</span></div><div class="rmShareComp rmDir_' + dirG + '">' + mostradorHtml('rmDialGrande') +
        '<p class="rmDe"><span>' + esc(mesAnt.slice(0, 3)) + ' ' + pc(gb.share) + '</span><i>' + (dirG === 'caiu' ? window.NX_ICONE('desce') : (dirG === 'subiu' ? window.NX_ICONE('sobe') : '=')) + '</i><span>' + esc(mesAtual.slice(0, 3)) + ' ' + pc(ga.share) + '</span></p></div></div>';
      var dl = el.querySelector('.rmDial'), sc = el.querySelector('.rmShareComp'), vv = el.querySelector('.rmVendasVar');
      // o share entra quando a voz diz "mas" (vendas e share em direções opostas); sem "mas", logo no início
      var tMas = /(^|\s)mas(\s|$)/i.test(leg.texto) ? tempoDaPalavra(leg, /^mas$/i, 0.45) : leg.inicio_ms + (leg.fim_ms - leg.inicio_ms) * 0.3;
      this.atualizar = function (t, p) {
        vv.style.opacity = String(saida(p * 4)); vv.classList.toggle('rmRecuado', t > tMas);
        var s = saida((t - tMas) / 1600);
        sc.style.opacity = String(saida((t - tMas + 400) / 500));
        setDial(dl, lerp(gb.share || 0, ga.share || 0, s), 'share');
      };
      return;
    }
    if (cena === 'departamentos' || cena === 'positivo') {
      var foco = cena === 'departamentos' ? ex.departamento_share : (ex.ponto_positivo && ex.ponto_positivo.tipo === 'departamento' ? ex.ponto_positivo.chave : null);
      var deps = ['NOVOS', 'SEMINOVOS'].filter(function (k) { return f.departamentos && f.departamentos[k]; });
      if (cena === 'positivo' && !foco && ex.ponto_positivo) {   // ponto positivo de loja ou de vendas
        var pp = ex.ponto_positivo;
        if (pp.tipo === 'loja' && f.lojas[pp.chave]) {
          var lj = f.lojas[pp.chave];
          el.innerHTML = '<div class="rmPositivo"><p class="rmMiudo">Ponto positivo</p><h3>' + esc(lojaNome(pp.chave)) + '</h3>' + mostradorHtml('rmDialGrande rmDialBranco') + '</div>';
          var dLj = el.querySelector('.rmDial');
          this.atualizar = function (t, p) { setDial(dLj, lerp(lj.anterior.share || 0, lj.atual.share || 0, saida(p * 1.4)), 'share'); };
        } else {
          el.innerHTML = '<div class="rmPositivo"><p class="rmMiudo">Ponto positivo</p><b class="rmEnorme" data-n>+0</b><span class="rmSub">vendas a mais que em ' + esc(mesAnt) + '</span></div>';
          var bn = el.querySelector('[data-n]');
          this.atualizar = function (t, p) { bn.textContent = '+' + inteiro((g.var_vendas || 0) * saida(p * 1.4)); };
        }
        return;
      }
      var tituloDeps = cena === 'positivo' ? 'Ponto positivo' : 'O que explica o share';
      el.innerHTML = '<div class="rmDeps' + (cena === 'positivo' ? ' rmDepsPositivo' : '') + '"><p class="rmMiudo rmDepsTitulo">' + tituloDeps + '</p>' + deps.map(function (k) {
        var dd = f.departamentos[k], dirD = (dd.atual.share || 0) > (dd.anterior.share || 0) ? 'subiu' : ((dd.atual.share || 0) < (dd.anterior.share || 0) ? 'caiu' : 'se_manteve');
        return '<div class="rmDep' + (k === foco ? ' rmFoco rmDir_' + dirD : ' rmApagado') + '" data-k="' + k + '"><h3>' + esc(DEP_NOME[k] || k) + '</h3>' + mostradorHtml('rmDialMedio') +
          '<div class="rmBarras"><p><span>vendas</span><b data-vd>' + inteiro(dd.anterior.vendas) + '</b></p><div class="rmBarra"><i data-b></i></div>' +
          '<p class="rmDeAte">' + esc(mesAnt.slice(0, 3)) + ' ' + inteiro(dd.anterior.vendas) + ' ' + window.NX_ICONE('seta-direita') + ' ' + esc(mesAtual.slice(0, 3)) + ' ' + inteiro(dd.atual.vendas) + '</p>' +
          (k === foco ? '<p class="rmDeAte rmShareDeAte">share ' + pc(dd.anterior.share) + '<i>' + (dirD === 'caiu' ? window.NX_ICONE('desce') : (dirD === 'subiu' ? window.NX_ICONE('sobe') : '=')) + '</i>' + pc(dd.atual.share) + '</p>' : '') + '</div></div>';
      }).join('') + '</div>';
      var maxV = Math.max.apply(null, deps.map(function (k) { return Math.max(f.departamentos[k].atual.vendas || 0, f.departamentos[k].anterior.vendas || 0); }).concat([1]));
      var blocos = deps.map(function (k) { var b = el.querySelector('[data-k="' + k + '"]'); return { k: k, d: f.departamentos[k], dial: b.querySelector('.rmDial'), vd: b.querySelector('[data-vd]'), barra: b.querySelector('[data-b]') }; });
      this.atualizar = function (t, p) {
        blocos.forEach(function (b) {
          var anima = b.k === foco, s = anima ? saida((p - 0.18) / 0.6) : 1;
          var sh = anima ? lerp(b.d.anterior.share || 0, b.d.atual.share || 0, s) : (b.d.atual.share || 0);
          setDial(b.dial, sh, 'share');
          var vds = anima ? lerp(b.d.anterior.vendas || 0, b.d.atual.vendas || 0, saida((p - 0.05) / 0.5)) : (b.d.atual.vendas || 0);
          b.vd.textContent = inteiro(vds); b.barra.style.transform = 'scaleX(' + (vds / maxV) + ')';
        });
      };
      return;
    }
    if (cena === 'lojas') {
      var maxL = Math.max.apply(null, this.lojas.map(function (l) { return l.vendas; }).concat([1]));
      if (this.modo2d || !this.palco3d) {
        el.innerHTML = '<div class="rmLojas2d"><p class="rmMiudo">Vendas por loja · ' + esc(mesAtual) + '</p>' + this.lojas.map(function (l) {
          return '<div class="rmLoja2d' + (l.chave === self.vencedora ? ' rmVence' : '') + '"><span>' + esc(l.nome) + '</span><div class="rmBarra"><i></i></div><b>' + inteiro(l.vendas) +
            (l.chave === self.vencedora ? ' <em>+' + inteiro(l.var) + '</em>' : '') + '</b></div>';
        }).join('') + '</div>';
        var barras = el.querySelectorAll('.rmLoja2d .rmBarra i');
        this.atualizar = function (t, p) {
          self.lojas.forEach(function (l, k) { barras[k].style.transform = 'scaleX(' + (l.vendas / maxL) * saida((p - 0.04 - k * 0.045) / 0.32) + ')'; });
        };
      } else {
        el.innerHTML = '<div class="rmLojasTitulo"><p class="rmMiudo">Vendas por loja · ' + esc(mesAtual) + '</p></div>';
        var celR = this.celular;
        this.rotulosEl.innerHTML = this.lojas.map(function (l) {
          var v = l.chave === self.vencedora ? ' rmVence' : '';
          return celR ? '<div class="rmRot rmRotH' + v + '" data-l="' + esc(l.chave) + '"><span>' + esc(l.nome) + '</span></div><div class="rmRot rmRotNum' + v + '"><b>' + inteiro(l.vendas) + '</b></div>'
            : '<div class="rmRot' + v + '" data-l="' + esc(l.chave) + '"><span>' + esc(l.nome) + '</span><b>' + inteiro(l.vendas) + '</b></div>';
        }).join('') + (this.vencedora ? '<div class="rmRotMais" data-mais>+' + inteiro((f.lojas[this.vencedora] || {}).var_vendas) + '</div>' : '');
        this.atualizar = null;
      }
      return;
    }
    // cena desconhecida ou aviso (ex.: "início do mês"): a frase em destaque
    el.innerHTML = '<div class="rmTexto"><p>' + esc(leg ? leg.texto : '') + '</p></div>';
  };
  Apresentacao.prototype.rotulos3d = function (p) {
    var w = this.palco.clientWidth, h = this.palco.clientHeight, pts = this.palco3d.projetar(w, h), self = this;
    var rots = this.rotulosEl.querySelectorAll('.rmRot:not(.rmRotNum)'), mais = this.rotulosEl.querySelector('[data-mais]');
    var cel = this.celular, nums = this.rotulosEl.querySelectorAll('.rmRotNum');
    pts.forEach(function (q, k) {
      var r = rots[k]; if (!r) return;
      var op = String(saida((p - 0.04 - k * 0.045) / 0.25));
      r.style.opacity = op;
      if (cel) {
        var nx = Math.max(r.offsetWidth + 8, q.bx - 10);
        r.style.transform = 'translate(' + nx.toFixed(1) + 'px,' + q.by.toFixed(1) + 'px) translate(-100%, -50%)';
        var nu = nums[k]; if (nu) {
          var tx = Math.min(w - nu.offsetWidth - 8, q.tx + 10);
          nu.style.opacity = op; nu.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + q.ty.toFixed(1) + 'px) translate(0, -50%)';
          if (mais && q.loja.chave === self.vencedora) {
            mais.style.transform = 'translate(' + Math.min(w - mais.offsetWidth - 8, tx + nu.offsetWidth + 6).toFixed(1) + 'px,' + q.ty.toFixed(1) + 'px) translate(0, -50%)';
            mais.style.opacity = String(saida((p - 0.5) / 0.2));
          }
        }
        return;
      }
      var x = Math.max(50, Math.min(w - 50, q.tx)), y = Math.max(r.offsetHeight + 92, q.ty - 10);
      r.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -100%)';
      if (mais && q.loja.chave === self.vencedora) {
        mais.style.transform = 'translate(' + x.toFixed(1) + 'px,' + (y - r.offsetHeight - 6).toFixed(1) + 'px) translate(-50%, -100%)';
        mais.style.opacity = String(saida((p - 0.5) / 0.2));
      }
    });
  };

  // ------------------------------------------------------------------ encerramento + perguntas
  var ATALHOS = [
    { rot: 'Eclipse Cross', tipo: 'modelo', familia: 'Eclipse Cross' },
    { rot: 'Triton', tipo: 'modelo', familia: 'Triton' },
    { rot: 'L200', tipo: 'modelo', familia: 'L200 Triton' },
    { rot: 'Outlander', tipo: 'modelo', familia: 'Outlander' },
    { rot: 'Pajero', tipo: 'modelo', familia: 'Pajero Sport' },
    { rot: 'Modelo mais vendido', tipo: 'modelo_mais_vendido' },
    { rot: 'Pior share', tipo: 'modelo_pior_share' },
    { rot: 'Quem mais financiou', tipo: 'vendedor_mais_financiou', pode: 'mais_financiou' },
    { rot: 'Mais vendeu e menos financiou', tipo: 'vendedor_menos_financiou', pode: 'menos_financiou' }
  ];
  Apresentacao.prototype.mostrarFim = function () {
    var self = this, fim = this.raiz.querySelector('.rmFim'), pode = this.d.pode || {};
    var atalhos = ATALHOS.filter(function (a) { return !a.pode || pode[a.pode] === true; });
    fim.hidden = false;
    fim.innerHTML =
      '<div class="rmFimTopo"><img class="rmLogo" src="' + LOGO_URL + '" alt="Grupo Brabus Mitsubishi">' +
        '<div class="rmFimBotoes"><button type="button" class="rmAssistir rmPeq" data-a="repetir"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4"/></svg>Repetir</button>' +
        '<button type="button" class="rmContorno" data-a="fechar">Fechar</button></div></div>' +
      '<section class="rmPerguntas" aria-label="Perguntas sobre o resultado do mês">' +
        '<h2>Pergunte sobre o resultado do mês</h2>' +
        '<div class="rmAtalhos">' + atalhos.map(function (a, k) { return '<button type="button" class="rmChip" data-q="' + k + '">' + esc(a.rot) + '</button>'; }).join('') + '</div>' +
        // depois de perguntar, os atalhos dão lugar a um único botão; tocar nele traz os atalhos de volta
        '<div class="rmOutrasLinha"><button type="button" class="rmChip rmOutras" aria-expanded="false">Outras perguntas</button></div>' +
        '<form class="rmLivre" autocomplete="off"><label class="rmSr" for="rmPergunta">Sua pergunta</label>' +
          '<input id="rmPergunta" type="text" maxlength="160" placeholder="Ex.: como está o Eclipse?" enterkeyhint="send">' +
          '<button type="submit" class="rmAssistir rmPeq">Perguntar</button></form>' +
        '<p class="rmRestam" data-restam></p>' +
        '<div class="rmResposta" hidden></div>' +
      '</section>';
    this.atualizarRestam(this.d.perguntas_livres_restantes);
    fim.querySelectorAll('.rmAtalhos .rmChip').forEach(function (b) {
      b.addEventListener('click', function () { var a = atalhos[+b.getAttribute('data-q')]; self.perguntar({ tipo: a.tipo, familia: a.familia || null }, a.rot); });
    });
    fim.querySelector('.rmOutras').addEventListener('click', function () {
      var sec = fim.querySelector('.rmPerguntas'); sec.classList.remove('rmPerguntou');
      var primeiro = fim.querySelector('.rmAtalhos .rmChip'); if (primeiro) primeiro.focus();
    });
    fim.querySelector('.rmLivre').addEventListener('submit', function (e) {
      e.preventDefault(); var inp = fim.querySelector('#rmPergunta'), txt = inp.value.trim(); if (!txt) return;
      self.perguntar({ texto: txt }, txt); inp.value = '';
    });
  };
  Apresentacao.prototype.atualizarRestam = function (n) {
    var el = this.raiz.querySelector('[data-restam]'); if (!el || n == null) return;
    el.textContent = n > 0 ? (n === 1 ? 'Resta 1 pergunta escrita hoje.' : 'Restam ' + n + ' perguntas escritas hoje.') : 'Você usou as perguntas escritas de hoje. Os atalhos continuam liberados.';
    var form = this.raiz.querySelector('.rmLivre'); if (form) form.classList.toggle('rmEsgotado', n <= 0);
  };
  Apresentacao.prototype.perguntar = function (dados, rotulo, tentativa) {
    var self = this, box = this.raiz.querySelector('.rmResposta');
    box.hidden = false;
    var sec = this.raiz.querySelector('.rmPerguntas'); if (sec) sec.classList.add('rmPerguntou');   // atalhos numa linha só
    if (!tentativa) { box.innerHTML = '<p class="rmPergFeita">' + esc(rotulo) + '</p><p class="rmCarregando">Preparando a resposta…</p>'; this.rolarParaResposta(); }
    provider.pergunta(Object.assign({ edicao_id: this.ed.id }, dados)).then(function (r) {
      if (r && r.perguntas_livres_restantes != null) self.atualizarRestam(r.perguntas_livres_restantes);
      if (r && r.limite) { box.innerHTML = '<p class="rmPergFeita">' + esc(rotulo) + '</p><p class="rmAviso">Você chegou ao limite de perguntas escritas de hoje. Os atalhos continuam liberados.</p>'; return; }
      if (r && (r.gerando || !r.resposta) && (tentativa || 0) < 15) { setTimeout(function () { self.perguntar(dados, rotulo, (tentativa || 0) + 1); }, 2000); return; }
      if (!r || !r.resposta) { box.innerHTML = '<p class="rmAviso">A resposta está demorando. Tente de novo em instantes.</p>'; return; }
      self.tocarResposta(box, r, rotulo);
    }).catch(function (e) {
      box.innerHTML = '<p class="rmPergFeita">' + esc(rotulo) + '</p><p class="rmAviso">' + esc(e && e.message || 'Não foi possível responder agora.') + '</p>';
    });
  };
  // resposta: cena curta (mostrador do modelo ou pódio) + legenda no tempo das frases
  Apresentacao.prototype.tocarResposta = function (box, r, rotulo) {
    var self = this, res = r.resposta, fa = res.fatos || {}, tipo = r.tipo || fa.tipo, cena = '', mesmoNome = false;
    if (tipo === 'modelo' && fa.atual) {
      var deps = ['NOVOS', 'SEMINOVOS'].filter(function (k) { return fa.atual[k] && (fa.atual[k].vendas || 0) > 0; });
      var nomeModelo = fa.familia || r.familia || '';
      mesmoNome = nomeModelo.toLowerCase() === String(rotulo).toLowerCase();
      cena = '<div class="rmRespModelo"><h3>' + esc(nomeModelo) + '</h3><div class="rmRespDials">' +
        '<div class="rmRespTot">' + mostradorHtml('rmDialMedio rmDialVermelho') + '<p>' + inteiro(fa.atual.total.vendas) + ' vendas · ' + inteiro(fa.atual.total.financiadas) + ' financiadas</p></div>' +
        (deps.length === 2 ? deps.map(function (k) {
          return '<div class="rmRespDep" data-k="' + k + '"><h4>' + DEP_NOME[k] + '</h4>' + mostradorHtml('rmDialPeq') + '<p>' + inteiro(fa.atual[k].financiadas) + ' de ' + inteiro(fa.atual[k].vendas) + '</p></div>';
        }).join('') : '') + '</div></div>';
    } else if (fa.ranking && fa.ranking.length) {
      var ehVend = /^vendedor/.test(tipo);
      cena = '<div class="rmPodio">' + fa.ranking.slice(0, 3).map(function (x, k) {
        var nome = ehVend ? x.vendedor : x.familia;
        var principal = tipo === 'vendedor_menos_financiou' ? inteiro(x.sem_financiamento) + ' sem financiamento' :
          (tipo === 'vendedor_mais_financiou' ? inteiro(x.financiadas) + ' financiadas' : (tipo === 'modelo_pior_share' ? 'share ' + pc(x.share) : inteiro(x.vendas) + ' vendas'));
        return '<div class="rmDegrau rmPos' + (k + 1) + '"><span class="rmPosN">' + (k + 1) + 'º</span><b>' + esc(nomeCurto(nome)) + '</b><em>' + esc(principal) + '</em>' +
          '<small>' + inteiro(x.vendas) + ' vendas · ' + inteiro(x.financiadas) + ' fin. · ' + pc(x.share) + '</small></div>';
      }).join('') + '</div>';
    }
    box.innerHTML = (mesmoNome ? '' : '<p class="rmPergFeita">' + esc(rotulo) + '</p>') + (cena ? '<div class="rmRespCena">' + cena + '</div>' : '') + '<div class="rmRespLeg"><p></p></div>';
    var legs = (res.legendas || []).slice().sort(function (a, b) { return a.inicio_ms - b.inicio_ms; });
    var trs = legs.map(trechos), pEl = box.querySelector('.rmRespLeg p'), total = legs.length ? legs[legs.length - 1].fim_ms + 400 : 0;
    var dTot = box.querySelector('.rmRespTot .rmDial'), dDeps = box.querySelectorAll('.rmRespDep');
    var audio = res.audio_url ? new Audio(res.audio_url) : null, ini = res.audio_inicio_ms || 0;
    if (audio && !(this.audio && this.audio.muted)) audio.play().catch(function () {});
    var t0 = performance.now(), chaveAnt = null;
    if (this.rafResp) cancelAnimationFrame(this.rafResp);
    var passo = function (agora) {
      var t = audio && !audio.paused ? ini + audio.currentTime * 1000 : agora - t0;
      var s = saida(t / 1400);
      if (dTot && fa.atual) setDial(dTot, (fa.atual.total.share || 0) * s, 'share');
      dDeps.forEach(function (b) { var k = b.getAttribute('data-k'); setDial(b.querySelector('.rmDial'), (fa.atual[k].share || 0) * s, 'share'); });
      box.querySelectorAll('.rmDegrau').forEach(function (d, k) { d.style.opacity = String(saida((t - k * 250) / 500)); d.style.transform = 'translateY(' + (1 - saida((t - k * 250) / 500)) * 16 + 'px)'; });
      var i = -1; for (var k = 0; k < legs.length; k++) if (t >= legs[k].inicio_ms) i = k;
      if (i >= 0) {
        var tr = trs[i], j = 0; for (var m = 0; m < tr.length; m++) if (t >= tr[m].inicio) j = m;
        var chave = i + ':' + j;
        if (chave !== chaveAnt) { chaveAnt = chave; pEl.textContent = tr[j].palavras.map(function (w) { return w.texto; }).join(' '); }
      }
      if (t < total + 200) self.rafResp = requestAnimationFrame(passo);
      else { pEl.textContent = legs.map(function (l) { return l.texto; }).join(' '); self.rolarParaResposta(); }   // no fim, a resposta inteira fica escrita (e à vista)
    };
    this.rafResp = requestAnimationFrame(passo);
    this.rolarParaResposta();
  };
  // a resposta aparece inteira, sem a pessoa procurar: rola a área de perguntas até o começo dela
  Apresentacao.prototype.rolarParaResposta = function () {
    var fim = this.raiz.querySelector('.rmFim'), box = this.raiz.querySelector('.rmResposta');
    if (!fim || !box) return;
    var sec = this.raiz.querySelector('.rmPerguntas');
    var linha = sec && sec.classList.contains('rmPerguntou') ? this.raiz.querySelector('.rmOutrasLinha') : this.raiz.querySelector('.rmAtalhos');
    requestAnimationFrame(function () {
      // de preferência mostra a linha dos atalhos + o campo + a resposta; se a resposta não couber, garante a resposta inteira
      var alvo = Math.max(0, (linha ? linha.offsetTop : box.offsetTop) - 10);
      var precisa = box.offsetTop + box.offsetHeight + 24 - fim.clientHeight;
      if (precisa > alvo) alvo = Math.min(precisa, box.offsetTop - 10);
      try { fim.scrollTo({ top: alvo, behavior: reduzMovimento() ? 'auto' : 'smooth' }); } catch (e) { fim.scrollTop = alvo; }
    });
  };
  function nomeCurto(n) {   // nome de pessoa em maiúsculas vira "Nome Sobrenome"
    if (!n) return '';
    if (n !== n.toUpperCase()) return n;
    var ps = n.toLowerCase().split(/\s+/).filter(Boolean).map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); });
    return ps.length > 2 ? ps[0] + ' ' + ps[ps.length - 1] : ps.join(' ');
  }
  Apresentacao.prototype.abrirPerguntas = function () { this.mostrarFim(); };
  Apresentacao.prototype.destruir = function () {
    this.tocando = false; if (this.raf) cancelAnimationFrame(this.raf); if (this.rafResp) cancelAnimationFrame(this.rafResp);
    if (this.audio) { this.audio.pause(); this.audio.src = ''; }
    if (this.palco3d) this.palco3d.destruir();
    window.removeEventListener('resize', this.aoRedimensionar);
  };

  // ------------------------------------------------------------------ página (rota #/resultado-mes)
  var aberta = null;
  function fecharTudo(navegar) {
    if (aberta) { aberta.ap && aberta.ap.destruir(); if (aberta.raiz.parentNode) aberta.raiz.parentNode.removeChild(aberta.raiz); }
    aberta = null; document.body.classList.remove('rmAberto');
    window.removeEventListener('hashchange', aoTrocarRota);
    if (navegar && window.NX_ROUTER) window.NX_ROUTER.navigate('landing');
  }
  function aoTrocarRota() { if (!/^#\/resultado-mes/.test(location.hash)) fecharTudo(false); }
  function mensagem(raiz, titulo, texto, tentar) {
    raiz.innerHTML = '<div class="rmPalco rmMsg"><button type="button" class="rmFechar" data-x aria-label="Fechar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<img class="rmLogo" src="' + LOGO_URL + '" alt="Grupo Brabus Mitsubishi"><h1>' + esc(titulo) + '</h1><p>' + esc(texto) + '</p>' +
      (tentar ? '<button type="button" class="rmAssistir rmPeq" data-t>Tentar de novo</button>' : '') + '</div>';
    raiz.querySelector('[data-x]').addEventListener('click', function () { fecharTudo(true); });
    var b = raiz.querySelector('[data-t]'); if (b) b.addEventListener('click', tentar);
  }
  function carregar(raiz, opcoes, tentativa) {
    if (!tentativa) mensagem(raiz, 'Resultado do Mês', 'Carregando…');
    return provider.atual().then(function (d) {
      if (!aberta || aberta.raiz !== raiz) return;
      if (d && d.gerando && (tentativa || 0) < 20) {
        mensagem(raiz, 'Resultado do Mês', 'Preparando a edição desta importação. Leva alguns segundos…');
        setTimeout(function () { carregar(raiz, opcoes, (tentativa || 0) + 1); }, 3000);
        return;
      }
      if (!d || !d.edicao || !d.edicao.fatos) { mensagem(raiz, 'Resultado do Mês', 'Ainda não há uma edição pronta. Tente de novo mais tarde.', function () { carregar(raiz, opcoes); }); return; }
      var ap = new Apresentacao(raiz, d, Object.assign({ aoFechar: function () { fecharTudo(true); } }, opcoes));
      aberta.ap = ap; ap.montar();
      window.NX_RESULTADO_MES_ATUAL = ap;   // inspeção (tempos, fps) — sem dados além do que a tela já mostra
    }).catch(function (e) {
      if (!aberta || aberta.raiz !== raiz) return;
      mensagem(raiz, 'Resultado do Mês', (e && e.message) || 'Não foi possível carregar agora.', function () { carregar(raiz, opcoes); });
    });
  }

  // Núcleo usado pelo Brabus Resultados (brabus-resultados.js): o atalho "Resultado do mês até agora" toca esta
  // mesma apresentação, por cima da tela do Brabus Resultados, e volta para ela no fim.
  window.NX_RM_NUCLEO = {
    Apresentacao: Apresentacao, provider: provider, chamar: chamar, LOGO_URL: LOGO_URL, THREE_URL: THREE_URL
  };

  window.NX_RESULTADO_MES_PAGE = {
    // opcoes.modo: '3d' | '2d' (escolha explícita; sem ela, a tela decide pelo aparelho)
    render: function (outlet, opcoes) {
      fecharTudo(false);
      if (outlet) outlet.innerHTML = '<div class="nxPlaceholder"><p>Resultado do Mês aberto em tela cheia.</p><a class="nxDeferredHome" href="#/landing">Voltar para o início</a></div>';
      var raiz = document.createElement('div');
      raiz.className = 'rmOverlay'; raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-modal', 'true'); raiz.setAttribute('aria-label', 'Resultado do Mês');
      document.body.appendChild(raiz); document.body.classList.add('rmAberto');
      aberta = { raiz: raiz, ap: null };
      window.addEventListener('hashchange', aoTrocarRota);
      raiz.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharTudo(true); });
      carregar(raiz, opcoes || {});
      return Promise.resolve();
    },
    fechar: function () { fecharTudo(false); }
  };
})();
