// Brabus Resultados v2 — voz: transcreve a pergunta falada e narra a resposta da tela.
// Não calcula número e não guarda áudio nem texto. Só o perfil MASTER usa.
// A chave fica no segredo ELEVENLABS_API_KEY e nunca volta para o navegador.
// Função nova, ao lado da brabus-v2-voz, que continua publicada e intacta (AGENTS.md: só mudanças aditivas).
// Publicar com verify_jwt ligado, que é o padrão do Supabase: nunca usar --no-verify-jwt.

// Só homologação e desenvolvimento local. A produção (brabus.blistiq.com.br) fica de fora de propósito.
// Mesmos domínios de environment-guard.js e intelligence-runtime-config.homolog.js, no front-end.
const ORIGENS_HOMOLOGACAO = ["https://luisgamadio-spec.github.io"];
const ORIGEM_LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

function origemPermitida(req: Request): string | null {
  const origem = req.headers.get("Origin") || "";
  return ORIGENS_HOMOLOGACAO.includes(origem) || ORIGEM_LOCAL.test(origem) ? origem : null;
}

const VOZ_ELVIS = "zNEsdgTUa3ndwKry8Xcq";
const MODELO_FALA = "eleven_v4";
const MODELO_TRANSCRICAO = "scribe_v1";
const MODELO_TRANSCRICAO_RESERVA = "scribe_v2"; // só quando o ElevenLabs recusa o modelo acima
const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const MAX_TEXTO = 900;
// Um prazo só para o pedido inteiro: acesso, primeira tentativa e reserva. Menor que os 45 s de espera de voz.mjs.
const PRAZO_TOTAL_MS = 35000;
const EXTENSOES: Record<string, string> = {
  "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

type Pedido = { acao?: unknown; audio_base64?: unknown; audio_mime?: unknown; texto?: unknown; frases?: unknown };

// Devolve os bytes do áudio ou a resposta de erro.
function lerAudio(body: Pedido): { bytes: Uint8Array; mime: string } | Response {
  const base64 = String(body.audio_base64 || "").replace(/^data:[^,]*,/, "");
  if (!base64) return json(400, { erro: "Áudio vazio." });
  if (base64.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4) return json(413, { erro: "Áudio acima de 6 MB." });
  const mime = String(body.audio_mime || "audio/webm").split(";")[0].trim().toLowerCase();
  if (!EXTENSOES[mime]) return json(400, { erro: "Formato de áudio não aceito." });
  let bin = "";
  try { bin = atob(base64); } catch { return json(400, { erro: "Áudio inválido." }); }
  if (!bin.length) return json(400, { erro: "Áudio vazio." });
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime };
}

function lerTexto(body: Pedido): string | Response {
  const partes = Array.isArray(body.frases) ? body.frases : [body.texto];
  const texto = partes.map((f) => String(f || "").trim()).filter(Boolean).join(" ");
  if (!texto) return json(400, { erro: "Texto vazio." });
  if (texto.length > MAX_TEXTO) return json(400, { erro: "Texto acima de 900 caracteres." });
  return texto;
}

// Só a ação, o status HTTP e o código. Nunca áudio, texto, mensagem do fornecedor, token ou chave.
function registrar(acao: string, status: number, codigo: string) {
  console.error(JSON.stringify({ acao, status, codigo }));
}

// O código do ElevenLabs em { detail: { code, status, type } }. A mensagem é ignorada, e o que não parecer um código também.
async function lerErro(r: Response): Promise<{ codigo: string; tipo: string }> {
  const limpo = (v: unknown) => (typeof v === "string" && /^[a-z0-9_]{1,60}$/.test(v) ? v : "");
  try {
    const detalhe = JSON.parse((await r.text()).slice(0, 20000))?.detail;
    return { codigo: limpo(detalhe?.code) || limpo(detalhe?.status), tipo: limpo(detalhe?.type) };
  } catch { return { codigo: "", tipo: "" }; }
}

const COTA = ["insufficient_credits", "quota_exceeded", "daily_generation_limit_reached"];
const PERMISSAO = ["missing_permissions", "insufficient_permissions", "feature_not_available", "subscription_required", "voice_access_denied"];
const MODELO = ["unsupported_model", "model_not_found", "model_access_denied"];

// Os motivos que o front-end conhece (voz.mjs). O código vale mais que o status: cota pode chegar como 401.
function motivo(status: number, codigo: string, tipo: string): string {
  if (COTA.includes(codigo) || tipo === "payment_required") return "COTA";
  if (MODELO.includes(codigo)) return "MODELO";
  if (PERMISSAO.includes(codigo)) return "SEM_PERMISSAO";
  if (status === 401) return "CHAVE_RECUSADA";
  if (status === 402) return "COTA";
  if (status === 403) return "SEM_PERMISSAO";
  if (status === 429) return "OCUPADO";
  return status >= 500 ? "FORA" : "RECUSADO";
}

// Chave recusada ou sem cota é indisponibilidade nossa (503); o resto é falha do fornecedor (502).
function falhaDaVoz(status: number, codigo: string, erro: string) {
  return json([401, 402, 403, 429].includes(status) ? 503 : 502, { erro, codigo });
}

function semChave(acao: string) {
  registrar(acao, 503, "chave_ausente");
  return json(503, { erro: "Voz indisponível.", codigo: "CHAVE_AUSENTE" });
}

async function transcrever(audio: { bytes: Uint8Array; mime: string }, chave: string, prazo: AbortSignal, modelo = MODELO_TRANSCRICAO): Promise<Response> {
  const form = new FormData();
  form.append("model_id", modelo);
  form.append("language_code", "por");
  form.append("tag_audio_events", "false");
  form.append("file", new Blob([audio.bytes], { type: audio.mime }), "pergunta." + EXTENSOES[audio.mime]);
  const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST", headers: { "xi-api-key": chave }, body: form, signal: prazo,
  });
  if (!r.ok) {
    const e = await lerErro(r), causa = motivo(r.status, e.codigo, e.tipo);
    registrar("transcrever", r.status, e.codigo || e.tipo || "sem_codigo");
    // Uma segunda tentativa, só para modelo recusado. Cota, chave e limite falhariam de novo.
    if (causa === "MODELO" && modelo === MODELO_TRANSCRICAO) return await transcrever(audio, chave, prazo, MODELO_TRANSCRICAO_RESERVA);
    return falhaDaVoz(r.status, causa, "A transcrição não respondeu.");
  }
  const corpo = await r.json();
  return json(200, { texto: String(corpo?.text || "").trim() });
}

async function falar(texto: string, chave: string, prazo: AbortSignal) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOZ_ELVIS}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": chave, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text: texto, model_id: MODELO_FALA }),
    signal: prazo,
  });
  if (!r.ok) {
    const e = await lerErro(r);
    registrar("falar", r.status, e.codigo || e.tipo || "sem_codigo");
    return falhaDaVoz(r.status, motivo(r.status, e.codigo, e.tipo), "A voz não respondeu.");
  }
  const buf = new Uint8Array(await r.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
  return json(200, { audio_base64: btoa(bin), mime: "audio/mpeg" });
}

async function atender(req: Request): Promise<Response> {
  if (req.method !== "POST") return json(405, { erro: "Use POST." });
  const prazo = AbortSignal.timeout(PRAZO_TOTAL_MS);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const auth = req.headers.get("Authorization") || "";
  if (!url || !auth.startsWith("Bearer ")) return json(401, { erro: "Sessão ausente." });
  // Barra o corpo gigante antes de ler: áudio de 6 MB em base64 mais folga para o resto do JSON.
  if (Number(req.headers.get("Content-Length") || 0) > MAX_AUDIO_BYTES * 1.4) return json(413, { erro: "Áudio acima de 6 MB." });

  // Mesma verificação da resultado-mes-v2: quem diz se é MASTER é o banco, com o token da pessoa.
  const fim = new Date().toISOString().slice(0, 10);
  const ini = fim.slice(0, 8) + "01";
  try {
    const escopo = await fetch(`${url}/rest/v1/rpc/operational_metrics`, {
      method: "POST",
      headers: { apikey: anon, Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ p_start: ini, p_end: fim, p_group_view: true }),
      signal: prazo,
    });
    if (escopo.status === 401) return json(401, { erro: "Sessão expirada." });
    if (escopo.status >= 500) { // o banco falhou: não é recusa, mas também não passa
      registrar("acesso", escopo.status, "banco");
      return json(503, { erro: "Não consegui confirmar o acesso agora.", codigo: "ACESSO" });
    }
    if (!escopo.ok) return json(403, { erro: "Sem acesso." });
    const payload = await escopo.json();
    if (payload?.scope?.is_master !== true) return json(403, { erro: "Voz exclusiva do perfil MASTER." });
  } catch {
    registrar("acesso", 503, "sem_resposta");
    return json(503, { erro: "Não consegui confirmar o acesso agora.", codigo: "ACESSO" });
  }

  let body: Pedido;
  try { body = await req.json(); } catch { return json(400, { erro: "Pedido inválido." }); }
  if (!body || (body.acao !== "transcrever" && body.acao !== "falar")) return json(400, { erro: "Pedido inválido." });

  const chave = Deno.env.get("ELEVENLABS_API_KEY") || "";
  try {
    if (body.acao === "transcrever") {
      const audio = lerAudio(body);
      if (audio instanceof Response) return audio;
      if (!chave) return semChave("transcrever");
      return await transcrever(audio, chave, prazo);
    }
    const texto = lerTexto(body);
    if (texto instanceof Response) return texto;
    if (!chave) return semChave("falar");
    return await falar(texto, chave, prazo);
  } catch {
    registrar(body.acao, 502, prazo.aborted ? "prazo_esgotado" : "sem_resposta");
    return json(502, { erro: "O serviço de voz não respondeu.", codigo: prazo.aborted ? "DEMORA" : "FORA" });
  }
}

// A origem é conferida antes de tudo, inclusive no preflight: origem recusada não chega ao banco nem à voz.
Deno.serve(async (req) => {
  const origem = origemPermitida(req);
  const resposta = !origem ? json(403, { erro: "Origem não autorizada." })
    : req.method === "OPTIONS" ? new Response("ok") : await atender(req);
  resposta.headers.set("Vary", "Origin");
  if (origem) {
    resposta.headers.set("Access-Control-Allow-Origin", origem);
    resposta.headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type");
    resposta.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return resposta;
});
