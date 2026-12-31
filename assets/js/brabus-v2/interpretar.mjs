/* Brabus Resultados v2 — leitura da pergunta.
   Função pura: texto → Pedido | Dúvida | Recusa | Fora do escopo.
   Regra da casa: o que não for entendido vira pergunta de volta. Um filtro
   citado e não reconhecido nunca é respondido como se fosse o Grupo. */
import { LIMITES, validarPedido } from './contratos.mjs?v=20261231v15';

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES_RE = '(?:' + MESES.concat(MESES.map((m) => m.slice(0, 3))).join('|') + ')';

// Mesmos modelos de FAMILY_MODELS da Análise Geral; só vale quando o adaptador não foi passado (Node).
const FAMILIAS_PADRAO = {
  OUTLANDER: ['OUTLANDER HPE-S', 'OUTLANDER SIGNATURE'],
  'ECLIPSE CROSS': ['ECLIPSE CROSS RUSH', 'ECLIPSE CROSS HPE', 'ECLIPSE CROSS HPE-S 4X2', 'ECLIPSE CROSS HPE-S 4X4', 'ECLIPSE CROSS HPE-S BLACK', 'ECLIPSE CROSS TARMAC'],
  TRITON: ['TRITON GL', 'TRITON GLS', 'TRITON HPE', 'TRITON HPE-S', 'TRITON KATANA', 'TRITON SAVANA', 'TRITON TARMAC', 'TRITON TERRA']
};

const LOJAS = [
  { codigo: 'EUROPA', nome: 'Europa', re: '(?:jardim |jd )?europa' },
  { codigo: 'ALPHAVILLE', nome: 'Alphaville', re: 'alphaville|alpha ville|alfaville|alfa ville' },
  { codigo: 'ANALIA FRANCO', nome: 'Anália Franco', re: '(?:jardim |jd )?analia(?: franco)?' },
  { codigo: 'BANDEIRANTES', nome: 'Bandeirantes', re: 'bandeirantes?' },
  // "barra" sozinha vale; "barra da tijuca", "barra sul" etc. não são a Barra Funda
  { codigo: 'BARRA FUNDA', nome: 'Barra Funda', re: 'barra funda|barra(?! (?:da|do|das|dos|sul|norte|mansa|bonita|velha|shopping|grande)\\b)' },
  { codigo: 'GASTAO', nome: 'Gastão Vidigal', re: 'gastao(?: vidigal)?|vidigal' },
  { codigo: 'NACOES', nome: 'Nações Unidas', re: 'nacoes(?: unidas)?' },
  { codigo: 'ABC', nome: 'ABC', re: 'abc|a b c' }
];

const FAMILIAS = [
  { nome: 'ECLIPSE CROSS', re: 'eclipse(?: cross)?' },
  { nome: 'OUTLANDER', re: 'outlander' },
  { nome: 'TRITON', re: '(?:l ?200 )?triton|l ?200' }
];

const PLANOS = [
  { nome: 'SUBSIDIADO', re: 'subsidiad[oa]s?|subsidios?' },
  { nome: 'REVERSÃO', re: 'reversao|reversoes' },
  { nome: 'COPARTICIPADO', re: 'co ?-?participad[oa]s?' },
  { nome: 'BALÃO', re: 'balao|baloes' },
  { nome: 'LINEAR', re: 'linear|lineares' }
];

const SALARIO = [
  /\bsalar\w*/, /\bcomiss?(?:ao|oes|ion\w*)\b/, /\bcomic(?:ao|oes)\b/, /\bholerit\w*/, /\bcontra ?-?cheques?\b/,
  /\bfolha\b/, /\bremunera\w*/, /\bordenados?\b/, /\bpro ?-?labore\b/, /\bbonus\b/, /\bbonific\w*/, /\bpremiac\w*/, /\bgratificac\w*/,
  /\bquanto\b.*\b(?:ganh\w+|receb\w+)\b.*\b(?:vendedor\w*|gerentes?|analistas?|funcionari\w*|equipe|consultor\w*)\b/,
  /\bquanto\b.*\b(?:vendedor\w*|gerentes?|analistas?|funcionari\w*|equipe|consultor\w*)\b.*\b(?:ganh\w+|receb\w+)\b/,
  /\bpagamentos? (?:d[oa]s? |aos? |as? )?(?:vendedor\w*|gerentes?|analistas?|funcionari\w*|equipe|consultor\w*)\b/
];
const GANHO_PESSOA = /\bquanto (?:[oa] )?(?:\w+ ){0,3}(?:ganha|recebe)\b/;

const FORA = [
  { assunto: 'propostas recusadas', nome: 'Propostas recusadas', re: /\b(?:recusad\w*|recusas?|propostas?|negad[oa]s?|reprovad[oa]s?)\b/ },
  { assunto: 'bancos', nome: 'Bancos', re: /\b(?:bancos?|financeiras?|bradesco|santander|itau)\b/ },
  { assunto: 'faturamento', nome: 'Faturamento', re: /\bfatura\w*/ },
  { assunto: 'score', nome: 'Score', re: /\bscores?\b/ },
  { assunto: 'simulador', nome: 'Simulador', re: /\bsimula\w*/ },
  { assunto: 'prospecção', nome: 'Prospecção', re: /\bprospec\w*/ },
  { assunto: 'avaliações', nome: 'Avaliações de seminovos', re: /\bavaliac\w*/ },
  { assunto: 'estoque', nome: 'Estoque', re: /\bestoques?\b/ }
];

const SEM_SUPORTE = /\b(?:metas?|previs\w+|projec\w+|bimestre|trimestre|semestre|quinzena)\b/;
const EVOLUCAO = /\b(?:evolucao|evoluiu|evoluindo|historico|mes a mes|tendencias?)\b/;
// Estas intenções viram a comparação de três meses. As outras (rankings, planos, duas lojas) leem os três meses somados.
const COM_TRES_MESES = new Set(['resumo', 'loja', 'familia', 'modelo', 'seguro', 'vendedor']);
const COMPARADOR = /\b(?:contra|versus|vs|x|compar\w*|diferenca|em relacao|frente a)\b/;

// Medidas da Análise Geral que a pergunta pode pedir pelo nome. "porModelo" só existe na análise por modelos.
const MEDIDAS = [
  { nome: 'retorno', re: /\bretorno medio\b|\bpercentual de retorno\b/ },
  { nome: 'pmt', re: /\bparcelas?\b|\bpmt\b/, porModelo: true },
  { nome: 'prazo', re: /\bprazos?\b/, porModelo: true },
  { nome: 'entrada', re: /\bentradas?\b/, porModelo: true },
  { nome: 'ticket', re: /\btickets?\b|\bticket medio\b/ },
  { nome: 'producao', re: /\bproducao\b|\bproduzi\w*/ },
  { nome: 'share', re: /\bshare\b|\bpenetracao\b/ },
  { nome: 'fins', re: /\bfinanciamentos?\b|\bfinanciad[oa]s?\b|\bfinanciou\b|\bcontratos?\b/ },
  { nome: 'receita', re: /\bretornos?\b/ },
  { nome: 'vendas', re: /\bvendas?\b|\bvendid[oa]s?\b|\bvolume\b|\bvendemos\b|\bvendeu\b|\bvenderam\b/ }
];

// Palavras comuns que não são filtro. O que sobrar fora daqui pode ser um filtro desconhecido.
const COMUNS = new Set((
  'a o as os um uma uns umas de da do das dos em na no nas nos e ou com sem para pra pro por pelo pela ao aos ate desde entre dentro durante sobre ' +
  'que qual quais quanto quanta quantos quantas quem como onde quando porque se ja so mais menos muito muita bem mal melhor melhores pior piores maior maiores menor menores ' +
  'me mim eu voce voces nos ele ela eles elas meu minha meus minhas nosso nossa nossos nossas seu sua isso isto esse essa este esta esses essas estes estas aquele aquela nesse nessa neste nesta desse dessa deste desta la ai aqui ca ' +
  'e eh foi foram fomos esta estao estamos estava estavam ta tao tava anda andam vai vao vamos indo ficou ficaram fica fechou fecharam fechamos deu dao tem tivemos teve tiveram ter ser sao era eram fez fizemos fizeram faz ' +
  'mostra mostre mostrar mostrando traz traga trazer quero queria gostaria preciso ver veja saber diga diz dizer fala fale falar conta conte abre abra abrir passa passe consegue pode poderia da de ' +
  'por favor obrigado obrigada oi ola bom boa dia tarde noite entao hum hein ah eh ne tipo assim agora pessoal gente cara so tambem ainda sim nao ok certo ' +
  'brabus portal analise geral grupo empresa diretoria operacao total totais tudo todo toda todos todas consolidado juntos resumo resumido visao panorama painel relatorio detalhe detalhes situacao desempenho performance ' +
  'resultado resultados resultou numero numeros dado dados valor valores receita receitas ganho ganhos lucro rendimento ' +
  'mes meses ano anos dia dias semana semanas periodo hoje ontem anteontem passado passada anterior anteriores retrasado atual corrente ultimo ultima ultimos ultimas primeiro mesmo mesma data datas partir inicio comeco fim final ' +
  'loja lojas unidade unidades concessionaria concessionarias filial filiais vendedor vendedora vendedores vendedoras consultor consultores equipe time ranking rank top lista posicao lugar primeiros cada lidera lideram liderou lider campea campeao destaque destaques ' +
  'modelo modelos familia familias carro carros veiculo veiculos versao versoes linha plano planos modalidade modalidades tipo tipos seguro seguros spf cobertura contratado ' +
  'novo novos nova novas zero km 0km quilometro quilometros seminovo seminovos semi-novo semi-novos semi usado usados usada usadas ' +
  'venda vendas vendido vendidos vendida vendidas vendeu vendem vende vendemos venderam vender volume financiamento financiamentos financiado financiados financiada financiadas financiou financiaram financia financiar contrato contratos ' +
  'producao produziu produzido produzimos share penetracao ticket medio media medias retorno retornos percentual parcela parcelas pmt prazo prazos entrada entradas quantidade mudou mudanca caiu cairam subiu subiram cresceu cresceram diferenca queda alta aumento variacao ponte ' +
  'contra versus vs x comparar compare compara comparacao comparado comparada comparando comparativo relacao frente mitsubishi suzuki reais real rs r mil ' +
  'evolucao evoluiu evoluindo historico tendencia tendencias '
).split(/\s+/).concat(MESES, MESES.map((m) => m.slice(0, 3))));

const ANTES_DE_FILTRO = new Set(('de da do das dos em na no nas nos para pra pro por pelo pela contra versus vs x com loja unidade concessionaria filial modelo versao plano familia vendedor vendedora consultor § ').trim().split(/\s+/));
const ROTULOS_DE_FILTRO = new Set(['loja', 'unidade', 'concessionaria', 'filial', 'modelo', 'versao', 'plano', 'familia', 'vendedor', 'vendedora', 'consultor']);
const PARECE_VERBO = /(?:ou|ando|endo|indo|aram|eram|iram|ava|ar|er|ir)$/;

/* Minúsculas, sem acento e sem pontuação. Preserva "/" (datas) e "-" dentro de
   palavra (HPE-S). O ponto final some: "Europa." é Europa. */
export function norm(s) {
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\b(20\d{2})-(\d{2})-(\d{2})\b/g, '$3/$2/$1')
    .replace(/\b(\d{1,2})[.-](\d{1,2})[.-](20\d{2}|\d{2})\b/g, '$1/$2/$3')
    .replace(/(\d)\s*[-\u2013\u2014]\s*(?=\d{1,2}\/)/g, '$1 a ')
    .replace(/[^a-z0-9/\s-]/g, ' ')
    .replace(/(^|[^a-z0-9])[-/]+/g, '$1 ').replace(/[-/]+(?=[^a-z0-9]|$)/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function preparar(texto) {
  return norm(texto)
    .replace(/^brabus resultados?(?:\s+|$)/, '')
    .replace(/\bhpe s\b/g, 'hpe-s')
    .replace(/\b([42]) ?(?:x|por) ?([42])\b/g, '$1x$2')
    .replace(/\bout lander\b/g, 'outlander')
    .replace(/\btres (?=(?:ultimos )?meses\b)/g, '3 ')
    .replace(/\b3 ultimos meses\b/g, 'ultimos 3 meses')
    .replace(/\b(top|os|as) dez\b/g, '$1 10')
    .replace(/\bdez (maiores|melhores|primeir[oa]s|vendedores|lojas|dias|modelos)\b/g, '10 $1')
    .replace(/\bprimeiro (?=(?:de|a|ao|ate)\b)/g, '1 ')
    .trim();
}

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const deIso = (s) => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const ultimoDia = (ano, mes) => new Date(ano, mes + 1, 0).getDate();
const maisDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function dataValida(ano, mes, dia) {
  const d = new Date(ano, mes, dia);
  return d.getFullYear() === ano && d.getMonth() === mes && d.getDate() === dia ? d : null;
}

function comoData(hoje) {
  if (typeof hoje === 'string') return deIso(hoje.slice(0, 10));
  const d = hoje instanceof Date ? hoje : new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/* Data (Date ou texto) → "2026-12-31". */
export const diaIso = (hoje) => iso(comoData(hoje));

/* "01 a 30/12/2026": o período aparece sempre por extenso, nunca subentendido. */
export function rotuloDatas(inicio, fim) {
  const [a1, m1, d1] = inicio.split('-');
  const [a2, m2, d2] = fim.split('-');
  if (inicio === fim) return d1 + '/' + m1 + '/' + a1;
  if (a1 === a2 && m1 === m2) return d1 + ' a ' + d2 + '/' + m2 + '/' + a2;
  if (a1 === a2) return d1 + '/' + m1 + ' a ' + d2 + '/' + m2 + '/' + a2;
  return d1 + '/' + m1 + '/' + a1 + ' a ' + d2 + '/' + m2 + '/' + a2;
}

const MESES_POR_EXTENSO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/* "Dez": nome curto para as colunas do gráfico e da tendência. */
export function mesCurto(isoData) {
  const nome = MESES_POR_EXTENSO[Number(isoData.slice(5, 7)) - 1].slice(0, 3);
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

/* "novembro" para o mês cheio, "1 a 15 de novembro" para parte dele. O ano só entra quando difere de anoBase. */
export function rotuloMes(inicio, fim, anoBase) {
  if (inicio.slice(0, 7) !== fim.slice(0, 7)) return rotuloDatas(inicio, fim);
  const [ano, mes, d1] = inicio.split('-').map(Number), d2 = Number(fim.slice(8));
  const nome = MESES_POR_EXTENSO[mes - 1] + (anoBase && String(ano) !== String(anoBase) ? ' de ' + ano : '');
  if (d1 === 1 && d2 === ultimoDia(ano, mes - 1)) return nome;
  return (d1 === d2 ? String(d1) : d1 + ' a ' + d2) + ' de ' + nome;
}

/* A mesma data n meses antes, com a regra da Análise Geral: último dia do mês cai no último dia; os demais mantêm o dia. */
function recuar(isoData, n) {
  const d = deIso(isoData), alvo = new Date(d.getFullYear(), d.getMonth() - n, 1);
  const ultimo = ultimoDia(alvo.getFullYear(), alvo.getMonth());
  const fechaMes = d.getDate() === ultimoDia(d.getFullYear(), d.getMonth());
  return iso(new Date(alvo.getFullYear(), alvo.getMonth(), fechaMes ? ultimo : Math.min(d.getDate(), ultimo)));
}

/* Os três meses da tendência, do mais antigo ao pedido, sempre nos mesmos dias. Período de vários meses usa o último deles. */
export function tresMeses(inicio, fim) {
  const comeco = inicio.slice(0, 7) === fim.slice(0, 7) ? inicio : fim.slice(0, 8) + '01';
  return [2, 1, 0].map((n) => ({ inicio: recuar(comeco, n), fim: recuar(fim, n) }));
}

/* Cópia fiel de getPreviousMonthComparablePeriod (dashbi.adapter.js), usada só sem o adaptador. */
function mesmoDiaMesAnterior(d) {
  const ano = d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
  const mes = (d.getMonth() + 11) % 12;
  const fechaMes = d.getDate() === ultimoDia(d.getFullYear(), d.getMonth());
  return new Date(ano, mes, fechaMes ? ultimoDia(ano, mes) : Math.min(d.getDate(), ultimoDia(ano, mes)));
}

function periodoComparavel(inicio, fim, adapter) {
  const r = adapter && adapter.getPreviousMonthComparablePeriod
    ? adapter.getPreviousMonthComparablePeriod(deIso(inicio), deIso(fim))
    : { start: mesmoDiaMesAnterior(deIso(inicio)), end: mesmoDiaMesAnterior(deIso(fim)) };
  const c = { inicio: iso(r.start), fim: iso(r.end) };
  // Em períodos de mais de um mês a regra mensal se sobrepõe ao próprio período: melhor não comparar.
  return c.fim >= inicio ? null : c;
}

// ------------------------------------------------------------------ período

function janelaMes(ano, mes, hoje) {
  const inicio = new Date(ano, mes, 1);
  if (inicio > hoje) return { duvida: 'Esse mês ainda não começou. Qual período você quer ver?' };
  const aberto = ano === hoje.getFullYear() && mes === hoje.getMonth();
  return { inicio: iso(inicio), fim: iso(aberto ? hoje : new Date(ano, mes, ultimoDia(ano, mes))), aberto };
}

function janela(ini, fim) { return { inicio: iso(ini), fim: iso(fim), aberto: false }; }

const indiceMes = (nome) => MESES.findIndex((m) => m === nome || m.slice(0, 3) === nome);
const anoCheio = (s) => (s ? Number(s.length === 2 ? '20' + s : s) : null);

function mencoesDeMes(t) {
  const re = new RegExp('\\b(' + MES_RE + ')\\b(?: (?:de )?(20\\d{2})\\b| ?/ ?(20\\d{2}|\\d{2})\\b| de ([23]\\d)\\b)?', 'g');
  const achadas = [];
  let m;
  while ((m = re.exec(t))) {
    achadas.push({ mes: indiceMes(m[1]), ano: anoCheio(m[2] || m[3] || m[4]), i: m.index, fim: m.index + m[0].length });
  }
  return achadas;
}

function janelaDaMencao(m, contexto, hoje) {
  let ano = m.ano;
  if (ano == null && /\bano (?:passado|anterior)\b/.test(contexto)) ano = hoje.getFullYear() - 1;
  if (ano == null && /\bano retrasado\b/.test(contexto)) ano = hoje.getFullYear() - 2;
  if (ano == null && /\b(?:n?este|n?esse|deste|desse) ano\b/.test(contexto)) ano = hoje.getFullYear();
  if (ano == null) ano = m.mes > hoje.getMonth() ? hoje.getFullYear() - 1 : hoje.getFullYear();
  return janelaMes(ano, m.mes, hoje);
}

function limitarComparacao(base, comp) {
  // Mês em andamento: compara com os mesmos dias do outro mês.
  if (!base.aberto || comp.duvida) return comp;
  const f = deIso(comp.fim);
  const dia = Math.min(Number(base.fim.slice(8)), ultimoDia(f.getFullYear(), f.getMonth()));
  return { inicio: comp.inicio, fim: iso(new Date(f.getFullYear(), f.getMonth(), dia)) };
}

function comComparacao(base, comp) {
  if (base.duvida) return base;
  if (comp.duvida) return comp;
  const c = limitarComparacao(base, comp);
  return Object.assign({}, base, { comparacao: { inicio: c.inicio, fim: c.fim } });
}

function umAnoAntes(j) {
  const recua = (s) => { const d = deIso(s); return iso(new Date(d.getFullYear() - 1, d.getMonth(), Math.min(d.getDate(), ultimoDia(d.getFullYear() - 1, d.getMonth())))); };
  return { inicio: recua(j.inicio), fim: recua(j.fim) };
}

function lerPeriodo(t, hoje) {
  const Y = hoje.getFullYear(), M = hoje.getMonth();
  const naoEntendi = { duvida: 'Não entendi o período. Qual mês ou intervalo de datas você quer ver?' };
  const D = '(\\d{1,2})/(\\d{1,2})(?:/(20\\d{2}|\\d{2}))?';
  let m;

  // 01/12 a 15/12 · 01/12/2026 até 15/12/2026
  m = t.match(new RegExp('\\b' + D + ' ?(?:a|ate|ao|e) ?(?:o )?(?:dia )?' + D + '\\b'));
  if (m) {
    const a2 = anoCheio(m[6]) || anoCheio(m[3]) || Y;
    let a1 = anoCheio(m[3]) || a2;
    const fim = dataValida(a2, m[5] - 1, Number(m[4]));
    let ini = dataValida(a1, m[2] - 1, Number(m[1]));
    if (ini && fim && ini > fim && !m[3] && Number(m[2]) > Number(m[5])) {
      const virada = dataValida(a1 - 1, m[2] - 1, Number(m[1]));
      if (virada && (fim - virada) / 864e5 <= 92) ini = virada; // 15/12 a 15/01
    }
    if (!ini || !fim || ini > fim || ini > hoje) return naoEntendi;
    if (/\d\/\d/.test(t.slice(m.index + m[0].length))) return { duvida: 'Consigo ler um intervalo de datas por vez. Qual deles você quer ver?' };
    return janela(ini, fim);
  }

  // 1 a 15 de dezembro · 20 de novembro a 10 de dezembro
  m = t.match(new RegExp('\\b(\\d{1,2})(?: de (' + MES_RE + '))? (?:a|ate|ao) (?:o )?(?:dia )?(\\d{1,2}) (?:de )?(' + MES_RE + ')\\b(?: de (20\\d{2}))?'));
  if (m) {
    const mes2 = indiceMes(m[4]);
    const mes1 = m[2] ? indiceMes(m[2]) : mes2;
    const a2 = m[5] ? Number(m[5]) : (/\bano passado\b/.test(t) || mes2 > M ? Y - 1 : Y);
    const ini = dataValida(mes1 > mes2 ? a2 - 1 : a2, mes1, Number(m[1]));
    const fim = dataValida(a2, mes2, Number(m[3]));
    if (!ini || !fim || ini > fim || ini > hoje) return naoEntendi;
    return janela(ini, fim);
  }
  m = t.match(/\bdia (\d{1,2}) (?:a|ate|ao) (?:o )?(?:dia )?(\d{1,2})\b(?!\/)/);
  if (m) {
    const ini = dataValida(Y, M, Number(m[1])), fim = dataValida(Y, M, Number(m[2]));
    if (!ini || !fim || ini > fim || ini > hoje) return naoEntendi;
    return janela(ini, fim);
  }

  // 12/2026
  m = t.match(/\b(\d{1,2})\/(20\d{2})\b/);
  if (m && !new RegExp('\\b\\d{1,2}/' + m[0]).test(t)) {
    if (Number(m[1]) < 1 || Number(m[1]) > 12) return naoEntendi;
    return janelaMes(Number(m[2]), m[1] - 1, hoje);
  }

  // uma data só: 10/12 · 10 de dezembro · dia 10
  let dia = null, achouData = false;
  m = t.match(new RegExp('\\b' + D + '\\b'));
  if (m) {
    achouData = true;
    dia = dataValida(anoCheio(m[3]) || Y, m[2] - 1, Number(m[1]));
    if (dia && dia > hoje && !m[3]) dia = dataValida(Y - 1, m[2] - 1, Number(m[1]));
  } else if ((m = t.match(new RegExp('\\b(\\d{1,2}) de (' + MES_RE + ')\\b(?: de (20\\d{2}))?')))) {
    achouData = true;
    const mes = indiceMes(m[2]);
    dia = dataValida(m[3] ? Number(m[3]) : (/\bano passado\b/.test(t) || mes > M ? Y - 1 : Y), mes, Number(m[1]));
  } else if ((m = t.match(/\bdia (\d{1,2})\b/))) {
    achouData = true;
    dia = dataValida(Y, M, Number(m[1]));
  }
  if (achouData) {
    if (!dia || dia > hoje) return naoEntendi;
    const antes = t.slice(0, m.index);
    if (/\b(?:desde|a partir d[eo])(?: o)?(?: dia)? ?$/.test(antes)) return janela(dia, hoje);
    if (/\bate(?: o)?(?: dia)? ?$/.test(antes)) return janela(new Date(dia.getFullYear(), dia.getMonth(), 1), dia);
    return janela(dia, dia);
  }

  // meses pelo nome
  const meses = mencoesDeMes(t);
  if (meses.length > 2) return { duvida: 'Você citou mais de dois meses. Qual deles quer ver?' };
  if (meses.length === 2) {
    const entre = t.slice(meses[0].fim, meses[1].i);
    if (/^ ?(?:a|ate) $/.test(entre)) {
      const b = janelaDaMencao(meses[1], t, hoje);
      if (b.duvida) return b;
      const aFim = Number(b.fim.slice(0, 4));
      const a = janelaMes(meses[0].ano || (meses[0].mes > meses[1].mes ? aFim - 1 : aFim), meses[0].mes, hoje);
      if (a.duvida || a.inicio > b.fim) return naoEntendi;
      return { inicio: a.inicio, fim: b.fim, aberto: false };
    }
    if (!COMPARADOR.test(t)) return { duvida: 'Qual mês você quer ver?' };
    return comComparacao(
      janelaDaMencao(meses[0], t.slice(0, meses[1].i), hoje),
      janelaDaMencao(meses[1], t.slice(meses[1].i), hoje));
  }
  if (meses.length === 1) {
    const x = meses[0];
    const antes = t.slice(0, x.i), depois = t.slice(x.fim);
    // "Europa contra novembro": o mês citado é a comparação do mês atual
    if (/\b(?:contra|versus|vs|x|comparad[oa] (?:com|a)|em relacao a)(?: o| a)?(?: mes)?(?: de)? ?$/.test(antes)) {
      const passado = /\b(?:mes passado|mes anterior)\b/.test(antes);
      const base = passado ? janelaMes(new Date(Y, M - 1, 1).getFullYear(), new Date(Y, M - 1, 1).getMonth(), hoje) : janelaMes(Y, M, hoje);
      const comp = janelaDaMencao(x, depois, hoje);
      if (!comp.duvida && comp.inicio === base.inicio) return base;
      return comComparacao(base, comp);
    }
    if (/\bdesde(?: o)?(?: mes)?(?: de)? ?$/.test(antes)) {
      const j = janelaDaMencao(x, t, hoje);
      return j.duvida ? j : { inicio: j.inicio, fim: iso(hoje), aberto: false };
    }
    const c = depois.search(COMPARADOR);
    if (c >= 0) {
      const base = janelaDaMencao(x, antes + ' ' + depois.slice(0, c), hoje);
      if (!base.duvida && /\bano (?:passado|anterior)\b/.test(depois.slice(c))) return Object.assign({}, base, { comparacao: umAnoAntes(base) });
      return base;
    }
    return janelaDaMencao(x, t, hoje);
  }

  // expressões relativas
  if (/\bmes retrasado\b/.test(t)) { const d = new Date(Y, M - 2, 1); return janelaMes(d.getFullYear(), d.getMonth(), hoje); }
  const contraAno = /\b(?:contra|versus|vs|comparad[oa] (?:com|a)|em relacao a)(?: o)?(?: mesmo)?(?: mes| periodo)?(?: do)? ano (?:passado|anterior)\b/.test(t);
  if (contraAno) { const base = janelaMes(Y, M, hoje); return Object.assign({}, base, { comparacao: umAnoAntes(base) }); }
  if (/\b(?:este|esse|neste|nesse|deste|desse|mesmo) mes (?:do|no) ano (?:passado|anterior)\b/.test(t)) return janelaMes(Y - 1, M, hoje);
  if (/\b(?:este|esse|neste|nesse|deste|desse) mes\b|\bmes (?:atual|corrente)\b/.test(t)) return janelaMes(Y, M, hoje);
  if (/\b(?:contra|versus|vs|comparad[oa] (?:com|a)|em relacao a)(?: o)? (?:mes|periodo) (?:passado|anterior)\b/.test(t)) return janelaMes(Y, M, hoje);
  if (/\b(?:mes (?:passado|anterior)|ultimo mes)\b/.test(t)) { const d = new Date(Y, M - 1, 1); return janelaMes(d.getFullYear(), d.getMonth(), hoje); }
  m = t.match(/\bultim[oa]s (\d{1,3}) (dias|meses|semanas)\b/);
  if (m) {
    const n = Number(m[1]);
    if (!n) return naoEntendi;
    if (m[2] === 'meses') return janela(new Date(Y, M - n + 1, 1), hoje);
    return janela(maisDias(hoje, 1 - (m[2] === 'semanas' ? n * 7 : n)), hoje);
  }
  if (/\bano (?:passado|anterior)\b/.test(t)) return janela(new Date(Y - 1, 0, 1), new Date(Y - 1, 11, 31));
  if (/\b(?:este|esse|neste|nesse|deste|desse) ano\b|\bano (?:atual|corrente)\b|\b(?:no|do) ano\b/.test(t)) return janela(new Date(Y, 0, 1), hoje);
  const segunda = maisDias(hoje, -((hoje.getDay() + 6) % 7));
  if (/\bsemana (?:passada|anterior)\b|\bultima semana\b/.test(t)) return janela(maisDias(segunda, -7), maisDias(segunda, -1));
  if (/\b(?:esta|essa|nesta|nessa|desta|dessa) semana\b|\bsemana atual\b|\b(?:da|na) semana\b/.test(t)) return janela(segunda, hoje);
  if (/\banteontem\b/.test(t)) return janela(maisDias(hoje, -2), maisDias(hoje, -2));
  if (/\bontem\b/.test(t)) return janela(maisDias(hoje, -1), maisDias(hoje, -1));
  if (/\bhoje\b/.test(t) && !/\bate hoje\b/.test(t)) return janela(hoje, hoje);

  // só o ano: "em 2025"
  m = t.match(/\b(20\d{2})\b/);
  if (m) {
    const ini = new Date(Number(m[1]), 0, 1), fim = new Date(Number(m[1]), 11, 31);
    if (ini > hoje) return naoEntendi;
    return janela(ini, fim > hoje ? hoje : fim);
  }
  if (/\b(?:desde|entre|a partir)\b/.test(t) && /\d/.test(t)) return naoEntendi;
  if (/\d\/\d/.test(t)) return naoEntendi;
  return Object.assign(janelaMes(Y, M, hoje), { padrao: true });
}

/* "compara outubro, novembro e dezembro" · "últimos 3 meses" · "evolução de outubro a dezembro" · "evolução do Eclipse".
   Devolve null quando a pergunta não fala de três meses, { duvida } ou { base }: o mês mais recente dos três. */
function lerTresMeses(t, hoje) {
  const evolui = EVOLUCAO.test(t);
  const tres = /\b3 meses\b/.test(t) && !/\b(?:ha|faz) 3 meses\b|\b3 meses atras\b/.test(t);
  const naoCabe = { duvida: 'Mostro a evolução de três meses seguidos por vez. Quais três meses você quer ver?' };
  const meses = mencoesDeMes(t);

  if (meses.length === 3 && !/\d\/\d{1,2}\b(?!\d)/.test(t)) {
    // o mais recente é aquele que tem os outros dois logo antes: aceita qualquer ordem e a virada do ano
    const base = meses.find((m) => [1, 2].every((n) => meses.some((x) => x.mes === (m.mes - n + 12) % 12)));
    if (!base) return naoCabe;
    const j = janelaDaMencao(base, t, hoje);
    if (j.duvida) return j;
    const anoBase = Number(j.inicio.slice(0, 4));
    if (meses.some((x) => x.ano != null && x.ano !== (x.mes > base.mes ? anoBase - 1 : anoBase))) return naoCabe;
    return { base: j };
  }
  if (meses.length === 2) {
    if (!evolui && !tres && !COMPARADOR.test(t)) return null;
    if (!/^ ?(?:a|ate) $/.test(t.slice(meses[0].fim, meses[1].i))) return null;
    const seguidos = (meses[1].mes - meses[0].mes + 12) % 12 === 2;
    if (!seguidos) return evolui || tres ? naoCabe : null;
    const j = janelaDaMencao(meses[1], t, hoje);
    if (j.duvida) return j;
    const anoBase = Number(j.inicio.slice(0, 4));
    if (meses[0].ano != null && meses[0].ano !== (meses[0].mes > meses[1].mes ? anoBase - 1 : anoBase)) return naoCabe;
    return { base: j };
  }
  if (!evolui && !tres) return null;
  if (tres && !meses.length) return { base: janelaMes(hoje.getFullYear(), hoje.getMonth(), hoje) };
  const j = meses.length === 1 ? janelaDaMencao(meses[0], t, hoje) : lerPeriodo(t, hoje);
  if (j.duvida) return j;
  return j.inicio.slice(0, 7) === j.fim.slice(0, 7) && j.inicio.slice(8) === '01' ? { base: j } : naoCabe;
}

// ------------------------------------------------------------------ filtros

function achar(lista, t) {
  const achados = [];
  let resto = t;
  lista.forEach((item) => {
    const re = new RegExp('(^|\\s)(?:' + item.re + ')(?=\\s|$)', 'g');
    const i = t.search(re);
    if (i < 0) return;
    achados.push({ item, i });
    resto = resto.replace(re, '$1§');
  });
  achados.sort((a, b) => a.i - b.i);
  return { itens: achados.map((x) => x.item), resto };
}

function acharModelo(resto, familia, mapa) {
  const candidatos = [];
  Object.keys(mapa).forEach((f) => {
    if (familia && f !== familia) return;
    mapa[f].forEach((modelo) => candidatos.push({ modelo, familia: f, partes: norm(modelo).slice(norm(f).length).trim().split(' ').filter(Boolean) }));
  });
  const vocabulario = new Set();
  candidatos.forEach((c) => c.partes.forEach((p) => vocabulario.add(p)));
  const ditas = Array.from(new Set(resto.split(' ').filter((p) => vocabulario.has(p))));
  if (!ditas.length) return { resto };
  const limpo = resto.split(' ').map((p) => (vocabulario.has(p) ? '§' : p)).join(' ');
  const contem = candidatos.filter((c) => ditas.every((d) => c.partes.includes(d)));
  const exatos = contem.filter((c) => c.partes.length === ditas.length);
  const lista = exatos.length ? exatos : contem;
  if (lista.length === 1) return { modelo: lista[0].modelo, familia: lista[0].familia, resto: limpo };
  return { duvida: true, opcoes: lista.map((c) => c.modelo), resto: limpo };
}

function acharVendedor(resto) {
  const p = resto.split(' ');
  const i = p.findIndex((x) => /^(?:vendedora?|consultora?)$/.test(x));
  if (i < 0) return { nome: null, resto };
  const nome = [];
  let k = i + 1;
  while (k < p.length && nome.length < 6) {
    const novo = !COMUNS.has(p[k]) && p[k] !== '§' && !/^\d/.test(p[k]);
    const liga = nome.length && /^(?:de|da|do|das|dos)$/.test(p[k]) && p[k + 1] && !COMUNS.has(p[k + 1]) && p[k + 1] !== '§' && !/^\d/.test(p[k + 1]);
    if (!novo && !liga) break;
    if (novo && nome.length && PARECE_VERBO.test(p[k]) && /ou$|aram$|eram$/.test(p[k])) break;
    nome.push(p[k]);
    k += 1;
  }
  if (!nome.length) return { nome: null, resto };
  return { nome: nome.join(' '), resto: p.slice(0, i + 1).concat('§', p.slice(k)).join(' ') };
}

function desconhecidos(resto) {
  const p = resto.split(' ').filter(Boolean);
  const soltos = [], comoFiltro = [];
  p.forEach((palavra, i) => {
    if (palavra === '§' || COMUNS.has(palavra) || /^\d+(?:x|k|km)?$/.test(palavra) || /^\d+\/[\d/]+$/.test(palavra) || palavra.length < 3) return;
    soltos.push(palavra);
    let j = i - 1;
    if (j >= 0 && /^(?:o|a|os|as)$/.test(p[j])) j -= 1;
    if (j < 0 || !ANTES_DE_FILTRO.has(p[j])) return;
    if (PARECE_VERBO.test(palavra) && !ROTULOS_DE_FILTRO.has(p[j])) return;
    comoFiltro.push(palavra);
  });
  return { soltos, comoFiltro };
}

// ------------------------------------------------------------------ intenção

function lerIntencao(t, q) {
  const vendedores = /\bvendedor(?:es|as)\b|\bconsultores\b|\bquem (?:mais |menos )?(?:vend|financi|lider|produz)\w*|\bquem (?:e|foi) (?:o|a) (?:melhor|maior|campe)\w*|\b(?:qual|melhor|pior|maior|top|cada|por|que) (?:o |a )?(?:melhor |pior |maior )?vendedora?\b/;
  if (q.vendedor) return 'vendedor';
  if (vendedores.test(t)) return 'ranking_vendedores';
  const lojas = /\blojas\b|\bunidades\b|\bconcessionarias\b|\bfiliais\b|\b(?:qual|melhor|pior|maior|menor|top|cada|por|que) (?:a |foi a |e a )?(?:melhor |pior |maior |menor )?(?:loja|unidade|concessionaria|filial)\b/;
  if (!q.lojas.length && (lojas.test(t) || (/\branking\b/.test(t) && !/\bmodelos?\b|\bplanos?\b/.test(t)))) return 'ranking_lojas';
  if (q.plano) return 'plano';
  if (/\bplanos?\b|\bmodalidades?\b/.test(t)) return 'planos';
  if (/\bseguros?\b|\bspf\b/.test(t)) return 'seguro';
  if (q.modelo) return 'modelo';
  if (/\bmodelos\b|\bfamilias\b|\bversoes\b|\b(?:qual|melhor|por|cada|que) (?:o )?(?:modelo|familia|carro|veiculo|versao)\b|\branking\b.*\bmodelo\b/.test(t)) return 'modelos';
  if (q.familia) return 'familia';
  if (q.lojas.length === 1) return 'loja';
  return 'resumo';
}

function lerDepartamento(t) {
  const semi = /\bsemi ?-?novos?\b|\busad[oa]s?\b|\bsemi\b/;
  const semSemi = t.replace(/\bsemi ?-?novos?\b/g, ' ').replace(/\bde novo\b/g, ' '); // "mostra de novo" não é Novos
  return { semi: semi.test(t), novos: /\bnovos?\b|\bzero ?-?(?:km|quilometros?)\b|\b0 ?km\b|\b0 quilometros?\b/.test(semSemi) };
}

const duvida = (mensagem, opcoes) => ({ tipo: 'duvida', mensagem, opcoes: (opcoes || []).slice(0, LIMITES.MAX_SUGESTOES) });
const bonito = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export function interpretar(texto, hoje, opcoes) {
  const adapter = opcoes && opcoes.adapter;
  const dia = comoData(hoje);
  const bruto = String(texto == null ? '' : texto).trim();
  const t = preparar(bruto);
  const EXEMPLOS = ['Resultado do grupo neste mês', 'Ranking de lojas', 'Análise de modelos'];

  // 1. Salário e comissão: antes de qualquer outra regra.
  const recusa = { tipo: 'recusa', motivo: 'salario', mensagem: 'Salário e comissão não entram no Brabus Resultados.' };
  if (SALARIO.some((re) => re.test(t))) return recusa;
  const lojasAchadas = achar(LOJAS, t);
  if (GANHO_PESSOA.test(t) && !lojasAchadas.itens.length && !/\b(?:grupo|brabus|lojas?|empresa|gente)\b/.test(t)) return recusa;

  if (!t) return duvida('O que você quer ver?', EXEMPLOS);

  // 2. Assuntos fora da Análise Geral.
  const fora = FORA.find((f) => f.re.test(t));
  if (fora) {
    return {
      tipo: 'fora_escopo', assunto: fora.assunto,
      mensagem: fora.nome + ': esse assunto não faz parte da Análise Geral e não entra aqui. Posso mostrar receita, lojas, modelos, vendedores, planos e seguro.'
    };
  }
  if (SEM_SUPORTE.test(t)) return duvida('Isso ainda não é mostrado aqui. Posso trazer um mês, um intervalo de datas ou a comparação entre dois meses.', EXEMPLOS);

  // 3. Filtros.
  let resto = lojasAchadas.resto;
  const lojas = lojasAchadas.itens;
  const compara = COMPARADOR.test(t);
  if (lojas.length > 2) return duvida('Consigo comparar duas lojas por vez. Quais duas?', ['Ranking de lojas']);
  if (lojas.length === 2 && !compara) {
    return duvida('Qual loja: ' + lojas[0].nome + ' ou ' + lojas[1].nome + '?', [lojas[0].nome + ' contra ' + lojas[1].nome, 'Resultado da ' + lojas[0].nome, 'Resultado da ' + lojas[1].nome]);
  }
  if (lojas.length === 1 && compara && /\b(?:grupo|todas|outras|demais)\b/.test(t)) {
    return duvida('Consigo comparar duas lojas ou a loja com outro período. O que prefere?', ['Resultado da ' + lojas[0].nome, 'Ranking de lojas']);
  }

  const fams = achar(FAMILIAS, resto);
  resto = fams.resto;
  let familia = fams.itens.length === 1 ? fams.itens[0].nome : null;
  const variasFamilias = fams.itens.length > 1;
  if (variasFamilias && !compara && !/\bmodelos\b|\bfamilias\b/.test(t)) {
    return duvida('Qual modelo você quer ver?', fams.itens.map((f) => 'Resultado do ' + bonito(f.nome.split(' ')[0])));
  }

  const planos = achar(PLANOS, resto);
  resto = planos.resto;
  if (planos.itens.length > 1) return duvida('Qual plano você quer ver?', ['Planos de Novos']);
  const plano = planos.itens.length ? planos.itens[0].nome : null;

  const vend = acharVendedor(resto);
  resto = vend.resto;

  let modelo = null;
  if (!variasFamilias) {
    const mapa = (adapter && adapter._internal && adapter._internal.FAMILY_MODELS) || FAMILIAS_PADRAO;
    const am = acharModelo(resto, familia, mapa);
    resto = am.resto;
    if (am.duvida) {
      return duvida(am.opcoes.length ? 'Qual versão você quer ver?' : 'Não reconheci essa versão na Análise Geral. Qual modelo você quer ver?',
        am.opcoes.length ? am.opcoes.map((m) => 'Resultado do ' + m) : ['Análise de modelos']);
    }
    if (am.modelo) {
      modelo = am.modelo;
      familia = am.familia || (adapter && adapter.familyOfModel ? adapter.familyOfModel(modelo) : familia);
    }
  }

  // 4. O que sobrou parece um filtro que não existe? Pergunta, nunca vira Grupo.
  const sobra = desconhecidos(resto);
  if (sobra.comoFiltro.length) {
    return duvida('Não reconheci "' + sobra.comoFiltro.join(' ') + '" na Análise Geral. Pode dizer a loja, o modelo ou o período de outro jeito?', EXEMPLOS);
  }

  const filtrosDaIntencao = { lojas, familia, modelo, plano, vendedor: vend.nome };
  let intencao = variasFamilias ? 'modelos' : lerIntencao(t, filtrosDaIntencao);
  if (/\b(?:loja|unidade|concessionaria|filial)\b/.test(t) && !lojas.length && intencao !== 'ranking_lojas') {
    return duvida('Qual loja você quer ver?', ['Ranking de lojas']);
  }
  if (/\b(?:vendedora?|consultora?)\b/.test(t) && !vend.nome && intencao !== 'ranking_vendedores') {
    return duvida('Qual vendedor você quer ver?', ['Ranking de vendedores']);
  }
  if (/\bmodelo\b/.test(t) && !familia && intencao !== 'modelos') return duvida('Qual modelo você quer ver?', ['Análise de modelos']);

  const dep = lerDepartamento(t);
  if (dep.semi && dep.novos) return duvida('Novos ou Seminovos?', ['Resultado de Novos', 'Resultado de Seminovos']);
  const temaDeNovos = familia || variasFamilias || plano || intencao === 'modelos' || intencao === 'planos';
  if (temaDeNovos && dep.semi) {
    return duvida('Na Análise Geral, modelos e planos são só de Novos. Quer ver Novos?', [familia ? 'Resultado do ' + bonito(familia.split(' ')[0]) : 'Planos de Novos', 'Resultado de Seminovos']);
  }
  const departamento = dep.semi ? 'Seminovos' : (dep.novos || temaDeNovos ? 'Novos' : 'Grupo');

  const medidaPedida = MEDIDAS.find((x) => x.re.test(t));
  const medida = /\bseguros?\b|\bspf\b/.test(t) ? 'receitaSPF' : (medidaPedida ? medidaPedida.nome : null);
  if (lojas.length === 2 && ['planos', 'modelos', 'vendedor', 'ranking_vendedores'].includes(intencao)) {
    return duvida('Comparo duas lojas pelo resultado, por um modelo, por um plano ou pelo seguro. O que prefere?', [lojas[0].nome + ' contra ' + lojas[1].nome]);
  }
  if (medidaPedida && medidaPedida.porModelo && !familia) {
    return duvida('Parcela, prazo e entrada aparecem por modelo na Análise Geral. De qual modelo?', ['Parcela média do Eclipse', 'Parcela média da Triton', 'Parcela média do Outlander']);
  }
  if (intencao === 'ranking_vendedores' && familia) {
    return duvida('A Análise Geral não separa vendedores por modelo. Quer o ranking geral de vendedores?', ['Ranking de vendedores', 'Ranking de lojas do ' + bonito(familia.split(' ')[0])]);
  }
  if (intencao === 'vendedor' && (familia || plano)) {
    return duvida('A Análise Geral não separa o vendedor por modelo ou plano. Quer o resultado geral?', ['Resultado do vendedor ' + vend.nome]);
  }
  if (plano && (familia && intencao === 'ranking_lojas')) return duvida('Quer o ranking pelo modelo ou pelo plano?', ['Ranking de lojas do ' + bonito(familia.split(' ')[0]), 'Ranking de lojas em ' + bonito(plano)]);
  if (plano && /\bseguros?\b|\bspf\b/.test(t)) return duvida('A Análise Geral não separa o seguro por plano. Quer o seguro ou o plano?', ['Receita do seguro', 'Plano ' + bonito(plano)]);

  // 5. Período.
  const tres = lerTresMeses(t, dia);
  let per;
  if (!tres) per = lerPeriodo(t, dia);
  else if (tres.duvida) return duvida(tres.duvida, ['Resultado dos últimos 3 meses', 'Resultado deste mês']);
  else {
    const primeiro = tresMeses(tres.base.inicio, tres.base.fim)[0];
    if (COM_TRES_MESES.has(intencao) && lojas.length < 2) {
      intencao = 'comparacao_3m'; // o herói é o mês mais recente e a variação é contra o primeiro dos três
      per = Object.assign({}, tres.base, { padrao: false, comparacao: primeiro, rotulo: rotuloDatas(primeiro.inicio, tres.base.fim) });
    } else per = { inicio: primeiro.inicio, fim: tres.base.fim, aberto: false };
  }
  if (per.duvida) return duvida(per.duvida, ['Resultado deste mês', 'Resultado do mês passado']);
  if ((deIso(per.fim) - deIso(per.inicio)) / 864e5 + 1 > LIMITES.MAX_DIAS_PERIODO) return duvida('O período pode ter até dois anos. Qual intervalo você quer ver?', ['Resultado deste ano']);

  // 6. Sem assunto nenhum ("oi", "teste", "jimny dezembro").
  const temFiltro = lojas.length || familia || modelo || plano || vend.nome || variasFamilias;
  const temAssunto = temFiltro || intencao !== 'resumo' || medida || dep.semi || dep.novos ||
    /\b(?:resultados?|numeros?|receitas?|grupo|empresa|resumo|panorama|desempenho|performance|situacao|estamos|fomos|total|consolidado|analise geral|visao geral)\b/.test(t);
  if (!temAssunto && (per.padrao && !/\bmes\b/.test(t) || sobra.soltos.length)) {
    return duvida(sobra.soltos.length ? 'Não reconheci "' + sobra.soltos.join(' ') + '" na Análise Geral. O que você quer ver?' : 'O que você quer ver?', EXEMPLOS);
  }

  if (lojas.length === 2) intencao = 'comparacao_lojas';

  const cmp = per.comparacao || periodoComparavel(per.inicio, per.fim, adapter);
  return validarPedido({
    tipo: 'analise',
    texto: bruto,
    intencao,
    inicio: per.inicio,
    fim: per.fim,
    rotuloPeriodo: per.rotulo || rotuloDatas(per.inicio, per.fim),
    aberto: !!per.aberto,
    comparacaoInicio: cmp ? cmp.inicio : null,
    comparacaoFim: cmp ? cmp.fim : null,
    comparacaoExplicita: !!per.comparacao,
    loja: lojas.length === 1 ? lojas[0].codigo : null,
    lojas: lojas.length === 2 ? lojas.map((l) => l.codigo) : [],
    departamento,
    familia,
    modelo,
    plano,
    vendedor: vend.nome,
    medida,
    ordem: /\b(?:pior|piores|menor|menores)\b/.test(t) ? 'asc' : 'desc'
  });
}
