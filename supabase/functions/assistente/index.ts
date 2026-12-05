// Lu como assistente do Anderson no WhatsApp dele.
// - tick (cron a cada 5 min): lembra ligações e tarefas 30 min antes, visitas 1 h antes, manda as perguntas dos clientes
//   que a ficha não responde e envia convite de agenda (.ics) para cada ligação ou visita marcada.
// - dono (chamado pelo atendimento quando a mensagem vem do número do Anderson): se ele responde a uma pergunta,
//   a Lu repassa ao cliente com as palavras dela e guarda a informação no imóvel; "feito" conclui o lembrete;
//   qualquer outra mensagem devolve as pendências do dia.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const TOKEN = Deno.env.get("WHATSAPP_TOKEN") ?? "";
const PHONE_ID = Deno.env.get("WHATSAPP_PHONE_ID") ?? "";
const GRAPH = `https://graph.facebook.com/${Deno.env.get("WHATSAPP_GRAPH_VERSION") ?? "v23.0"}`;
const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const RESEND = Deno.env.get("RESEND_API_KEY") ?? "";
const SITE = "https://andersoncostaimoveis.com.br";
const TZ = "America/Sao_Paulo";
const PADRAO = { ativo: true, numero: "5547989133845", email: "anderson@paixaocosta.com", antecedencia_min: 30, antecedencia_visita_min: 60, silencio_inicio: 21, silencio_fim: 7 };

type Cfg = typeof PADRAO;
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
const digitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const semTravessao = (s: string) => s.replace(/[ \t]*[—–][ \t]*/g, ", ");
const hora = (d: string | Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
const dia = (d: string | Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" }).format(new Date(d));
const horaBr = () => Number(new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date()));
const codigoImovel = (s: string) => s.match(/\b(?:DM|AC)-\d{2,5}\b/i)?.[0]?.toUpperCase() ?? null;
// Parâmetro de modelo do WhatsApp não aceita quebra de linha, tab nem 4+ espaços seguidos
const paramModelo = (s: string) => s.replace(/[\r\n\t]+/g, " · ").replace(/ {4,}/g, " ").slice(0, 900);

async function cfg(): Promise<Cfg> {
  const { data } = await sb.from("config").select("valor").eq("chave", "assistente").maybeSingle();
  return { ...PADRAO, ...(data?.valor ?? {}) };
}
async function tokenOk(t: unknown) {
  const { data } = await sb.from("config").select("valor").eq("chave", "cron").maybeSingle();
  return !!data?.valor?.token && data.valor.token === t;
}
async function log(evento: string, detalhe: Record<string, unknown>, leadId: string | null = null) {
  await sb.from("automacao_log").insert({ evento, detalhe, lead_id: leadId });
}
async function jaFeito(evento: string, chave: string, valor: string) {
  const { data } = await sb.from("automacao_log").select("id").eq("evento", evento).eq(`detalhe->>${chave}`, valor).limit(1);
  return !!data?.length;
}
// Para mensagens ao Anderson: pula se já foi entregue; se falhou, tenta de novo a cada hora (até 6 vezes).
async function tentativas(evento: string, chave: string, valor: string) {
  const { data } = await sb.from("automacao_log").select("detalhe, criado_em").eq("evento", evento).eq(`detalhe->>${chave}`, valor).order("criado_em", { ascending: false }).limit(10);
  const l = data ?? [];
  if (l.some((x: any) => x.detalhe?.ok)) return { pular: true, n: l.length };
  if (l.length >= 6 || (l[0] && Date.now() - Date.parse(l[0].criado_em) < 55 * 6e4)) return { pular: true, n: l.length };
  return { pular: false, n: l.length };
}

// ------------------------------------------------------------------ WhatsApp
async function wa(para: string, conteudo: Record<string, unknown>) {
  if (!TOKEN || !PHONE_ID) return { ok: false, erro: "whatsapp nao configurado" };
  const r = await fetch(`${GRAPH}/${PHONE_ID}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: digitos(para), ...conteudo }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, erro: String(j?.error?.message ?? `http ${r.status}`), codigo: j?.error?.code };
  return { ok: true, wamid: String(j?.messages?.[0]?.id ?? "") };
}
async function janelaDonoAberta() {
  const { data } = await sb.from("automacao_log").select("criado_em").eq("evento", "assist_entrada").order("criado_em", { ascending: false }).limit(1);
  return !!data?.[0] && Date.now() - Date.parse(data[0].criado_em) < 23.5 * 36e5;
}
// Mensagem para o Anderson: texto livre dentro da janela de 24 h; fora dela, modelo aprovado; se nada der, e-mail e aviso no app.
async function paraAnderson(c: Cfg, texto: string, modelo: "lu_lembrete" | "lu_pergunta", resumoModelo: string, primeira = true) {
  texto = semTravessao(texto);
  let r = { ok: false, erro: "" } as { ok: boolean; wamid?: string; erro?: string; codigo?: number };
  if (await janelaDonoAberta()) r = await wa(c.numero, { type: "text", text: { body: texto, preview_url: false } });
  if (!r.ok) {
    r = await wa(c.numero, { type: "template", template: { name: modelo, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: paramModelo(resumoModelo) }] }] } });
  }
  if (!r.ok && primeira) {
    await sb.from("notificacoes").insert({ titulo: "Lu: " + resumoModelo.slice(0, 70), corpo: texto.slice(0, 160), url: "/admin/?aba=tarefas" }).then(() => {}, () => {});
    await email(c.email, "Lu: " + resumoModelo.slice(0, 90), `<pre style="font-family:Arial,sans-serif;white-space:pre-wrap">${esc(texto)}</pre>`);
  }
  return r;
}

// ------------------------------------------------------------------ e-mail e agenda
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]!));
async function email(para: string, assunto: string, html: string, ics?: string) {
  if (!RESEND) return false;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "Lu, assistente do Anderson <onboarding@resend.dev>", to: [para], subject: assunto, html,
      ...(ics ? { attachments: [{ filename: "convite.ics", content: btoa(unescape(encodeURIComponent(ics))), content_type: "text/calendar; method=REQUEST; charset=UTF-8" }] } : {}),
    }),
  });
  return r.ok;
}
const icsTxt = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsData = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
function dobrar(l: string) { const o: string[] = []; let s = l; while (s.length > 74) { o.push(s.slice(0, 74)); s = " " + s.slice(74); } o.push(s); return o.join("\r\n"); }
function montarIcs(o: { uid: string; ini: number; fim: number; titulo: string; descricao: string; email: string; alarmeMin: number }) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Anderson Costa Imoveis//Lu//PT-BR", "CALSCALE:GREGORIAN", "METHOD:REQUEST",
    "BEGIN:VEVENT", `UID:${o.uid}`, `DTSTAMP:${icsData(Date.now())}`, `DTSTART:${icsData(o.ini)}`, `DTEND:${icsData(o.fim)}`,
    `SUMMARY:${icsTxt(o.titulo)}`, `DESCRIPTION:${icsTxt(o.descricao)}`,
    `ORGANIZER;CN=Lu (assistente):mailto:onboarding@resend.dev`,
    `ATTENDEE;CN=Anderson Costa;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${o.email}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsTxt(o.titulo)}`, `TRIGGER:-PT${o.alarmeMin}M`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].map(dobrar).join("\r\n");
}

// ------------------------------------------------------------------ contexto do lead
async function contextoLead(leadId: string | null) {
  if (!leadId) return { lead: null, conversa: null } as { lead: any; conversa: any };
  const { data: lead } = await sb.from("leads").select("id, nome, whatsapp, etapa, pontuacao, imoveis_interesse").eq("id", leadId).maybeSingle();
  const { data: cs } = await sb.from("conversas").select("id, resumo, contexto, status").eq("lead_id", leadId).order("atualizado_em", { ascending: false }).limit(1);
  return { lead, conversa: cs?.[0] ?? null };
}
const foneBr = (w: string) => { const d = digitos(w).replace(/^55/, ""); return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : w; };
function linhasLead(lead: any, conversa: any) {
  const out: string[] = [];
  if (conversa?.resumo) out.push(String(conversa.resumo).replace(/\s+/g, " ").slice(0, 420));
  if (lead?.whatsapp) out.push(`Contato: ${foneBr(lead.whatsapp)} · https://wa.me/${digitos(lead.whatsapp)}`);
  return out;
}

// Compromisso que cairia de madrugada (ex.: tarefas do pente fino) vai para as 8h do mesmo dia ou do dia seguinte
function emHorario(ms: number) {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date(ms)));
  if (h >= 7 && h < 21) return ms;
  const d = new Date(ms + (h >= 21 ? 864e5 : 0));
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return Date.parse(`${ymd}T08:00:00-03:00`);
}

// ------------------------------------------------------------------ curadoria sugerida: a Lu monta, o Anderson valida no Meu dia
const brlS = (v: number) => "R$ " + Math.round(v).toLocaleString("pt-BR");
// Teto estimado pela renda e entrada que a Lu guardou (mesma regra de lib/admin/potencial.js, versao enxuta)
function tetoEstimado(p: any): number | null {
  const renda = Number(p?.renda) || 0;
  if (!renda) return null;
  const idade = Number(p?.idade) || 0;
  const n = Math.max(60, Math.min(420, idade ? Math.floor((80.5 - idade) * 12) : 420));
  const j = Math.pow(1.1026, 1 / 12) - 1;
  const fin = Math.max(0, renda * 0.3 - (Number(p?.dividas) || 0)) * 0.93 / (1 / n + j);
  const temEntrada = p?.entrada !== undefined && p?.entrada !== "";
  const R = (Number(p?.entrada) || 0) + (Number(p?.fgts) || 0);
  if (!temEntrada) return Math.round(fin / 0.8);
  return Math.round(Math.min((fin + R) / 1.035, R / (1.035 - 0.8)));
}
const semAcentoS = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

async function montarCuradoria(l: any) {
  const cods = (l.imoveis_interesse ?? []).map((c: string) => String(c).toUpperCase());
  const { data: base } = cods.length ? await sb.from("imoveis").select("codigo, tipo, bairro, cidade, preco, quartos").in("codigo", cods).limit(1) : { data: [] as any[] };
  const ref = base?.[0] ?? null;
  const teto = tetoEstimado(l.campos?.potencial);
  let alvo = Number(ref?.preco) || Number(l.faixa_max) || teto || 0;
  if (teto && alvo > teto) alvo = teto;
  if (!alvo) return null;
  const financia = /financ/i.test(String(l.pagamento ?? "")) || !!l.campos?.potencial?.renda;
  let q = sb.from("imoveis").select("codigo, titulo, tipo, bairro, cidade, preco, quartos, destaque, aceita_financiamento").in("status", ["disponivel"]).eq("preco_visivel", true)
    .gte("preco", Math.round(alvo * 0.75)).lte("preco", Math.round(Math.min(alvo * 1.05, teto ?? Infinity))).limit(200);
  if (financia) q = q.neq("aceita_financiamento", false);
  const { data: todos } = await q;
  // Mesma família de imóvel do que o cliente olhou: quem quer casa não recebe apartamento
  const familia = (t: string) => /apartamento|cobertura|studio|kitnet/.test(t ?? "") ? "ap" : /casa|sobrado/.test(t ?? "") ? "casa" : (t ?? "");
  const fam = ref ? familia(ref.tipo) : "";
  const mesma = fam ? (todos ?? []).filter((i: any) => familia(i.tipo) === fam) : (todos ?? []);
  const cand = mesma.length >= 2 ? mesma : (todos ?? []);
  const regioes = (l.regioes ?? []).map(semAcentoS);
  const pontos = (i: any) => {
    let p = 0;
    const b = semAcentoS(i.bairro);
    if (regioes.some((r: string) => r && (b.includes(r) || r.includes(b)))) p += 3;
    if (ref && semAcentoS(ref.bairro) === b) p += 3;
    if (ref && ref.tipo === i.tipo) p += 2;
    if (ref && semAcentoS(ref.cidade) === semAcentoS(i.cidade)) p += 1;
    if (ref?.quartos && Number(i.quartos) >= Number(ref.quartos)) p += 1;
    if (i.destaque) p += 0.5;
    return p - Math.abs(Number(i.preco) - alvo) / alvo * 2;
  };
  const lista = (cand ?? []).filter((i: any) => !cods.includes(i.codigo)).sort((a: any, b: any) => pontos(b) - pontos(a)).slice(0, 3);
  if (lista.length < 2) return null;
  const motivo = [ref ? `parecidos com o ${ref.codigo}` : "", regioes.length ? `em ${(l.regioes ?? []).join(", ")}` : "", `perto de ${brlS(alvo)}`, teto ? `teto estimado ${brlS(teto)}` : ""].filter(Boolean).join(" · ");
  return { codigos: lista.map((i: any) => i.codigo), alvo, teto, motivo };
}

async function sugerirCuradorias() {
  const desde = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: ls } = await sb.from("leads").select("id, nome, etapa, regioes, faixa_max, pagamento, imoveis_interesse, campos, nao_contatar")
    .in("etapa", ["em_conversa", "qualificado"]).eq("nao_contatar", false).gte("ultima_atividade", desde).order("ultima_atividade", { ascending: false }).limit(60);
  let feitas = 0;
  // Estoque de no máximo 10 sugestões esperando: não adianta gerar mais do que o Anderson consegue validar
  const { count: pendentes } = await sb.from("leads").select("id", { count: "exact", head: true }).eq("campos->curadoria->>status", "sugerida");
  if ((pendentes ?? 0) >= 10) return 0;
  for (const l of (ls ?? []) as any[]) {
    if (feitas >= Math.min(3, 10 - (pendentes ?? 0))) break;
    if (l.campos?.curadoria) continue;
    if (!(l.imoveis_interesse ?? []).length && !(l.regioes ?? []).length) continue;
    const r = await montarCuradoria(l);
    if (!r) continue;
    await sb.from("leads").update({ campos: { ...(l.campos ?? {}), curadoria: { status: "sugerida", ...r, gerada_em: new Date().toISOString() } } }).eq("id", l.id);
    await log("assist_curadoria", { lead_id: l.id, codigos: r.codigos }, l.id);
    feitas++;
  }
  return feitas;
}

async function textosCuradoria(lead: any, ims: any[], hist: string) {
  const ferramenta = {
    name: "textos", description: "Mensagem da Lu com a curadoria e a mensagem pessoal do Anderson.",
    input_schema: { type: "object", required: ["mensagem_lu", "mensagem_anderson"], properties: {
      mensagem_lu: { type: "string", description: "WhatsApp da Lu para o cliente: diz que o Anderson separou 3 opcoes pensando no que a pessoa contou, uma linha por imovel com o melhor dele e o link, e um convite leve para conversar com o Anderson. Sem cumprimento longo." },
      mensagem_anderson: { type: "string", description: "Mensagem curta em primeira pessoa do Anderson para o cliente, 2 a 4 linhas, calorosa e pessoal, lembrando um detalhe que a pessoa contou, dizendo que ele mesmo escolheu as opcoes e terminando com uma pergunta simples. Sem links." },
    } },
  };
  const lista = ims.map((i) => `${i.codigo}: ${i.titulo}, ${i.bairro}, ${brlS(Number(i.preco))}, ${SITE}/imovel/${i.slug}/`).join("\n");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: await modelo(), max_tokens: 900, tools: [ferramenta], tool_choice: { type: "auto" }, // "tool"/"any" não é aceito por todos os modelos
      system: "Responda somente chamando a ferramenta textos. Voce escreve para o corretor Anderson Costa (Jaragua do Sul). Portugues do Brasil, tom proximo, frases curtas, sem travessao, sem emoji, sem listas com marcadores. So pontos positivos dos imoveis, nunca defeitos. Nunca fale de credito, aprovacao ou se cabe no bolso. Use so o que esta nos dados. Escreva o preco completo, por exemplo R$ 350.000.",
      messages: [{ role: "user", content: `Cliente: ${lead.nome ?? "cliente"}\nO que buscou: ${String(lead.perfil ?? "")} ${(lead.regioes ?? []).join(", ")}\nImoveis escolhidos:\n${lista}\n\nUltimas mensagens da conversa:\n${hist}` }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("IA indisponivel: " + String(j?.error?.message ?? r.status));
  const t = saidaFerramenta(j, "textos");
  if (!t.mensagem_lu) throw new Error("IA indisponivel: resposta sem os textos da curadoria");
  return { lu: semTravessao(String(t.mensagem_lu ?? "")).trim(), anderson: semTravessao(String(t.mensagem_anderson ?? "")).trim() };
}

async function aprovarCuradoria(leadId: string, codigos: string[]) {
  const { data: lead } = await sb.from("leads").select("id, nome, whatsapp, perfil, regioes, etapa, campos, imoveis_interesse").eq("id", leadId).single();
  const cods = codigos.map((c) => String(c).toUpperCase().trim()).filter(Boolean).slice(0, 3);
  const { data: ims } = await sb.from("imoveis").select("codigo, titulo, bairro, preco, slug").in("codigo", cods);
  const ordem = cods.map((c) => (ims ?? []).find((i: any) => i.codigo === c)).filter(Boolean) as any[];
  if (!ordem.length) throw new Error("nenhum imovel valido");
  const { data: cs } = await sb.from("conversas").select("id, status").eq("lead_id", leadId).eq("canal", "whatsapp").order("atualizado_em", { ascending: false }).limit(1);
  const conv = cs?.[0];
  const { data: msgs } = conv ? await sb.from("mensagens").select("papel, conteudo, criado_em").eq("conversa_id", conv.id).in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(14) : { data: [] as any[] };
  const hist = (msgs ?? []).slice().reverse().map((x: any) => `${x.papel === "usuario" ? "Cliente" : "Lu"}: ${String(x.conteudo).slice(0, 280)}`).join("\n");
  const tx = await textosCuradoria(lead, ordem, hist);
  const ultCli = (msgs ?? []).find((x: any) => x.papel === "usuario");
  const janela = ultCli && Date.now() - Date.parse(ultCli.criado_em) < 23.5 * 36e5;
  let enviado = false;
  if (lead?.whatsapp && conv && janela && conv.status !== "anderson" && tx.lu) {
    const r = await wa(lead.whatsapp, { type: "text", text: { body: tx.lu, preview_url: true } });
    if (r.ok) {
      enviado = true;
      await sb.from("mensagens").insert({ conversa_id: conv.id, papel: "assistente", conteudo: tx.lu, meta: { wamid: r.wamid, origem: "curadoria" } });
      await sb.from("automacao_log").insert({ lead_id: leadId, evento: "wa_saida", detalhe: {} });
    }
  }
  const agora = new Date().toISOString();
  const campos = { ...(lead?.campos ?? {}), curadoria: { ...(lead?.campos?.curadoria ?? {}), status: enviado ? "enviada" : "aprovada", codigos: cods, mensagem_lu: tx.lu, mensagem_anderson: tx.anderson, aprovada_em: agora } };
  const etapaNova = ["novo", "em_conversa", "qualificado"].includes(lead?.etapa) ? "curadoria_enviada" : lead?.etapa;
  await sb.from("leads").update({ campos, etapa: etapaNova, imoveis_interesse: [...new Set([...(lead?.imoveis_interesse ?? []), ...cods])], ultima_atividade: agora, atualizado_em: agora }).eq("id", leadId);
  await sb.from("tarefas").insert({ titulo: `Mensagem pessoal para ${lead?.nome ?? "o cliente"} (curadoria)`, descricao: tx.anderson, tipo: "whatsapp", prioridade: "alta", negocio_id: leadId, origem: `curadoria-pessoal-${leadId}`, vence_em: new Date(emHorario(Date.now() + 15 * 6e4)).toISOString() });
  await log("assist_curadoria_ok", { lead_id: leadId, enviado, codigos: cods }, leadId);
  return { enviado, mensagem_lu: tx.lu, mensagem_anderson: tx.anderson, whatsapp: lead?.whatsapp ?? null, motivo: enviado ? null : !conv ? "sem conversa no WhatsApp" : conv.status === "anderson" ? "a conversa está com você" : "o cliente não escreve há mais de 24 h" };
}

// ------------------------------------------------------------------ Meu dia: a fila única do dia (painel, resumo da manhã e fechamento)
const ymdBr = (ms = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const fimDoDiaBr = () => Date.parse(`${ymdBr()}T23:59:59-03:00`);
const minutosBr = () => { const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()).split(":").map(Number); return h * 60 + m; };
const pedidoLimpo = (t: any) => String(t.descricao || t.titulo).replace(/^Enviar para [^:]+:\s*/i, "").replace(/\s+/g, " ").slice(0, 400);
const haQuanto = (ms: number) => { const h = Math.round((Date.now() - ms) / 36e5); return h < 1 ? "agora há pouco" : h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} dia${h >= 48 ? "s" : ""}`; };

async function fila() {
  const agora = Date.now(), em2h = agora + 2 * 36e5, fimDia = fimDoDiaBr();
  const [{ data: ts }, { data: vs }, { data: cs }, { data: ls }] = await Promise.all([
    sb.from("tarefas").select("id, titulo, descricao, tipo, prioridade, vence_em, origem, negocio_id, imovel_codigo, criado_em, leads(id, nome, whatsapp)")
      .is("concluida_em", null).order("vence_em", { nullsFirst: false }).limit(300),
    sb.from("visitas").select("id, lead_id, imovel_codigo, inicio, status, leads(id, nome, whatsapp)").in("status", ["confirmada", "solicitada"])
      .gte("inicio", new Date(agora - 3 * 36e5).toISOString()).lte("inicio", new Date(Math.max(fimDia, agora + 7 * 864e5)).toISOString()).order("inicio"),
    sb.from("conversas").select("id, lead_id, atualizado_em, resumo, canal, leads(id, nome, whatsapp, etapa)").eq("status", "anderson").order("atualizado_em"),
    sb.from("leads").select("id, nome, whatsapp, etapa, ultima_atividade, atualizado_em, imovel_codigo").in("etapa", ["qualificado", "visita_agendada", "proposta"])
      .lt("ultima_atividade", new Date(agora - 2 * 864e5).toISOString()).limit(20),
  ]);
  const lead = (l: any) => (l ? { id: l.id, nome: l.nome ?? null, whatsapp: l.whatsapp ?? null } : null);
  const tarefa = (t: any) => ({ tipo: "tarefa", id: t.id, titulo: t.titulo, quando: t.vence_em, atrasada: !!t.vence_em && Date.parse(t.vence_em) < agora, kind: t.tipo, alta: t.prioridade === "alta", lead: lead(t.leads), texto: String(t.origem ?? "").startsWith("curadoria-pessoal") ? t.descricao : null });
  const visita = (v: any) => ({ tipo: "visita", id: v.id, titulo: `Visita${v.imovel_codigo ? ` ${v.imovel_codigo}` : ""} com ${v.leads?.nome ?? "cliente"}${v.status === "solicitada" ? " (falta confirmar)" : ""}`, quando: v.inicio, atrasada: false, lead: lead(v.leads), status: v.status });
  const abertas = (ts ?? []) as any[];
  const pedidos = abertas.filter((t) => String(t.origem ?? "").startsWith("lu-pedido-"));
  const pente = abertas.filter((t) => String(t.origem ?? "").startsWith("pente_fino"));
  const normais = abertas.filter((t) => !pedidos.includes(t) && !pente.includes(t));
  const agoraL = [
    ...normais.filter((t) => t.vence_em && Date.parse(t.vence_em) <= em2h).map(tarefa),
    ...(vs ?? []).filter((v: any) => Date.parse(v.inicio) <= em2h || v.status === "solicitada").map(visita),
  ].sort((a: any, b: any) => String(a.quando).localeCompare(String(b.quando)));
  const hojeL = [
    ...normais.filter((t) => t.vence_em && Date.parse(t.vence_em) > em2h && Date.parse(t.vence_em) <= fimDia).map(tarefa),
    ...(vs ?? []).filter((v: any) => v.status === "confirmada" && Date.parse(v.inicio) > em2h && Date.parse(v.inicio) <= fimDia).map(visita),
  ].sort((a: any, b: any) => String(a.quando).localeCompare(String(b.quando)));
  // Perguntas de clientes agrupadas por imóvel: uma resposta vale para todos
  const grupos = new Map<string, any>();
  for (const t of pedidos) {
    const cod = t.imovel_codigo ?? codigoImovel(`${t.titulo} ${t.descricao ?? ""}`) ?? "Outros";
    const g = grupos.get(cod) ?? { tipo: "perguntas", codigo: cod, itens: [] as any[], desde: t.criado_em };
    g.itens.push({ tarefa_id: t.id, cliente: t.leads?.nome ?? String(t.titulo).match(/^Enviar para ([^:]+):/)?.[1] ?? "cliente", pedido: pedidoLimpo(t), lead: lead(t.leads), desde: t.criado_em });
    if (t.criado_em < g.desde) g.desde = t.criado_em;
    grupos.set(cod, g);
  }
  const perguntas = [...grupos.values()].sort((a, b) => b.itens.length - a.itens.length || String(a.desde).localeCompare(String(b.desde)));
  // Conversas paradas com você: a do cliente esperando resposta primeiro
  const conversas: any[] = [];
  // Número do Anderson: contatos pessoais (conhecido) não entram na fila; nome vem do contato quando não há lead
  const waC = new Map((((await sb.from("wa_contatos").select("conversa_id, nome, telefone, status, lu_pode").in("conversa_id", ((cs ?? []) as any[]).map((x) => x.id))).data ?? []) as any[]).map((w) => [w.conversa_id, w]));
  for (const c of ((cs ?? []) as any[]).filter((x) => waC.get(x.id)?.status !== "conhecido")) {
    const { data: um } = await sb.from("mensagens").select("papel, criado_em, conteudo").eq("conversa_id", c.id).in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(1);
    const u = um?.[0];
    const w = waC.get(c.id);
    conversas.push({ tipo: "conversa", id: c.id, canal: c.canal, lu_pode: c.canal !== "whatsapp-anderson" || !!w?.lu_pode, lead: lead(c.leads) ?? (w ? { id: null, nome: w.nome ?? null, whatsapp: w.telefone ?? null } : null), esperando: u?.papel === "usuario", ultima: u?.criado_em ?? c.atualizado_em, trecho: String(u?.conteudo ?? c.resumo ?? "").replace(/\s+/g, " ").slice(0, 140) });
  }
  conversas.sort((a, b) => Number(b.esperando) - Number(a.esperando) || String(a.ultima).localeCompare(String(b.ultima)));
  const esfriando = ((ls ?? []) as any[]).map((l) => ({ tipo: "lead", id: l.id, lead: lead(l), etapa: l.etapa, ultima: l.ultima_atividade, imovel: l.imovel_codigo }));
  // Até 5 curadorias por dia: primeiro quem já contou a renda, está qualificado e falou por último. O resto fica guardado.
  const { data: lcTodas } = await sb.from("leads").select("id, nome, whatsapp, etapa, regioes, imoveis_interesse, campos, ultima_atividade").eq("campos->curadoria->>status", "sugerida").limit(60);
  const prioridade = (l: any) => {
    const dias = (Date.now() - Date.parse(l.ultima_atividade ?? 0)) / 864e5;
    return (l.campos?.potencial?.renda ? 3 : 0) + (l.etapa === "qualificado" ? 2 : 0) + (dias <= 1 ? 2 : dias <= 3 ? 1 : 0);
  };
  const ordenadas = ((lcTodas ?? []) as any[]).sort((a, b) => prioridade(b) - prioridade(a) || String(b.ultima_atividade).localeCompare(String(a.ultima_atividade)));
  const lc = ordenadas.slice(0, 5);
  const curadoriasGuardadas = Math.max(0, ordenadas.length - lc.length);
  const todosCods = [...new Set(((lc ?? []) as any[]).flatMap((l) => l.campos?.curadoria?.codigos ?? []))];
  const { data: imc } = todosCods.length ? await sb.from("imoveis").select("codigo, titulo, bairro, preco, slug").in("codigo", todosCods) : { data: [] as any[] };
  const curadorias = ((lc ?? []) as any[]).map((l) => ({ tipo: "curadoria", lead: lead(l), etapa: l.etapa, motivo: l.campos.curadoria.motivo ?? "", teto: l.campos.curadoria.teto ?? null,
    renda: l.campos?.potencial?.renda ?? null, interesse: l.imoveis_interesse ?? [],
    imoveis: (l.campos.curadoria.codigos ?? []).map((c: string) => (imc ?? []).find((i: any) => i.codigo === c) ?? { codigo: c }) }));
  const total = agoraL.length + hojeL.length + perguntas.length + curadorias.length + conversas.filter((c) => c.esperando).length + esfriando.length;
  return { gerado_em: new Date().toISOString(), total, agora: agoraL, curadorias, curadorias_guardadas: curadoriasGuardadas, perguntas, hoje: hojeL, conversas, esfriando, revisar: pente.length };
}

function textoFila(f: any, modo: "manha" | "fim", movidas = 0) {
  const l: string[] = [];
  const quem = (x: any) => x.lead?.nome ?? "cliente";
  if (modo === "manha") l.push(`Bom dia, Anderson! Seu dia tem ${f.total} ${f.total === 1 ? "item" : "itens"} para zerar.`);
  else l.push(f.total ? `Fechamento do dia: ficaram ${f.total} ${f.total === 1 ? "item" : "itens"}.` : "Fechamento do dia: tudo zerado. Excelente!");
  if (movidas) l.push(`Passei ${movidas} tarefa${movidas > 1 ? "s" : ""} atrasada${movidas > 1 ? "s" : ""} para amanhã às 8h.`);
  if (f.agora.length) { l.push("", modo === "manha" ? "Primeiro:" : "Pendentes:"); for (const x of f.agora.slice(0, 10)) l.push(`- ${x.atrasada ? "atrasada" : hora(x.quando)} ${x.titulo}`); }
  if (f.perguntas.length) {
    l.push("", "Perguntas de clientes (uma resposta vale para todos do mesmo imóvel):");
    for (const g of f.perguntas.slice(0, 6)) l.push(`- ${g.codigo}: ${g.itens.length} cliente${g.itens.length > 1 ? "s" : ""} (${g.itens.map((i: any) => i.cliente).slice(0, 4).join(", ")})`);
  }
  if (f.curadorias?.length) { l.push("", "Curadorias para validar:"); for (const c of f.curadorias.slice(0, 5)) l.push(`- ${c.lead?.nome ?? "cliente"}: ${c.imoveis.map((i: any) => i.codigo).join(", ")}`); }
  if (modo === "manha" && f.hoje.length) { l.push("", "Mais tarde:"); for (const x of f.hoje.slice(0, 8)) l.push(`- ${hora(x.quando)} ${x.titulo}`); }
  const esp = f.conversas.filter((c: any) => c.esperando);
  if (esp.length) { l.push("", "Clientes esperando você responder:"); for (const c of esp.slice(0, 6)) l.push(`- ${quem(c)}, ${haQuanto(Date.parse(c.ultima))}`); }
  if (f.esfriando.length) { l.push("", "Leads quentes sem contato há mais de 2 dias:"); for (const x of f.esfriando.slice(0, 5)) l.push(`- ${quem(x)}`); }
  l.push("", `Tudo com botões no painel: ${SITE}/admin/?aba=dia`);
  return semTravessao(l.join("\n"));
}
const htmlFila = (texto: string) => `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;white-space:pre-wrap">${esc(texto).replace(/(https:\/\/\S+)/g, '<a href="$1">$1</a>')}</div>`;

// 7h30: resumo da manhã. 18h: fechamento, e o que ficou atrasado vai para amanhã às 8h.
async function resumos(c: Cfg) {
  const m = minutosBr(), dia = ymdBr();
  const out: Record<string, unknown> = {};
  if (m >= 7 * 60 + 30 && m < 10 * 60 && !(await jaFeito("assist_resumo", "chave", `${dia}-manha`))) {
    const f = await fila();
    const texto = textoFila(f, "manha");
    const r = await paraAnderson(c, texto, "lu_lembrete", `seu dia tem ${f.total} itens. Veja no painel: ${SITE}/admin/?aba=dia`, false);
    const e = await email(c.email, `Seu dia: ${f.total} ${f.total === 1 ? "item" : "itens"} para zerar`, htmlFila(texto));
    await log("assist_resumo", { chave: `${dia}-manha`, ok: r.ok, email: e, total: f.total });
    out.manha = f.total;
  }
  if (m >= 18 * 60 && m < 21 * 60 && !(await jaFeito("assist_resumo", "chave", `${dia}-fim`))) {
    const amanha8 = Date.parse(`${ymdBr(Date.now() + 864e5)}T08:00:00-03:00`);
    const { data: atrasadas } = await sb.from("tarefas").select("id").is("concluida_em", null).lt("vence_em", new Date().toISOString()).not("origem", "like", "pente_fino%").limit(200);
    const ids = (atrasadas ?? []).map((x: any) => x.id);
    if (ids.length) await sb.from("tarefas").update({ vence_em: new Date(amanha8).toISOString() }).in("id", ids);
    const f = await fila();
    const texto = textoFila(f, "fim", ids.length);
    const r = await paraAnderson(c, texto, "lu_lembrete", `fechamento do dia: ${f.total} itens. Veja no painel: ${SITE}/admin/?aba=dia`, false);
    const e = await email(c.email, f.total ? `Fechamento do dia: ${f.total} ${f.total === 1 ? "item ficou" : "itens ficaram"}` : "Fechamento do dia: tudo zerado", htmlFila(texto));
    await log("assist_resumo", { chave: `${dia}-fim`, ok: r.ok, email: e, total: f.total, movidas: ids.length });
    out.fim = f.total;
  }
  return out;
}

// ------------------------------------------------------------------ tick
async function tick() {
  const c = await cfg();
  if (!c.ativo) return { ativo: false };
  const agora = Date.now();
  const feito = { lembretes: 0, visitas: 0, perguntas: 0, convites: 0, erros: [] as string[], resumos: {} as Record<string, unknown> };
  try { feito.resumos = await resumos(c); } catch (e) { feito.erros.push(`resumo: ${String((e as Error)?.message ?? e)}`); }
  try { (feito as any).curadorias = await sugerirCuradorias(); } catch (e) { feito.erros.push(`curadoria: ${String((e as Error)?.message ?? e)}`); }

  // 1) Lembrete de tarefa com horário (ligar, WhatsApp combinado, reunião), 30 min antes
  const ate = new Date(agora + (c.antecedencia_min + 5) * 6e4).toISOString();
  const { data: ts } = await sb.from("tarefas").select("id, titulo, descricao, tipo, vence_em, negocio_id, origem")
    .is("concluida_em", null).gte("vence_em", new Date(agora - 5 * 6e4).toISOString()).lte("vence_em", ate)
    .not("origem", "like", "pente_fino%").not("origem", "like", "lu-pedido-%").limit(20);
  for (const t of ts ?? []) {
    const tt = await tentativas("assist_lembrete", "tarefa_id", t.id);
    if (tt.pular) continue;
    const { lead, conversa } = await contextoLead(t.negocio_id);
    const min = Math.max(0, Math.round((Date.parse(t.vence_em) - agora) / 6e4));
    const texto = [`Lembrete da Lu: em ${min} min (${hora(t.vence_em)}), ${t.titulo}.`, ...linhasLead(lead, conversa), "", 'Quando terminar, responda "feito" nesta mensagem que eu tiro da sua lista.'].join("\n");
    const r = await paraAnderson(c, texto, "lu_lembrete", `${hora(t.vence_em)}, ${t.titulo}`, tt.n === 0);
    await log("assist_lembrete", { tarefa_id: t.id, wamid: r.wamid ?? null, ok: r.ok, erro: r.erro ?? null }, t.negocio_id);
    r.ok ? feito.lembretes++ : feito.erros.push(`lembrete ${t.id}: ${r.erro}`);
  }

  // 2) Visita confirmada, 1 h antes
  const ateV = new Date(agora + (c.antecedencia_visita_min + 5) * 6e4).toISOString();
  const { data: vs } = await sb.from("visitas").select("id, lead_id, imovel_codigo, inicio, status, observacoes")
    .in("status", ["confirmada", "solicitada"]).gte("inicio", new Date(agora - 5 * 6e4).toISOString()).lte("inicio", ateV).limit(10);
  for (const v of vs ?? []) {
    const tt = await tentativas("assist_visita", "visita_id", v.id);
    if (tt.pular) continue;
    const { lead, conversa } = await contextoLead(v.lead_id);
    const im = v.imovel_codigo ? (await sb.from("imoveis").select("titulo, slug").eq("codigo", v.imovel_codigo).maybeSingle()).data : null;
    const texto = [`Lembrete da Lu: visita às ${hora(v.inicio)} com ${lead?.nome ?? "o cliente"}${v.imovel_codigo ? ` no ${v.imovel_codigo}` : ""}${v.status === "solicitada" ? " (ainda não confirmada)" : ""}.`,
      ...(im ? [`${im.titulo}: ${SITE}/imovel/${im.slug}/`] : []), ...linhasLead(lead, conversa)].join("\n");
    const r = await paraAnderson(c, texto, "lu_lembrete", `visita às ${hora(v.inicio)} com ${lead?.nome ?? "cliente"}${v.imovel_codigo ? ` no ${v.imovel_codigo}` : ""}`, tt.n === 0);
    await log("assist_visita", { visita_id: v.id, wamid: r.wamid ?? null, ok: r.ok }, v.lead_id);
    r.ok ? feito.visitas++ : feito.erros.push(`visita ${v.id}: ${r.erro}`);
  }

  // 3) Perguntas que só o Anderson responde (tarefas lu-pedido), fora do horário de silêncio
  const h = horaBr();
  if (h >= c.silencio_fim && h < c.silencio_inicio) {
    const { data: ps } = await sb.from("tarefas").select("id, titulo, descricao, negocio_id, origem, imovel_codigo, criado_em")
      .is("concluida_em", null).like("origem", "lu-pedido-%").gte("criado_em", new Date(agora - 36 * 36e5).toISOString()).order("criado_em").limit(5);
    for (const p of ps ?? []) {
      const tt = await tentativas("assist_pergunta", "tarefa_id", p.id);
    if (tt.pular) continue;
      const { lead } = await contextoLead(p.negocio_id);
      const pedido = String(p.descricao || p.titulo).replace(/^Enviar para [^:]+:\s*/i, "").replace(/\s+/g, " ").slice(0, 500);
      const texto = [`Pergunta de cliente (${lead?.nome ?? "lead"}): ${pedido}`, "", "Responda esta mensagem (toque e segure, depois Responder) com a informação. Eu repasso para o cliente com as minhas palavras e guardo no imóvel para as próximas vezes."].join("\n");
      const r = await paraAnderson(c, texto, "lu_pergunta", `${lead?.nome ?? "Cliente"}: ${pedido}`, tt.n === 0);
      await log("assist_pergunta", { tarefa_id: p.id, conversa_id: String(p.origem).replace("lu-pedido-", ""), lead_id: p.negocio_id, wamid: r.wamid ?? null, ok: r.ok, pedido }, p.negocio_id);
      r.ok ? feito.perguntas++ : feito.erros.push(`pergunta ${p.id}: ${r.erro}`);
    }
  }

  // 4) Convite de agenda para cada ligação/reunião marcada e cada visita
  const { data: novas } = await sb.from("tarefas").select("id, titulo, descricao, tipo, vence_em, negocio_id, origem")
    .is("concluida_em", null).gte("vence_em", new Date(agora).toISOString()).limit(40);
  const { data: novasV } = await sb.from("visitas").select("id, lead_id, imovel_codigo, inicio, fim, status").in("status", ["confirmada", "solicitada"]).gte("inicio", new Date(agora).toISOString()).limit(20);
  const itens = [
    ...(novas ?? []).map((t) => ({ chave: `t-${t.id}`, ini: emHorario(Date.parse(t.vence_em)), fim: emHorario(Date.parse(t.vence_em)) + 15 * 6e4, titulo: t.titulo, lead: t.negocio_id, extra: String(t.origem ?? "").startsWith("lu-pedido-") && t.descricao ? `O que responder: ${t.descricao}` : !t.negocio_id && t.descricao ? t.descricao : "", tipo: t.tipo, cod: codigoImovel(`${t.titulo} ${t.descricao ?? ""}`) })),
    ...(novasV ?? []).map((v) => ({ chave: `v-${v.id}`, ini: Date.parse(v.inicio), fim: v.fim ? Date.parse(v.fim) : Date.parse(v.inicio) + 60 * 6e4, titulo: `Visita${v.imovel_codigo ? ` ${v.imovel_codigo}` : ""}`, lead: v.lead_id, extra: v.status === "solicitada" ? "Ainda não confirmada." : "", tipo: "visita", cod: v.imovel_codigo ?? null })),
  ];
  for (const it of itens) {
    if (await jaFeito("assist_agenda", "chave", it.chave)) continue;
    const { lead, conversa } = await contextoLead(it.lead);
    const cod = it.cod ?? codigoImovel(String(conversa?.resumo ?? ""));
    const verbo = it.tipo === "ligar" ? "Ligar para" : it.tipo === "reuniao" ? "Reunião com" : it.tipo === "visita" ? (it.titulo + " com") : it.tipo === "whatsapp" ? "Responder" : "Falar com";
    const titulo = lead?.nome ? `${verbo} ${lead.nome}${cod && it.tipo !== "visita" ? ` · ${cod}` : ""}` : it.titulo;
    const descricao = [it.extra, conversa?.resumo ? `Motivo: ${String(conversa.resumo).replace(/\s+/g, " ").slice(0, 600)}` : "", ...linhasLead(lead, null), `Painel: ${SITE}/admin/`].filter(Boolean).join("\n");
    const ics = montarIcs({ uid: `lu-${it.chave}@andersoncostaimoveis.com.br`, ini: it.ini, fim: it.fim, titulo, descricao, email: c.email, alarmeMin: it.chave.startsWith("v-") ? 60 : 15 });
    const ok = await email(c.email, `Agenda: ${titulo} · ${dia(new Date(it.ini))} ${hora(new Date(it.ini))}`, `<p>${esc(titulo)}</p><p>${esc(descricao).replace(/\n/g, "<br>")}</p>`, ics);
    await log("assist_agenda", { chave: it.chave, ok }, it.lead);
    ok ? feito.convites++ : feito.erros.push(`agenda ${it.chave}`);
  }
  return feito;
}

// Lê a saída da ferramenta; se o modelo respondeu em texto, aceita um JSON no texto
function saidaFerramenta(j: any, nome: string): Record<string, any> {
  const uso = j?.content?.find((b: any) => b.type === "tool_use" && (!b.name || b.name === nome));
  if (uso?.input) return uso.input;
  const txt = (j?.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
  const m = txt.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : {}; } catch { return {}; }
}

// ------------------------------------------------------------------ mensagens do Anderson para a Lu
let MODELO = Deno.env.get("CLAUDE_MODEL") ?? "";
async function modelo() {
  if (MODELO) return MODELO;
  const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01" } });
  const ids: string[] = ((await r.json()).data ?? []).map((m: { id: string }) => m.id);
  MODELO = ids.find((i) => i.includes("sonnet")) ?? ids[0];
  return MODELO;
}
async function redigirResposta(pedido: string, resposta: string, historico: string, nome: string, codigo: string | null) {
  const ferramenta = {
    name: "resposta", description: "Mensagem da Lu para o cliente e a informação a guardar no imóvel.",
    input_schema: { type: "object", required: ["mensagem"], properties: {
      mensagem: { type: "string", description: "Mensagem curta de WhatsApp da Lu para o cliente, em 1 a 3 frases, com a informação que o Anderson passou e um convite para o próximo passo com o Anderson (visita ou conversa). Comece retomando o assunto, sem cumprimento longo." },
      fato: { type: "string", description: "A informação objetiva sobre o imóvel, para guardar e responder outros clientes (ex.: Terreno de 300 m²). Vazio se a resposta for só sobre este cliente." },
      titulo_fato: { type: "string", description: "Título curto do fato (ex.: tamanho do terreno)." },
    } },
  };
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: await modelo(), max_tokens: 700, tools: [ferramenta], tool_choice: { type: "auto" }, // "tool"/"any" não é aceito por todos os modelos
      system: "Responda somente chamando a ferramenta resposta. Você é a Lu, assistente do corretor Anderson Costa (Jaraguá do Sul). Um cliente perguntou algo que não estava na ficha; o Anderson respondeu para você. Escreva a mensagem para o cliente usando só o que o Anderson disse, sem inventar nada. Português do Brasil, tom próximo, frases curtas, sem travessão, sem emoji, sem listas. Fale do imóvel pelo lado positivo e leve para a conversa ou visita com o Anderson.",
      messages: [{ role: "user", content: `Cliente: ${nome}\nImóvel: ${codigo ?? "não identificado"}\nO que o cliente queria saber: ${pedido}\nResposta do Anderson: ${resposta}\n\nÚltimas mensagens da conversa:\n${historico}` }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("IA indisponível: " + String(j?.error?.message ?? r.status));
  const t = saidaFerramenta(j, "resposta");
  if (!t.mensagem) throw new Error("IA indisponível: resposta sem a mensagem");
  return { mensagem: semTravessao(String(t.mensagem ?? "")).trim(), fato: semTravessao(String(t.fato ?? "")).trim(), titulo_fato: String(t.titulo_fato ?? "").trim() };
}
async function pendenciasHoje() {
  const fimDia = new Date(); fimDia.setUTCHours(26, 59, 0, 0); // ~23:59 no horário de Brasília
  const { data: ts } = await sb.from("tarefas").select("titulo, vence_em").is("concluida_em", null).lte("vence_em", fimDia.toISOString()).not("origem", "like", "pente_fino%").order("vence_em").limit(12);
  const { data: vs } = await sb.from("visitas").select("inicio, imovel_codigo, lead_id").in("status", ["confirmada", "solicitada"]).gte("inicio", new Date().toISOString()).lte("inicio", fimDia.toISOString()).order("inicio");
  const l: string[] = [];
  for (const v of vs ?? []) { const { lead } = await contextoLead(v.lead_id); l.push(`${hora(v.inicio)} visita ${v.imovel_codigo ?? ""} com ${lead?.nome ?? "cliente"}`); }
  for (const t of ts ?? []) l.push(`${Date.parse(t.vence_em) < Date.now() - 36e5 ? "atrasada" : hora(t.vence_em)} ${t.titulo}`);
  return l.length ? `Sua lista de hoje:\n${l.map((x) => "- " + x).join("\n")}` : "Nada pendente para hoje. Bom trabalho!";
}

// Repassa ao cliente a resposta do Anderson a uma pergunta (tarefa lu-pedido) e guarda o fato no imóvel.
async function responderPedido(p: any, texto: string, guardarFato: boolean, fonte: string) {
  const { data: t } = await sb.from("tarefas").select("id, titulo, descricao, imovel_codigo, concluida_em").eq("id", p.tarefa_id).maybeSingle();
  const { lead, conversa } = await contextoLead(p.lead_id);
  const { data: msgs } = await sb.from("mensagens").select("papel, conteudo, criado_em").eq("conversa_id", p.conversa_id).in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(12);
  const hist = (msgs ?? []).reverse().map((x: any) => `${x.papel === "usuario" ? "Cliente" : "Lu"}: ${String(x.conteudo).slice(0, 300)}`).join("\n");
  const codigo = t?.imovel_codigo ?? codigoImovel(`${p.pedido} ${t?.titulo ?? ""}`) ?? (conversa?.contexto?.imovel ?? null);
  const red = await redigirResposta(p.pedido, texto, hist, lead?.nome ?? "cliente", codigo);
  const ultUsuario = (msgs ?? []).find((x: any) => x.papel === "usuario");
  const janelaCliente = ultUsuario && Date.now() - Date.parse(ultUsuario.criado_em) < 23.5 * 36e5;
  let enviado = false;
  if (lead?.whatsapp && janelaCliente && conversa?.status !== "anderson" && red.mensagem) {
    const r = await wa(lead.whatsapp, { type: "text", text: { body: red.mensagem, preview_url: false } });
    if (r.ok) {
      enviado = true;
      await sb.from("mensagens").insert({ conversa_id: p.conversa_id, papel: "assistente", conteudo: red.mensagem, meta: { wamid: r.wamid, origem: "resposta_anderson" } });
      await sb.from("automacao_log").insert({ lead_id: p.lead_id, evento: "wa_saida", detalhe: {} });
    }
  }
  if (t && !t.concluida_em && enviado) await sb.from("tarefas").update({ concluida_em: new Date().toISOString() }).eq("id", t.id);
  let guardado = "";
  if (red.fato && codigo && guardarFato) {
    await sb.from("conhecimento").insert({ tema: `imovel:${codigo}`, titulo: `${codigo}: ${red.titulo_fato || "informação do Anderson"}`, conteudo: red.fato, fonte, revisado_em: new Date().toISOString().slice(0, 10) });
    guardado = `\nGuardei no ${codigo}: ${red.fato}`;
  }
  await log("assist_resposta", { tarefa_id: p.tarefa_id, enviado, codigo, fato: red.fato || null }, p.lead_id);
  return { enviado, red, guardado, lead, conversa, codigo };
}

async function dono(m: any) {
  const c = await cfg();
  if (m?.id && (await jaFeito("assist_entrada", "wamid", String(m.id)))) return { ok: true, repetida: true };
  await log("assist_entrada", { wamid: m?.id ?? null, tipo: m?.type ?? null });
  if (m?.id) await fetch(`${GRAPH}/${PHONE_ID}/messages`, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: m.id }) }).catch(() => {});
  const texto = String(m?.text?.body ?? m?.button?.text ?? "").trim();
  const ref = String(m?.context?.id ?? "");
  const responder = (t: string) => wa(c.numero, { type: "text", text: { body: semTravessao(t), preview_url: false } });

  if (ref) {
    // Resposta a uma pergunta de cliente
    const { data: pq } = await sb.from("automacao_log").select("detalhe").eq("evento", "assist_pergunta").eq("detalhe->>wamid", ref).limit(1);
    const p = pq?.[0]?.detalhe as any;
    if (p) {
      if (!texto) { await responder("Me manda a resposta em texto, por favor, que eu repasso para o cliente."); return { ok: true }; }
      const { enviado, red, guardado, lead, conversa } = await responderPedido(p, texto, true, "Anderson pelo WhatsApp");
      await responder(enviado
        ? `Mandei para ${lead?.nome ?? "o cliente"}: "${red.mensagem}"${guardado}`
        : `Não consegui mandar pelo número da Lu (a conversa ${conversa?.status === "anderson" ? "está com você" : "passou de 24 h sem o cliente escrever"}). Sugestão de texto para você mandar:\n"${red.mensagem}"\n${lead?.whatsapp ? `https://wa.me/${digitos(lead.whatsapp)}` : ""}${guardado}`);
      return { ok: true, enviado };
    }
    // Resposta a um lembrete
    const { data: lb } = await sb.from("automacao_log").select("detalhe").eq("evento", "assist_lembrete").eq("detalhe->>wamid", ref).limit(1);
    const tl = (lb?.[0]?.detalhe as any)?.tarefa_id;
    if (tl && /\b(feito|feita|ok|pronto|liguei|conclu|resolvid|falei)/i.test(texto)) {
      await sb.from("tarefas").update({ concluida_em: new Date().toISOString() }).eq("id", tl);
      await responder("Anotado, tirei da sua lista.");
      return { ok: true };
    }
  }
  await responder(textoFila(await fila(), "manha").replace(/^Bom dia, Anderson! /, "") + '\n\nPara eu concluir um lembrete, responda "feito" em cima dele. Para responder um cliente, responda em cima da pergunta.');
  return { ok: true };
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const jsonC = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...CORS } });
async function ehAdmin(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const u = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await u.rpc("eh_admin");
  return data === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: true });
  const body = await req.json().catch(() => ({}));
  try {
    if (await tokenOk(body.token)) {
      if (body.acao === "tick") return json(await tick());
      if (body.acao === "dono") return json(await dono(body.m));
      if (body.acao === "pendencias") return json({ texto: await pendenciasHoje() });
      if (body.acao === "fila") return json(await fila());
      return json({ erro: "acao desconhecida" }, 400);
    }
    // Painel (admin logado)
    if (!(await ehAdmin(req))) return jsonC({ erro: "acesso negado" }, 403);
    if (body.acao === "fila") return jsonC(await fila());
    if (body.acao === "curadoria_aprovar") return jsonC(await aprovarCuradoria(String(body.lead_id), Array.isArray(body.codigos) ? body.codigos : []));
    if (body.acao === "curadoria_descartar" || body.acao === "curadoria_trocar") {
      const { data: l } = await sb.from("leads").select("campos").eq("id", String(body.lead_id)).single();
      const cur = { ...(l?.campos?.curadoria ?? {}) };
      if (body.acao === "curadoria_descartar") cur.status = "descartada";
      else {
        const cods = (Array.isArray(body.codigos) ? body.codigos : []).map((c: string) => String(c).toUpperCase().trim()).filter(Boolean).slice(0, 3);
        const { data: ok } = await sb.from("imoveis").select("codigo").in("codigo", cods);
        cur.codigos = cods.filter((c: string) => (ok ?? []).some((x: any) => x.codigo === c));
      }
      await sb.from("leads").update({ campos: { ...(l?.campos ?? {}), curadoria: cur } }).eq("id", String(body.lead_id));
      return jsonC({ ok: true, codigos: cur.codigos ?? [] });
    }
    if (body.acao === "responder") {
      const texto = String(body.texto ?? "").trim();
      const ids: string[] = (Array.isArray(body.tarefa_ids) ? body.tarefa_ids : []).slice(0, 12);
      if (!texto || !ids.length) return jsonC({ erro: "faltou a resposta ou as perguntas" }, 400);
      const { data: ts } = await sb.from("tarefas").select("id, titulo, descricao, origem, negocio_id").in("id", ids);
      const res: any[] = [];
      let guardou = "";
      for (const t of (ts ?? []) as any[]) {
        const p = { tarefa_id: t.id, conversa_id: String(t.origem ?? "").replace("lu-pedido-", ""), lead_id: t.negocio_id, pedido: pedidoLimpo(t) };
        const r = await responderPedido(p, texto, !guardou, "Anderson pelo painel");
        if (r.guardado) guardou = r.guardado.trim();
        res.push({ tarefa_id: t.id, nome: r.lead?.nome ?? "cliente", enviado: r.enviado, mensagem: r.red.mensagem, whatsapp: r.lead?.whatsapp ?? null, motivo: r.enviado ? null : r.conversa?.status === "anderson" ? "a conversa está com você" : "o cliente não escreve há mais de 24 h" });
      }
      return jsonC({ ok: true, guardado: guardou || null, resultados: res });
    }
    return jsonC({ erro: "acao desconhecida" }, 400);
  } catch (e) {
    console.error("assistente", e);
    return jsonC({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
