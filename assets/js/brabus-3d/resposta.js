/* Brabus Resultados — monta a resposta em cenas.
   Cada cena tem um destaque e no máximo mais três medidas. Os valores crus
   ficam em conferencia, para bater com a Análise Geral no centavo. */
(function () {
  'use strict';

  function cent(v) {
    var n = Number(v || 0);
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(v) {
    return ((Number(v) || 0) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  }
  function n1(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  function inteiro(v) { return Math.round(Number(v) || 0).toLocaleString('pt-BR'); }
  function sinalPct(atual, ant) {
    if (!ant) return atual ? '+100%' : '0%';
    var p = ((atual - ant) / Math.abs(ant)) * 100;
    var r = Math.round(p);
    return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + '%';
  }
  function nomeLoja(c) { return window.NX_BRABUS_CONSULTA.nomeLoja(c); }

  function onde(p) {
    var partes = [];
    if (p.modelo) partes.push(p.modelo);
    else if (p.familia) partes.push(p.familia === 'ECLIPSE CROSS' ? 'Eclipse Cross' : p.familia.charAt(0) + p.familia.slice(1).toLowerCase());
    if (p.loja) partes.push(nomeLoja(p.loja));
    if (p.departamento && p.departamento !== 'Grupo') partes.push(p.departamento);
    else if (!p.loja && !p.familia) partes.push('Grupo');
    if (p.plano) partes.push(p.plano);
    return partes.join(' · ');
  }

  function cenaResumo(titulo, heroRotulo, heroValor, heroCru, apoios, legenda, forma) {
    return {
      forma: forma || 'resumo',
      titulo: titulo,
      hero: { rotulo: heroRotulo, valor: heroValor, cru: heroCru },
      apoios: (apoios || []).slice(0, 3),
      legenda: legenda
    };
  }

  function kpiCenas(dados, tituloBase) {
    var a = dados.atual.kpi, b = dados.anterior.kpi, p = dados.pedido;
    var leg = tituloBase + ' em ' + p.rotuloPeriodo + ': receita total ' + cent(a.receitaTotal) +
      ', ' + sinalPct(a.receitaTotal, b.receitaTotal) + ' contra ' + cent(b.receitaTotal) +
      ' no período anterior. Receita ' + cent(a.receita) + ' e seguro ' + cent(a.receitaSPF) + '.';
    var cenas = [
      cenaResumo(tituloBase, 'Receita total', cent(a.receitaTotal), a.receitaTotal, [
        { rotulo: 'Vendas', valor: inteiro(a.vendas), cru: a.vendas },
        { rotulo: 'Share', valor: pct(a.share), cru: a.share },
        { rotulo: 'Produção', valor: cent(a.producao), cru: a.producao }
      ], leg),
      {
        forma: 'torres',
        titulo: tituloBase,
        hero: { rotulo: 'Contra o período anterior', valor: sinalPct(a.receitaTotal, b.receitaTotal), cru: a.receitaTotal - b.receitaTotal },
        apoios: [
          { rotulo: 'Receita', valor: cent(a.receita), cru: a.receita },
          { rotulo: 'Receita SPF', valor: cent(a.receitaSPF), cru: a.receitaSPF },
          { rotulo: 'Financiamentos', valor: inteiro(a.fins), cru: a.fins }
        ],
        torres: [
          { nome: 'Anterior', valor: b.receitaTotal, texto: cent(b.receitaTotal) },
          { nome: 'Atual', valor: a.receitaTotal, texto: cent(a.receitaTotal) }
        ],
        legenda: 'Receita ' + cent(a.receita) + ' mais seguro líquido ' + cent(a.receitaSPF) + ' fecham a receita total. Retorno médio ' + pct(a.retorno) + '.'
      }
    ];
    return cenas;
  }

  function familiaCenas(dados) {
    var p = dados.pedido;
    var a = dados.atual.familia.totais, b = dados.anterior.familia.totais;
    var nome = p.modelo || (p.familia === 'ECLIPSE CROSS' ? 'Eclipse Cross' : p.familia);
    if (p.modelo && dados.atual.modelo) {
      a = dados.atual.modelo;
      b = (dados.anterior.familia.modelos.filter(function (m) { return m.Modelo === p.modelo; })[0]) || b;
    }
    var cenas = [
      cenaResumo(nome, 'Receita total', cent(a.receitaTotal), a.receitaTotal, [
        { rotulo: 'Volume', valor: inteiro(a.volume), cru: a.volume },
        { rotulo: 'Financiamentos', valor: inteiro(a.financiada), cru: a.financiada },
        { rotulo: 'Penetração', valor: pct(a.penetracao), cru: a.penetracao }
      ], nome + ' em ' + p.rotuloPeriodo + ': ' + inteiro(a.volume) + ' vendidos, ' + inteiro(a.financiada) +
        ' financiados, receita total ' + cent(a.receitaTotal) + ', ' + sinalPct(a.receitaTotal, b.receitaTotal) + ' contra o período anterior.'),
      (function () {
        var mods = (dados.atual.familia.modelos || []).filter(function (m) { return m.volume > 0; }).slice(0, 6);
        if (p.modelo || !mods.length) {
          return cenaResumo(nome, 'Ticket médio', cent(a.ticket), a.ticket, [
            { rotulo: 'Produção', valor: cent(a.producao), cru: a.producao },
            { rotulo: 'Receita', valor: cent(a.receita), cru: a.receita },
            { rotulo: 'Receita SPF', valor: cent(a.receitaSPF), cru: a.receitaSPF }
          ], 'Ticket médio ' + cent(a.ticket) + '. Produção ' + cent(a.producao) + '. Receita ' + cent(a.receita) + ' e seguro ' + cent(a.receitaSPF) + '. Retorno médio ' + pct(a.retornoMedio) + '.');
        }
        return {
          forma: 'torres',
          titulo: nome + ' · modelos',
          hero: { rotulo: 'Ticket médio', valor: cent(a.ticket), cru: a.ticket },
          apoios: mods.slice(0, 3).map(function (m) { return { rotulo: m.Modelo.replace(p.familia + ' ', ''), valor: inteiro(m.volume), cru: m.volume }; }),
          torres: mods.map(function (m) { return { nome: m.Modelo.replace(p.familia + ' ', ''), valor: m.volume, texto: inteiro(m.volume) }; }),
          legenda: 'Volume por modelo de ' + nome + '. Ticket médio ' + cent(a.ticket) + ', produção ' + cent(a.producao) + '.'
        };
      })(),
      cenaResumo(nome, 'Parcela média', cent(a.pmtMed), a.pmtMed, [
        { rotulo: 'Prazo médio', valor: n1(a.prazoMedio) + 'x', cru: a.prazoMedio },
        { rotulo: 'Entrada média', valor: cent(a.entradaMed), cru: a.entradaMed },
        { rotulo: 'Entrada', valor: pct(a.entradaPct), cru: a.entradaPct }
      ], 'Prazo médio ' + n1(a.prazoMedio) + ' vezes, parcela média ' + cent(a.pmtMed) + ', entrada média ' + cent(a.entradaMed) + '.')
    ];
    var planos = [
      { nome: 'Subsidiado', valor: a.subsidiadoQtd },
      { nome: 'Reversão', valor: a.reversaoQtd },
      { nome: 'Coparticipado', valor: a.coparticipadoQtd },
      { nome: 'Balão', valor: a.balaoQtd },
      { nome: 'Linear', valor: a.linearQtd }
    ];
    var destaque = planos.slice().sort(function (x, y) {
      if (y.valor !== x.valor) return y.valor - x.valor;
      var prio = { Subsidiado: 5, 'Reversão': 4, Coparticipado: 3, 'Balão': 2, Linear: 1 };
      return (prio[y.nome] || 0) - (prio[x.nome] || 0);
    })[0];
    cenas.push({
      forma: 'composicao',
      titulo: nome + ' · planos',
      hero: { rotulo: 'Plano em destaque', valor: destaque && destaque.valor ? destaque.nome : '—', cru: destaque ? destaque.valor : 0 },
      apoios: planos.filter(function (x) { return x.valor > 0 && x.nome !== (destaque && destaque.nome); }).slice(0, 3).map(function (x) { return { rotulo: x.nome, valor: inteiro(x.valor), cru: x.valor }; }),
      fatias: planos,
      legenda: 'Planos de ' + nome + ': destaque ' + (destaque ? destaque.nome : '—') + '.'
    });
    return cenas.slice(0, 4);
  }

  function lojaCenas(dados) {
    var p = dados.pedido;
    var cenas = kpiCenas(dados, nomeLoja(p.loja) + (p.departamento !== 'Grupo' ? ' · ' + p.departamento : ''));
    var rows = (dados.atual.novosLoja || []).filter(function (r) { return !r._total && (!p.loja || r.Loja === p.loja); });
    var eu = rows[0];
    if (p.departamento !== 'Seminovos' && eu) {
      cenas.push({
        forma: 'composicao',
        titulo: nomeLoja(p.loja) + ' · planos de Novos',
        hero: { rotulo: 'Plano destaque', valor: eu.PlanoDestaque || '—', cru: eu.Financiados },
        apoios: [
          { rotulo: 'Vendidos', valor: inteiro(eu.Vendidos), cru: eu.Vendidos },
          { rotulo: 'Financiados', valor: inteiro(eu.Financiados), cru: eu.Financiados },
          { rotulo: 'Balão', valor: inteiro(eu.Balao), cru: eu.Balao }
        ],
        fatias: [
          { nome: 'Subsidiado', valor: eu.Subsidiada },
          { nome: 'Reversão', valor: eu.Reversao },
          { nome: 'Coparticipado', valor: eu.Coparticipada },
          { nome: 'Balão', valor: eu.Balao },
          { nome: 'Linear', valor: eu.Linear }
        ],
        legenda: nomeLoja(p.loja) + ' em Novos: plano destaque ' + (eu.PlanoDestaque || '—') + ', ' + inteiro(eu.Vendidos) + ' vendidos e ' + inteiro(eu.Financiados) + ' financiados.'
      });
    }
    if (p.departamento !== 'Seminovos' && dados.atual.familia == null) {
      var filtradoModelos = [];
      ['OUTLANDER', 'TRITON', 'ECLIPSE CROSS'].forEach(function (f) {
        var fam = window.NX_DASHBI_REAL_VIEW_MODEL.modelRowsForFamily(
          { modelMetricsRows: (dados.brutoAtual.modelMetricsRows || []).filter(function (r) { return !p.loja || r.store === p.loja; }) },
          f
        );
        var vol = fam.reduce(function (s, m) { return s + (m.volume || 0); }, 0);
        if (vol) filtradoModelos.push({ nome: f === 'ECLIPSE CROSS' ? 'Eclipse' : f.charAt(0) + f.slice(1).toLowerCase(), valor: vol, texto: inteiro(vol) });
      });
      if (filtradoModelos.length) {
        cenas.push({
          forma: 'torres',
          titulo: nomeLoja(p.loja) + ' · modelos',
          hero: { rotulo: 'Famílias', valor: String(filtradoModelos.length), cru: filtradoModelos.length },
          apoios: [],
          torres: filtradoModelos,
          legenda: 'Volume de Novos por família em ' + nomeLoja(p.loja) + '.'
        });
      }
    }
    return cenas.slice(0, 4);
  }

  function rankingCenas(dados, tipo) {
    var lista = tipo === 'vendedor' ? dados.atual.vendedores : dados.atual.lojas;
    var top = lista.slice(0, 6);
    var hero = top[0];
    return [{
      forma: 'torres',
      titulo: tipo === 'vendedor' ? 'Ranking de vendedores' : 'Ranking de lojas',
      hero: { rotulo: hero ? (hero.nome || hero.Nome) : '—', valor: hero ? cent(hero.receitaTotal) : '—', cru: hero ? hero.receitaTotal : 0 },
      apoios: top.slice(1, 4).map(function (x) { return { rotulo: x.nome || String(x.Nome || '').split(' | ')[0], valor: cent(x.receitaTotal), cru: x.receitaTotal }; }),
      torres: top.map(function (x) { return { nome: x.nome || String(x.Nome || '').split(' | ')[0], valor: x.receitaTotal, texto: cent(x.receitaTotal) }; }),
      legenda: (tipo === 'vendedor' ? 'Vendedores' : 'Lojas') + ' por receita total em ' + dados.pedido.rotuloPeriodo + '. Primeiro: ' + (hero ? (hero.nome || String(hero.Nome).split(' | ')[0]) + ', ' + cent(hero.receitaTotal) : 'sem dados') + '.'
    }];
  }

  function planosCenas(dados) {
    var p = dados.pedido;
    var counts = dados.atual.planos;
    if (p.familia && dados.atual.familia) {
      var t = dados.atual.familia.totais;
      counts = { SUBSIDIADO: t.subsidiadoQtd, 'REVERSÃO': t.reversaoQtd, COPARTICIPADO: t.coparticipadoQtd, 'BALÃO': t.balaoQtd, LINEAR: t.linearQtd };
    }
    var fatias = [
      { nome: 'Subsidiado', valor: counts.SUBSIDIADO || 0 },
      { nome: 'Reversão', valor: counts['REVERSÃO'] || 0 },
      { nome: 'Coparticipado', valor: counts.COPARTICIPADO || 0 },
      { nome: 'Balão', valor: counts['BALÃO'] || 0 },
      { nome: 'Linear', valor: counts.LINEAR || 0 }
    ];
    var dest = fatias.slice().sort(function (a, b) {
      if (b.valor !== a.valor) return b.valor - a.valor;
      var prio = { Subsidiado: 5, 'Reversão': 4, Coparticipado: 3, 'Balão': 2, Linear: 1 };
      return (prio[b.nome] || 0) - (prio[a.nome] || 0);
    })[0];
    return [{
      forma: 'composicao',
      titulo: 'Planos de Novos' + (p.familia ? ' · ' + p.familia : ''),
      hero: { rotulo: 'Mais vendido', valor: dest.nome, cru: dest.valor },
      apoios: fatias.filter(function (f) { return f.nome !== dest.nome && f.valor > 0; }).slice(0, 3).map(function (f) { return { rotulo: f.nome, valor: inteiro(f.valor), cru: f.valor }; }),
      fatias: fatias,
      legenda: 'O plano mais vendido de Novos em ' + p.rotuloPeriodo + ' é ' + dest.nome + ', com ' + inteiro(dest.valor) + ' contratos.'
    }];
  }

  function seguroCenas(dados) {
    var a = dados.atual.kpi, b = dados.anterior.kpi;
    var fins = a.fins || 0, finsP = b.fins || 0;
    var reais = dados.seguro ? dados.seguro.reais : null;
    var reaisP = dados.seguroAnterior ? dados.seguroAnterior.reais : null;
    var de100 = reais == null || !fins ? null : Math.round((reais / fins) * 100);
    var eram = reaisP == null || !finsP ? null : Math.round((reaisP / finsP) * 100);
    var cenas = [
      cenaResumo('Seguro', 'Receita SPF', cent(a.receitaSPF), a.receitaSPF, [
        { rotulo: 'Receita total', valor: cent(a.receitaTotal), cru: a.receitaTotal },
        { rotulo: 'Anterior', valor: cent(b.receitaSPF), cru: b.receitaSPF },
        { rotulo: 'Financiamentos', valor: inteiro(fins), cru: fins }
      ], 'A receita do seguro segue a Análise Geral: ' + cent(a.receitaSPF) + ' líquidos em ' + dados.pedido.rotuloPeriodo + '.')
    ];
    if (de100 != null) {
      cenas.push({
        forma: 'esferas',
        titulo: 'Contratos com seguro',
        hero: { rotulo: 'De cada 100', valor: String(de100), cru: de100 },
        apoios: [
          { rotulo: 'Antes', valor: String(eram), cru: eram },
          { rotulo: 'Com seguro', valor: inteiro(reais), cru: reais },
          { rotulo: 'Simbólicos fora', valor: inteiro(dados.seguro.simbolicos), cru: dados.seguro.simbolicos }
        ],
        esferas: { de100: de100, eram100: eram || 0 },
        legenda: de100 + ' de cada 100 contratos financiados saíram com seguro. Eram ' + eram + '. O SPF de R$ 1,00 ficou de fora desta conta.'
      });
    }
    return cenas;
  }

  function conferencia(dados) {
    var p = dados.pedido;
    var a = dados.atual, b = dados.anterior;
    var out = {
      periodo: { inicio: p.inicio, fim: p.fim, comparacaoInicio: p.comparacaoInicio, comparacaoFim: p.comparacaoFim },
      filtros: { loja: p.loja, departamento: p.departamento, familia: p.familia, modelo: p.modelo, plano: p.plano },
      kpi: a.kpi,
      kpiAnterior: b.kpi
    };
    if (a.familia) { out.familia = a.familia.totais; out.familiaAnterior = b.familia.totais; out.modelos = a.familia.modelos; }
    if (a.modelo) out.modelo = a.modelo;
    if (p.loja) {
      out.loja = (a.lojas || []).filter(function (l) { return l.codigo === p.loja; })[0] || null;
      if (p.departamento !== 'Seminovos') {
        out.novosLoja = (a.novosLoja || []).filter(function (r) { return r.Loja === p.loja; })[0] || null;
      }
    }
    out.planos = a.planos;
    out.lojas = a.lojas;
    if (dados.seguro) out.seguro = dados.seguro;
    return out;
  }

  function montar(dados) {
    var p = dados.pedido;
    var cenas;
    if (p.intencao === 'ranking_lojas') cenas = rankingCenas(dados, 'loja');
    else if (p.intencao === 'ranking_vendedores') cenas = rankingCenas(dados, 'vendedor');
    else if (p.intencao === 'planos' || p.plano) cenas = planosCenas(dados);
    else if (p.intencao === 'seguro') cenas = seguroCenas(dados);
    else if (p.familia || p.modelo) cenas = familiaCenas(dados);
    else if (p.loja) cenas = lojaCenas(dados);
    else cenas = kpiCenas(dados, p.departamento === 'Grupo' ? 'Grupo' : p.departamento);
    if (p.intencao === 'ponte' && cenas.length === 1) cenas = kpiCenas(dados, onde(p));
    return {
      titulo: onde(p),
      periodo: p.rotuloPeriodo + ' · contra ' + p.comparacaoInicio.slice(8) + '/' + p.comparacaoInicio.slice(5, 7) + ' a ' + p.comparacaoFim.slice(8) + '/' + p.comparacaoFim.slice(5, 7),
      cenas: cenas,
      falas: cenas.map(function (c) { return c.legenda; }),
      conferencia: conferencia(dados)
    };
  }

  window.NX_BRABUS_RESPOSTA = { montar: montar, cent: cent };
})();
