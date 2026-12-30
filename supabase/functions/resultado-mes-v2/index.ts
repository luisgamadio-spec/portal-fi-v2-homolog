// Brabus Resultados — narração das frases já montadas na tela.
// Não calcula número. Só o MASTER recebe áudio. A chave da voz fica no segredo
// ELEVENLABS_API_KEY e nunca volta para o navegador.
// Objeto novo: não altera a função resultado-mes.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { erro: "Use POST." });

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const auth = req.headers.get("Authorization") || "";
  if (!url || !auth.startsWith("Bearer ")) return json(401, { erro: "Sessão ausente." });

  let body: { acao?: string; frases?: unknown } = {};
  try { body = await req.json(); } catch { return json(400, { erro: "Pedido inválido." }); }
  if (body.acao !== "narrar" || !Array.isArray(body.frases)) return json(400, { erro: "Pedido inválido." });

  const frases = body.frases.map((f) => String(f || "").trim()).filter(Boolean).slice(0, 4);
  if (!frases.length || frases.join(" ").length > 900) return json(400, { erro: "Frases fora do limite." });

  const hoje = new Date();
  const fim = hoje.toISOString().slice(0, 10);
  const ini = fim.slice(0, 8) + "01";
  const escopo = await fetch(`${url}/rest/v1/rpc/operational_metrics`, {
    method: "POST",
    headers: { apikey: anon, Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({ p_start: ini, p_end: fim, p_group_view: true }),
  });
  if (!escopo.ok) return json(403, { erro: "Sem acesso." });
  const payload = await escopo.json();
  if (!payload?.scope?.is_master) return json(403, { erro: "Narração exclusiva do perfil MASTER." });

  const servico = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const cfgResp = await fetch(`${url}/rest/v1/rpc/br_voz_cfg`, {
    method: "POST",
    headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json" },
    body: "{}",
  });
  const cfg = cfgResp.ok ? await cfgResp.json() : {};
  const vozId = String(cfg.voz_id || "");
  const modelo = String(cfg.modelo_respostas || cfg.modelo || "");
  const velocidade = Number(cfg.velocidade) || 1;
  const chave = Deno.env.get("ELEVENLABS_API_KEY") || "";
  if (!vozId || !modelo || !chave) return json(503, { erro: "Voz indisponível." });

  const texto = frases.join(" ");
  const voz = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vozId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": chave, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({
      text: texto,
      model_id: modelo,
      voice_settings: { stability: 0.5, similarity_boost: 0.75, ...(velocidade !== 1 ? { speed: velocidade } : {}) },
    }),
  });
  if (!voz.ok) return json(502, { erro: "A voz não respondeu." });
  const buf = new Uint8Array(await voz.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return json(200, { audio_base64: btoa(bin), mime: "audio/mpeg" });
});
