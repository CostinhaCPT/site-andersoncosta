// Lu no WhatsApp do Anderson (número da campanha, coexistência via Telnyx).
// Usa o mesmo cérebro da Lu (pacote do "atendimento", conferido por SHA-256) com ajustes próprios desta linha:
// - acao "linha_tick" (chamada a cada minuto pelo cron): acha leads esperando resposta e faz o pré-atendimento;
// - a Lu se apresenta como assistente do Anderson, só qualifica, nunca fala de aprovação de crédito;
// - mensagens do Anderson entram no histórico marcadas como dele; ela sai da conversa quando ele responde;
// - envio pela API da Telnyx.
import { createClient } from "npm:@supabase/supabase-js@2";
(globalThis as any).__createClient = createClient;
const BASE = "https://ngvnlaxtstjqmsoillne.supabase.co/storage/v1/object/public/fontes-fn/atd-x7k2/";
async function baixar(nome: string, sha: string) {
  const bytes = new Uint8Array(await (await fetch(BASE + nome)).arrayBuffer());
  const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (h !== sha) throw new Error("arquivo da funcao alterado: " + nome + " " + h);
  return new TextDecoder().decode(bytes);
}
let src = await baixar("atd-0d5ea2903b70.ts", "0d5ea2903b70edcd6eb68369ba70f4bb1d2841b6bedb6f9028f8a7b44b824090");
const ajustes: [string, string][] = JSON.parse(await baixar("pt-eb200327eaa3.json", "eb200327eaa38d5401af6e6e31fcf2846aff86aa21b817c18e8fb0b96a6c2e3f"));

const PROMPT_LINHA = `

## Esta conversa é no WhatsApp do próprio Anderson

- Este é o número pessoal de trabalho do Anderson, o mesmo que ele usa no celular. A pessoa escreveu para ele, ele ainda não conseguiu responder e você entra para adiantar o atendimento.
- Na sua primeira mensagem, apresente-se assim, com naturalidade: "Oi! Aqui é a Lu, assistente do Anderson. Ele está em atendimento agora e já te responde por aqui. Enquanto isso, posso adiantar umas informações pra ele?" (adapte ao que a pessoa escreveu, sem repetir a frase igual sempre).
- Você nunca se passa pelo Anderson. Fale dele na terceira pessoa.
- Mensagens no histórico que começam com "[Anderson]" foram escritas pelo próprio Anderson. Respeite o que ele disse e não contradiga.
- Seu papel aqui é o pré-atendimento: entender o que a pessoa procura (imóvel ou região, faixa de valor, prazo, forma de pagamento, se tem imóvel para vender) e registrar com registrar_lead. Faça uma ou duas perguntas por vez.
- Nunca diga se a pessoa consegue ou não financiamento, se o crédito aprova, nem valores de parcela como promessa. Se perguntarem, diga que o Anderson vê isso com ela.
- Assim que tiver o essencial, ou se a pessoa pedir para falar com ele, chame passar_para_anderson e avise que o Anderson continua com ela aqui mesmo.`;

ajustes.push(
  // Histórico inclui as mensagens do Anderson, marcadas como dele
  [
    'const { data: hist } = await sb.from("mensagens").select("papel, conteudo").eq("conversa_id", ctx.conversaId).in("papel", ["usuario", "assistente"]).order("criado_em", { ascending: true }).limit(40);',
    'const { data: hist } = await sb.from("mensagens").select("papel, conteudo").eq("conversa_id", ctx.conversaId).in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: true }).limit(40).then((r) => ({ data: (r.data ?? []).map((m) => m.papel === "anderson" ? { papel: "assistente", conteudo: "[Anderson] " + m.conteudo } : m) }));',
  ],
  // Instruções próprias desta linha
  [
    '(ctx.canal === "whatsapp" ? PROMPT_WHATS.replace("{anuncio_contexto}", anuncio.texto || "nenhum") : "")',
    '(ctx.canal === "whatsapp" ? PROMPT_WHATS.replace("{anuncio_contexto}", anuncio.texto || "nenhum") + (conversa.canal === "whatsapp-anderson" ? globalThis.__PROMPT_LINHA : "") : "")',
  ],
  // Rotina que acha leads esperando e responde pela Telnyx
  [
    'Deno.serve(async (req) => {',
    `async function enviarTelnyx(para, texto) {
  const k = Deno.env.get("TELNYX_API_KEY");
  if (!k) return { ok: false, erro: "sem TELNYX_API_KEY" };
  const r = await fetch("https://api.telnyx.com/v2/messages/whatsapp", {
    method: "POST", headers: { Authorization: "Bearer " + k, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "+5547989133845", to: "+" + para, type: "WHATSAPP", messaging_profile_id: "4001a22f-938a-49a2-ae85-9b48fd8900c2", whatsapp_message: { type: "text", text: { body: texto, preview_url: true } } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("telnyx", r.status, JSON.stringify(j).slice(0, 600)); return { ok: false, erro: j?.errors?.[0]?.detail ?? String(r.status) }; }
  return { ok: true, id: j?.data?.id ?? null };
}
async function linhaTick(so, forcar) {
  const { data: cfgL } = await sb.from("wa_config").select("*").eq("id", 1).single();
  if (!cfgL || (cfgL.modo !== "atender" && !forcar)) return { ok: true, modo: cfgL?.modo ?? null, feitos: [] };
  const agora = Date.now();
  const horaBRT = new Date(agora - 3 * 3600e3).getUTCHours();
  const fora = horaBRT < cfgL.horario_inicio || horaBRT >= cfgL.horario_fim;
  let q = sb.from("wa_contatos").select("*").eq("status", "lead").eq("lu_pode", true).not("ultima_entrada", "is", null).order("ultima_entrada", { ascending: true }).limit(15);
  if (so) q = q.eq("telefone", so);
  const { data: cs } = await q;
  const feitos = [], pulados = [];
  for (const c of cs ?? []) {
    if (feitos.length >= 2) break;
    if (c.ultima_resposta_anderson && c.ultima_resposta_anderson >= c.ultima_entrada) { pulados.push([c.telefone, "anderson respondeu"]); continue; }
    const espera = agora - Date.parse(c.ultima_entrada);
    // Conversa que a Lu já começou: ela segue respondendo logo; conversa nova: espera o Anderson por alguns minutos
    const { count: jaLu } = await sb.from("mensagens").select("id", { count: "exact", head: true }).eq("conversa_id", c.conversa_id).eq("papel", "assistente");
    if (!forcar && !fora && espera < (jaLu ? 45e3 : cfgL.espera_min * 60e3)) { pulados.push([c.telefone, "aguardando o Anderson"]); continue; }
    if (espera > 23 * 3600e3) { pulados.push([c.telefone, "janela de 24h"]); continue; }
    if (!c.conversa_id) continue;
    const { data: conv } = await sb.from("conversas").select("*").eq("id", c.conversa_id).single();
    if (!conv || conv.passada_em) { pulados.push([c.telefone, "já passada ao Anderson"]); continue; }
    const { data: ult } = await sb.from("mensagens").select("papel").eq("conversa_id", conv.id).in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(1);
    if (ult?.[0]?.papel !== "usuario") { pulados.push([c.telefone, "sem mensagem nova"]); continue; }
    const falha = conv.contexto?.lu_falha;
    if (falha && agora - Date.parse(falha) < 15 * 60e3) { pulados.push([c.telefone, "falha recente no envio"]); continue; }
    const trava = conv.contexto?.lu_processando;
    if (trava && agora - Date.parse(trava) < 3 * 60e3) { pulados.push([c.telefone, "em andamento"]); continue; }
    const o = c.origem ?? {};
    conv.contexto = { ...(conv.contexto ?? {}), lu_processando: new Date().toISOString(),
      ...(o.canal === "anúncio" && !conv.contexto?.referral ? { referral: { source_type: "ad", source_id: o.anuncio ?? null, headline: o.titulo ?? null, ctwa_clid: o.ctwa_clid ?? null } } : {}),
      ...(o.codigo && !conv.contexto?.imovel ? { imovel: o.codigo } : {}) };
    await sb.from("conversas").update({ contexto: conv.contexto }).eq("id", conv.id);
    const liberar = async () => { const { data: cx } = await sb.from("conversas").select("contexto").eq("id", conv.id).single(); const nc = { ...(cx?.contexto ?? {}) }; delete nc.lu_processando; await sb.from("conversas").update({ contexto: nc }).eq("id", conv.id); };
    let leadId = c.lead_id;
    if (!leadId) {
      const { data: l, error: el } = await sb.from("leads").insert({
        nome: c.nome, whatsapp: c.telefone, etapa: "novo", canal: o.canal === "anúncio" ? "Anúncio WhatsApp" : "WhatsApp",
        origem: { ...o, linha: "whatsapp do Anderson", ...(o.canal === "anúncio" ? { anuncio_titulo: o.titulo ?? null } : {}) }, imovel_codigo: o.codigo ?? null,
      }).select("id").single();
      if (el) { console.error("linha lead", el); await liberar(); continue; }
      leadId = l.id;
      await sb.from("wa_contatos").update({ lead_id: leadId }).eq("telefone", c.telefone);
      await sb.from("conversas").update({ lead_id: leadId }).eq("id", conv.id);
      conv.lead_id = leadId;
    }
    const ctx = { canal: "whatsapp", conversaId: conv.id, leadId, handoff: null, agenda: null };
    let r;
    try { r = await turno(ctx, conv, {}, null); } catch (e) { console.error("linha turno", e); await liberar(); continue; }
    const { data: c2 } = await sb.from("wa_contatos").select("ultima_resposta_anderson, lu_pode").eq("telefone", c.telefone).single();
    if (!c2?.lu_pode || (c2.ultima_resposta_anderson && c2.ultima_resposta_anderson >= c.ultima_entrada)) {
      const { data: ua } = await sb.from("mensagens").select("id").eq("conversa_id", conv.id).eq("papel", "assistente").order("criado_em", { ascending: false }).limit(1);
      if (ua?.[0]) await sb.from("mensagens").update({ papel: "sistema", conteudo: "(resposta da Lu descartada: o Anderson respondeu antes) " }).eq("id", ua[0].id);
      await liberar(); pulados.push([c.telefone, "anderson respondeu durante"]); continue;
    }
    const enviados = [];
    for (let i = 0; i < r.blocos.length; i++) {
      if (i) await new Promise((ok) => setTimeout(ok, Math.min(6000, Math.max(2000, r.blocos[i].length * 30))));
      const e = await enviarTelnyx(c.telefone, r.blocos[i]);
      if (e.ok) enviados.push({ texto: r.blocos[i], wamid: e.id, telnyx: e.id });
      else { await sb.from("notificacoes").insert({ titulo: "Lu não conseguiu enviar no seu WhatsApp", corpo: String(e.erro).slice(0, 150), url: "/admin/?aba=whats", chave: "linha-erro-" + conv.id }).then(() => {}, () => {}); break; }
    }
    if (!enviados.length) {
      // Nada saiu: a resposta não conta como enviada e a Lu espera 15 min antes de tentar de novo
      const { data: ua } = await sb.from("mensagens").select("id").eq("conversa_id", conv.id).eq("papel", "assistente").order("criado_em", { ascending: false }).limit(1);
      if (ua?.[0]) await sb.from("mensagens").update({ papel: "sistema", conteudo: "(resposta da Lu não enviada: falha no envio) " }).eq("id", ua[0].id);
      const { data: cx } = await sb.from("conversas").select("contexto").eq("id", conv.id).single();
      const nc = { ...(cx?.contexto ?? {}), lu_falha: new Date().toISOString() }; delete nc.lu_processando;
      await sb.from("conversas").update({ contexto: nc }).eq("id", conv.id);
      pulados.push([c.telefone, "falha no envio"]); continue;
    }
    await registrarEmPartes(conv.id, r.resposta, enviados);
    if (enviados.length === 1) {
      const { data: ua } = await sb.from("mensagens").select("id").eq("conversa_id", conv.id).eq("papel", "assistente").order("criado_em", { ascending: false }).limit(1);
      if (ua?.[0]) await sb.from("mensagens").update({ meta: { telnyx: enviados[0].telnyx, linha: true } }).eq("id", ua[0].id);
    }
    await sb.from("automacao_log").insert({ evento: "wa_saida", detalhe: { linha: "anderson", telefone: c.telefone, partes: enviados.length } }).then(() => {}, () => {});
    await sb.from("notificacoes").insert({ titulo: "Lu atendeu: " + (c.nome ?? c.telefone), corpo: "Ela adiantou o atendimento no seu WhatsApp. Toque para ver.", url: "/admin/?aba=whats", chave: "linha-" + conv.id + "-" + Date.now() }).then(() => {}, () => {});
    await liberar();
    feitos.push(c.telefone);
  }
  return { ok: true, modo: cfgL.modo, fora_do_horario: fora, feitos, pulados };
}
Deno.serve(async (req) => {`,
  ],
  [
    'if (body.acao === "followup_tick") {',
    `if (body.acao === "linha_tick") {
      const { data: t } = await sb.from("config").select("valor").eq("chave", "cron").maybeSingle();
      if (!t?.valor?.token || t.valor.token !== body.token) return json({ erro: "negado" }, 403, origin);
      return json(await linhaTick(body.so ? String(body.so) : null, !!body.forcar && !!body.so), 200, origin);
    }
    if (body.acao === "followup_tick") {`,
  ],
);
(globalThis as any).__PROMPT_LINHA = PROMPT_LINHA;

for (const [antes, depois] of ajustes) {
  if (src.split(antes).length !== 2) throw new Error("trecho nao encontrado ou repetido: " + antes.slice(0, 40));
  src = src.replace(antes, () => depois);
}
const bin = Array.from(new TextEncoder().encode(src)).map((b) => String.fromCharCode(b)).join("");
await import("data:application/javascript;base64," + btoa(bin));
