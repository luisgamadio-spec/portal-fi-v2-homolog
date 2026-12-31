/* Brabus Resultados v2 — porta de entrada (único arquivo da v2 no index.html).
   Só abre com o parâmetro de teste (?brv2=1 na URL ou #/resultado-mes?v2=1),
   perfil MASTER e só em homologação ou desenvolvimento local. O resto da v2, inclusive o CSS, carrega sob demanda. */
(function () {
  'use strict';

  var VERSAO = '20261230v4';
  var atual = null;   // controlador aberto
  var tentativa = 0;  // descarta um carregamento que ficou para trás
  var estilo = null;  // { link, pronto }: existe só enquanto a v2 está aberta ou abrindo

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

  function porEstilo() {
    if (estilo) return estilo.pronto;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('assets/css/brabus-v2.css?v=' + VERSAO, document.baseURI).href;
    var pronto = new Promise(function (ok, falha) {
      link.onload = function () { ok(); };
      link.onerror = function () { falha(new Error('O visual do Brabus Resultados não carregou.')); };
    });
    estilo = { link: link, pronto: pronto };
    document.head.appendChild(link);
    return pronto;
  }
  function tirarEstilo() {
    if (estilo) estilo.link.remove();
    estilo = null;
  }

  function abrir(opcoes) {
    if (!ativo()) return Promise.reject(new Error('A versão de teste do Brabus Resultados é exclusiva do perfil MASTER no homolog.'));
    if (atual) return Promise.resolve(atual); // o portal pode redesenhar a rota; a resposta na tela não se perde
    var minha = ++tentativa;
    if (window.NX_BRABUS_AGENTE) window.NX_BRABUS_AGENTE.fechar();
    var url = new URL('assets/js/brabus-v2/controlador.mjs?v=' + VERSAO, document.baseURI).href;
    return Promise.all([import(url), porEstilo()]).then(function (partes) {
      if (minha !== tentativa) return atual; // outra abertura assumiu, ou a tela foi fechada
      if (!naRota() || !ativo()) { tirarEstilo(); return null; } // saiu da tela enquanto carregava
      var op = {};
      Object.keys(opcoes || {}).forEach(function (k) { op[k] = opcoes[k]; });
      op.rotaAtiva = function () { return naRota() && ativo(); };
      op.aoEncerrar = function () { atual = null; tirarEstilo(); };
      atual = partes[0].abrir(op);
      return atual;
    }).catch(function (erro) {
      if (minha === tentativa && !atual) tirarEstilo();
      throw erro;
    });
  }

  function fechar() {
    tentativa += 1;
    if (atual) atual.fechar(false);
    else tirarEstilo();
  }

  window.NX_BRABUS_V2 = {
    ativo: ativo,
    abrir: abrir,
    fechar: fechar,
    perguntar: function (texto) { return atual ? atual.perguntar(texto) : Promise.reject(new Error('fechado')); },
    estado: function () { return atual ? atual.estado() : null; }
  };

  // Saiu da conta com a tela aberta: fecha junto.
  if (window.NX_AUTH_CORE && window.NX_AUTH_CORE.onStateChange) {
    window.NX_AUTH_CORE.onStateChange(function (estado) {
      var E = window.NX_AUTH_CORE.STATES;
      if (estado === E.SIGNED_OUT || estado === E.SESSION_EXPIRED) fechar();
    });
  }
})();
