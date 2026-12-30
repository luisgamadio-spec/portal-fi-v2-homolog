/* Brabus Resultados — agente 3D por pergunta.
   O botão abre esta tela. A pessoa pergunta; a resposta usa a Análise Geral.
   Assuntos fora dela seguem a função resultado-mes, como antes. */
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
    return new URL('assets/js/brabus-3d/palco.js', document.baseURI).href;
  }

  function casca() {
    return '' +
      '<div class="baApp">' +
        '<header class="baTopo">' +
          '<div><span class="baMarca">BRABUS RESULTADOS</span><span class="baOnde" id="baOnde">Grupo · mês atual</span></div>' +
          '<button type="button" class="baFechar" id="baFechar">Fechar</button>' +
        '</header>' +
        '<div class="baPalco"><canvas id="baCanvas"></canvas><div class="baHud" id="baHud"></div></div>' +
        '<p class="baLegenda" id="baLegenda">Lendo a Análise Geral…</p>' +
        '<div class="baCenas" id="baCenas"></div>' +
        '<details class="baRaio" id="baRaio"><summary>Raio-x desta resposta</summary><div id="baRaioCorpo"></div></details>' +
        '<form class="baPergunta" id="baForm">' +
          '<input id="baTexto" type="text" maxlength="220" placeholder="Pergunte. Ex.: como está o Eclipse em dezembro?" aria-label="Pergunta">' +
          '<button type="button" id="baMic" aria-label="Falar">Falar</button>' +
          '<button type="submit">Perguntar</button>' +
        '</form>' +
      '</div>';
  }

  function hudHtml(cena) {
    var apoios = (cena.apoios || []).map(function (a) {
      return '<div class="baApoio"><span>' + esc(a.rotulo) + '</span><strong>' + esc(a.valor) + '</strong></div>';
    }).join('');
    return '<p class="baKicker">' + esc(cena.titulo) + '</p>' +
      '<p class="baHeroRot">' + esc(cena.hero.rotulo) + '</p>' +
      '<p class="baHero" data-cru="' + esc(cena.hero.cru) + '">' + esc(cena.hero.valor) + '</p>' +
      '<div class="baApoios">' + apoios + '</div>';
  }

  function raioHtml(conf) {
    if (!conf) return '';
    var linhas = [];
    function add(rot, v) { linhas.push('<div><span>' + esc(rot) + '</span><strong>' + esc(v) + '</strong></div>'); }
    var k = conf.familia || conf.kpi || {};
    add('Receita total', window.NX_BRABUS_RESPOSTA.cent(k.receitaTotal));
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
    }
    if (conf.novosLoja) add('Plano destaque', conf.novosLoja.PlanoDestaque || '—');
    if (conf.familia) {
      add('Subsidiado', conf.familia.subsidiadoQtd);
      add('Reversão', conf.familia.reversaoQtd);
      add('Coparticipado', conf.familia.coparticipadoQtd);
      add('Balão', conf.familia.balaoQtd);
      add('Linear', conf.familia.linearQtd);
      add('Retorno médio', ((conf.familia.retornoMedio || 0) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
    }
    var mods = (conf.modelos || []).map(function (m) {
      return '<li>' + esc(m.Modelo) + ' · ' + esc(m.volume) + ' · ' + esc(window.NX_BRABUS_RESPOSTA.cent(m.receitaTotal)) + '</li>';
    }).join('');
    return '<div class="baRaioGrade">' + linhas.join('') + '</div>' + (mods ? '<ul class="baModelos">' + mods + '</ul>' : '');
  }

  function mostrarCena(estado, i) {
    var cena = estado.resposta.cenas[i];
    estado.i = i;
    estado.raiz.querySelector('#baHud').innerHTML = hudHtml(cena);
    estado.raiz.querySelector('#baLegenda').textContent = cena.legenda;
    estado.raiz.querySelector('#baOnde').textContent = estado.resposta.titulo + ' · ' + estado.resposta.periodo;
    estado.raiz.querySelectorAll('[data-cena]').forEach(function (b) {
      b.classList.toggle('ativa', Number(b.getAttribute('data-cena')) === i);
    });
    if (estado.palco) estado.palco.cena(cena);
    estado.raiz.setAttribute('data-pronto', '1');
    window.NX_BRABUS_AGENTE.ultima = {
      pergunta: estado.pergunta,
      cena: i,
      hero: cena.hero,
      apoios: cena.apoios,
      legenda: cena.legenda,
      conferencia: estado.resposta.conferencia,
      cenas: estado.resposta.cenas
    };
  }

  function tocarFalas(estado) {
    var falas = estado.resposta.falas || [];
    if (!falas.length) return;
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    if (!cfg.supabaseUrl || !window.NX_AUTH) return;
    window.NX_AUTH.getAccessToken().then(function (token) {
      if (!token || !aberta) return;
      return fetch(cfg.supabaseUrl + '/functions/v1/resultado-mes-v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabasePublishableKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ acao: 'narrar', frases: falas })
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (body) {
        if (!body || !body.audio_base64 || !aberta) return;
        var audio = new Audio('data:audio/mpeg;base64,' + body.audio_base64);
        estado.audio = audio;
        audio.play().catch(function () {});
      }).catch(function () {});
    });
  }

  function responder(estado, texto) {
    var lido = window.NX_BRABUS_PERGUNTAS.ler(texto);
    estado.pergunta = texto;
    estado.raiz.removeAttribute('data-pronto');
    if (lido.tipo === 'salario' || lido.tipo === 'duvida') {
      estado.raiz.querySelector('#baLegenda').textContent = lido.pergunta;
      estado.raiz.querySelector('#baHud').innerHTML = '<p class="baHeroRot">Preciso de um detalhe</p><p class="baHero">' + esc(lido.pergunta) + '</p>';
      estado.raiz.setAttribute('data-pronto', '1');
      window.NX_BRABUS_AGENTE.ultima = { pergunta: texto, duvida: lido.pergunta };
      return Promise.resolve();
    }
    if (lido.tipo === 'outro') {
      estado.raiz.querySelector('#baLegenda').textContent = 'Esse assunto segue o Brabus Resultados de sempre.';
      if (typeof estado.aoOutro === 'function') estado.aoOutro(texto);
      return Promise.resolve();
    }
    estado.raiz.querySelector('#baLegenda').textContent = 'Lendo a Análise Geral…';
    return window.NX_BRABUS_CONSULTA.consultar(lido).then(function (dados) {
      if (!aberta) return;
      estado.resposta = window.NX_BRABUS_RESPOSTA.montar(dados);
      estado.raiz.querySelector('#baCenas').innerHTML = estado.resposta.cenas.map(function (c, i) {
        return '<button type="button" data-cena="' + i + '">' + (i + 1) + '</button>';
      }).join('');
      estado.raiz.querySelector('#baRaioCorpo').innerHTML = raioHtml(estado.resposta.conferencia);
      mostrarCena(estado, 0);
      var raio = estado.raiz.querySelector('#baRaio');
      if (raio) raio.open = !!(estado.resposta.conferencia && (estado.resposta.conferencia.modelos || estado.resposta.conferencia.novosLoja));
      tocarFalas(estado);
    }).catch(function (err) {
      estado.raiz.querySelector('#baLegenda').textContent = (err && err.message) || 'Não foi possível ler a Análise Geral agora.';
      estado.raiz.setAttribute('data-pronto', '1');
    });
  }

  function gravar(estado) {
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      estado.raiz.querySelector('#baLegenda').textContent = 'Este navegador não grava a voz. Escreva a pergunta.';
      return;
    }
    if (estado.gravando) {
      estado.gravando.stop();
      return;
    }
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
          var b64 = String(leitor.result || '').split(',')[1];
          transcrever(estado, b64, blob.type);
        };
        leitor.readAsDataURL(blob);
      };
      estado.gravando = rec;
      rec.start();
      estado.raiz.querySelector('#baLegenda').textContent = 'Ouvindo… toque em Falar de novo para enviar.';
    }).catch(function () {
      estado.raiz.querySelector('#baLegenda').textContent = 'Não consegui abrir o microfone. Escreva a pergunta.';
    });
  }

  function transcrever(estado, b64, mime) {
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    estado.raiz.querySelector('#baLegenda').textContent = 'Transcrevendo…';
    window.NX_AUTH.getAccessToken().then(function (token) {
      return fetch(cfg.supabaseUrl + '/functions/v1/resultado-mes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabasePublishableKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ acao: 'pedir', ambiente: 'homolog', audio_base64: b64, audio_mime: mime || 'audio/webm' })
      });
    }).then(function (resp) { return resp.text(); }).then(function (txt) {
      var texto = '';
      String(txt || '').split('\n').forEach(function (linha) {
        try {
          var ev = JSON.parse(linha);
          if (ev && ev.tipo === 'buscando' && ev.texto) texto = ev.texto;
        } catch (e) {}
      });
      if (!texto) {
        estado.raiz.querySelector('#baLegenda').textContent = 'Não entendi a fala. Escreva a pergunta.';
        return;
      }
      estado.raiz.querySelector('#baTexto').value = texto;
      return responder(estado, texto);
    }).catch(function () {
      estado.raiz.querySelector('#baLegenda').textContent = 'Não consegui transcrever. Escreva a pergunta.';
    });
  }

  function abrir(opcoes) {
    opcoes = opcoes || {};
    fechar(false);
    if (!ehMaster()) return Promise.reject({ message: 'Brabus Resultados é exclusivo do perfil MASTER.' });
    var raiz = document.createElement('div');
    raiz.className = 'baOverlay';
    raiz.setAttribute('role', 'dialog');
    raiz.innerHTML = casca();
    document.body.appendChild(raiz);
    document.body.classList.add('baAberto');
    var estado = { raiz: raiz, aoFechar: opcoes.aoFechar, aoOutro: opcoes.aoOutro, i: 0 };
    aberta = estado;
    raiz.querySelector('#baFechar').addEventListener('click', function () { fechar(true); });
    raiz.querySelector('#baForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var t = raiz.querySelector('#baTexto').value;
      responder(estado, t);
    });
    raiz.querySelector('#baMic').addEventListener('click', function () { gravar(estado); });
    raiz.querySelector('#baCenas').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cena]');
      if (b && estado.resposta) mostrarCena(estado, Number(b.getAttribute('data-cena')));
    });
    var canvas = raiz.querySelector('#baCanvas');
    return import(urlPalco()).then(function (mod) { return mod.iniciar(canvas); }).then(function (palco) {
      estado.palco = palco;
      var hoje = new Date();
      var ini = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0') + '-01';
      var fim = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0') + '-' + String(hoje.getDate()).padStart(2, '0');
      return responder(estado, 'como está o resultado do grupo neste mês');
    }).catch(function (err) {
      raiz.querySelector('#baLegenda').textContent = (err && err.message) || 'A cena 3D não abriu. A pergunta continua valendo.';
      return responder(estado, 'como está o resultado do grupo neste mês');
    });
  }

  function fechar(navegar) {
    if (!aberta) return;
    if (aberta.audio) try { aberta.audio.pause(); } catch (e) {}
    if (aberta.palco) aberta.palco.destruir();
    if (aberta.raiz && aberta.raiz.parentNode) aberta.raiz.parentNode.removeChild(aberta.raiz);
    document.body.classList.remove('baAberto');
    var cb = aberta.aoFechar;
    aberta = null;
    if (navegar && typeof cb === 'function') cb();
  }

  window.NX_BRABUS_AGENTE = {
    abrir: abrir,
    fechar: function () { fechar(false); },
    perguntar: function (texto) { return aberta ? responder(aberta, texto) : Promise.reject(new Error('fechado')); },
    ultima: null
  };
})();
