// Webhook da Telnyx para o WhatsApp do Anderson (coexistência com o app WhatsApp Business).
// Fase 1, modo "observar": registra mensagens recebidas e as respostas dele (eco), classifica cada contato
// e não envia nada. A Lu só passa a responder quando wa_config.modo = 'atender'.
// Regra de ouro: na dúvida a Lu fica quieta. Só é "lead" quem traz sinal claro (anúncio, site, já cadastrado).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CHAVE_PUBLICA = Deno.env.get("TELNYX_PUBLIC_KEY") ?? "";
const MAX_CORPO = 256 * 1024;

const ok = () => new Response("ok", { status: 200 });
const digitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");

function b64(s: string) {
  const bin = atob(s.trim());
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

let chaveCache: CryptoKey | null = null;
async function chave(): Promise<CryptoKey | null> {
  if (chaveCache) return chaveCache;
  if (!CHAVE_PUBLICA) return null;
  const bruto = b64(CHAVE_PUBLICA.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
  // 32 bytes = chave crua; maior que isso = SPKI (DER)
  chaveCache = bruto.length === 32
    ? await crypto.subtle.importKey("raw", bruto, { name: "Ed25519" }, false, ["verify"])
    : await crypto.subtle.importKey("spki", bruto, { name: "Ed25519" }, false, ["verify"]);
  return chaveCache;
}

async function assinaturaValida(req: Request, corpo: string) {
  const assinatura = req.headers.get("telnyx-signature-ed25519");
  const ts = req.headers.get("telnyx-timestamp");
  const k = await chave();
  if (!k || !assinatura || !ts) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  try {
    return await crypto.subtle.verify("Ed25519", k, b64(assinatura), new TextEncoder().encode(`${ts}|${corpo}`));
  } catch {
    return false;
  }
}

function textoDe(body: any): string {
  if (!body) return "";
  return String(
    body.text?.body ?? body.button?.text ?? body.interactive?.button_reply?.title ?? body.interactive?.list_reply?.title ??
    body.image?.caption ?? body.video?.caption ?? body.document?.caption ??
    (body.type && body.type !== "text" ? `[${body.type}]` : ""),
  ).slice(0, 4000);
}

// Sinais de lead vindos do site e das LPs: botões mandam texto pronto com o código do imóvel
const SINAL_SITE = /\bAC-?\d{3,5}\b|andersoncostaimoveis|vi (o|esse|este) im[oó]vel|vi (o|seu) an[uú]ncio|curadoria/i;

async function contato(telefone: string) {
  const { data } = await sb.from("wa_contatos").select("*").eq("telefone", telefone).maybeSingle();
  return data;
}

async function conversaDe(c: any, telefone: string) {
  if (c?.conversa_id) return c.conversa_id as string;
  const { data } = await sb.from("conversas").insert({ canal: "whatsapp-anderson", status: "anderson", lead_id: c?.lead_id ?? null, contexto: { telefone } }).select("id").single();
  await sb.from("wa_contatos").update({ conversa_id: data!.id }).eq("telefone", telefone);
  return data!.id as string;
}

async function classificar(telefone: string, texto: string, referral: any) {
  if (referral) return { status: "lead", motivo: "anúncio", origem: { canal: "anúncio", anuncio: referral.source_id ?? null, titulo: referral.headline ?? null, url: referral.source_url ?? null, ctwa_clid: referral.ctwa_clid ?? null } };
  const fim = telefone.slice(-8);
  const { data: lead } = await sb.from("leads").select("id, nome, nao_contatar").ilike("whatsapp", `%${fim}`).limit(1).maybeSingle();
  if (lead && !lead.nao_contatar) return { status: "lead", motivo: "já cadastrado", lead_id: lead.id, origem: { canal: "cadastro" } };
  if (SINAL_SITE.test(texto)) return { status: "lead", motivo: "site", origem: { canal: "site", codigo: texto.match(/AC-?\d{3,5}/i)?.[0]?.toUpperCase() ?? null } };
  return { status: "pendente", motivo: "sem origem" };
}

async function recebida(p: any) {
  const body = p.body ?? {};
  const telefone = digitos(p.from?.phone_number ?? body.from);
  if (!telefone) return;
  const texto = textoDe(body);
  const referral = body.referral ?? p.referral ?? null;
  const nome = p.from?.name ?? p.contact?.name ?? body.contact?.profile?.name ?? null;
  const agora = new Date().toISOString();
  let c = await contato(telefone);
  if (!c) {
    const cl = await classificar(telefone, texto, referral);
    const { data } = await sb.from("wa_contatos").insert({
      telefone, nome, status: cl.status, motivo: cl.motivo, origem: cl.origem ?? {}, lead_id: (cl as any).lead_id ?? null,
      lu_pode: cl.status === "lead", ultima_entrada: agora, nao_lidas: 1,
    }).select("*").single();
    c = data;
  } else {
    const upd: Record<string, unknown> = { ultima_entrada: agora, nao_lidas: (c.nao_lidas ?? 0) + 1, atualizado_em: agora };
    if (nome && !c.nome) upd.nome = nome;
    // Contato pendente que depois chega por anúncio ou com código do site vira lead
    if (c.status === "pendente") {
      const cl = await classificar(telefone, texto, referral);
      if (cl.status === "lead") Object.assign(upd, { status: "lead", motivo: cl.motivo, origem: cl.origem, lu_pode: true, lead_id: (cl as any).lead_id ?? c.lead_id });
    }
    await sb.from("wa_contatos").update(upd).eq("telefone", telefone);
    c = { ...c, ...upd };
  }
  const conv = await conversaDe(c, telefone);
  await sb.from("mensagens").insert({ conversa_id: conv, papel: "usuario", conteudo: texto, meta: { telnyx: p.id ?? null, wamid: body.foreign_id ?? body.id ?? null, tipo: body.type ?? null, referral } });
  await sb.from("conversas").update({ atualizado_em: agora }).eq("id", conv);
}

async function eco(p: any) {
  // Só conta o que o Anderson enviou pelo app; envios da Lu pela API não tiram a Lu da conversa
  if (p.origin && p.origin !== "whatsapp_business_app") return;
  const body = p.body ?? {};
  const telefone = digitos(typeof p.to === "string" ? p.to : p.to?.[0]?.phone_number ?? body.to);
  if (!telefone) return;
  const agora = new Date().toISOString();
  let c = await contato(telefone);
  if (!c) {
    // Foi o Anderson quem puxou a conversa: alguém que ele já conhece
    const { data } = await sb.from("wa_contatos").insert({ telefone, status: "conhecido", motivo: "você iniciou a conversa", ultima_resposta_anderson: agora }).select("*").single();
    c = data;
  } else {
    // Ele respondeu: a Lu sai desta conversa (ele pode religar a chave na Central)
    await sb.from("wa_contatos").update({ ultima_resposta_anderson: agora, nao_lidas: 0, lu_pode: false, atualizado_em: agora }).eq("telefone", telefone);
  }
  const conv = await conversaDe(c, telefone);
  await sb.from("mensagens").insert({ conversa_id: conv, papel: "anderson", conteudo: textoDe(body), meta: { telnyx: p.id ?? null, wamid: body.foreign_id ?? body.id ?? null, origem: p.origin ?? null } });
  await sb.from("conversas").update({ atualizado_em: agora }).eq("id", conv);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("método não permitido", { status: 405 });
  const corpo = await req.text();
  if (corpo.length > MAX_CORPO) return new Response("grande demais", { status: 413 });
  if (!(await assinaturaValida(req, corpo))) return new Response("assinatura inválida", { status: 401 });

  let ev: any;
  try { ev = JSON.parse(corpo); } catch { return new Response("json inválido", { status: 400 }); }
  const tipo = ev?.data?.event_type ?? "desconhecido";
  const p = ev?.data?.payload ?? {};

  // Guarda o evento cru (sem mídia) para conferirmos o formato real nos primeiros dias
  await sb.from("wa_eventos").insert({ tipo, payload: ev });

  try {
    if (tipo === "message.received" && (p.direction ?? "inbound") === "inbound") await recebida(p);
    else if (tipo === "message.echo") await eco(p);
  } catch (e) {
    console.error("whats-telnyx", tipo, e);
  }
  return ok();
});
