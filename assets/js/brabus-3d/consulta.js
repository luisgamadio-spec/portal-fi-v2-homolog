/* Brabus Resultados — números da Análise Geral.
   Mesmas RPCs e o mesmo view-model da tela: operational_metrics,
   operational_model_metrics, buildRealOut, kpiMetricsFor, rankingFromViews,
   modelRowsForFamily, buildNovosLojaRows. Filtro de loja igual ao da Análise Geral. */
(function () {
  'use strict';

  var cache = {};

  function nomeLoja(code) {
    return (window.NX_STORE_DISPLAY && window.NX_STORE_DISPLAY.storeDisplayName)
      ? window.NX_STORE_DISPLAY.storeDisplayName(code) : String(code || '');
  }

  function chave(ini, fim) { return ini + '|' + fim; }

  function carregarPeriodo(ini, fim) {
    var k = chave(ini, fim);
    if (cache[k]) return cache[k];
    var P = window.NX_DASHBI_REAL_PROVIDER;
    var VM = window.NX_DASHBI_REAL_VIEW_MODEL;
    cache[k] = Promise.all([P.loadMetrics(ini, fim), P.loadModels(ini, fim)]).then(function (pair) {
      return VM.buildRealOut(pair[0], pair[1]);
    }).catch(function (err) {
      delete cache[k];
      throw err;
    });
    return cache[k];
  }

  function filtrarLoja(out, loja) {
    if (!loja) return out;
    var A = window.NX_DASHBI_ADAPTER;
    var sales = (out.sales || []).filter(function (x) { return x.loja === loja; });
    var fins = (out.fins || []).filter(function (x) { return x.loja === loja; });
    var filtered = {};
    Object.keys(out).forEach(function (k) { filtered[k] = out[k]; });
    filtered.sales = sales;
    filtered.fins = fins;
    filtered.aggs = A.aggregate({ sales: sales, fins: fins });
    if (out.modelMetricsRows) {
      filtered.modelMetricsRows = out.modelMetricsRows.filter(function (r) { return r.store === loja; });
    }
    return filtered;
  }

  function visao(out, dept) {
    var A = window.NX_DASHBI_ADAPTER;
    if (!dept || dept === 'Grupo') return out;
    var sales = (out.sales || []).filter(function (x) { return x.dept === dept; });
    var fins = (out.fins || []).filter(function (x) { return x.dept === dept; });
    return { sales: sales, fins: fins, aggs: A.aggregate({ sales: sales, fins: fins }), modelMetricsRows: out.modelMetricsRows };
  }

  function kpiDe(out, dept) {
    return window.NX_DASHBI_ADAPTER.kpiMetricsFor(out, dept || 'Grupo');
  }

  function planosNovos(out) {
    var A = window.NX_DASHBI_ADAPTER;
    var counts = { LINEAR: 0, 'BALÃO': 0, COPARTICIPADO: 0, SUBSIDIADO: 0, 'REVERSÃO': 0 };
    (out.fins || []).forEach(function (f) {
      if (f.dept !== 'Novos') return;
      var k = A.planoKeyOperacao(f);
      counts[k] = (counts[k] || 0) + 1;
    });
    return counts;
  }

  function familiaDe(out, familia) {
    var VM = window.NX_DASHBI_REAL_VIEW_MODEL;
    var rows = VM.modelRowsForFamily(out, familia);
    var tot = { volume: 0, financiada: 0, producao: 0, receita: 0, receitaSPF: 0, receitaTotal: 0,
      prazoW: 0, pmtW: 0, entradaTotal: 0, entradaVenda: 0, entradaQtd: 0,
      subsidiadoQtd: 0, reversaoQtd: 0, coparticipadoQtd: 0, balaoQtd: 0, linearQtd: 0, balaoW: 0, balaoN: 0 };
    rows.forEach(function (r) {
      tot.volume += r.volume || 0;
      tot.financiada += r.financiada || 0;
      tot.producao += r.producao || 0;
      tot.receita += r.receita || 0;
      tot.receitaSPF += r.receitaSPF || 0;
      tot.receitaTotal += r.receitaTotal || 0;
      tot.prazoW += (r.prazoMedio || 0) * (r.financiada || 0);
      tot.pmtW += (r.pmtMed || 0) * (r.financiada || 0);
      tot.entradaTotal += r.entradaTotal || 0;
      tot.entradaVenda += r.valorVendaTotal || 0;
      tot.entradaQtd += r.entradaQtd || 0;
      tot.subsidiadoQtd += r.subsidiadoQtd || 0;
      tot.reversaoQtd += r.reversaoQtd || 0;
      tot.coparticipadoQtd += r.coparticipadoQtd || 0;
      tot.balaoQtd += r.balaoQtd || 0;
      tot.linearQtd += r.linearQtd || 0;
      tot.balaoW += (r.balaoMed || 0) * (r.balaoQtd || 0);
      tot.balaoN += r.balaoQtd || 0;
    });
    tot.penetracao = tot.volume ? tot.financiada / tot.volume : 0;
    tot.ticket = tot.financiada ? tot.producao / tot.financiada : 0;
    tot.retornoMedio = tot.producao ? tot.receitaTotal / tot.producao : 0;
    tot.prazoMedio = tot.financiada ? tot.prazoW / tot.financiada : 0;
    tot.pmtMed = tot.financiada ? tot.pmtW / tot.financiada : 0;
    tot.entradaMed = tot.entradaQtd ? tot.entradaTotal / tot.entradaQtd : 0;
    tot.entradaPct = tot.entradaVenda ? tot.entradaTotal / tot.entradaVenda : 0;
    tot.balaoMed = tot.balaoN ? tot.balaoW / tot.balaoN : 0;
    return { totais: tot, modelos: rows };
  }

  function lojasDe(out, dept) {
    var A = window.NX_DASHBI_ADAPTER;
    var base = visao(out, dept === 'Grupo' ? 'Grupo' : dept);
    var agg = base.aggs;
    return Object.keys(agg.vendasLoja || {}).map(function (loja) {
      var v = agg.vendasLoja[loja] || { qtd: 0 };
      var f = (agg.finLoja && agg.finLoja[loja]) || { qtd: 0, producao: 0, receita: 0, receitaSPF: 0, receitaTotal: 0 };
      return {
        codigo: loja,
        nome: nomeLoja(loja),
        vendas: v.qtd || 0,
        fins: f.qtd || 0,
        share: v.qtd ? (f.qtd || 0) / v.qtd : 0,
        producao: f.producao || 0,
        receita: f.receita || 0,
        receitaSPF: f.receitaSPF || 0,
        receitaTotal: f.receitaTotal || ((f.receita || 0) + (f.receitaSPF || 0))
      };
    }).sort(function (a, b) { return b.receitaTotal - a.receitaTotal; });
  }

  function rankingVendedores(out, dept) {
    var A = window.NX_DASHBI_ADAPTER;
    var sales = dept === 'Grupo' ? out.sales : (out.sales || []).filter(function (x) { return x.dept === dept; });
    var fins = dept === 'Grupo' ? out.fins : (out.fins || []).filter(function (x) { return x.dept === dept; });
    return A.rankingFromViews(sales, fins, 'vendedor').slice(0, 10);
  }

  function chamarSpf(ini, fim) {
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    if (!cfg.supabaseUrl || !window.NX_AUTH) return Promise.resolve(null);
    return window.NX_AUTH.getAccessToken().then(function (token) {
      if (!token) return null;
      return fetch(cfg.supabaseUrl + '/rest/v1/rpc/master_operational_spf_audit_period', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabasePublishableKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ p_start: ini, p_end: fim })
      }).then(function (resp) { return resp.ok ? resp.json() : null; }).then(function (body) {
        if (!body || !Array.isArray(body.rows)) return null;
        var reais = 0, simbolicos = 0;
        body.rows.forEach(function (r) {
          var bruto = Number(r.spf_bruto || 0);
          if (bruto === 1) simbolicos += 1;
          else if (bruto > 1) reais += 1;
        });
        return { reais: reais, simbolicos: simbolicos };
      }).catch(function () { return null; });
    });
  }

  function montarLado(out, pedido) {
    var filtrado = filtrarLoja(out, pedido.loja);
    var dept = pedido.departamento || 'Grupo';
    var kpi = kpiDe(filtrado, dept);
    var lado = {
      kpi: kpi,
      planos: planosNovos(filtrarLoja(out, pedido.loja)),
      novosLoja: window.NX_DASHBI_ADAPTER.buildNovosLojaRows(filtrarLoja(out, pedido.loja)),
      lojas: lojasDe(filtrado, dept),
      vendedores: rankingVendedores(filtrado, dept)
    };
    if (pedido.familia) lado.familia = familiaDe(filtrado, pedido.familia);
    if (pedido.modelo && lado.familia) {
      lado.modelo = lado.familia.modelos.filter(function (m) { return m.Modelo === pedido.modelo; })[0] || null;
    }
    if (pedido.plano) {
      var fins = visao(filtrado, dept === 'Grupo' ? 'Novos' : dept).fins.filter(function (f) {
        return window.NX_DASHBI_ADAPTER.planoKeyOperacao(f) === pedido.plano && (dept === 'Grupo' ? f.dept === 'Novos' : true);
      });
      var prod = 0, rec = 0, spf = 0;
      fins.forEach(function (f) { prod += f.producao || 0; rec += f.receita || 0; spf += f.receitaSPF || 0; });
      lado.plano = { nome: pedido.plano, fins: fins.length, producao: prod, receita: rec, receitaSPF: spf, receitaTotal: rec + spf, ticket: fins.length ? prod / fins.length : 0 };
    }
    return lado;
  }

  function consultar(pedido) {
    return Promise.all([
      carregarPeriodo(pedido.inicio, pedido.fim),
      carregarPeriodo(pedido.comparacaoInicio, pedido.comparacaoFim),
      pedido.intencao === 'seguro' ? chamarSpf(pedido.inicio, pedido.fim) : Promise.resolve(null),
      pedido.intencao === 'seguro' ? chamarSpf(pedido.comparacaoInicio, pedido.comparacaoFim) : Promise.resolve(null)
    ]).then(function (r) {
      return {
        pedido: pedido,
        atual: montarLado(r[0], pedido),
        anterior: montarLado(r[1], pedido),
        seguro: r[2],
        seguroAnterior: r[3],
        brutoAtual: r[0]
      };
    });
  }

  window.NX_BRABUS_CONSULTA = { consultar: consultar, nomeLoja: nomeLoja, carregarPeriodo: carregarPeriodo };
})();
