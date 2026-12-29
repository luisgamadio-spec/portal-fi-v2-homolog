/* Brabus Resultados 3D — números ao vivo.
   Fonte: as mesmas RPCs e o mesmo view-model da Análise Geral do Grupo
   (operational_metrics + NX_DASHBI_REAL_VIEW_MODEL + kpiMetricsFor).
   Período: mês civil de vendas, dia 1 até hoje (ou o último dia, se o mês já fechou),
   comparado com a mesma janela do mês anterior (getPreviousMonthComparablePeriod)
   e com o mês anterior inteiro. Nunca usa a competência de comissão.
   Seguro real: master_operational_spf_audit_period, só para o MASTER, descartando
   SPF simbólico de R$ 1,00. A resposta traz chassi mascarado; este arquivo conta
   e descarta as linhas, sem guardar nem mostrar chassi, vendedor ou cliente. */
(function () {
  'use strict';

  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MESES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseIso(s) {
    var p = String(s || '').split('-').map(Number);
    return p.length === 3 ? new Date(p[0], p[1] - 1, p[2]) : null;
  }
  function nomeLoja(code) {
    return (window.NX_STORE_DISPLAY && window.NX_STORE_DISPLAY.storeDisplayName)
      ? window.NX_STORE_DISPLAY.storeDisplayName(code)
      : String(code || '');
  }
  function nomeMes(d) { return MESES[d.getMonth()]; }
  function reais(v) {
    var n = Number(v || 0);
    var inteiro = n < 0 ? Math.ceil(n) : Math.floor(n);
    return 'R$ ' + Math.abs(inteiro).toLocaleString('pt-BR');
  }
  function reaisSinal(v) {
    var n = Number(v || 0);
    if (Math.abs(n) < 0.005) return 'R$ 0';
    return (n < 0 ? '−' : '+') + reais(Math.abs(n));
  }
  function pct1(v) {
    if (!isFinite(v)) return '—';
    return (Math.round(v * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  }
  function pctHero(v) {
    if (!isFinite(v)) return '—';
    var r = Math.round(v);
    return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + '%';
  }
  function mi(v) {
    var n = Number(v || 0) / 1e6;
    return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' mi';
  }
  function deCada100(parte, total) {
    if (!total) return 0;
    return Math.round((parte / total) * 100);
  }

  function periodoDoMes(ano, mesIndex, hoje) {
    hoje = hoje || new Date();
    var inicio = new Date(ano, mesIndex, 1);
    var ultimo = new Date(ano, mesIndex + 1, 0);
    var aberto = ano === hoje.getFullYear() && mesIndex === hoje.getMonth();
    var fim = aberto ? new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) : ultimo;
    if (fim > ultimo) fim = ultimo;
    var A = window.NX_DASHBI_ADAPTER;
    var prev = A.getPreviousMonthComparablePeriod(inicio, fim);
    var prevCheioIni = new Date(ano, mesIndex - 1, 1);
    var prevCheioFim = new Date(ano, mesIndex, 0);
    return {
      ano: ano,
      mesIndex: mesIndex,
      aberto: aberto,
      inicio: iso(inicio),
      fim: iso(fim),
      prevInicio: iso(prev.start),
      prevFim: iso(prev.end),
      cheioInicio: iso(prevCheioIni),
      cheioFim: iso(prevCheioFim),
      diasMes: ultimo.getDate(),
      diasDecorridos: fim.getDate(),
      rotulo: pad(inicio.getDate()) + '–' + pad(fim.getDate()) + ' ' + MESES_CURTO[mesIndex].toUpperCase() + ' ' + ano,
      mesNome: nomeMes(inicio),
      mesPrevNome: nomeMes(prevCheioIni),
      proximoMesNome: nomeMes(new Date(ano, mesIndex + 1, 1))
    };
  }

  function mesesDisponiveis(hoje) {
    hoje = hoje || new Date();
    var out = [];
    for (var i = 0; i < 12; i++) {
      var d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
      out.push({ ano: d.getFullYear(), mesIndex: d.getMonth(), rotulo: nomeMes(d) + ' ' + d.getFullYear() });
    }
    return out;
  }

  function chamarSpf(start, end) {
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) {
      return Promise.reject({ state: 'BACKEND_ERROR', message: 'Configuração real ausente neste ambiente.' });
    }
    return window.NX_AUTH.getAccessToken().then(function (token) {
      if (!token) return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão expirada.' });
      return fetch(cfg.supabaseUrl + '/rest/v1/rpc/master_operational_spf_audit_period', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.supabasePublishableKey,
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({ p_start: start, p_end: end })
      }).then(function (resp) {
        return resp.json().catch(function () { return null; }).then(function (body) {
          if (!resp.ok) {
            return Promise.reject({ state: resp.status === 401 || resp.status === 403 ? 'PERMISSION_DENIED' : 'BACKEND_ERROR', message: (body && body.message) || 'Não foi possível ler o seguro.' });
          }
          var rows = (body && body.rows) || [];
          var reaisN = 0, simbolicos = 0, liquidoReal = 0;
          rows.forEach(function (r) {
            var bruto = Number(r.spf_bruto || 0);
            if (bruto === 1) simbolicos += 1;
            else if (bruto > 1) {
              reaisN += 1;
              liquidoReal += Number(r.spf_liquido || 0);
            }
          });
          return { reais: reaisN, simbolicos: simbolicos, liquidoReal: liquidoReal, total: rows.length };
        });
      });
    });
  }

  function agregar(metrics) {
    var VM = window.NX_DASHBI_REAL_VIEW_MODEL;
    var A = window.NX_DASHBI_ADAPTER;
    var out = VM.buildRealOut(metrics, { rows: [] });
    var kpi = A.kpiMetricsFor(out, 'Grupo');
    var lojas = {};
    var dept = {
      Novos: { retorno: 0, spf: 0, receita: 0, fins: 0 },
      Seminovos: { retorno: 0, spf: 0, receita: 0, fins: 0 }
    };
    (metrics.rows || []).forEach(function (row) {
      var loja = row.store || 'SEM LOJA';
      var d = row.department === 'SEMINOVOS' ? 'Seminovos' : (row.department === 'NOVOS' ? 'Novos' : row.department);
      if (!lojas[loja]) lojas[loja] = { codigo: loja, nome: nomeLoja(loja), receita: 0, retorno: 0, spf: 0, vendas: 0, fins: 0, novos: 0, seminovos: 0, spfNovos: 0, spfSeminovos: 0 };
      var ret = Number(row.return_value || 0);
      var spf = Number(row.spf_net_value || 0);
      var rec = ret + spf;
      lojas[loja].receita += rec;
      lojas[loja].retorno += ret;
      lojas[loja].spf += spf;
      lojas[loja].vendas += Number(row.sold_count || 0);
      lojas[loja].fins += Number(row.financed_count || 0);
      if (d === 'Novos' || d === 'Seminovos') {
        lojas[loja][d === 'Novos' ? 'novos' : 'seminovos'] += rec;
        lojas[loja][d === 'Novos' ? 'spfNovos' : 'spfSeminovos'] += spf;
        dept[d].retorno += ret;
        dept[d].spf += spf;
        dept[d].receita += rec;
        dept[d].fins += Number(row.financed_count || 0);
      }
    });
    return { kpi: kpi, lojas: lojas, dept: dept, out: out };
  }

  function listaLojas(atual, anterior) {
    var codigos = {};
    Object.keys(atual.lojas).forEach(function (k) { codigos[k] = true; });
    Object.keys(anterior.lojas).forEach(function (k) { codigos[k] = true; });
    return Object.keys(codigos).map(function (k) {
      var a = atual.lojas[k] || { codigo: k, nome: nomeLoja(k), receita: 0, novos: 0, seminovos: 0, spf: 0, vendas: 0, fins: 0 };
      var p = anterior.lojas[k] || { receita: 0, novos: 0, seminovos: 0, spf: 0 };
      var delta = a.receita - p.receita;
      var pct = p.receita ? (delta / p.receita) * 100 : (a.receita ? 100 : 0);
      return {
        codigo: k,
        nome: a.nome || nomeLoja(k),
        receita: a.receita,
        receitaPrev: p.receita,
        delta: delta,
        pct: pct,
        novos: a.novos,
        seminovos: a.seminovos,
        novosPrev: p.novos,
        seminovosPrev: p.seminovos,
        deltaNovos: a.novos - p.novos,
        deltaSeminovos: a.seminovos - p.seminovos,
        spf: a.spf,
        spfPrev: p.spf,
        deltaSpf: a.spf - p.spf,
        vendas: a.vendas,
        fins: a.fins
      };
    });
  }

  function frasePonte(dNovos, dSeguro, dSemi, mesPrev, mesAtual) {
    var caiuNovos = dNovos < -0.5;
    var caiuSeguro = dSeguro < -0.5;
    var subiuSemi = dSemi > 0.5;
    var caiuSemi = dSemi < -0.5;
    var subiuNovos = dNovos > 0.5;
    var subiuSeguro = dSeguro > 0.5;
    if (caiuNovos && subiuSemi && caiuSeguro) {
      return { linha1: 'Seminovos segurou parte da queda de Novos;', linha2: 'faltou o seguro', tom: 'queda' };
    }
    if (caiuNovos && caiuSemi && caiuSeguro) {
      return { linha1: 'Novos, Seminovos e o seguro recuaram', linha2: 'juntos neste recorte', tom: 'queda' };
    }
    if (caiuNovos && caiuSeguro && !subiuSemi && !caiuSemi) {
      return { linha1: 'A queda veio de Novos e do seguro;', linha2: 'Seminovos ficou estável', tom: 'queda' };
    }
    if (subiuNovos && subiuSemi && subiuSeguro) {
      return { linha1: 'Novos, Seminovos e o seguro', linha2: 'avançaram juntos', tom: 'alta' };
    }
    if (subiuSeguro && (caiuNovos || caiuSemi)) {
      return { linha1: 'O seguro avançou e segurou parte', linha2: 'da queda do retorno', tom: 'misto' };
    }
    if (caiuSeguro && (subiuNovos || subiuSemi)) {
      return { linha1: 'O retorno avançou;', linha2: 'faltou o seguro', tom: 'misto' };
    }
    var partes = [];
    if (Math.abs(dNovos) >= 0.5) partes.push('Novos ' + (dNovos < 0 ? 'recuou' : 'avançou'));
    if (Math.abs(dSeguro) >= 0.5) partes.push('seguro ' + (dSeguro < 0 ? 'recuou' : 'avançou'));
    if (Math.abs(dSemi) >= 0.5) partes.push('Seminovos ' + (dSemi < 0 ? 'recuou' : 'avançou'));
    return {
      linha1: partes.length ? partes.join('; ') : 'A receita ficou estável',
      linha2: 'de ' + mesPrev + ' para ' + mesAtual,
      tom: dNovos + dSeguro + dSemi < 0 ? 'queda' : 'alta'
    };
  }

  function montarHistoria(periodo, atual, anterior, cheio, spfAtual, spfPrev, spfCheio) {
    var kpi = atual.kpi;
    var prev = anterior.kpi;
    var full = cheio.kpi;
    var deltaReceita = kpi.receitaTotal - prev.receitaTotal;
    var pctJanela = prev.receitaTotal ? (deltaReceita / prev.receitaTotal) * 100 : 0;
    var pctCheio = full.receitaTotal ? (kpi.receitaTotal / full.receitaTotal) * 100 : 0;
    var porCarro = kpi.vendas ? kpi.receitaTotal / kpi.vendas : 0;
    var lojas = listaLojas(atual, anterior);
    var comBase = lojas.filter(function (l) { return l.receitaPrev > 0 || l.receita > 0; });
    var crescimento = comBase.slice().sort(function (a, b) { return b.pct - a.pct || b.delta - a.delta; })[0] || null;
    var maiorReceita = lojas.slice().sort(function (a, b) { return b.receita - a.receita; })[0] || null;
    var maiorQueda = lojas.slice().sort(function (a, b) { return a.delta - b.delta; })[0] || null;
    var perdasSeguro = lojas.slice().sort(function (a, b) { return a.deltaSpf - b.deltaSpf; });
    var topSeguro = perdasSeguro.filter(function (l) { return l.deltaSpf < -0.5; }).slice(0, 2);

    var dNovos = atual.dept.Novos.retorno - anterior.dept.Novos.retorno;
    var dSemi = atual.dept.Seminovos.retorno - anterior.dept.Seminovos.retorno;
    var dSeguro = kpi.receitaSPF - prev.receitaSPF;
    var ponteFecha = anterior.kpi.receitaTotal + dNovos + dSeguro + dSemi;
    var frase = frasePonte(dNovos, dSeguro, dSemi, periodo.mesPrevNome, periodo.mesNome);

    var penAtual = kpi.fins ? spfAtual.reais / kpi.fins : 0;
    var penPrev = prev.fins ? spfPrev.reais / prev.fins : 0;
    var de100 = deCada100(spfAtual.reais, kpi.fins);
    var eram100 = deCada100(spfPrev.reais, prev.fins);
    var ticket = spfAtual.reais ? spfAtual.liquidoReal / spfAtual.reais : (spfPrev.reais ? spfPrev.liquidoReal / spfPrev.reais : 0);
    var finsMes = periodo.aberto && periodo.diasDecorridos
      ? kpi.fins * (periodo.diasMes / periodo.diasDecorridos)
      : kpi.fins;
    var seguroCaiu = penAtual + 1e-9 < penPrev;
    var estimativa = seguroCaiu ? finsMes * (penPrev - penAtual) * ticket : 0;

    var decisao;
    if (seguroCaiu && topSeguro.length) {
      var nomes = topSeguro.map(function (l) { return l.nome; });
      var onde = nomes.length === 2 ? nomes[0] + ' e ' + nomes[1] : nomes[0];
      decisao = {
        tipo: 'seguro',
        selo: 'RUMO A ' + periodo.proximoMesNome.toUpperCase(),
        linha1: 'Seguro em todo contrato financiado,',
        linha2: 'a começar por ' + onde,
        estimativa: estimativa,
        tambem: maiorQueda && maiorQueda.delta < -0.5
          ? 'Também: plano de retomada com o gerente da ' + maiorQueda.nome
          : 'Também: manter o ritmo das lojas que já cresceram'
      };
    } else if (maiorQueda && maiorQueda.delta < -0.5) {
      decisao = {
        tipo: 'retomada',
        selo: 'RUMO A ' + periodo.proximoMesNome.toUpperCase(),
        linha1: 'Plano de retomada com o gerente',
        linha2: 'da ' + maiorQueda.nome,
        estimativa: 0,
        tambem: crescimento
          ? 'Também: repetir o que funcionou na ' + crescimento.nome
          : 'Também: acompanhar a receita loja a loja'
      };
    } else {
      decisao = {
        tipo: 'manter',
        selo: 'RUMO A ' + periodo.proximoMesNome.toUpperCase(),
        linha1: 'Manter o seguro em todo contrato',
        linha2: 'financiado e o ritmo das lojas',
        estimativa: 0,
        tambem: maiorReceita ? 'Destaque: ' + maiorReceita.nome + ' lidera a receita' : ''
      };
    }

    var abaixo = pctJanela < 0;
    var headline1 = periodo.mesNome.charAt(0).toUpperCase() + periodo.mesNome.slice(1) + ' soma ' + reais(kpi.receitaTotal) + ',';
    var headline2 = pct1(Math.abs(pctJanela)) + (abaixo ? ' abaixo' : ' acima') + ' do ritmo de ' + periodo.mesPrevNome;

    var s2linha2;
    if (crescimento) {
      var puxou = [];
      if (crescimento.deltaNovos > 0.5) puxou.push('Novos');
      if (crescimento.deltaSeminovos > 0.5) puxou.push(crescimento.seminovosPrev < 0.5 ? 'abertura em Seminovos' : 'Seminovos');
      s2linha2 = puxou.length ? 'puxada por ' + puxou.join(' e ') : 'maior avanço percentual entre as lojas';
    } else {
      s2linha2 = 'sem loja com base de comparação';
    }

    var falas = [
      periodo.mesNome.charAt(0).toUpperCase() + periodo.mesNome.slice(1) + ' soma ' + reais(kpi.receitaTotal) + ' de receita — ' + reais(porCarro) + ' por carro vendido, ' + pct1(Math.abs(pctJanela)) + (abaixo ? ' abaixo' : ' acima') + ' do ritmo de ' + periodo.mesPrevNome + '.',
      crescimento
        ? 'Entre as lojas, ' + crescimento.nome + ' liderou a alta: ' + pctHero(crescimento.pct) + ' (' + reaisSinal(crescimento.delta) + '), ' + s2linha2 + '.'
        : 'Não há loja com receita no período anterior para medir a alta.',
      'Na ponte por produto, ' + frase.linha1.replace(/;$/, '') + ' ' + frase.linha2 + ' (' + reaisSinal(dSeguro) + ').',
      seguroCaiu
        ? 'Recuperar o nível de ' + periodo.mesPrevNome + ' em ' + periodo.proximoMesNome + ' vale cerca de ' + reais(estimativa) + ' por mês.'
        : 'O seguro não perdeu penetração neste recorte: ' + de100 + ' de cada 100 contratos financiados.',
      decisao.tipo === 'seguro'
        ? 'A decisão: seguro em todo contrato financiado, ' + decisao.linha2 + '.'
        : 'A decisão: ' + decisao.linha1 + ' ' + decisao.linha2 + '.'
    ];

    return {
      periodo: periodo,
      fonte: {
        receita: kpi.receitaTotal,
        receitaPrev: prev.receitaTotal,
        receitaCheia: full.receitaTotal,
        retorno: kpi.receita,
        spf: kpi.receitaSPF,
        retornoPrev: prev.receita,
        spfPrev: prev.receitaSPF,
        vendas: kpi.vendas,
        fins: kpi.fins,
        finsPrev: prev.fins,
        producao: kpi.producao,
        share: kpi.share,
        ponteFecha: ponteFecha,
        ponteOk: Math.abs(ponteFecha - kpi.receitaTotal) < 0.02
      },
      tela1: {
        headline1: headline1,
        headline2: headline2,
        receita: kpi.receitaTotal,
        receitaTxt: reais(kpi.receitaTotal).replace('R$ ', ''),
        pctCheio: pctCheio,
        pctCheioTxt: pct1(pctCheio),
        receitaCheiaTxt: reais(full.receitaTotal),
        porCarroTxt: reais(porCarro),
        vendas: kpi.vendas,
        producaoTxt: mi(kpi.producao),
        fins: kpi.fins,
        shareTxt: pct1(kpi.share * 100),
        mesPrev: periodo.mesPrevNome
      },
      tela2: {
        loja: crescimento,
        maior: maiorReceita,
        headline1: crescimento ? crescimento.nome + ' liderou a alta das lojas,' : 'As lojas neste recorte,',
        headline2: s2linha2,
        hero: crescimento ? pctHero(crescimento.pct) : '—',
        sub: crescimento
          ? crescimento.nome + ' foi de ' + reais(crescimento.receitaPrev) + ' para ' + reais(crescimento.receita) + ' (' + reaisSinal(crescimento.delta) + ')'
          : '',
        chipNovos: crescimento ? reaisSinal(crescimento.deltaNovos) : '—',
        chipSemi: crescimento ? reaisSinal(crescimento.deltaSeminovos) : '—',
        splitTxt: crescimento ? 'Novos ' + reaisSinal(crescimento.deltaNovos) + ' · Seminovos ' + reaisSinal(crescimento.deltaSeminovos) : ''
      },
      tela3: {
        frase: frase,
        prev: prev.receitaTotal,
        atual: kpi.receitaTotal,
        dNovos: dNovos,
        dSeguro: dSeguro,
        dSemi: dSemi,
        finsNovos: atual.dept.Novos.fins,
        finsNovosPrev: anterior.dept.Novos.fins,
        finsSemi: atual.dept.Seminovos.fins,
        finsSemiPrev: anterior.dept.Seminovos.fins,
        retornoPrev: prev.receita,
        spfPrev: prev.receitaSPF,
        retornoAtual: kpi.receita,
        spfAtual: kpi.receitaSPF
      },
      tela4: {
        de100: de100,
        eram100: eram100,
        reais: spfAtual.reais,
        reaisPrev: spfPrev.reais,
        simbolicos: spfAtual.simbolicos,
        simbolicosPrev: spfPrev.simbolicos,
        fins: kpi.fins,
        finsPrev: prev.fins,
        penAtual: penAtual,
        penPrev: penPrev,
        ticket: ticket,
        finsMes: finsMes,
        estimativa: estimativa,
        seguroCaiu: seguroCaiu,
        mesPrev: periodo.mesPrevNome,
        proximo: periodo.proximoMesNome
      },
      tela5: decisao,
      falas: falas,
      criterios: {
        spfCheioReais: spfCheio.reais,
        spfCheioFins: full.fins
      }
    };
  }

  function carregar(ano, mesIndex) {
    var P = window.NX_DASHBI_REAL_PROVIDER;
    var periodo = periodoDoMes(ano, mesIndex, new Date());
    return Promise.all([
      P.loadMetrics(periodo.inicio, periodo.fim),
      P.loadMetrics(periodo.prevInicio, periodo.prevFim),
      P.loadMetrics(periodo.cheioInicio, periodo.cheioFim),
      chamarSpf(periodo.inicio, periodo.fim),
      chamarSpf(periodo.prevInicio, periodo.prevFim),
      chamarSpf(periodo.cheioInicio, periodo.cheioFim)
    ]).then(function (r) {
      return montarHistoria(periodo, agregar(r[0]), agregar(r[1]), agregar(r[2]), r[3], r[4], r[5]);
    });
  }

  window.NX_BRABUS_3D_DADOS = {
    periodoDoMes: periodoDoMes,
    mesesDisponiveis: mesesDisponiveis,
    carregar: carregar,
    reais: reais,
    reaisSinal: reaisSinal,
    pct1: pct1
  };
})();
