/* Brabus Resultados — leitura do pedido.
   Tira do texto o período, a loja, o departamento, a família, o modelo, o plano,
   o vendedor e o tipo de resposta. O que ficar ambíguo volta como pergunta curta.
   Salário e comissão são recusados. Assuntos fora da Análise Geral seguem o caminho antigo. */
(function () {
  'use strict';

  var MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MESES_TELA = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  var LOJAS = [
    { codigo: 'EUROPA', nomes: ['jardim europa', 'jd europa', 'europa'] },
    { codigo: 'ALPHAVILLE', nomes: ['alphaville'] },
    { codigo: 'ANALIA FRANCO', nomes: ['analia franco', 'analia'] },
    { codigo: 'BANDEIRANTES', nomes: ['bandeirantes'] },
    { codigo: 'BARRA FUNDA', nomes: ['barra funda', 'barra'] },
    { codigo: 'GASTAO', nomes: ['gastao vidigal', 'gastao'] },
    { codigo: 'NACOES', nomes: ['nacoes unidas', 'nacoes'] },
    { codigo: 'ABC', nomes: ['abc'] }
  ];

  var FAMILIAS = [
    { nome: 'ECLIPSE CROSS', chaves: ['eclipse cross', 'eclipse'] },
    { nome: 'OUTLANDER', chaves: ['outlander'] },
    { nome: 'TRITON', chaves: ['triton', 'l200'] }
  ];

  var PLANOS = [
    { nome: 'SUBSIDIADO', chaves: ['subsidiado', 'subsidiada'] },
    { nome: 'REVERSÃO', chaves: ['reversao'] },
    { nome: 'COPARTICIPADO', chaves: ['coparticipado', 'coparticipada'] },
    { nome: 'BALÃO', chaves: ['balao'] },
    { nome: 'LINEAR', chaves: ['linear'] }
  ];

  var OUTROS = /\b(banco|bancos|proposta recusada|propostas recusadas|recusad|faturamento|faturamentos|faturad|score|simulador|simuladores|prospeccao|prospecção)\b/;
  var SALARIO = /\b(salario|salarios|comissao|comissoes|holerite|contracheque|folha de pagamento|remuneracao)\b/;

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9/.\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function ultimoDia(ano, mes) { return new Date(ano, mes + 1, 0).getDate(); }

  function janelaMes(ano, mes, hoje) {
    var ini = new Date(ano, mes, 1);
    var fimMes = new Date(ano, mes, ultimoDia(ano, mes));
    var aberto = ano === hoje.getFullYear() && mes === hoje.getMonth();
    var fim = aberto ? new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) : fimMes;
    if (fim > fimMes) fim = fimMes;
    return { inicio: iso(ini), fim: iso(fim), aberto: aberto, ano: ano, mes: mes, rotulo: MESES_TELA[mes] + ' ' + ano };
  }

  function comparar(inicio, fim) {
    var A = window.NX_DASHBI_ADAPTER;
    var pIni = inicio.split('-').map(Number);
    var pFim = fim.split('-').map(Number);
    var prev = A.getPreviousMonthComparablePeriod(new Date(pIni[0], pIni[1] - 1, pIni[2]), new Date(pFim[0], pFim[1] - 1, pFim[2]));
    return { inicio: iso(prev.start), fim: iso(prev.end) };
  }

  function acharLojas(t) {
    var achadas = [];
    LOJAS.forEach(function (loja) {
      for (var i = 0; i < loja.nomes.length; i++) {
        var re = new RegExp('(?:^|\\s)' + loja.nomes[i].replace(/ /g, '\\s+') + '(?:\\s|$)');
        if (re.test(t)) { achadas.push(loja.codigo); break; }
      }
    });
    return achadas;
  }

  function acharFamilia(t) {
    for (var i = 0; i < FAMILIAS.length; i++) {
      for (var k = 0; k < FAMILIAS[i].chaves.length; k++) {
        if (new RegExp('(?:^|\\s)' + FAMILIAS[i].chaves[k] + '(?:\\s|$)').test(t)) return FAMILIAS[i].nome;
      }
    }
    return null;
  }

  function acharModelo(t, familia) {
    var A = window.NX_DASHBI_ADAPTER;
    var lista = [];
    var fams = familia ? [familia] : Object.keys((A && A._internal && A._internal.FAMILY_MODELS) || {});
    if (!fams.length && A && A.familyOfModel) fams = ['OUTLANDER', 'TRITON', 'ECLIPSE CROSS'];
    var modelos = [];
    fams.forEach(function (f) {
      var base = (A && A._internal && A._internal.FAMILY_MODELS && A._internal.FAMILY_MODELS[f]) || [];
      base.forEach(function (m) { modelos.push(m); });
    });
    modelos.sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < modelos.length; i++) {
      var chave = norm(modelos[i]);
      if (chave && t.indexOf(chave) >= 0) return modelos[i];
    }
    return null;
  }

  function acharPlano(t) {
    for (var i = 0; i < PLANOS.length; i++) {
      for (var k = 0; k < PLANOS[i].chaves.length; k++) {
        if (new RegExp('(?:^|\\s)' + PLANOS[i].chaves[k] + '(?:\\s|$)').test(t)) return PLANOS[i].nome;
      }
    }
    return null;
  }

  function departamento(t, familia, modelo) {
    var semi = /\b(seminovos?|semi novos?|usados?|semi)\b/.test(t);
    var novos = /\b(novos?|zero km|zero quilometro|zero quilometros|0 km|0km)\b/.test(t);
    if (semi && novos) return { duvida: 'Novos ou Seminovos?' };
    if (semi) return { valor: 'Seminovos' };
    if (novos) return { valor: 'Novos' };
    if (familia || modelo) return { valor: 'Novos' };
    return { valor: 'Grupo' };
  }

  function periodoDoTexto(t, hoje) {
    var anoM = t.match(/\b(20\d{2})\b/);
    var ano = anoM ? Number(anoM[1]) : hoje.getFullYear();
    var faixa = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:a|ate|-)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (faixa) {
      var a1 = faixa[3] ? Number(faixa[3].length === 2 ? '20' + faixa[3] : faixa[3]) : ano;
      var a2 = faixa[6] ? Number(faixa[6].length === 2 ? '20' + faixa[6] : faixa[6]) : a1;
      var ini = new Date(a1, Number(faixa[2]) - 1, Number(faixa[1]));
      var fim = new Date(a2, Number(faixa[5]) - 1, Number(faixa[4]));
      if (isNaN(ini) || isNaN(fim) || ini > fim) return { duvida: 'Qual período?' };
      return { inicio: iso(ini), fim: iso(fim), rotulo: faixa[1] + '/' + faixa[2] + ' a ' + faixa[4] + '/' + faixa[5], aberto: false };
    }
    if (/\b(mes passado|mes anterior)\b/.test(t)) {
      var ant = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
      return janelaMes(ant.getFullYear(), ant.getMonth(), hoje);
    }
    if (/\b(este mes|esse mes|mes atual|neste mes)\b/.test(t)) {
      return janelaMes(hoje.getFullYear(), hoje.getMonth(), hoje);
    }
    var mesesAchados = [];
    MESES.forEach(function (nome, idx) {
      if (new RegExp('\\b' + nome + '\\b').test(t)) mesesAchados.push(idx);
    });
    var contra = t.match(/\b(?:contra|versus|vs|comparado com|comparado a)\s+(?:o\s+)?(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
    if (mesesAchados.length > 1 && !contra) return { duvida: 'Qual mês?' };
    if (mesesAchados.length >= 1) {
      var mes = mesesAchados[0];
      if (contra) {
        var mesContra = MESES.indexOf(contra[1]);
        if (mesContra === mes) mes = mesesAchados.filter(function (m) { return m !== mesContra; })[0];
        if (mes == null) mes = mesesAchados[0];
      }
      if (!anoM && mes > hoje.getMonth()) ano = hoje.getFullYear() - 1;
      var jan = janelaMes(ano, mes, hoje);
      if (contra) {
        var mc = MESES.indexOf(contra[1]);
        var anoC = mc > mes ? ano - 1 : ano;
        var fimC = jan.aberto ? Math.min(Number(jan.fim.slice(8)), ultimoDia(anoC, mc)) : ultimoDia(anoC, mc);
        jan.comparacao = { inicio: anoC + '-' + pad(mc + 1) + '-01', fim: anoC + '-' + pad(mc + 1) + '-' + pad(fimC) };
      }
      return jan;
    }
    if (/\b(periodo|desde|entre)\b/.test(t) && /\d/.test(t)) return { duvida: 'Qual período?' };
    return janelaMes(hoje.getFullYear(), hoje.getMonth(), hoje);
  }

  function intencao(t) {
    if (/\branking\b|\bquais lojas\b|\blojas\b.*\b(mais|maior|ranking)\b|\bqual loja\b/.test(t) && !/\bvendedor/.test(t)) return 'ranking_lojas';
    if (/\bvendedores?\b|\bquem\b/.test(t) && /\b(ranking|mais|maior|vendeu|financi)/.test(t)) return 'ranking_vendedores';
    if (/\bvendedor\b/.test(t)) return 'vendedor';
    if (/\bplanos?\b/.test(t)) return 'planos';
    if (/\bseguro\b|\bspf\b/.test(t)) return 'seguro';
    if (/\b(diferenca|ponte|o que mudou|por que caiu|porque caiu)\b/.test(t)) return 'ponte';
    if (/\bmodelos?\b/.test(t)) return 'modelos';
    return 'resumo';
  }

  function ler(texto, hoje) {
    hoje = hoje || new Date();
    var bruto = String(texto || '').trim();
    var t = norm(bruto).replace(/^brabus resultados\s*/, '');
    if (!t) return { tipo: 'duvida', pergunta: 'O que você quer ver?' };
    if (SALARIO.test(t)) return { tipo: 'salario', pergunta: 'Salário e comissão não entram no Brabus Resultados.' };
    if (OUTROS.test(t)) return { tipo: 'outro', texto: bruto };

    var lojas = acharLojas(t);
    if (lojas.length > 1 && !/\b(contra|versus|vs|ranking|lojas)\b/.test(t)) {
      return { tipo: 'duvida', pergunta: 'Qual loja: ' + lojas.join(' ou ') + '?' };
    }
    if (/\bloja\b/.test(t) && !lojas.length && !/\blojas\b/.test(t)) {
      return { tipo: 'duvida', pergunta: 'Qual loja?' };
    }

    var familia = acharFamilia(t);
    var modelo = acharModelo(t, familia);
    if (modelo && !familia && window.NX_DASHBI_ADAPTER) familia = window.NX_DASHBI_ADAPTER.familyOfModel(modelo);
    var dep = departamento(t, familia, modelo);
    if (dep.duvida) return { tipo: 'duvida', pergunta: dep.duvida };
    if ((familia || modelo) && dep.valor === 'Seminovos') {
      return { tipo: 'duvida', pergunta: 'A análise por modelos da Análise Geral é de Novos. Quer ver Novos?' };
    }

    var per = periodoDoTexto(t, hoje);
    if (per.duvida) return { tipo: 'duvida', pergunta: per.duvida };
    var cmp = per.comparacao || comparar(per.inicio, per.fim);

    var quer = intencao(t);
    if (/\branking de lojas\b|\blojas em\b/.test(t)) quer = 'ranking_lojas';
    if (familia && quer === 'resumo') quer = 'familia';
    if (modelo) quer = 'modelo';
    if (lojas.length === 1 && quer === 'resumo') quer = 'loja';

    return {
      tipo: 'analise',
      texto: bruto,
      inicio: per.inicio,
      fim: per.fim,
      rotuloPeriodo: per.rotulo || (per.inicio + ' a ' + per.fim),
      aberto: !!per.aberto,
      comparacaoInicio: cmp.inicio,
      comparacaoFim: cmp.fim,
      loja: lojas.length === 1 ? lojas[0] : null,
      departamento: dep.valor,
      familia: familia,
      modelo: modelo,
      plano: acharPlano(t),
      intencao: quer,
      vendedorPedido: /\bvendedor\b/.test(t)
    };
  }

  window.NX_BRABUS_PERGUNTAS = { ler: ler, norm: norm, LOJAS: LOJAS };
})();
