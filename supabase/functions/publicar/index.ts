// Dispara a publicação do site (GitHub Actions, workflow "Publicar site") na hora.
// - Painel: chamado ao aprovar um artigo ou salvar um imóvel (precisa de admin logado).
// - Cron do Supabase (a cada 30 min, 7h às 22h): com o token do cron, manda auto=sim e o workflow só publica se algo mudou.
// O workflow usa concurrency "publicar": disparos seguidos viram no máximo 1 execução na fila.
// Segredo necessário: GITHUB_PUBLICAR_TOKEN (token fine-grained só deste repositório, Actions: Read and write).
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = "https://andersoncostaimoveis.com.br";
const REPO = "CostinhaCPT/site-andersoncosta";
const GH = Deno.env.get("GITHUB_PUBLICAR_TOKEN") ?? "";
const servico = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

function cors(origin: string | null) {
  const ok = origin && (origin === SITE || origin.startsWith("http://localhost") || origin.startsWith("http://127.0.0.1"));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : SITE,
    "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (b: unknown, s: number, o: string | null) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", ...cors(o) } });

async function tokenCron(t: unknown) {
  if (!t) return false;
  const { data } = await servico.from("config").select("valor").eq("chave", "cron").maybeSingle();
  return !!data?.valor?.token && data.valor.token === t;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405, origin);
  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { /* corpo vazio */ }

  let auto = false;
  if (await tokenCron(body.token)) auto = true;
  else {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false },
    });
    const { data: admin } = await sb.rpc("eh_admin");
    if (admin !== true) return json({ erro: "acesso negado" }, 403, origin);
  }
  if (!GH) return json({ erro: "token do GitHub não configurado" }, 503, origin);

  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/publicar.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${GH}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "site-andersoncosta", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs: { auto: auto ? "sim" : "nao" } }),
  });
  const ok = r.status === 204;
  const erro = ok ? null : (await r.text()).slice(0, 300);
  await servico.from("automacao_log").insert({ evento: "site_publicar", detalhe: { ok, auto, motivo: String(body.motivo ?? "").slice(0, 80) || null, status: r.status, erro } });
  if (!ok) return json({ erro: `GitHub respondeu ${r.status}` }, 502, origin);
  return json({ ok: true }, 200, origin);
});
