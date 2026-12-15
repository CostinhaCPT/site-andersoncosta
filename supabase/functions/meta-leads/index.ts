// Formulário instantâneo da Meta (teste de qualificação de leads).
// Cria o formulário de maior intenção, assina o webhook "leadgen" da Página e joga cada lead no CRM
// com tarefa e aviso com o link do negócio. Separado da função "meta" para não arriscar a publicação de posts.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TOKEN = Deno.env.get("META_SOCIAL_TOKEN") ?? "";
// Chave do app AC CRM (dono do token e do webhook de leads); cai para a antiga se ainda não existir
const APP_SECRET = Deno.env.get("META_CRM_APP_SECRET") ?? Deno.env.get("WHATSAPP_APP_SECRET") ?? "";
const VERIFY = Deno.env.get("WHATSAPP_VERIFY_TOKEN") ?? "";
const G = `https://graph.facebook.com/${Deno.env.get("WHATSAPP_GRAPH_VERSION") ?? "v23.0"}`;
const SITE = "https://andersoncostaimoveis.com.br";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

class ErroMeta extends Error { constructor(m: string, public codigo?: number) { super(m); } }
async function graph(caminho: string, opcoes: { metodo?: string; params?: Record<string, unknown>; token?: string } = {}) {
  const token = opcoes.token ?? TOKEN;
  if (!token) throw new ErroMeta("Falta o META_SOCIAL_TOKEN.");
  const metodo = opcoes.metodo ?? "GET";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(opcoes.params ?? {})) if (v !== undefined && v !== null) p.set(k, typeof v === "string" ? v : JSON.stringify(v));
  p.set("access_token", token);
  const r = metodo === "GET" ? await fetch(`${G}/${caminho}?${p}`) : await fetch(`${G}/${caminho}`, { method: metodo, body: p });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new ErroMeta(j.error?.error_user_msg || j.error?.message || `Meta respondeu ${r.status}`, j.error?.code);
  return j;
}
// Página e token da Página: os mesmos que a função "meta" guardou no cofre
async function ids(fresco = false): Promise<{ pagina: string; pagina_token: string }> {
  const { data } = await sb.from("cofre").select("valor").eq("chave", "meta_ids").maybeSingle();
  if (!fresco && data?.valor?.pagina && data.valor.pagina_token) return data.valor;
  // Renova o token da Página a partir do token do usuário do sistema (mesmo formato que a função "meta" usa)
  const r = await graph("me/accounts", { params: { fields: "id,name,access_token,instagram_business_account{id,username}", limit: "50" } });
  const pag = (r.data ?? []).find((p: any) => p.instagram_business_account) ?? r.data?.[0];
  if (!pag) throw new ErroMeta("Nenhuma Página liberada para o token.");
  const valor = { ...(data?.valor ?? {}), pagina: pag.id, pagina_nome: pag.name, pagina_token: pag.access_token, ig: pag.instagram_business_account?.id ?? data?.valor?.ig, ig_usuario: pag.instagram_business_account?.username ?? data?.valor?.ig_usuario };
  await sb.from("cofre").upsert({ chave: "meta_ids", valor });
  return valor;
}
async function assinaturaValida(bruto: string, cab: string | null) {
  if (!APP_SECRET || !cab?.startsWith("sha256=")) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hex = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(bruto)))).map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === cab.slice(7).toLowerCase();
}

// ------------------------------------------------------------------ formulário instantâneo (teste de qualificação)
// Formulário "maior intenção": nome, WhatsApp e 3 perguntas de qualificação. O lead cai no CRM na hora,
// vira tarefa com link do negócio e a tela final leva direto para o WhatsApp da Lu (9545).
const WA_LU = "554796109545";
const PERGUNTAS = [
  { key: "prazo", label: "Quando você pretende comprar?", options: [["ate_3_meses", "Nos próximos 3 meses"], ["3_a_6_meses", "Entre 3 e 6 meses"], ["6_a_12_meses", "Entre 6 meses e 1 ano"], ["pesquisando", "Ainda estou pesquisando"]] },
  { key: "pagamento", label: "Como pretende pagar?", options: [["financiamento_fgts", "Financiamento com FGTS"], ["financiamento", "Financiamento sem FGTS"], ["a_vista", "À vista"], ["nao_sei", "Ainda não sei"]] },
  { key: "entrada", label: "Você já tem um valor para a entrada?", options: [["sim", "Sim, já tenho"], ["parte", "Tenho parte dela"], ["nao", "Ainda não"]] },
];
async function formularioCriar(body: Record<string, any>) {
  const { pagina, pagina_token } = await ids();
  const tos = await graph(pagina, { token: pagina_token, params: { fields: "leadgen_tos_accepted" } }).catch((e) => ({ erro: (e as Error).message }));
  const nome = String(body.nome ?? "Qualificação | casa até R$ 450.000 | dez/26");
  const f = await graph(`${pagina}/leadgen_forms`, { metodo: "POST", token: pagina_token, params: {
    name: nome, locale: "pt_BR", is_optimized_for_quality: "true", block_display_for_non_targeted_viewer: "true",
    privacy_policy: { url: `${SITE}/politica-de-privacidade/`, link_text: "Política de privacidade" },
    follow_up_action_url: SITE,
    context_card: { title: "Simulação gratuita para a sua casa", style: "PARAGRAPH_STYLE", content: ["Responda 3 perguntas rápidas e eu te mando pelo WhatsApp a simulação do financiamento, o uso do FGTS e se você se enquadra no Minha Casa Minha Vida. Sem compromisso."], button_text: "Quero minha simulação" },
    questions: [
      { type: "FULL_NAME" }, { type: "PHONE" },
      ...PERGUNTAS.map((q) => ({ type: "CUSTOM", key: q.key, label: q.label, options: q.options.map(([key, value]) => ({ key, value })) })),
    ],
    question_page_custom_headline: "Me conta um pouco sobre a sua compra",
    thank_you_page: { title: "Recebi seus dados!", body: "Em poucos minutos te chamo no WhatsApp com a simulação. Se preferir adiantar, toque no botão abaixo.", button_type: "VIEW_WEBSITE", button_text: "Falar no WhatsApp agora", website_url: `https://wa.me/${WA_LU}?text=${encodeURIComponent("Oi! Acabei de preencher o formulário e quero a minha simulação.")}` },
  } });
  await sb.from("cofre").upsert({ chave: "meta_form_qualificacao", valor: { id: f.id, nome, criado_em: new Date().toISOString() } });
  return { ok: true, form_id: f.id, tos };
}
async function formularioAssinar() {
  const { pagina, pagina_token } = await ids();
  const app = await graph("app", { params: { fields: "id,name" } });
  const atuais = await graph(`${pagina}/subscribed_apps`, { token: pagina_token }).catch(() => ({ data: [] }));
  const meus = ((atuais.data ?? []).find((a: any) => a.id === app.id)?.subscribed_fields ?? []) as string[];
  const campos = [...new Set([...meus, "leadgen"])];
  const pag = await graph(`${pagina}/subscribed_apps`, { metodo: "POST", token: pagina_token, params: { subscribed_fields: campos.join(",") } });
  const appTok = `${app.id}|${APP_SECRET}`;
  const subs = await graph(`${app.id}/subscriptions`, { token: appTok }).catch((e) => ({ erro: (e as Error).message }));
  const doPage = ((subs as any).data ?? []).find((x: any) => x.object === "page");
  const fieldsPage = [...new Set([...((doPage?.fields ?? []) as any[]).map((x) => x.name ?? x), "leadgen"])];
  const sub = await graph(`${app.id}/subscriptions`, { metodo: "POST", token: appTok, params: { object: "page", callback_url: `${URL_SB}/functions/v1/meta-leads`, fields: fieldsPage.join(","), verify_token: VERIFY, include_values: "true" } });
  return { ok: true, app: app.name, pagina: pag, campos, assinatura: sub, page_fields: fieldsPage };
}
async function formLead(v: Record<string, any>) {
  const lid = String(v.leadgen_id ?? "");
  if (!lid) return;
  // A Meta pode reenviar o mesmo aviso: o aviso com chave única segura a duplicidade
  const { error: dup } = await sb.from("notificacoes").insert({ titulo: "Lead do formulário chegando", chave: `leadgen-${lid}`, tipo: "lead" });
  if (dup) { const { data: ja } = await sb.from("leads").select("id").eq("origem->>leadgen_id", lid).limit(1); if (ja?.length) return; } // já processado; se falhou antes, tenta de novo
  const { pagina_token } = await ids();
  const l = await graph(lid, { token: pagina_token, params: { fields: "created_time,field_data,ad_id,ad_name,adset_name,campaign_name,form_id,is_organic" } });
  const campo = (n: string) => ((l.field_data ?? []).find((x: any) => x.name === n)?.values ?? [])[0] ?? "";
  const nome = String(campo("full_name") || campo("nome") || "Lead do formulário").trim();
  let tel = String(campo("phone_number")).replace(/\D/g, "");
  if (tel.length === 10 || tel.length === 11) tel = "55" + tel;
  const rot = (k: string) => { const q = PERGUNTAS.find((x) => x.key === k); const val = String(campo(k)); return q?.options.find(([kk]) => kk === val)?.[1] ?? val; };
  const prazo = rot("prazo"), pagamento = rot("pagamento"), entrada = rot("entrada");
  // Valores aceitos pelo CRM (leads_prazo_compra_check e leads_credito_check)
  const prazoCrm = ({ ate_3_meses: "ate_3m", "3_a_6_meses": "3_6m", "6_a_12_meses": "6_12m", pesquisando: "pesquisando" } as Record<string, string>)[String(campo("prazo"))] ?? null;
  const creditoCrm = ({ financiamento_fgts: "fgts_entrada", financiamento: "vai_financiar", a_vista: "a_vista", nao_sei: "nao_sabe" } as Record<string, string>)[String(campo("pagamento"))] ?? null;
  const cod = (String(l.ad_name ?? "").match(/\b(DM|AC)-\d{2,5}\b/i)?.[0] ?? "").toUpperCase() || null;
  const quente = /3 meses/.test(prazo) && !/não/i.test(entrada);
  const resumo = `Formulário Meta${cod ? " (" + cod + ")" : ""}: prazo ${prazo || "?"}, pagamento ${pagamento || "?"}, entrada ${entrada || "?"}.`;
  const agora = new Date().toISOString();
  const { data: existe } = tel ? await sb.from("leads").select("id, notas, imoveis_interesse").eq("whatsapp", tel).limit(1) : { data: [] as any[] };
  let leadId: string;
  if (existe?.[0]) {
    leadId = existe[0].id;
    await sb.from("leads").update({ notas: [existe[0].notas, resumo].filter(Boolean).join("\n"), prazo_compra: prazoCrm, credito: creditoCrm, pagamento: pagamento || null, imoveis_interesse: cod ? [...new Set([...(existe[0].imoveis_interesse ?? []), cod])] : existe[0].imoveis_interesse, ultima_atividade: agora, atualizado_em: agora }).eq("id", leadId);
  } else {
    const { data: novo, error } = await sb.from("leads").insert({ nome, whatsapp: tel || null, canal: "Formulário Meta", origem: { canal: "formulario_meta", anuncio: l.ad_id ?? null, anuncio_titulo: l.ad_name ?? null, conjunto: l.adset_name ?? null, campanha: l.campaign_name ?? null, form_id: l.form_id ?? null, leadgen_id: lid }, prazo_compra: prazoCrm, credito: creditoCrm, pagamento: pagamento || null, imoveis_interesse: cod ? [cod] : [], notas: resumo, campos: { formulario_meta: { prazo, pagamento, entrada } }, ultima_atividade: agora }).select("id").single();
    if (error) throw new ErroMeta("lead do formulário: " + error.message);
    leadId = novo.id;
  }
  const link = `${SITE}/admin/?aba=pipeline&lead=${leadId}`;
  await sb.from("tarefas").insert({ titulo: `${quente ? "Lead quente" : "Lead"} do formulário: chamar ${nome.split(/\s+/)[0]} no WhatsApp`, descricao: `${resumo}\nAbrir o negócio: ${link}`, tipo: "whatsapp", prioridade: quente ? "alta" : "normal", vence_em: new Date(Date.now() + 10 * 60_000).toISOString(), negocio_id: leadId, imovel_codigo: cod, origem: "formulario_meta" });
  await sb.from("notificacoes").update({ titulo: `${quente ? "Lead quente" : "Novo lead"} do formulário: ${nome}`, corpo: resumo, url: `/admin/?aba=pipeline&lead=${leadId}` }).eq("chave", `leadgen-${lid}`);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.has("hub.mode")) {
    const ok = VERIFY && url.searchParams.get("hub.verify_token") === VERIFY;
    return ok ? new Response(url.searchParams.get("hub.challenge") ?? "") : new Response("negado", { status: 403 });
  }
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);
  const bruto = await req.text();
  if (req.headers.get("x-hub-signature-256")) {
    if (!(await assinaturaValida(bruto, req.headers.get("x-hub-signature-256")))) return new Response("assinatura inválida", { status: 401 });
    const p = JSON.parse(bruto);
    const job = (async () => { for (const e of p.entry ?? []) for (const ch of e.changes ?? []) if (ch.field === "leadgen") await formLead(ch.value ?? {}).catch((x) => console.error("leadgen", x)); })();
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime; if (rt?.waitUntil) rt.waitUntil(job); else await job;
    return new Response("ok");
  }
  let body: Record<string, any>;
  try { body = JSON.parse(bruto || "{}"); } catch { return json({ erro: "json inválido" }, 400); }
  const { data: cfg } = await sb.from("config").select("valor").eq("chave", "cron").maybeSingle();
  if (!cfg?.valor?.token || body.token !== cfg.valor.token) return json({ erro: "acesso negado" }, 403);
  try {
    if (body.acao === "reconectar") { const i = await ids(true); return json({ ok: true, pagina: (i as any).pagina_nome }); }
    if (body.acao === "formulario_criar") return json(await formularioCriar(body));
    if (body.acao === "formulario_assinar") return json(await formularioAssinar());
    if (body.acao === "lead_teste" && body.leadgen_id) { await formLead({ leadgen_id: String(body.leadgen_id) }); return json({ ok: true }); }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) { return json({ erro: (e as Error).message }); }
});
