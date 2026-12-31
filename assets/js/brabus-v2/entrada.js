/* Brabus Resultados v2 — porta de entrada (único arquivo da v2 no index.html).
   Só abre com o parâmetro de teste (?brv2=1 na URL ou #/resultado-mes?v2=1),
   perfil MASTER e só em homologação ou desenvolvimento local. O resto da v2, inclusive o CSS, carrega sob demanda. */
(function () {
  'use strict';

  var VERSAO = '20261231v7';
  var atual = null;   // controlador aberto
  var abrindo = null; // abertura em curso: quem pedir de novo recebe a mesma
  var tentativa = 0;  // descarta um carregamento que ficou para trás
  var estilo = null;  // { link, pronto, soltar }: existe só enquanto a v2 está aberta ou abrindo

  function parametro() { return /[?&](brv2|v2)=1\b/.test(location.search + '&' + location.hash); }
  function naRota() { return /^#\/resultado-mes(?:[?/]|$)/.test(location.hash); }
  function ehMaster() {
    var ctx = window.NX_AUTH_CORE && window.NX_AUTH_CORE.getContext();
    return !!(ctx && ctx.isMaster === true);
  }
  // Lista do que pode, com os nomes de environment-guard.js: ambiente ausente ou desconhecido fica bloqueado.
  function ambienteLiberado() {
    var nome = window.NX_ENVIRONMENT && window.NX_ENVIRONMENT.name;
    return nome === 'AUTHORIZED_HOMOLOGATION' || nome === 'LOCAL_DEV';
  }
  function ativo() { return parametro() && ehMaster() && ambienteLiberado(); }

  // ---------------------------------------------------------------- uma voz só no documento

  function telaAberta() {
    return !!document.querySelector('#bv2Raiz') || document.body.classList.contains('bv2Aberto');
  }

  /* Uma guarda por página, mesmo com este arquivo carregado de novo. Com a v2 aberta, só o player único dela toca, e antes
     de cada play tudo o mais é pausado. Com a v2 fechada, o play segue direto para o navegador.
     `tocando` guarda também os elementos fora do DOM (new Audio), que nenhuma busca na página encontra. */
  function guardaDeAudio() {
    if (window.__BRV2_GUARDA_AUDIO) return window.__BRV2_GUARDA_AUDIO;
    var proto = window.HTMLMediaElement && window.HTMLMediaElement.prototype;
    var tocando = new Set();
    var guarda = window.__BRV2_GUARDA_AUDIO = {
      bloqueados: 0, // só leitura, para a conferência automática
      pausarOutros: function (menos) {
        tocando.forEach(function (m) {
          if (m === menos) return;
          tocando.delete(m);
          try { m.pause(); } catch (e) { /* já parado */ }
        });
        document.querySelectorAll('audio, video').forEach(function (m) { if (m !== menos && !m.paused) m.pause(); });
      }
    };
    if (!proto) return guarda;
    var tocar = proto.play;
    proto.play = function () {
      if (telaAberta()) {
        var player = window.__BRV2_AUDIO_SINGLETON;
        if (!player || player.audio !== this) {
          guarda.bloqueados += 1;
          return Promise.reject(new DOMException('O Brabus Resultados está aberto: só a voz dele toca.', 'AbortError'));
        }
        guarda.pausarOutros(this);
      }
      tocando.forEach(function (m) { if (m.paused) tocando.delete(m); }); // quem já parou não precisa ficar na memória
      tocando.add(this);
      return tocar.apply(this, arguments);
    };
    return guarda;
  }

  /* Um controlador só: fecha o que outra cópia deste arquivo deixou aberto e tira da página a tela que ficou sem dono. */
  function removerOutros() {
    var vivo = window.__BRV2_CONTROLADOR;
    if (vivo && vivo !== atual) { try { vivo.fechar(false); } catch (e) { /* a raiz sai logo abaixo */ } }
    document.querySelectorAll('#bv2Raiz, .bv2Overlay').forEach(function (raiz) { if (!atual || raiz !== atual.raiz) raiz.remove(); });
    if (!atual) document.body.classList.remove('bv2Aberto');
  }

  // O player único mora em voz.mjs, que só existe depois da primeira abertura; por isso a leitura pela página.
  function calarGlobal() {
    var player = window.__BRV2_AUDIO_SINGLETON;
    if (player && player.calar) player.calar();
  }
  // Uma voz só: antes de abrir, a v2 anterior sai, a versão original fecha e qualquer outra mídia da página para.
  function silenciarTudo() {
    removerOutros();
    calarGlobal();
    if (window.NX_BRABUS_AGENTE) window.NX_BRABUS_AGENTE.fechar();
    guardaDeAudio().pausarOutros(null);
  }

  function porEstilo() {
    if (estilo) return estilo.pronto;
    var link = document.createElement('link');
    var soltar;
    link.rel = 'stylesheet';
    link.href = new URL('assets/css/brabus-v2.css?v=' + VERSAO, document.baseURI).href;
    var pronto = new Promise(function (ok, falha) {
      soltar = ok;
      link.onload = function () { ok(); };
      link.onerror = function () { falha(new Error('O visual do Brabus Resultados não carregou.')); };
    });
    estilo = { link: link, pronto: pronto, soltar: soltar };
    document.head.appendChild(link);
    return pronto;
  }
  function tirarEstilo() {
    if (!estilo) return;
    estilo.link.remove();
    estilo.soltar(); // fechou antes de o CSS chegar: a abertura abandonada termina em vez de ficar pendente
    estilo = null;
  }

  function abrir(opcoes) {
    if (!ativo()) return Promise.reject(new Error('A versão de teste do Brabus Resultados é exclusiva do perfil MASTER no homolog.'));
    if (atual) return Promise.resolve(atual); // o portal pode redesenhar a rota; a resposta na tela não se perde
    if (abrindo) return abrindo;
    var minha = ++tentativa;
    silenciarTudo();
    var url = new URL('assets/js/brabus-v2/controlador.mjs?v=' + VERSAO, document.baseURI).href;
    abrindo = Promise.all([import(url), porEstilo()]).then(function (partes) {
      if (minha !== tentativa) return atual; // outra abertura assumiu, ou a tela foi fechada
      abrindo = null;
      if (!naRota() || !ativo()) { tirarEstilo(); return null; } // saiu da tela enquanto carregava
      silenciarTudo(); // a versão original pode ter aberto enquanto isto carregava
      var op = {};
      Object.keys(opcoes || {}).forEach(function (k) { op[k] = opcoes[k]; });
      op.rotaAtiva = function () { return naRota() && ativo(); };
      op.aoEncerrar = function () { atual = null; calarGlobal(); tirarEstilo(); };
      atual = partes[0].abrir(op);
      return atual;
    }).catch(function (erro) {
      if (minha === tentativa) {
        abrindo = null;
        if (!atual) tirarEstilo();
      }
      throw erro;
    });
    return abrindo;
  }

  function fechar() {
    tentativa += 1;
    abrindo = null;
    calarGlobal();
    if (atual) atual.fechar(false);
    else tirarEstilo();
  }

  var api = {
    versao: VERSAO,
    ativo: ativo,
    abrir: abrir,
    fechar: fechar,
    perguntar: function (texto) { return atual ? atual.perguntar(texto) : Promise.reject(new Error('fechado')); },
    estado: function () { return atual ? atual.estado() : null; },
    // só leitura, para a conferência automática: a cena está se mexendo? a voz está tocando?
    animando: function () { return !!atual && atual.animando(); },
    transicoes: function () { return atual ? atual.transicoes() : 0; },
    falando: function () { return !!atual && atual.falando(); }
  };

  /* Outra cópia já carregada fecha pela porta dela, o que também solta teclado, foco e microfone. Depois disso, uma cópia
     sem `versao` (anterior a esta regra) que ainda chegue não toma o lugar: ela abriria um segundo controlador. */
  var anterior = window.NX_BRABUS_V2;
  if (anterior && anterior.fechar) { try { anterior.fechar(); } catch (e) { /* removerOutros resolve */ } }
  removerOutros();
  guardaDeAudio();
  Object.defineProperty(window, 'NX_BRABUS_V2', {
    configurable: true, enumerable: true,
    get: function () { return api; },
    set: function (nova) { if (nova && nova.versao) api = nova; }
  });

  // Saiu da conta com a tela aberta: fecha junto.
  if (window.NX_AUTH_CORE && window.NX_AUTH_CORE.onStateChange) {
    window.NX_AUTH_CORE.onStateChange(function (estado) {
      var E = window.NX_AUTH_CORE.STATES;
      if (estado === E.SIGNED_OUT || estado === E.SESSION_EXPIRED) fechar();
    });
  }
})();
