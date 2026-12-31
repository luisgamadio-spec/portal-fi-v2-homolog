/* Brabus Resultados v2 — porta de entrada (único arquivo da v2 no index.html).
   Só abre com o parâmetro de teste (?brv2=1 na URL ou #/resultado-mes?v2=1),
   perfil MASTER e fora da produção. O resto da v2 carrega sob demanda. */
(function () {
  'use strict';

  var VERSAO = '20261230v2';
  var atual = null;   // controlador aberto
  var tentativa = 0;  // descarta um carregamento que ficou para trás

  function parametro() { return /[?&](brv2|v2)=1\b/.test(location.search + '&' + location.hash); }
  function naRota() { return /^#\/resultado-mes(?:[?/]|$)/.test(location.hash); }
  function ehMaster() {
    var ctx = window.NX_AUTH_CORE && window.NX_AUTH_CORE.getContext();
    return !!(ctx && ctx.isMaster === true);
  }
  function producao() { return !!(window.NX_ENVIRONMENT && window.NX_ENVIRONMENT.name === 'AUTHORIZED_PRODUCTION'); }
  function ativo() { return parametro() && ehMaster() && !producao(); }

  function abrir(opcoes) {
    if (!ativo()) return Promise.reject(new Error('A versão de teste do Brabus Resultados é exclusiva do perfil MASTER no homolog.'));
    if (atual) return Promise.resolve(atual); // o portal pode redesenhar a rota; a resposta na tela não se perde
    var minha = ++tentativa;
    if (window.NX_BRABUS_AGENTE) window.NX_BRABUS_AGENTE.fechar();
    var url = new URL('assets/js/brabus-v2/controlador.mjs?v=' + VERSAO, document.baseURI).href;
    return import(url).then(function (mod) {
      if (minha !== tentativa || !naRota() || !ativo()) return null; // saiu da tela enquanto carregava
      if (atual) return atual;
      var op = {};
      Object.keys(opcoes || {}).forEach(function (k) { op[k] = opcoes[k]; });
      op.rotaAtiva = function () { return naRota() && ativo(); };
      op.aoEncerrar = function () { atual = null; };
      atual = mod.abrir(op);
      return atual;
    });
  }

  function fechar() {
    tentativa += 1;
    if (atual) atual.fechar(false);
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
