/* Brabus Resultados 3D — "Como foi o mês?"
   Rota #/como-foi-o-mes, só MASTER. Os números vêm de NX_BRABUS_3D_DADOS
   (mesma base da Análise Geral). A cena 3D é o protótipo aprovado, em
   assets/js/brabus-3d/filme.js, carregado só quando a tela abre. */
(function () {
  'use strict';

  var CSS_HREF = 'assets/css/brabus-3d.css';
  var aberta = null;

  // import() exige URL, não um especificador solto. A base é a pasta do portal
  // (GitHub Pages serve em /portal-fi-v2-homolog/), nunca a raiz do domínio.
  function urlDoApp() {
    return new URL('assets/js/brabus-3d/filme.js', document.baseURI).href;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ehMaster() {
    var ctx = window.NX_AUTH_CORE && window.NX_AUTH_CORE.getContext();
    return !!(ctx && ctx.isMaster === true);
  }

  function garantirCss() {
    if (document.querySelector('link[data-b3d-css]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = CSS_HREF;
    l.setAttribute('data-b3d-css', '1');
    document.head.appendChild(l);
  }

  function opcoesMes(sel) {
    var D = window.NX_BRABUS_3D_DADOS;
    return D.mesesDisponiveis().map(function (m) {
      var val = m.ano + '-' + m.mesIndex;
      return '<option value="' + val + '"' + (val === sel ? ' selected' : '') + '>' + esc(m.rotulo) + '</option>';
    }).join('');
  }

  function cascaHtml(historia) {
    var p = historia.periodo;
    var t1 = historia.tela1, t2 = historia.tela2, t3 = historia.tela3, t4 = historia.tela4, t5 = historia.tela5;
    var D = window.NX_BRABUS_3D_DADOS;
    return '' +
      '<div id="app" class="app b3dApp">' +
        '<div id="stage-wrap" class="stage-wrap">' +
          '<canvas id="stage"></canvas>' +
          '<div class="vignette" aria-hidden="true"></div>' +
          '<div id="labels-3d" class="labels-3d" aria-hidden="true"></div>' +
          '<div id="lens-flares" class="lens-flares" aria-hidden="true"><div class="lf" id="lf-l"></div><div class="lf" id="lf-r"></div></div>' +
          '<div id="tooltip-3d" class="tooltip-3d" role="status" aria-live="polite"></div>' +
        '</div>' +
        '<div id="webgl-fallback" class="webgl-fallback" hidden>' +
          '<div class="fallback-card">' +
            '<p class="kicker">BRABUS RESULTADOS · ' + esc(p.mesNome.toUpperCase()) + ' ' + p.ano + '</p>' +
            '<h1>Visualização 3D indisponível neste navegador</h1>' +
            '<p>Ative a aceleração gráfica (WebGL) para assistir. Receita do período: <strong>' + esc(D.reais(historia.fonte.receita)) + '</strong>.</p>' +
          '</div>' +
        '</div>' +
        '<header class="top-bar">' +
          '<div class="brand">' +
            '<span class="brand-dot" aria-hidden="true"></span>' +
            '<span class="brand-name">BRABUS RESULTADOS</span>' +
            '<span class="brand-sep" aria-hidden="true">/</span>' +
            '<span id="scene-kicker" class="scene-kicker">01 · ONDE ESTAMOS</span>' +
          '</div>' +
          '<div class="top-meta">' +
            '<label class="period-pill b3dPeriodo"><span class="b3dSr">Mês</span>' +
              '<select id="b3d-mes" aria-label="Mês da apresentação">' + opcoesMes(p.ano + '-' + p.mesIndex) + '</select>' +
            '</label>' +
            '<span class="period-pill" id="b3d-periodo-pill">' + esc(p.rotulo) + '</span>' +
            '<button id="btn-criterios" class="btn-ghost" type="button">Critérios</button>' +
            '<button id="b3d-fechar" class="btn-ghost" type="button">Fechar</button>' +
          '</div>' +
        '</header>' +
        '<main class="hud" aria-live="polite">' +
          '<section class="scene-hud active" data-scene="0">' +
            '<div class="s1-hero">' +
              '<h1 class="headline">' + esc(t1.headline1) + '<br><span class="hl-muted">' + esc(t1.headline2) + '</span></h1>' +
              '<div class="giant-metric"><span class="giant-currency">R$</span><span class="giant-value" id="s1-counter">0</span></div>' +
              '<div class="s1-gauge-note"><span class="red-pill" id="s1-pct-pill">0%</span>' +
                '<span>da receita de ' + esc(t1.mesPrev) + ' inteiro (' + esc(t1.receitaCheiaTxt) + ')</span></div>' +
            '</div>' +
            '<div class="s1-support-line">' +
              '<span><strong>' + esc(t1.porCarroTxt) + '</strong> / carro <small>(' + t1.vendas + ' vendas)</small></span>' +
              '<span class="sup-dot" aria-hidden="true">·</span>' +
              '<span>Produção <strong>' + esc(t1.producaoTxt) + '</strong> <small>(' + t1.fins + ' contratos)</small></span>' +
              '<span class="sup-dot" aria-hidden="true">·</span>' +
              '<span>Share <strong>' + esc(t1.shareTxt) + '</strong></span>' +
            '</div>' +
          '</section>' +
          '<section class="scene-hud" data-scene="1">' +
            '<div class="s2-hero">' +
              '<h1 class="headline">' + esc(t2.headline1) + '<br><span class="hl-muted">' + esc(t2.headline2) + '</span></h1>' +
              '<div class="giant-metric giant-plus"><span class="giant-value">' + esc(t2.hero) + '</span></div>' +
              '<p class="s2-sub">' + esc(t2.sub) + (t2.splitTxt ? '<span class="s2-split-mobile"> · ' + esc(t2.splitTxt) + '</span>' : '') + '</p>' +
              '<div class="s2-pills">' +
                '<div class="stat-chip"><span class="chip-label">' + esc(t2.loja ? t2.loja.nome : 'Loja') + ' · Novos</span><span class="chip-val">' + esc(t2.chipNovos) + '</span></div>' +
                '<div class="stat-chip"><span class="chip-label">' + esc(t2.loja ? t2.loja.nome : 'Loja') + ' · Seminovos</span><span class="chip-val">' + esc(t2.chipSemi) + '</span></div>' +
              '</div>' +
            '</div>' +
          '</section>' +
          '<section class="scene-hud" data-scene="2">' +
            '<div class="s3-header"><h1 class="headline">' + esc(t3.frase.linha1) + '<br><span class="' + (t3.frase.tom === 'queda' ? 'hl-red' : 'hl-muted') + '">' + esc(t3.frase.linha2) + '</span></h1></div>' +
            '<div class="s3-footer-note"><span>Ponte de receita · ' + esc(p.prevInicio.slice(8) + ' a ' + p.prevFim.slice(8) + ' ' + p.mesPrevNome) + ' (' + esc(D.reais(t3.prev)) + ') → ' + esc(p.inicio.slice(8) + ' a ' + p.fim.slice(8) + ' ' + p.mesNome) + ' (' + esc(D.reais(t3.atual)) + ')</span></div>' +
          '</section>' +
          '<section class="scene-hud" data-scene="3">' +
            '<div class="s4-hero">' +
              '<div class="giant-ratio"><span class="giant-red">' + t4.de100 + '</span><span class="giant-of"> de cada </span><span class="giant-white">100</span></div>' +
              '<h1 class="headline">contratos financiados com seguro;<br><span class="hl-muted">eram ' + t4.eram100 + ' em ' + esc(t4.mesPrev) + '</span></h1>' +
              '<div class="s4-legend">' +
                '<span class="leg-item"><i class="dot-red"></i> ' + t4.de100 + ' com seguro (' + esc(p.mesNome) + ')</span>' +
                '<span class="leg-item"><i class="dot-ring"></i> ' + t4.eram100 + ' em ' + esc(t4.mesPrev) + '</span>' +
              '</div>' +
              '<div class="s4-value-callout">' +
                '<span class="callout-label">' + (t4.seguroCaiu ? 'Recuperar o nível em ' + esc(t4.proximo) : 'O seguro não perdeu penetração') + '</span>' +
                '<span class="callout-val">' + (t4.seguroCaiu ? '≈ ' + esc(D.reais(t4.estimativa)) + ' <small>/ mês (estimativa)</small>' : esc(String(t4.de100)) + ' de cada 100') + '</span>' +
              '</div>' +
            '</div>' +
          '</section>' +
          '<section class="scene-hud" data-scene="4">' +
            '<div class="s5-hero">' +
              '<div class="s5-badge">' + esc(t5.selo) + '</div>' +
              '<h1 class="s5-decision">' + esc(t5.linha1) + '<br><span class="hl-red">' + esc(t5.linha2) + '</span></h1>' +
              '<div class="s5-impact">' +
                (t5.estimativa > 0
                  ? '<span class="s5-impact-val">≈ ' + esc(D.reais(t5.estimativa)) + '</span><span class="s5-impact-unit">por mês <small>(estimativa)</small></span>'
                  : '<span class="s5-impact-val">' + esc(D.reais(historia.fonte.receita)) + '</span><span class="s5-impact-unit">de receita no período</span>') +
              '</div>' +
              '<p class="s5-secondary">' + esc(t5.tambem) + '</p>' +
            '</div>' +
          '</section>' +
        '</main>' +
        '<footer class="bottom-bar">' +
          '<div id="subtitle-bar" class="subtitle-bar"></div>' +
          '<div class="progress-track" id="progress-track" role="slider" aria-label="Linha do tempo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="progress-fill" class="progress-fill"></div></div>' +
          '<div class="controls-row" id="controls-row">' +
            '<div class="ctrl-left">' +
              '<button id="btn-play" class="btn-ctrl btn-primary" type="button" aria-label="Reproduzir ou pausar">▶ Iniciar</button>' +
              '<button id="btn-replay" class="btn-ctrl" type="button" aria-label="Rever do começo">↺ Replay</button>' +
              '<button id="btn-mute" class="btn-ctrl" type="button" aria-label="Legenda">Legenda</button>' +
              '<span id="time-readout" class="time-readout">00:00 / 00:46</span>' +
            '</div>' +
            '<nav class="scene-nav" aria-label="Cenas">' +
              '<button class="scene-btn active" data-goto="0" type="button">1 · ' + esc(p.mesNome) + '</button>' +
              '<button class="scene-btn" data-goto="1" type="button">2 · Lojas</button>' +
              '<button class="scene-btn" data-goto="2" type="button">3 · Ponte</button>' +
              '<button class="scene-btn" data-goto="3" type="button">4 · Seguro</button>' +
              '<button class="scene-btn" data-goto="4" type="button">5 · Decisão</button>' +
            '</nav>' +
            '<div class="ctrl-right"><span class="orbit-hint">Arraste para orbitar 3D</span></div>' +
          '</div>' +
        '</footer>' +
        '<div id="start-overlay" class="start-overlay">' +
          '<div class="start-card">' +
            '<p class="kicker">GRUPO BRABUS · DIRETORIA F&amp;I</p>' +
            '<h2>Como foi ' + esc(p.mesNome) + '?</h2>' +
            '<p class="start-desc">Experiência 3D · números ao vivo da Análise Geral · ' + esc(p.rotulo) + '</p>' +
            '<button id="btn-start-experience" class="btn-start" type="button">▶ Assistir</button>' +
            '<p class="start-desc">A narração acompanha os números na legenda. A voz gravada antiga não é usada, para não falar valor vencido.</p>' +
          '</div>' +
        '</div>' +
        '<div id="criterios-modal" class="modal-backdrop" hidden>' +
          '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="criterios-title">' +
            '<div class="modal-head"><h2 id="criterios-title">Critérios e conferência dos números</h2>' +
              '<button id="btn-close-criterios" class="btn-ghost" type="button">Fechar</button></div>' +
            '<ul class="criterios-list">' +
              '<li><strong>Fonte única:</strong> Análise Geral do Grupo (<code>operational_metrics</code>), o mesmo view-model do portal. Receita = retorno + SPF líquido.</li>' +
              '<li><strong>Período:</strong> ' + esc(p.inicio) + ' a ' + esc(p.fim) + ' contra ' + esc(p.prevInicio) + ' a ' + esc(p.prevFim) + ', e contra o mês anterior inteiro (' + esc(p.cheioInicio) + ' a ' + esc(p.cheioFim) + ').</li>' +
              '<li><strong>Receita:</strong> ' + esc(D.reais(historia.fonte.receita)) + ' = retorno ' + esc(D.reais(historia.fonte.retorno)) + ' + seguro ' + esc(D.reais(historia.fonte.spf)) + '. No mesmo recorte do mês anterior: ' + esc(D.reais(historia.fonte.receitaPrev)) + '.</li>' +
              '<li><strong>Ponte:</strong> ' + esc(D.reais(t3.prev)) + ' ' + esc(D.reaisSinal(t3.dNovos)) + ' ' + esc(D.reaisSinal(t3.dSeguro)) + ' ' + esc(D.reaisSinal(t3.dSemi)) + ' = ' + esc(D.reais(historia.fonte.ponteFecha)) + (historia.fonte.ponteOk ? ' (fecha no centavo).' : ' (diferença residual de arredondamento).') + '</li>' +
              '<li><strong>Seguro real:</strong> exclui SPF simbólico de R$ 1,00 (' + t4.simbolicos + ' neste período, ' + t4.simbolicosPrev + ' no anterior). ' + t4.reais + ' de ' + t4.fins + ' contratos financiados, contra ' + t4.reaisPrev + ' de ' + t4.finsPrev + '.</li>' +
              '<li><strong>Estimativa:</strong> financiados médios por mês (' + t4.finsMes.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ') × (penetração anterior ' + D.pct1(t4.penPrev * 100) + ' − atual ' + D.pct1(t4.penAtual * 100) + ') × ticket líquido médio do seguro real (' + esc(D.reais(t4.ticket)) + '). Só entra quando a penetração caiu.</li>' +
              '<li><strong>Voz:</strong> a função resultado-mes sintetiza só as frases que ela mesma monta; não há caminho seguro para narrar um texto novo com a voz Elvis sem expor chave. A apresentação segue com legenda ao vivo.</li>' +
            '</ul>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function fecharTudo(navegar) {
    var aoFechar = aberta && aberta.aoFechar;
    if (aberta) {
      if (aberta.raiz && aberta.raiz.parentNode) aberta.raiz.parentNode.removeChild(aberta.raiz);
      aberta = null;
    }
    document.body.classList.remove('b3dAberto');
    window.removeEventListener('hashchange', aoTrocarRota);
    window.NX_BRABUS_3D_STORY = null;
    if (typeof aoFechar === 'function') aoFechar();
    else if (navegar && window.NX_ROUTER) window.NX_ROUTER.navigate('resultado-mes');
  }

  function aoTrocarRota() {
    if (!/^#\/resultado-mes/.test(location.hash)) fecharTudo(false);
  }

  function mostrarErro(raiz, msg) {
    raiz.innerHTML = '<div class="b3dEstado"><p>' + esc(msg) + '</p><button type="button" class="btn-ghost" id="b3d-fechar-erro">Voltar</button></div>';
    var b = raiz.querySelector('#b3d-fechar-erro');
    if (b) b.addEventListener('click', function () { fecharTudo(true); });
  }

  function montarCena(raiz, historia) {
    window.NX_BRABUS_3D_STORY = historia;
    raiz.innerHTML = cascaHtml(historia);
    var fechar = raiz.querySelector('#b3d-fechar');
    if (fechar) fechar.addEventListener('click', function () { fecharTudo(false); });
    var sel = raiz.querySelector('#b3d-mes');
    if (sel) sel.addEventListener('change', function () {
      var parts = sel.value.split('-');
      abrirMes(raiz, Number(parts[0]), Number(parts[1]));
    });
    return import(urlDoApp()).then(function (mod) {
      if (mod && typeof mod.iniciar === 'function') return mod.iniciar();
    });
  }

  function abrirMes(raiz, ano, mesIndex) {
    raiz.innerHTML = '<div class="b3dEstado"><p>Lendo a Análise Geral…</p></div>';
    return window.NX_BRABUS_3D_DADOS.carregar(ano, mesIndex).then(function (historia) {
      return montarCena(raiz, historia);
    }).catch(function (err) {
        mostrarErro(raiz, (err && err.message) || 'Não foi possível montar a apresentação agora.');
    });
  }

  function abrir(opcoes) {
    opcoes = opcoes || {};
    fecharTudo(false);
    if (!ehMaster()) return Promise.reject({ message: 'Esta apresentação é exclusiva do perfil MASTER.' });
    garantirCss();
    var raiz = document.createElement('div');
    raiz.className = 'b3dOverlay';
    raiz.setAttribute('role', 'dialog');
    raiz.setAttribute('aria-modal', 'true');
    raiz.setAttribute('aria-label', 'Como foi o mês');
    document.body.appendChild(raiz);
    document.body.classList.add('b3dAberto');
    aberta = { raiz: raiz, aoFechar: opcoes.aoFechar || null };
    window.addEventListener('hashchange', aoTrocarRota);
    raiz.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharTudo(false); });
    var hoje = new Date();
    return abrirMes(raiz, hoje.getFullYear(), hoje.getMonth());
  }

  window.NX_BRABUS_3D = {
    abrir: abrir,
    fechar: function () { fecharTudo(false); }
  };
})();
