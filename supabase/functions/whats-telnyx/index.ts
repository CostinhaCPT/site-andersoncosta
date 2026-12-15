// Webhook da Telnyx para o WhatsApp do Anderson (coexistência com o app WhatsApp Business).
// Áudios recebidos e enviados são transcritos em segundo plano (OpenAI).
// Fase 1, modo "observar": registra mensagens recebidas e as respostas dele (eco), classifica cada contato
// e não envia nada. A Lu só passa a responder quando wa_config.modo = 'atender'.
// Regra de ouro: na dúvida a Lu fica quieta. Só é "lead" quem traz sinal claro (anúncio, site, já cadastrado).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CHAVE_PUBLICA = Deno.env.get("TELNYX_PUBLIC_KEY") ?? "";
const MAX_CORPO = 256 * 1024;
const OPENAI = Deno.env.get("OPENAI_API_KEY") ?? "";
const TELNYX_KEY = Deno.env.get("TELNYX_API_KEY") ?? "";
const MAX_AUDIO = 20 * 1024 * 1024;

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
  const { data: msg } = await sb.from("mensagens").insert({ conversa_id: conv, papel: "usuario", conteudo: texto, meta: { telnyx: p.id ?? null, wamid: body.foreign_id ?? body.id ?? null, tipo: body.type ?? null, referral } }).select("id").single();
  await sb.from("conversas").update({ atualizado_em: agora }).eq("id", conv);
  if (body.type === "audio" && msg?.id) emSegundoPlano(transcreverMensagem(msg.id, body.audio));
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
  const { data: msg } = await sb.from("mensagens").insert({ conversa_id: conv, papel: "anderson", conteudo: textoDe(body), meta: { telnyx: p.id ?? null, wamid: body.foreign_id ?? body.id ?? null, tipo: body.type ?? null, origem: p.origin ?? null } }).select("id").single();
  await sb.from("conversas").update({ atualizado_em: agora }).eq("id", conv);
  if (body.type === "audio" && msg?.id) emSegundoPlano(transcreverMensagem(msg.id, body.audio));
}

// Áudios do 98913: baixa o .ogg da Telnyx e transcreve, para a conversa e o card do lead terem o texto
async function baixarAudio(url: string): Promise<Uint8Array | null> {
  for (const auth of [false, true]) {
    if (auth && !TELNYX_KEY) break;
    const r = await fetch(url, auth ? { headers: { Authorization: `Bearer ${TELNYX_KEY}` } } : {});
    if (r.ok) {
      const b = new Uint8Array(await r.arrayBuffer());
      return b.length > MAX_AUDIO ? null : b;
    }
    console.error("audio download", auth, r.status);
  }
  return null;
}

async function transcrever(bytes: Uint8Array, mime: string): Promise<string> {
  if (!OPENAI) throw new Error("sem OPENAI_API_KEY");
  for (const model of ["gpt-4o-mini-transcribe", "whisper-1"]) {
    const fd = new FormData();
    fd.append("file", new Blob([bytes as BlobPart], { type: mime.split(";")[0] || "audio/ogg" }), "audio.ogg");
    fd.append("model", model);
    fd.append("language", "pt");
    fd.append("prompt", "Conversa sobre compra de imóveis em Jaraguá do Sul, Guaramirim, Schroeder, Corupá e Massaranduba. Bairros: Amizade, Três Rios do Norte, Três Rios do Sul, Ilha da Figueira, Vila Nova, Nereu Ramos, Centro. Termos: ITBI, FGTS, financiamento, geminado, suíte, entrada, parcelas, visita.");
    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${OPENAI}` }, body: fd });
    if (r.ok) return String((await r.json()).text ?? "").trim();
    console.error("transcricao", model, r.status, (await r.text()).slice(0, 200));
  }
  throw new Error("falha na transcrição");
}

async function transcreverMensagem(msgId: string, audio: any) {
  const meta0 = (await sb.from("mensagens").select("meta").eq("id", msgId).single()).data?.meta ?? {};
  try {
    const bytes = audio?.url ? await baixarAudio(audio.url) : null;
    if (!bytes) {
      await sb.from("mensagens").update({ meta: { ...meta0, transcricao_erro: "áudio indisponível" } }).eq("id", msgId);
      return false;
    }
    const texto = await transcrever(bytes, audio.mime_type ?? "audio/ogg");
    await sb.from("mensagens").update({
      conteudo: texto ? `🎤 ${texto}`.slice(0, 4000) : "[áudio sem fala]",
      meta: { ...meta0, transcricao: texto, transcrito_em: new Date().toISOString(), transcricao_erro: null },
    }).eq("id", msgId);
    return true;
  } catch (e) {
    console.error("transcrever", msgId, e);
    await sb.from("mensagens").update({ meta: { ...meta0, transcricao_erro: String(e).slice(0, 200) } }).eq("id", msgId);
    return false;
  }
}

function emSegundoPlano(p: Promise<unknown>) {
  // deno-lint-ignore no-explicit-any
  const er = (globalThis as any).EdgeRuntime;
  if (er?.waitUntil) er.waitUntil(p); else p.catch(() => {});
}

// Reprocessa áudios antigos ainda como "[audio]" (chamada manual, protegida por token temporário)
async function reprocessar(req: Request) {
  const tk = req.headers.get("x-reprocessar") ?? "";
  if (!tk) return new Response("não autorizado", { status: 401 });
  const { data: ch } = await sb.from("tmp_chave_fn").select("token").eq("fn", "whats-telnyx").maybeSingle();
  if (!ch?.token || ch.token !== tk) return new Response("não autorizado", { status: 401 });
  const { limite = 15 } = await req.json().catch(() => ({}));
  const { data: msgs } = await sb.from("mensagens").select("id, meta").eq("conteudo", "[audio]")
    .is("meta->>transcricao_erro", null).order("criado_em", { ascending: false }).limit(Math.min(Number(limite) || 15, 40));
  let ok = 0, falha = 0;
  for (const m of msgs ?? []) {
    const wamid = m.meta?.wamid;
    if (!wamid) { falha++; continue; }
    const { data: ev } = await sb.from("wa_eventos").select("payload")
      .filter("payload->data->payload->body->>foreign_id", "eq", wamid).limit(1).maybeSingle();
    const audio = ev?.payload?.data?.payload?.body?.audio;
    (await transcreverMensagem(m.id, audio)) ? ok++ : falha++;
  }
  return Response.json({ processadas: (msgs ?? []).length, ok, falha });
}

Deno.serve(async (req) => {
  if (req.method === "POST" && req.headers.get("x-reprocessar")) return await reprocessar(req);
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
