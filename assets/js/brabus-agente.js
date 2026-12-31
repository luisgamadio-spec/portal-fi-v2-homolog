/* Brabus Resultados — agente 3D por pergunta.
   O palco é o motor cinematográfico aprovado. Os números continuam os da Análise Geral. */
(function () {
  'use strict';

  var aberta = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ehMaster() {
    var ctx = window.NX_AUTH_CORE && window.NX_AUTH_CORE.getContext();
    return !!(ctx && ctx.isMaster === true);
  }
  function urlPalco() {
    return new URL('assets/js/brabus-3d/app.js', document.baseURI).href;
  }

  function casca() {
    return '' +
      '<div class="bcApp">' +
        '<div class="bcStage"><canvas id="bcCanvas"></canvas><div class="bcVignette"></div><div class="bcLabels" id="bcLabels"></div></div>' +
        '<header class="bcTop">' +
          '<div class="bcBrand"><i></i><span>BRABUS RESULTADOS</span><em>/</em><strong id="bcKicker">Grupo</strong></div>' +
          '<button type="button" class="bcGhost" id="bcFechar">Fechar</button>' +
        '</header>' +
        '<div class="bcHud" id="bcHud"></div>' +
        '<p class="bcLegenda" id="bcLegenda">Lendo a Análise Geral…</p>' +
        '<div class="bcCenas" id="bcCenas"></div>' +
        '<button type="button" class="bcGhost bcRaioBtn" id="bcRaioBtn">Ver o raio-x</button>' +
        '<aside class="bcRaio" id="bcRaio" hidden><div class="bcRaioTopo"><strong>Raio-x</strong><button type="button" class="bcGhost" id="bcRaioFechar">Fechar</button></div><div id="bcRaioCorpo"></div></aside>' +
        '<div class="bcDock">' +
          '<div class="bcChips" id="bcChips">' +
            '<button type="button" data-q="Eclipse em dezembro">Eclipse em dezembro</button>' +
            '<button type="button" data-q="Europa zero km em dezembro">Europa zero km em dezembro</button>' +
            '<button type="button" data-q="ranking de lojas em dezembro">Ranking de lojas</button>' +
          '</div>' +
          '<form class="bcPergunta" id="bcForm">' +
            '<input id="bcTexto" type="text" maxlength="220" placeholder="Pergunte ao Brabus Resultados" aria-label="Pergunta">' +
            '<button type="button" class="bcMic" id="bcMic" aria-label="Falar"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M6 11a6 6 0 0 0 12 0"></path><path d="M12 17v4"></path></svg></button>' +
            '<button type="submit">Enviar</button>' +
          '</form>' +
        '</div>' +
      '</div>';
  }

  function hudHtml(cena) {
    var apoios = (cena.apoios || []).slice(0, 3).map(function (a) {
      return '<div class="bcCard"><span>' + esc(a.rotulo) + '</span><strong>' + esc(a.valor) + '</strong></div>';
    }).join('');
    return '<p class="bcAssunto">' + esc(cena.titulo) + '</p>' +
      '<p class="bcHeroRot">' + esc(cena.hero.rotulo) + '</p>' +
      '<p class="bcHero" data-cru="' + esc(cena.hero.cru) + '">' + esc(cena.hero.valor) + '</p>' +
      '<div class="bcCards">' + apoios + '</div>';
  }

  function raioHtml(conf) {
    if (!conf) return '';
    var linhas = [];
    function add(rot, v, hero) { linhas.push('<div' + (hero ? ' class="bcRaioHero"' : '') + '><span>' + esc(rot) + '</span><strong>' + esc(v) + '</strong></div>'); }
    var k = conf.familia || conf.kpi || {};
    add('Receita total', window.NX_BRABUS_RESPOSTA.cent(k.receitaTotal), true);
    add('Receita', window.NX_BRABUS_RESPOSTA.cent(k.receita));
    add('Receita SPF', window.NX_BRABUS_RESPOSTA.cent(k.receitaSPF));
    add(conf.familia ? 'Volume' : 'Vendas', conf.familia ? k.volume : k.vendas);
    add('Financiamentos', conf.familia ? k.financiada : k.fins);
    add('Produção', window.NX_BRABUS_RESPOSTA.cent(k.producao));
    if (conf.familia) {
      add('Ticket médio', window.NX_BRABUS_RESPOSTA.cent(conf.familia.ticket));
      add('Parcela média', window.NX_BRABUS_RESPOSTA.cent(conf.familia.pmtMed));
      add('Prazo médio', (conf.familia.prazoMedio || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'x');
      add('Entrada média', window.NX_BRABUS_RESPOSTA.cent(conf.familia.entradaMed));
      add('Retorno médio', ((conf.familia.retornoMedio || 0) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
      add('Balão', conf.familia.balaoQtd);
      add('Linear', conf.familia.linearQtd);
    }
    if (conf.novosLoja) add('Plano destaque', conf.novosLoja.PlanoDestaque || '—');
    var mods = (conf.modelos || []).map(function (m) {
      return '<li><span>' + esc(m.Modelo) + '</span><strong>' + esc(m.volume) + ' · ' + esc(window.NX_BRABUS_RESPOSTA.cent(m.receitaTotal)) + '</strong></li>';
    }).join('');
    var lojas = (conf.lojas || []).slice(0, 8).map(function (l) {
      return '<li><span>' + esc(l.nome || l.Nome || '') + '</span><strong>' + esc(window.NX_BRABUS_RESPOSTA.cent(l.receitaTotal)) + '</strong></li>';
    }).join('');
    var planos = conf.planos ? ['SUBSIDIADO', 'REVERSÃO', 'COPARTICIPADO', 'BALÃO', 'LINEAR'].map(function (nome) {
      return '<li><span>' + esc(nome.charAt(0) + nome.slice(1).toLowerCase()) + '</span><strong>' + esc(conf.planos[nome] || 0) + '</strong></li>';
    }).join('') : '';
    return '<p class="bcAssunto">Conferência com a Análise Geral</p><div class="bcRaioGrade">' + linhas.join('') + '</div>' +
      (mods ? '<p class="bcAssunto bcRaioSub">Modelos</p><ul class="bcModelos">' + mods + '</ul>' : '') +
      (lojas ? '<p class="bcAssunto bcRaioSub">Lojas</p><ul class="bcModelos">' + lojas + '</ul>' : '') +
      (planos ? '<p class="bcAssunto bcRaioSub">Planos</p><ul class="bcModelos">' + planos + '</ul>' : '');
  }

  function mostrarCena(estado, i) {
    var cena = estado.resposta.cenas[i];
    estado.i = i;
    estado.raiz.querySelector('#bcHud').innerHTML = hudHtml(cena);
    estado.raiz.querySelector('#bcLegenda').textContent = cena.legenda;
    estado.raiz.querySelector('#bcKicker').textContent = estado.resposta.titulo;
    estado.raiz.querySelectorAll('[data-cena]').forEach(function (b) {
      b.classList.toggle('ativa', Number(b.getAttribute('data-cena')) === i);
    });
    estado.raiz.classList.toggle('bcGrafico', cena.forma && cena.forma !== 'resumo');
    estado.raiz.classList.remove('bcCarroFinal');
    if (estado.palco) estado.palco.cena(cena);
    estado.raiz.setAttribute('data-cena', String(i));
    estado.raiz.setAttribute('data-forma', cena.forma || 'resumo');
    estado.raiz.setAttribute('data-pronto', '1');
    estado.raiz.setAttribute('data-morph', cena.forma && cena.forma !== 'resumo' ? '1' : '0');
    window.NX_BRABUS_AGENTE.ultima = {
      pergunta: estado.pergunta, cena: i, hero: cena.hero, apoios: cena.apoios,
      legenda: cena.legenda, conferencia: estado.resposta.conferencia, cenas: estado.resposta.cenas
    };
  }

  // Com a v2 na tela, quem fala é só ela.
  function v2Aberta() {
    return document.body.classList.contains('bv2Aberto') || !!document.getElementById('bv2Raiz');
  }

  function tocarFalas(estado) {
    var falas = estado.resposta.falas || [];
    if (!falas.length || v2Aberta()) return;
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    if (!cfg.supabaseUrl || !window.NX_AUTH) return;
    window.NX_AUTH.getAccessToken().then(function (token) {
      if (!token || !aberta) return;
      return fetch(cfg.supabaseUrl + '/functions/v1/resultado-mes-v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabasePublishableKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ acao: 'narrar', frases: falas })
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (body) {
        if (!body || !body.audio_base64 || !aberta || v2Aberta()) return;
        var audio = new Audio('data:audio/mpeg;base64,' + body.audio_base64);
        estado.audio = audio;
        audio.play().catch(function () {});
      }).catch(function () {});
    });
  }

  function agendarCenas(estado) {
    clearTimeout(estado.timer);
    var total = (estado.resposta && estado.resposta.cenas.length) || 0;
    if (!total) return;
    estado.timer = setTimeout(function () {
      if (aberta !== estado || !estado.resposta || estado.pausado) return;
      if (estado.i + 1 < total) {
        mostrarCena(estado, estado.i + 1);
        agendarCenas(estado);
      } else if (estado.palco) {
        estado.raiz.classList.remove('bcGrafico');
        estado.raiz.classList.add('bcCarroFinal');
        estado.raiz.setAttribute('data-forma', 'resumo');
        estado.raiz.setAttribute('data-morph', '0');
        estado.palco.carro();
      }
    }, 4600);
  }

  function responder(estado, texto) {
    var lido = window.NX_BRABUS_PERGUNTAS.ler(texto);
    estado.pergunta = texto;
    estado.pausado = false;
    estado.raiz.removeAttribute('data-pronto');
    estado.raiz.classList.add('bcBuscando');
    estado.raiz.classList.remove('bcGrafico', 'bcCarroFinal');
    estado.raiz.querySelector('#bcHud').innerHTML = '<p class="bcAssunto">Lendo a Análise Geral</p><p class="bcHeroRot">Montando a resposta</p>';
    estado.raiz.querySelector('#bcKicker').textContent = 'Pergunta';
    estado.raiz.querySelector('#bcCenas').innerHTML = '';
    if (estado.palco) estado.palco.carregando();
    if (lido.tipo === 'salario' || lido.tipo === 'duvida') {
      estado.raiz.classList.remove('bcBuscando');
      estado.raiz.querySelector('#bcLegenda').textContent = lido.pergunta;
      estado.raiz.querySelector('#bcHud').innerHTML = '<p class="bcHeroRot">Preciso de um detalhe</p><p class="bcHero">' + esc(lido.pergunta) + '</p>';
      estado.raiz.setAttribute('data-pronto', '1');
      if (estado.palco) estado.palco.carro();
      window.NX_BRABUS_AGENTE.ultima = { pergunta: texto, duvida: lido.pergunta };
      return Promise.resolve();
    }
    if (lido.tipo === 'outro') {
      estado.raiz.querySelector('#bcLegenda').textContent = 'Esse assunto segue o Brabus Resultados de sempre.';
      if (typeof estado.aoOutro === 'function') estado.aoOutro(texto);
      return Promise.resolve();
    }
    estado.raiz.querySelector('#bcLegenda').textContent = 'Lendo a Análise Geral…';
    return window.NX_BRABUS_CONSULTA.consultar(lido).then(function (dados) {
      if (!aberta) return;
      estado.raiz.classList.remove('bcBuscando');
      estado.resposta = window.NX_BRABUS_RESPOSTA.montar(dados);
      estado.raiz.querySelector('#bcCenas').innerHTML = estado.resposta.cenas.map(function (c, i) {
        return '<button type="button" data-cena="' + i + '">' + (i + 1) + '</button>';
      }).join('');
      estado.raiz.querySelector('#bcRaioCorpo').innerHTML = raioHtml(estado.resposta.conferencia);
      estado.raiz.querySelector('#bcRaio').hidden = true;
      mostrarCena(estado, 0);
      tocarFalas(estado);
      agendarCenas(estado);
    }).catch(function (err) {
      estado.raiz.classList.remove('bcBuscando');
      estado.raiz.querySelector('#bcLegenda').textContent = (err && err.message) || 'Não foi possível ler a Análise Geral agora.';
      estado.raiz.setAttribute('data-pronto', '1');
    });
  }

  function gravar(estado) {
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      estado.raiz.querySelector('#bcLegenda').textContent = 'Este navegador não grava a voz. Escreva a pergunta.';
      return;
    }
    if (estado.gravando) { estado.gravando.stop(); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var rec = new MediaRecorder(stream);
      var partes = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) partes.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        estado.gravando = null;
        var blob = new Blob(partes, { type: rec.mimeType || 'audio/webm' });
        var leitor = new FileReader();
        leitor.onload = function () {
          transcrever(estado, String(leitor.result || '').split(',')[1], blob.type);
        };
        leitor.readAsDataURL(blob);
      };
      estado.gravando = rec;
      rec.start();
      estado.raiz.querySelector('#bcLegenda').textContent = 'Ouvindo… toque em Falar de novo para enviar.';
    }).catch(function () {
      estado.raiz.querySelector('#bcLegenda').textContent = 'Não consegui abrir o microfone. Escreva a pergunta.';
    });
  }

  function transcrever(estado, b64, mime) {
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    estado.raiz.querySelector('#bcLegenda').textContent = 'Transcrevendo…';
    window.NX_AUTH.getAccessToken().then(function (token) {
      return fetch(cfg.supabaseUrl + '/functions/v1/resultado-mes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabasePublishableKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ acao: 'pedir', ambiente: 'homolog', audio_base64: b64, audio_mime: mime || 'audio/webm' })
      });
    }).then(function (resp) { return resp.text(); }).then(function (txt) {
      var texto = '';
      String(txt || '').split('\n').forEach(function (linha) {
        try { var ev = JSON.parse(linha); if (ev && ev.tipo === 'buscando' && ev.texto) texto = ev.texto; } catch (e) {}
      });
      if (!texto) { estado.raiz.querySelector('#bcLegenda').textContent = 'Não entendi a fala. Escreva a pergunta.'; return; }
      estado.raiz.querySelector('#bcTexto').value = texto;
      return responder(estado, texto);
    }).catch(function () {
      estado.raiz.querySelector('#bcLegenda').textContent = 'Não consegui transcrever. Escreva a pergunta.';
    });
  }

  function abrir(opcoes) {
    opcoes = opcoes || {};
    fechar(false);
    if (!ehMaster()) return Promise.reject({ message: 'Brabus Resultados é exclusivo do perfil MASTER.' });
    var raiz = document.createElement('div');
    raiz.className = 'bcOverlay';
    raiz.setAttribute('role', 'dialog');
    raiz.innerHTML = casca();
    document.body.appendChild(raiz);
    document.body.classList.add('bcAberto');
    var estado = { raiz: raiz, aoFechar: opcoes.aoFechar, aoOutro: opcoes.aoOutro, i: 0 };
    aberta = estado;
    raiz.querySelector('#bcFechar').addEventListener('click', function () { fechar(true); });
    raiz.querySelector('#bcForm').addEventListener('submit', function (e) {
      e.preventDefault();
      responder(estado, raiz.querySelector('#bcTexto').value);
    });
    raiz.querySelector('#bcMic').addEventListener('click', function () { gravar(estado); });
    raiz.querySelector('#bcChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-q]');
      if (b) responder(estado, b.getAttribute('data-q'));
    });
    raiz.querySelector('#bcCenas').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cena]');
      if (b && estado.resposta) { estado.pausado = false; clearTimeout(estado.timer); mostrarCena(estado, Number(b.getAttribute('data-cena'))); agendarCenas(estado); }
    });
    raiz.querySelector('#bcRaioBtn').addEventListener('click', function () { raiz.querySelector('#bcRaio').hidden = false; });
    raiz.querySelector('#bcRaioFechar').addEventListener('click', function () { raiz.querySelector('#bcRaio').hidden = true; });
    var canvas = raiz.querySelector('#bcCanvas');
    return import(urlPalco()).then(function (mod) {
      return mod.criarPalco(canvas, { labels: raiz.querySelector('#bcLabels') });
    }).then(function (palco) {
      estado.palco = palco;
      palco.carregando();
      return responder(estado, 'como está o resultado do grupo neste mês');
    }).catch(function (err) {
      raiz.querySelector('#bcLegenda').textContent = (err && err.message) || 'A cena 3D não abriu. A pergunta continua valendo.';
      return responder(estado, 'como está o resultado do grupo neste mês');
    });
  }

  function fechar(navegar) {
    if (!aberta) return;
    clearTimeout(aberta.timer);
    if (aberta.audio) try { aberta.audio.pause(); } catch (e) {}
    if (aberta.palco) aberta.palco.destruir();
    if (aberta.raiz && aberta.raiz.parentNode) aberta.raiz.parentNode.removeChild(aberta.raiz);
    document.body.classList.remove('bcAberto');
    var cb = aberta.aoFechar;
    aberta = null;
    if (navegar && typeof cb === 'function') cb();
  }

  window.NX_BRABUS_AGENTE = {
    abrir: abrir,
    fechar: function () { fechar(false); },
    perguntar: function (texto) { return aberta ? responder(aberta, texto) : Promise.reject(new Error('fechado')); },
    irParaCena: function (i) {
      if (!aberta || !aberta.resposta) return;
      clearTimeout(aberta.timer);
      mostrarCena(aberta, i);
      if (!aberta.pausado) agendarCenas(aberta);
    },
    pausar: function () {
      if (!aberta) return;
      clearTimeout(aberta.timer);
      aberta.pausado = true;
    },
    progresso: function () {
      return aberta && aberta.palco && aberta.palco.progresso ? aberta.palco.progresso() : null;
    },
    segurarMorph: function (v) {
      if (aberta && aberta.palco && aberta.palco.segurarMorph) aberta.palco.segurarMorph(v);
    },
    ultima: null
  };
})();
