/* PORTAL-NEXT V2 — Laboratório de fontes (21/12/2026, pedido do Luis).
   Troca as 4 fontes do Portal (--fonte-titulo, --fonte-texto, --fonte-numero, --fonte-rotulo) SÓ no navegador do Master,
   para testar combinações nas telas reais. Nada vai ao banco: a escolha fica em localStorage 'nxFonteLab' = {combo, uid}.
   Só vale com o login de Master do MESMO usuário que escolheu (no login, para outro usuário ou outro perfil: padrão).
   As fontes e o CSS do laboratório (assets/css/fontes-lab.css, num <template> do index.html) só são baixados quando
   uma combinação está em teste ou quando o Master abre a aba; quem nunca abre o laboratório não baixa nada a mais.
   Usado pelo shell-admin.js: NX_FONTES_LAB.entrar(painel). */
(function () {
  'use strict';
  var CHAVE = 'nxFonteLab';
  var COMBOS = [
    { id: 'padrao', nome: 'Padrão atual', titulo: 'IBM Plex Sans', texto: 'IBM Plex Sans', numero: 'IBM Plex Mono', rotulo: 'IBM Plex Mono' },
    { id: 'esportivo', nome: 'Esportivo', titulo: 'Saira Condensed', texto: 'Saira', numero: 'Saira', rotulo: 'Saira Condensed' },
    // 2ª rodada (21/12/2026): só OFL; a Esportivo fica como referência
    { id: 'saira-barlow', nome: 'A · Saira Extra + Barlow', titulo: 'Saira Extra Condensed', texto: 'Barlow', numero: 'Barlow', rotulo: 'Saira Semi Condensed' },
    { id: 'titillium', nome: 'B · Titillium Web', titulo: 'Titillium Web', texto: 'Titillium Web', numero: 'Titillium Web', rotulo: 'Titillium Web' },
    { id: 'michroma-saira', nome: 'C · Michroma + Saira', titulo: 'Michroma', texto: 'Saira', numero: 'Saira', rotulo: 'Michroma' },
    { id: 'space-geist', nome: 'D · Space Grotesk + Geist', titulo: 'Space Grotesk', texto: 'Geist', numero: 'Geist Mono', rotulo: 'Geist Mono' },
    { id: 'unbounded-geist', nome: 'E · Unbounded + Geist', titulo: 'Unbounded', texto: 'Geist', numero: 'Geist Mono', rotulo: 'Geist Mono' },
    { id: 'moderno', nome: 'Moderno', titulo: 'Bricolage Grotesque', texto: 'Instrument Sans', numero: 'Instrument Sans', rotulo: 'Instrument Sans' },
    { id: 'premium', nome: 'Premium', titulo: 'Archivo Expanded', texto: 'Archivo', numero: 'Archivo', rotulo: 'Archivo' },
    { id: 'tecnico', nome: 'Técnico', titulo: 'Chakra Petch', texto: 'Manrope', numero: 'Manrope', rotulo: 'Chakra Petch' },
    { id: 'elegante', nome: 'Elegante', titulo: 'Sora', texto: 'Inter Tight', numero: 'Inter Tight', rotulo: 'Inter Tight' },
    { id: 'cartaz', nome: 'Cartaz', titulo: 'Big Shoulders Display', texto: 'Schibsted Grotesk', numero: 'Schibsted Grotesk', rotulo: 'Schibsted Grotesk' }
  ];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function achar(id) { for (var i = 0; i < COMBOS.length; i++) if (COMBOS[i].id === id) return COMBOS[i]; return null; }
  function ler() { try { var v = JSON.parse(localStorage.getItem(CHAVE) || 'null'); return v && v.combo && v.uid ? v : null; } catch (e) { return null; } }
  function contexto() { try { return window.NX_AUTH_CORE && window.NX_AUTH_CORE.getContext ? window.NX_AUTH_CORE.getContext() : null; } catch (e) { return null; } }
  function master() { var c = contexto(); return c && c.isMaster === true ? c : null; }
  function carregarCss() {
    if (document.getElementById('nxFontesLabCss')) return;
    var tpl = document.getElementById('nxFontesLabTpl'); var l = tpl && tpl.content && tpl.content.querySelector('link');
    if (!l) return;
    var link = l.cloneNode(true); link.id = 'nxFontesLabCss'; document.head.appendChild(link);
  }
  function comboAtivo() {
    var v = ler(), c = master();
    if (!v || !c || v.uid !== c.authUserId || v.combo === 'padrao' || !achar(v.combo)) return null;
    return achar(v.combo);
  }
  function faixa(combo) {
    var f = document.getElementById('nxFontesLabFaixa');
    if (!combo) { if (f) f.remove(); return; }
    if (!f) { f = document.createElement('div'); f.id = 'nxFontesLabFaixa'; f.className = 'flFaixa'; f.setAttribute('role', 'status'); document.body.insertBefore(f, document.body.firstChild); }
    f.innerHTML = '<span class="flFaixaTxt">Teste de fontes: <b>' + esc(combo.nome) + '</b> <span class="flFaixaSo">· só no seu navegador</span></span>' +
      '<button type="button" class="flFaixaBtn" data-fl-voltar="1">Voltar ao padrão</button>';
  }
  function aplicar() {
    var combo = comboAtivo(), html = document.documentElement;
    if (combo) { carregarCss(); html.setAttribute('data-fonte-lab', combo.id); }
    else html.removeAttribute('data-fonte-lab');
    if (document.body) faixa(combo);
    if (painelAtual && document.body.contains(painelAtual)) desenhar();
  }
  function testar(id) {
    var c = master(); if (!c) return;
    if (id === 'padrao') { try { localStorage.removeItem(CHAVE); } catch (e) {} }
    else { try { localStorage.setItem(CHAVE, JSON.stringify({ combo: id, uid: c.authUserId })); } catch (e) { /* sem armazenamento: não testa */ } }
    aplicar();
  }
  // ---------------------------------------------------------------- aba do Painel Master
  var painelAtual = null;
  function amostra(c) {
    return '<div class="flAmostra" data-combo="' + esc(c.id) + '" lang="pt-BR">' +
      '<span class="flAmRotulo">Análise geral · dezembro</span>' +
      '<h3 class="flAmTitulo">Financiamentos em alta na loja</h3>' +
      '<p class="flAmTexto">Ação concluída: o cliente José Antônio aprovou a simulação às 9h, com condição exclusiva e parcelas que cabem no orçamento. Até já, São Paulo!</p>' +
      '<div class="flAmNumeros"><span class="flAmValor">R$ 187.450,90</span><span class="flAmPct">62,5%</span></div>' +
      '<table class="flAmTabela"><thead><tr><th>Loja</th><th class="n">Vendas</th><th class="n">Financ.</th><th class="n">Share</th></tr></thead>' +
      '<tbody><tr><td>Morumbi</td><td class="n">148</td><td class="n">92</td><td class="n">62,2%</td></tr>' +
      '<tr><td>Alphaville</td><td class="n">111</td><td class="n">70</td><td class="n">63,1%</td></tr></tbody></table>' +
      '</div>';
  }
  function desenhar() {
    var p = painelAtual; if (!p) return;
    var c = master();
    if (!c) { p.innerHTML = '<div class="modCard"><p>O Laboratório de fontes é só para o Master.</p></div>'; return; }
    var ativo = comboAtivo();
    var html = '<div class="flLab">' +
      '<div class="flIntro"><h2 class="modSectionTitle">Laboratório de fontes</h2>' +
      '<p>Teste uma combinação de fontes no Portal inteiro, <b>só neste navegador e só para você</b>. Os outros usuários continuam vendo o padrão. ' +
      'Navegue pelas telas reais; para desfazer, use “Voltar ao padrão” na faixa do topo ou aqui.</p>' +
      '<p class="flStatus">' + (ativo ? 'Em teste agora: <b>' + esc(ativo.nome) + '</b>' : 'Em uso: <b>Padrão atual</b>') + '</p></div>' +
      '<div class="flGrade">';
    COMBOS.forEach(function (k) {
      var emUso = ativo ? ativo.id === k.id : k.id === 'padrao';
      html += '<section class="flCartao' + (emUso ? ' flCartaoAtivo' : '') + '" aria-label="' + esc(k.nome) + '">' +
        '<header class="flCartaoTopo"><h3 class="flCartaoNome">' + esc(k.nome) + '</h3>' + (emUso ? '<span class="modBadge flEmUso">em uso</span>' : '') + '</header>' +
        '<dl class="flFontes"><div><dt>Títulos</dt><dd>' + esc(k.titulo) + '</dd></div><div><dt>Texto</dt><dd>' + esc(k.texto) + '</dd></div>' +
        '<div><dt>Números</dt><dd>' + esc(k.numero) + '</dd></div><div><dt>Rótulos</dt><dd>' + esc(k.rotulo) + '</dd></div></dl>' +
        amostra(k) +
        '<div class="flAcoes">' + (emUso
          ? (k.id === 'padrao' ? '<span class="flNota">Padrão em uso</span>' : '<button type="button" class="modBtnGhost" data-fl-voltar="1">Voltar ao padrão</button>')
          : '<button type="button" class="modBtn" data-fl-testar="' + esc(k.id) + '">' + (k.id === 'padrao' ? 'Usar o padrão' : 'Testar no Portal') + '</button>') +
        '</div></section>';
    });
    html += '</div></div>';
    p.innerHTML = html;
  }
  function entrar(painel) { painelAtual = painel; carregarCss(); desenhar(); }
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-fl-testar],[data-fl-voltar]') : null;
    if (!t) return;
    if (t.hasAttribute('data-fl-voltar')) testar('padrao'); else testar(t.getAttribute('data-fl-testar'));
  });
  if (window.NX_AUTH_CORE && typeof window.NX_AUTH_CORE.onStateChange === 'function') window.NX_AUTH_CORE.onStateChange(function () { aplicar(); });
  window.addEventListener('storage', function (e) { if (e.key === CHAVE) aplicar(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aplicar); else aplicar();
  window.NX_FONTES_LAB = { entrar: entrar, combos: function () { return COMBOS.slice(); }, ativo: function () { var c = comboAtivo(); return c ? c.id : 'padrao'; } };
})();
