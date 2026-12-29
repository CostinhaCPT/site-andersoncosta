// Reserva de IA: recebe um pedido no formato da Anthropic (Messages API) e responde no mesmo formato
// usando a OpenAI. Só é chamada quando a Anthropic recusa por limite de gasto, falta de crédito ou queda.
// Uso interno entre funções: exige o cabeçalho x-reserva com a chave de serviço do projeto.
const OPENAI = Deno.env.get("OPENAI_API_KEY") ?? "";
const SERVICO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PREFERIDOS = (Deno.env.get("OPENAI_MODEL") ?? "").split(",").filter(Boolean).concat(["gpt-5.2", "gpt-5.1", "gpt-5", "gpt-4.1", "gpt-4o"]);
let modeloCache: string | null = null;

async function modelo(): Promise<string> {
  if (modeloCache) return modeloCache;
  try {
    const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${OPENAI}` } });
    const ids = new Set(((await r.json())?.data ?? []).map((m: { id: string }) => m.id));
    modeloCache = PREFERIDOS.find((m) => ids.has(m)) ?? "gpt-4o";
  } catch { modeloCache = "gpt-4o"; }
  return modeloCache;
}

type Bloco = { type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; source?: { type: string; media_type?: string; data?: string; url?: string }; is_error?: boolean };
const textoDe = (c: unknown): string => typeof c === "string" ? c : Array.isArray(c) ? c.map((b: Bloco) => b.type === "text" ? b.text ?? "" : "").join("\n") : "";

function paraOpenAI(body: Record<string, unknown>) {
  const msgs: Record<string, unknown>[] = [];
  const sys = textoDe(body.system);
  if (sys) msgs.push({ role: "system", content: sys });
  for (const m of (body.messages as { role: string; content: unknown }[]) ?? []) {
    if (typeof m.content === "string") { msgs.push({ role: m.role, content: m.content }); continue; }
    const blocos = (m.content as Bloco[]) ?? [];
    if (m.role === "assistant") {
      const texto = blocos.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      const chamadas = blocos.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      msgs.push({ role: "assistant", content: texto || null, ...(chamadas.length ? { tool_calls: chamadas } : {}) });
      continue;
    }
    // usuário: resultados de ferramenta viram mensagens "tool"; texto e imagem viram conteúdo do usuário
    for (const b of blocos.filter((x) => x.type === "tool_result")) {
      msgs.push({ role: "tool", tool_call_id: b.tool_use_id, content: (b.is_error ? "ERRO: " : "") + (textoDe(b.content) || JSON.stringify(b.content ?? "")) });
    }
    const partes: Record<string, unknown>[] = [];
    for (const b of blocos) {
      if (b.type === "text" && b.text) partes.push({ type: "text", text: b.text });
      if (b.type === "image" && b.source) {
        const url = b.source.type === "base64" ? `data:${b.source.media_type};base64,${b.source.data}` : b.source.url;
        if (url) partes.push({ type: "image_url", image_url: { url } });
      }
    }
    if (partes.length) msgs.push({ role: "user", content: partes.length === 1 && partes[0].type === "text" ? partes[0].text : partes });
  }
  const tools = ((body.tools as { name: string; description?: string; input_schema?: unknown; type?: string }[]) ?? [])
    .filter((t) => t.name && t.input_schema)
    .map((t) => ({ type: "function", function: { name: t.name, description: t.description ?? "", parameters: t.input_schema } }));
  const tc = body.tool_choice as { type?: string; name?: string } | undefined;
  return {
    messages: msgs,
    ...(tools.length ? { tools } : {}),
    ...(tools.length && tc?.type === "tool" && tc.name ? { tool_choice: { type: "function", function: { name: tc.name } } } : {}),
    ...(tools.length && tc?.type === "any" ? { tool_choice: "required" } : {}),
    max_completion_tokens: Math.min(Number(body.max_tokens ?? 1024) * 2, 16000),
  };
}

function paraAnthropic(j: Record<string, any>, mod: string) {
  const ch = j.choices?.[0] ?? {};
  const msg = ch.message ?? {};
  const content: Record<string, unknown>[] = [];
  if (msg.content) content.push({ type: "text", text: msg.content });
  for (const t of msg.tool_calls ?? []) {
    let input = {}; try { input = JSON.parse(t.function?.arguments || "{}"); } catch { /* ignora */ }
    content.push({ type: "tool_use", id: t.id, name: t.function?.name, input });
  }
  return {
    id: j.id, type: "message", role: "assistant", model: `reserva:${mod}`, content,
    stop_reason: (msg.tool_calls?.length ? "tool_use" : ch.finish_reason === "length" ? "max_tokens" : "end_turn"),
    stop_sequence: null,
    usage: { input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0 },
  };
}

// Aviso no admin (uma vez a cada 6 h) de que a reserva entrou em ação, e registro de uso
async function avisar(mod: string, tokens: number) {
  const URL = Deno.env.get("SUPABASE_URL"), H = { apikey: SERVICO, Authorization: `Bearer ${SERVICO}`, "Content-Type": "application/json" };
  try {
    await fetch(`${URL}/rest/v1/automacao_log`, { method: "POST", headers: H, body: JSON.stringify({ evento: "ia_reserva", detalhe: { modelo: mod, tokens } }) });
    const agora = new Date(), chave = `ia-reserva-${agora.toISOString().slice(0, 10)}-${Math.floor(agora.getUTCHours() / 6)}`;
    const ja = await (await fetch(`${URL}/rest/v1/notificacoes?chave=eq.${chave}&select=id`, { headers: H })).json();
    if (Array.isArray(ja) && ja.length) return;
    await fetch(`${URL}/rest/v1/notificacoes`, { method: "POST", headers: H, body: JSON.stringify({ tipo: "atencao", chave, titulo: "A IA principal parou e a reserva assumiu", corpo: "A Anthropic recusou chamadas (limite de gasto, crédito ou instabilidade). A Lu e o admin seguem funcionando pela reserva (OpenAI). Confira o limite em platform.claude.com, Spend limits." }) });
  } catch (e) { console.error("avisar", String(e)); }
}

// Funções do projeto mandam a chave de serviço; testes e crons podem mandar o token do cron (config.cron)
async function autorizado(req: Request): Promise<boolean> {
  const h = req.headers.get("x-reserva") ?? "";
  if (SERVICO && h === SERVICO) return true;
  if (!h || h.length < 16) return false;
  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/config?chave=eq.cron&select=valor`, { headers: { apikey: SERVICO, Authorization: `Bearer ${SERVICO}` } });
    const t = (await r.json())?.[0]?.valor?.token;
    return !!t && t === h;
  } catch { return false; }
}

Deno.serve(async (req) => {
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
  if (!(await autorizado(req))) return json({ type: "error", error: { type: "permission_error", message: "negado" } }, 403);
  if (!OPENAI) return json({ type: "error", error: { type: "api_error", message: "reserva sem chave da OpenAI" } }, 503);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ type: "error", error: { type: "invalid_request_error", message: "json inválido" } }, 400); }
  if (body.diagnostico) return json({ ok: true, modelo: await modelo() });
  const mod = await modelo();
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI}` },
    body: JSON.stringify({ model: mod, ...paraOpenAI(body) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("openai", r.status, JSON.stringify(j).slice(0, 400)); return json({ type: "error", error: { type: "api_error", message: "reserva: " + (j?.error?.message ?? r.status) } }, 502); }
  const saida = paraAnthropic(j, mod);
  const p = avisar(mod, (saida.usage.input_tokens ?? 0) + (saida.usage.output_tokens ?? 0));
  try { (globalThis as any).EdgeRuntime?.waitUntil?.(p); } catch { /* sem waitUntil */ }
  return json(saida);
});
