// Lu assistente do Anderson (v8): lembretes, perguntas de clientes, convites de agenda, Meu dia (fila unica),
// resumo da manha 7h30 e fechamento 18h, respostas pelo painel e curadoria sugerida (mesmo tipo, ate 5 por dia, estoque de 10).
// Carregador: busca o pacote no Storage, confere o SHA-256 fixado aqui, aplica os ajustes e so entao executa.
// Fonte: supabase/functions/assistente/index.ts no repositorio.
// Ajuste 2026-12: fila do Meu dia sem contatos pessoais (conhecido), com canal e nome do contato.
// Ajuste 2026-12: tool_choice "tool" nao e aceito pelo modelo atual; usa "auto" e le JSON do texto se vier sem ferramenta.
// Ajuste 2026-12-14: fila Reaquecer (leads parados, mensagem escrita pela IA, Anderson envia) gerada as 7h30 e pela acao reaquecer_gerar.
// Ajuste 2026-12-14: kit do dia (Marketplace e Status) enviado ao Anderson junto do resumo das 7h30.
// Ajuste 2026-12-14b: o modelo mais novo pensa antes de responder e estourava o limite de tokens sem preencher a ferramenta; chamadas com ferramenta passam a usar claude-sonnet-4-6 com ferramenta obrigatoria.
// Ajuste 2026-12-14b: curadoria aprovada fora da janela de 24 h vira uma mensagem unica pronta para o Anderson enviar pelo WhatsApp dele.
// Ajuste 2026-12-14d: fora da janela e sem modelo aprovado, a mensagem entra na fila envios_pendentes e sai sozinha (acao enviar_pendentes, a cada 15 min).
// Ajuste 2026-12-14c: acao "enviar_lead" (so admin) manda a mensagem do Anderson direto do painel pela linha 98913, sem abrir o WhatsApp.
// Ajuste 2026-12-14h: resumos da manha e do fechamento com destaques e pontos de atencao, e lembretes com link direto para o negocio (?aba=pipeline&lead=ID).
// Ajuste 2026-12-14g: envio prioriza a janela aberta no 9545 antes do modelo do 98913, e a fila tenta todos os itens (nao para no primeiro modelo recusado).
// Ajuste 2026-12-14f: curadoria aprovada vira uma LP por lead (/curadoria/nome-xxxx) com textos no LPMAMA-BR e rastreio; a mensagem da Lu leva o link da pagina.
// Ajuste 2026-12-14e: "sugerir" le o status atual dos imoveis citados e aceita uma orientacao do Anderson (body.contexto).
// Ajuste 2026-12-11: acao "sugerir" (so admin) escreve a mensagem que o Anderson manda ao lead a partir de uma tarefa do Meu dia.
// Ajuste 2026-12-15b (economia): cache de prompt; resumo da manha as 9h (e 18h); sem lembrete de cada tarefa (so de visita); convite de agenda so para tarefa criada por voce e visita.
// Ajuste 2026-12-15: mensagens para o cliente (sugestao e retomada) nunca citam o codigo do imovel; falam do tipo e bairro com o link do imovel logo depois.
// createClient e definido pelo stub da funcao (globalThis.__createClient) antes de importar este arquivo.
globalThis.__saida = (j) => {
  const uso = j?.content?.find((b) => b.type === "tool_use");
  if (uso?.input) return uso.input;
  const txt = (j?.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const m = txt.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : {}; } catch { return {}; }
};
const __fetch = globalThis.fetch.bind(globalThis);
const __SB = Deno.env.get("SUPABASE_URL") ?? "";
const __SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// Mensagens que vao para o cliente: o cliente nao sabe o que e "DM-409"; o imovel e citado pelo tipo e bairro, com o link
async function __imoveisCliente(txt) {
  const cods = [...new Set([...txt.matchAll(/\b(?:DM|AC)-\d{2,5}\b/gi)].map((m) => m[0].toUpperCase()))].slice(0, 15);
  if (!cods.length || !__SB || !__SK) return "";
  try {
    const r = await __fetch(`${__SB}/rest/v1/imoveis?select=codigo,titulo,tipo,bairro,slug,status&codigo=in.(${cods.map((c) => `"${c}"`).join(",")})`, { headers: { apikey: __SK, Authorization: `Bearer ${__SK}` } });
    const ims = r.ok ? await r.json() : [];
    return (ims ?? []).filter((i) => i.slug).map((i) => `${i.codigo} = ${i.titulo}${i.bairro ? " (" + i.bairro + ")" : ""}${["disponivel", "reservado"].includes(i.status) ? "" : " [saiu do mercado, nao oferecer]"}: https://andersoncostaimoveis.com.br/imovel/${i.slug}/`).join("\n");
  } catch (e) { console.error("imoveis cliente", e); return ""; }
}
const __REGRA_COD = "\n\nIMOVEIS NA MENSAGEM AO CLIENTE: nunca escreva o codigo do imovel (DM-123 ou AC-0001), porque o cliente nao sabe o que ele significa. Fale do imovel pelo tipo e pelo bairro (por exemplo: a casa geminada no Tifa Martins, o apartamento na Vila Baependi) e coloque o link dele logo depois, uma vez por imovel. O WhatsApp nao aceita texto com hiperlink, entao o link vai escrito por inteiro.";
// Cache de prompt (economia): as instruções fixas, as ferramentas e o histórico da conversa ficam em cache por 5 min;
// a parte repetida passa a custar ~10% do preço normal. Não muda nenhuma resposta.
function __comCache(req) {
  try {
    if (Array.isArray(req.tools) && req.tools.length) { const t = req.tools.length - 1; req.tools[t] = { ...req.tools[t], cache_control: { type: "ephemeral" } }; }
    if (typeof req.system === "string" && req.system) req.system = [{ type: "text", text: req.system }];
    if (Array.isArray(req.system) && req.system.length) {
      const k = req.system.length - 1, b = req.system[k], txt = String(b?.text ?? "");
      const i = txt.indexOf("## Contexto desta conversa");
      if (i > 2000) req.system.splice(k, 1, { type: "text", text: txt.slice(0, i), cache_control: { type: "ephemeral" } }, { type: "text", text: txt.slice(i) });
      else if (txt) req.system[k] = { ...b, cache_control: { type: "ephemeral" } };
    }
    const ms = req.messages, u = Array.isArray(ms) ? ms[ms.length - 1] : null;
    if (u) {
      if (typeof u.content === "string" && u.content) u.content = [{ type: "text", text: u.content, cache_control: { type: "ephemeral" } }];
      else if (Array.isArray(u.content) && u.content.length) { const k = u.content.length - 1; u.content[k] = { ...u.content[k], cache_control: { type: "ephemeral" } }; }
    }
  } catch (e) { console.error("cache", e); }
  return req;
}
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://api.anthropic.com/v1/messages") || !init?.body) return __fetch(url, init);
  let req; try { req = JSON.parse(init.body); } catch { return __fetch(url, init); }
  if (!Array.isArray(req.tools) || !req.tools.length) return __fetch(url, init);
  // Chamadas com ferramenta: modelo sem raciocinio estendido, ferramenta obrigatoria e folga de tokens
  const corpo = { ...req, model: "claude-sonnet-4-6", tool_choice: { type: "tool", name: req.tools[0].name }, max_tokens: Math.max(Number(req.max_tokens) || 0, 1500) };
  if (["sugestao", "retomada"].includes(req.tools[0].name)) {
    const lista = await __imoveisCliente(JSON.stringify(req.messages ?? ""));
    corpo.system = String(req.system ?? "") + __REGRA_COD + (lista ? "\nImoveis citados (codigo = como falar com o cliente: link):\n" + lista : "");
  }
  return __fetch(url, { ...init, body: JSON.stringify(__comCache(corpo)) });
};
const URL_PACOTE = "https://ngvnlaxtstjqmsoillne.supabase.co/storage/v1/object/public/fontes-fn/ast-k3/ast-9a8deb9923e8.js";
const SHA = "9a8deb9923e88bbb81227aecfd24eb55dc3e759db5c2ebc2c880a5976cdd007e";
const bytes = new Uint8Array(await (await fetch(URL_PACOTE)).arrayBuffer());
const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map((b) => b.toString(16).padStart(2, "0")).join("");
if (hash !== SHA) throw new Error("pacote da funcao alterado: " + hash);
let bin = Array.from(bytes).map((b) => String.fromCharCode(b)).join("");
const SUGERIR = String.raw`    if (body.acao === "sugerir") {
      const { data: t } = await sb.from("tarefas").select("id, titulo, descricao, negocio_id").eq("id", String(body.tarefa_id ?? "")).maybeSingle();
      if (!t) return jsonC({ erro: "tarefa nao encontrada" }, 404);
      const { lead, conversa } = await contextoLead(t.negocio_id);
      let hist = "";
      if (conversa?.id) {
        const { data: ms } = await sb.from("mensagens").select("papel, conteudo").eq("conversa_id", conversa.id).in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(14);
        hist = (ms ?? []).reverse().map((m) => (m.papel === "usuario" ? "Cliente" : m.papel === "anderson" ? "Anderson" : "Lu") + ": " + String(m.conteudo ?? "").replace(/\s+/g, " ").slice(0, 400)).join("\n");
      }
      const cods = new Set((lead?.imoveis_interesse ?? []).map((c) => String(c).toUpperCase()));
      for (const m of (String(t.titulo) + " " + String(t.descricao ?? "") + " " + String(conversa?.resumo ?? "") + " " + hist).matchAll(/\b(DM|AC)-\d{2,5}\b/gi)) cods.add(m[0].toUpperCase());
      const { data: ims } = cods.size ? await sb.from("imoveis").select("codigo, titulo, bairro, preco, status").in("codigo", [...cods].slice(0, 12)) : { data: [] };
      const fichas = (ims ?? []).map((i) => i.codigo + " | " + i.titulo + " | " + (i.bairro ?? "") + " | R$ " + Number(i.preco ?? 0).toLocaleString("pt-BR") + " | STATUS ATUAL: " + (i.status === "vendido" ? "VENDIDO (nao oferecer)" : i.status === "reservado" ? "RESERVADO" : i.status === "disponivel" ? "disponivel" : "indisponivel (nao oferecer)")).join("\n");
      const contexto = String(body.contexto ?? "").trim().slice(0, 1200);
      const ferramenta = { name: "sugestao", description: "Mensagem que o Anderson vai mandar ao cliente pelo WhatsApp dele.", input_schema: { type: "object", required: ["mensagem"], properties: { mensagem: { type: "string", description: "Mensagem de WhatsApp em primeira pessoa, como o Anderson, com 2 a 4 frases curtas." } } } };
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: await modelo(),
          max_tokens: 500,
          tools: [ferramenta],
          tool_choice: { type: "auto" },
          system: "Responda somente chamando a ferramenta sugestao. Voce escreve a mensagem que o corretor Anderson Costa (Jaragua do Sul, CRECI SC 68594) vai mandar do proprio WhatsApp para o cliente, em primeira pessoa, como ele mesmo. A Lu, do time dele, ja conversou com o cliente: retome de onde ela parou, chame o cliente pelo primeiro nome e nao repita perguntas ja respondidas. De 2 a 4 frases curtas, tom proximo e profissional, portugues do Brasil, sem travessao, sem emoji, sem listas. Termine com um proximo passo concreto e duas opcoes para o cliente escolher (por exemplo, uma ligacao rapida hoje no fim da tarde ou amanha de manha, ou uma visita), sem cravar horario exato. Nunca passe o endereco do imovel, nunca fale de aprovacao de credito ou valor de parcela, fale so dos pontos positivos do imovel e escreva preco sempre completo, como R$ 450.000. Use so o que esta nos dados, sem inventar nada. A situacao atual dos imoveis vale mais que a conversa: se um imovel citado estiver vendido ou indisponivel, nao ofereca, avise com delicadeza que ele saiu e proponha seguir com opcoes parecidas. Se houver orientacao do Anderson, ela tem prioridade sobre tudo e deve guiar a mensagem.",
          messages: [{ role: "user", content: (contexto ? "ORIENTACAO DO ANDERSON (prioridade maxima): " + contexto + "\n\n" : "") + "Situacao atual dos imoveis citados:\n" + (fichas || "nenhum imovel identificado") + "\n\nTarefa: " + t.titulo + "\nDetalhes: " + String(t.descricao ?? "").slice(0, 800) + "\nCliente: " + (lead?.nome ?? "cliente") + "\nResumo da Lu: " + String(conversa?.resumo ?? "sem resumo").slice(0, 900) + "\n\nUltimas mensagens:\n" + (hist || "sem historico") }]
        })
      });
      const j = await r.json();
      if (!r.ok) throw new Error("IA indisponivel: " + String(j?.error?.message ?? r.status));
      const s = globalThis.__saida(j);
      const mensagem = semTravessao(String(s.mensagem ?? "")).trim();
      if (!mensagem) throw new Error("IA nao devolveu a sugestao");
      return jsonC({ ok: true, mensagem });
    }
`;
const ENVIAR = String.raw`    if (body.acao === "enviar_lead") return jsonC(await enviarLead(body, true));
`;
const KIT = String.raw`    out.manha = f.total;
    try {
      const { data: k } = await sb.rpc("marketplace_kit_hoje");
      if (k?.codigo && await janelaDonoAberta()) {
        const foto = (Array.isArray(k.fotos) ? k.fotos : []).find((x) => /^https?:.*\.(jpe?g|png)(\?|$)/i.test(String(x)));
        if (foto) await wa(c.numero, { type: "image", image: { link: foto, caption: semTravessao(String(k.texto ?? "")).slice(0, 1000) } });
        else await wa(c.numero, { type: "text", text: { body: semTravessao(String(k.texto ?? "")), preview_url: true } });
        await wa(c.numero, { type: "text", text: { body: semTravessao("Kit do dia (" + k.codigo + ") para o Status e o Marketplace. A imagem acima vai para o Status: segure e encaminhe para Meu status.\n\nTitulo para o Marketplace:\n" + k.titulo + "\n\nFotos e botoes para marcar o que voce publicou: " + SITE + "/admin/?aba=estudio&sub=marketplace"), preview_url: false } });
        await log("assist_kit_mkt", { chave: dia2 + "-kit", codigo: k.codigo, foto: !!foto });
      } else if (k?.codigo) {
        await sb.from("notificacoes").insert({ titulo: "Kit do dia: " + k.codigo, corpo: k.titulo, url: "/admin/?aba=estudio&sub=marketplace", chave: "kit-mkt-" + dia2 }).then(() => {}, () => {});
      }
    } catch (e) { console.error("kit marketplace", e); }
`;
const REAQ = String.raw`async function reaquecerGerar(limite) {
  const { data: cands } = await sb.rpc("reaquecer_candidatos", { limite });
  let n = 0;
  for (const c of cands ?? []) {
    try {
      const { data: ms } = await sb.from("mensagens").select("papel, conteudo, criado_em").eq("conversa_id", c.conversa_id).in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(24);
      const hist = (ms ?? []).reverse().map((m) => (m.papel === "usuario" ? "Cliente" : m.papel === "anderson" ? "Anderson" : "Lu") + " (" + new Date(m.criado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) + "): " + String(m.conteudo ?? "").replace(/\s+/g, " ").slice(0, 400)).join("\n");
      const { data: cv } = await sb.from("conversas").select("resumo").eq("id", c.conversa_id).maybeSingle();
      const ferramenta = { name: "retomada", description: "Decide se vale retomar o lead e escreve a mensagem do Anderson.", input_schema: { type: "object", required: ["vale_retomar", "motivo"], properties: {
        vale_retomar: { type: "boolean", description: "false se o cliente desistiu, ja comprou, pediu para parar, foi grosseiro ou a conversa nao e sobre imovel" },
        motivo: { type: "string", description: "Uma linha: onde a conversa parou e por que retomar (ou por que nao)." },
        mensagem: { type: "string", description: "Mensagem de WhatsApp do Anderson em primeira pessoa, 1 a 3 frases curtas." } } } };
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: await modelo(),
          max_tokens: 600,
          tools: [ferramenta],
          tool_choice: { type: "auto" },
          system: "Responda somente chamando a ferramenta retomada. Voce ajuda o corretor Anderson Costa (Jaragua do Sul, CRECI SC 68594) a reaquecer leads que pararam de responder no WhatsApp. Leia a conversa inteira (o cliente, a Lu, que e do time dele, e o proprio Anderson) e decida se vale retomar: nao vale se o cliente disse que desistiu, ja comprou, pediu para nao receber mensagens, foi grosseiro ou se a conversa nao e sobre imovel. Se valer, escreva a mensagem que o Anderson vai mandar do proprio WhatsApp, em primeira pessoa, como ele mesmo. Retome exatamente o ponto em que a conversa parou (o imovel, a duvida, o que ficou combinado), traga algo util quando fizer sentido (uma informacao, uma opcao parecida, uma pergunta simples) e termine com uma pergunta facil de responder. Nada de 'so passando para saber' nem cobranca. No toque 3 ou 4, seja mais leve e deixe a porta aberta. De 1 a 3 frases curtas, chame o cliente pelo primeiro nome, portugues do Brasil, sem travessao, sem emoji, sem listas. Cada mensagem deve soar unica, como o Anderson escreveria para aquela pessoa. Nunca passe o endereco do imovel, nunca fale de aprovacao de credito ou valor de parcela, fale so dos pontos positivos do imovel e escreva preco sempre completo, como R$ 450.000. Use so o que esta na conversa, sem inventar nada.",
          messages: [{ role: "user", content: "Cliente: " + (c.nome ?? "sem nome") + "\nCanal: " + (c.canal === "whatsapp-anderson" ? "WhatsApp pessoal do Anderson" : "WhatsApp do site (a Lu atendeu)") + "\nToque: " + ((c.toques ?? 0) + 1) + "\nResumo da Lu: " + String(cv?.resumo ?? "sem resumo").slice(0, 900) + "\n\nConversa:\n" + (hist || "sem mensagens") }]
        })
      });
      const j = await r.json();
      if (!r.ok) { console.error("reaquecer ia", j?.error?.message ?? r.status); continue; }
      const s = globalThis.__saida(j);
      const msg = semTravessao(String(s.mensagem ?? "")).trim();
      const vale = s.vale_retomar !== false && !!msg;
      await sb.from("reaquecer_fila").insert({ conversa_id: c.conversa_id, lead_id: c.lead_id, nome: c.nome, telefone: c.telefone, canal: c.canal, motivo: semTravessao(String(s.motivo ?? "")).slice(0, 300), mensagem: vale ? msg : null, toque: (c.toques ?? 0) + 1, status: vale ? "sugerido" : "descartado" });
      if (vale) n++;
    } catch (e) { console.error("reaquecer", e); }
  }
  return { ok: true, gerados: n, analisados: (cands ?? []).length };
}
async function enviarLead(body, agendar) {
      // Envio direto do painel: linha 98913 (Telnyx) com texto se a janela de 24 h estiver aberta; senao, a linha 9545 se a janela dela estiver aberta; por ultimo o modelo aprovado do 98913.
      let texto = semTravessao(String(body.texto ?? "")).trim();
      if (!texto) return { ok: false, erro: "mensagem vazia" };
      let leadId = body.lead_id ? String(body.lead_id) : null;
      if (!leadId && body.tarefa_id) { const { data: tf } = await sb.from("tarefas").select("negocio_id").eq("id", String(body.tarefa_id)).maybeSingle(); leadId = tf?.negocio_id ?? null; }
      const { data: ld } = leadId ? await sb.from("leads").select("id, nome, whatsapp").eq("id", leadId).maybeSingle() : { data: null };
      let para = digitos(body.telefone ?? ld?.whatsapp ?? "");
      if (para.length === 10 || para.length === 11) para = "55" + para;
      if (para.length < 12) return { ok: false, erro: "cliente sem WhatsApp cadastrado" };
      const nome1 = String(ld?.nome ?? body.nome ?? "").trim().split(/\s+/)[0] || "tudo bem";
      const ja = (ms) => !!ms && Date.now() - Date.parse(ms) < 23.5 * 36e5;
      const { data: w } = await sb.from("wa_contatos").select("telefone, conversa_id, ultima_entrada").eq("telefone", para).maybeSingle();
      const { data: cv } = leadId ? await sb.from("conversas").select("id").eq("lead_id", leadId).eq("canal", "whatsapp").order("atualizado_em", { ascending: false }).limit(1) : { data: [] };
      const conv9545 = cv?.[0]?.id ?? null;
      const { data: ult } = conv9545 ? await sb.from("mensagens").select("criado_em").eq("conversa_id", conv9545).eq("papel", "usuario").order("criado_em", { ascending: false }).limit(1) : { data: [] };
      const k = Deno.env.get("TELNYX_API_KEY");
      const telnyx = async (msg) => {
        if (!k) return { ok: false, erro: "sem TELNYX_API_KEY" };
        const r = await fetch("https://api.telnyx.com/v2/messages/whatsapp", { method: "POST", headers: { Authorization: "Bearer " + k, "Content-Type": "application/json" },
          body: JSON.stringify({ from: "+5547989133845", to: "+" + para, type: "WHATSAPP", messaging_profile_id: "4001a22f-938a-49a2-ae85-9b48fd8900c2", whatsapp_message: msg }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { console.error("enviar_lead telnyx", r.status, JSON.stringify(j).slice(0, 400)); return { ok: false, erro: j?.errors?.[0]?.detail ?? String(r.status) }; }
        return { ok: true, id: j?.data?.id ?? null };
      };
      let via = null, res = null;
      if (ja(w?.ultima_entrada)) { res = await telnyx({ type: "text", text: { body: texto, preview_url: true } }); if (res.ok) via = "98913"; }
      if (!via && conv9545 && ja(ult?.[0]?.criado_em)) {
        const r2 = await wa(para, { type: "text", text: { body: texto, preview_url: true } });
        if (r2.ok) { via = "9545"; res = r2; } else res = r2;
      }
      if (!via) {
        const corpo = texto.replace(/^(oi|ol[aá]|bom dia|boa tarde|boa noite)\b[^.!?]*[.!?]\s*/i, "").replace(/^(aqui [eé]|sou) o anderson[^.!?]*[.!?]\s*/i, "").replace(/\s+/g, " ").trim().slice(0, 900) || texto.replace(/\s+/g, " ").slice(0, 900);
        res = await telnyx({ type: "template", template: { name: "anderson_retomada", language: { policy: "deterministic", code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: nome1 }, { type: "text", text: corpo }] }] } });
        if (res.ok) { via = "98913-modelo"; texto = "Oi, " + nome1 + "! Aqui é o Anderson Costa, corretor de imóveis em Jaraguá do Sul. " + corpo + " Se preferir, me responde por aqui mesmo que eu te atendo pessoalmente."; }
      }
      if (!via) {
        if (!agendar) return { ok: false, motivo: "fora_janela", detalhe: String(res?.erro ?? "") };
        const { data: pend } = await sb.from("envios_pendentes").select("id").eq("telefone", para).is("enviado_em", null).limit(1);
        if (pend?.[0]) await sb.from("envios_pendentes").update({ texto, lead_id: leadId, tarefa_id: body.tarefa_id ?? null, reaquecer_id: body.reaquecer_id ?? null }).eq("id", pend[0].id);
        else await sb.from("envios_pendentes").insert({ telefone: para, texto, lead_id: leadId, tarefa_id: body.tarefa_id ?? null, reaquecer_id: body.reaquecer_id ?? null });
        const ag = new Date().toISOString();
        if (body.tarefa_id) await sb.from("tarefas").update({ concluida_em: ag }).eq("id", String(body.tarefa_id));
        if (body.reaquecer_id) await sb.from("reaquecer_fila").update({ status: "agendado" }).eq("id", String(body.reaquecer_id));
        await log("assist_enviar_agendado", { lead_id: leadId }, leadId);
        return { ok: true, via: "agendado", texto };
      }
      const agora = new Date().toISOString();
      const convLog = via === "9545" ? conv9545 : (w?.conversa_id ?? null);
      if (convLog) await sb.from("mensagens").insert({ conversa_id: convLog, papel: "anderson", conteudo: texto, meta: { origem: "painel", via } });
      if (w) await sb.from("wa_contatos").update({ ultima_resposta_anderson: agora, atualizado_em: agora }).eq("telefone", para);
      else await sb.from("wa_contatos").insert({ telefone: para, nome: ld?.nome ?? null, status: "lead", lead_id: leadId, ultima_resposta_anderson: agora });
      if (body.tarefa_id) await sb.from("tarefas").update({ concluida_em: agora }).eq("id", String(body.tarefa_id));
      if (body.reaquecer_id) await sb.from("reaquecer_fila").update({ status: "enviado", enviado_em: agora }).eq("id", String(body.reaquecer_id));
      if (leadId) await sb.from("leads").update({ ultima_atividade: agora, atualizado_em: agora }).eq("id", leadId);
      await log("assist_enviar_lead", { lead_id: leadId, via }, leadId);
      return { ok: true, via, texto };
}
async function enviarPendentes() {
  // Envia a fila de mensagens que esperavam a janela do WhatsApp ou a aprovacao do modelo; tenta todos os itens a cada rodada.
  const desde = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: ps } = await sb.from("envios_pendentes").select("*").is("enviado_em", null).gte("criado_em", desde).lt("tentativas", 60).order("criado_em").limit(40);
  let enviados = 0;
  for (const p of ps ?? []) {
    const r = await enviarLead({ texto: p.texto, telefone: p.telefone, lead_id: p.lead_id, reaquecer_id: p.reaquecer_id }, false);
    const agora = new Date().toISOString();
    if (r.ok) { enviados++; await sb.from("envios_pendentes").update({ enviado_em: agora, via: r.via, ultima_tentativa: agora, erro: null }).eq("id", p.id); continue; }
    const aguardandoModelo = /not approved/i.test(String(r.detalhe ?? ""));
    await sb.from("envios_pendentes").update({ tentativas: (p.tentativas ?? 0) + (aguardandoModelo ? 0 : 1), ultima_tentativa: agora, erro: String(r.detalhe ?? r.erro ?? "").slice(0, 300) }).eq("id", p.id);
  }
  return { ok: true, pendentes: (ps ?? []).length, enviados };
}
async function curadoriaLp(lead, ordem, hist) {
  // Curadoria como pagina: cria uma LP de curadoria por lead (mesmo padrao da LP gx44akx6v5), com texto pelo LPMAMA-BR e rastreio de abertura.
  const cods = ordem.map((i) => i.codigo);
  const { data: fs } = await sb.from("imoveis").select("codigo, titulo, bairro, preco, quartos, suites, area, vagas, tipo, destaques, aceita_financiamento, fotos").in("codigo", cods);
  const fichas = ordem.map((o) => (fs ?? []).find((x) => x.codigo === o.codigo) ?? o);
  const lista = fichas.map((i) => i.codigo + ": " + i.titulo + ", " + (i.bairro ?? "") + ", " + brlS(Number(i.preco)) + (i.quartos ? ", " + i.quartos + " quartos" : "") + (i.suites ? ", " + i.suites + " suite(s)" : "") + (i.area ? ", " + i.area + " m2" : "") + (i.vagas ? ", " + i.vagas + " vaga(s)" : "") + (i.aceita_financiamento ? ", aceita financiamento" : "") + ". Destaques: " + (Array.isArray(i.destaques) ? i.destaques.slice(0, 5).join("; ") : "")).join("\n");
  const primeiro = String(lead?.nome ?? "").trim().split(/\s+/)[0] || "";
  const ferramenta = { name: "curadoria", description: "Textos da pagina de curadoria e das mensagens.", input_schema: { type: "object", required: ["titulo", "subtitulo", "intro", "itens", "mensagem_lu", "mensagem_anderson"], properties: {
    titulo: { type: "string", description: "Titulo da pagina, curto, com o primeiro nome do cliente. Ex.: Mariana, separei tres casas para voces morarem no Tifa Martins" },
    subtitulo: { type: "string", description: "Uma frase sobre o criterio da escolha, ligada ao que o cliente contou." },
    intro: { type: "string", description: "2 a 3 frases: o que o cliente pediu (regiao, tipo, faixa, prazo) e como as opcoes respondem a isso." },
    itens: { type: "array", items: { type: "object", required: ["codigo", "porque", "atencao"], properties: { codigo: { type: "string" }, porque: { type: "string", description: "Por que este imovel combina com o cliente, com fatos da ficha. 2 frases." }, atencao: { type: "string", description: "Um ponto para conferir na visita, dito de forma leve e construtiva (Metodo Compra Segura). Vazio se nao houver." } } } },
    mensagem_lu: { type: "string", description: "WhatsApp da Lu (assistente do time do Anderson, fala do Anderson em terceira pessoa) apresentando a curadoria. Deve conter exatamente o marcador {LINK} uma vez. Segue LPMAMA-BR e termina com proximo passo." },
    mensagem_anderson: { type: "string", description: "Mensagem pessoal do Anderson em primeira pessoa, 2 a 4 frases, sem link, que retoma um detalhe do cliente, faz UMA pergunta do LPMAMA-BR que ainda falta e propoe o proximo passo com duas opcoes." },
    proximo_passo: { type: "string", description: "O proximo passo proposto, em poucas palavras (ex.: visita sabado de manha ou ligacao de 10 minutos)." }
  } } };
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: await modelo(),
      max_tokens: 1800,
      tools: [ferramenta],
      tool_choice: { type: "auto" },
      system: "Responda somente chamando a ferramenta curadoria. Voce escreve para o corretor Anderson Costa (Jaragua do Sul, CRECI SC 68594, Metodo Compra Segura). Portugues do Brasil, tom proximo e profissional, frases curtas, sem travessao, sem emoji, sem listas com marcadores nas mensagens. Escreva o preco completo, como R$ 350.000. Nunca passe endereco. Nunca fale de aprovacao de credito, valor de parcela ou se cabe no bolso. Use so o que esta nos dados, sem inventar. As mensagens seguem o framework LPMAMA-BR de qualificacao: L localizacao (bairros e o que precisa ter perto), P preco (faixa), M motivacao (por que vai comprar, morar ou investir), A agilidade (prazo para mudar ou comprar), M meio de pagamento (financiamento, FGTS, entrada, imovel na troca) e A autoridade (quem mais decide e precisa ver o imovel). Leia a conversa, identifique o item mais importante que ainda falta e faca UMA pergunta sobre ele. Toda mensagem termina com um proximo passo concreto com duas opcoes faceis de escolher, de preferencia a visita (por exemplo, sabado de manha ou durante a semana no fim da tarde) ou uma ligacao rapida com o Anderson, sem cravar horario exato. Nada de mensagem fria ou generica: cite o que a pessoa contou.",
      messages: [{ role: "user", content: "Cliente: " + (lead?.nome ?? "cliente") + "\nO que buscou: " + String(lead?.perfil ?? "") + " " + (lead?.regioes ?? []).join(", ") + "\n\nImoveis escolhidos:\n" + lista + "\n\nUltimas mensagens da conversa:\n" + (hist || "sem historico") }]
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error("IA indisponivel: " + String(j?.error?.message ?? r.status));
  const t = globalThis.__saida(j);
  const base = String(primeiro || "cliente").normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "cliente";
  const capa = (() => { const f = (fichas[0]?.fotos ?? []).find((x) => !/-p\./.test(String(x))) ?? fichas[0]?.fotos?.[0]; return f ? (String(f).startsWith("http") ? f : SITE + (String(f).startsWith("/") ? "" : "/") + f) : null; })();
  const itens = cods.map((c) => { const it = (Array.isArray(t.itens) ? t.itens : []).find((x) => String(x?.codigo ?? "").toUpperCase() === c) ?? {}; return { codigo: c, porque: semTravessao(String(it.porque ?? "")), atencao: semTravessao(String(it.atencao ?? "")) }; });
  const hero = { estilo: "manchete", imagem: capa, titulo: semTravessao(String(t.titulo ?? (primeiro ? primeiro + ", separei imóveis para você" : "Separei imóveis para você"))), eyebrow: "Curadoria para " + (primeiro || "você"), cta_acao: "rolar", cta_texto: "Ver os imóveis", subtitulo: semTravessao(String(t.subtitulo ?? "")) };
  const blocos = [
    { id: Math.random().toString(36).slice(2, 10), tipo: "imoveis", dados: { intro: semTravessao(String(t.intro ?? "")), itens, titulo: "Os imóveis que escolhi para você", reacoes: true } },
    { id: Math.random().toString(36).slice(2, 10), tipo: "analise", dados: { codigo: cods[0] } },
    { id: Math.random().toString(36).slice(2, 10), tipo: "metodo", dados: { titulo: "Como eu cuido da sua compra" } },
    { id: Math.random().toString(36).slice(2, 10), tipo: "cta", dados: { botao: "Combinar a visita no WhatsApp", texto: "Me conta qual deles chamou mais a sua atenção que eu organizo a visita.", titulo: "Vamos combinar a visita?", mensagem: "Oi, Anderson! " + (primeiro ? "Sou " + primeiro + ". " : "") + "Vi a curadoria que você montou e quero combinar uma visita." } }
  ];
  let slug = "", lp = null;
  for (let k = 0; k < 4 && !lp; k++) {
    slug = base + "-" + Math.random().toString(36).slice(2, 6).padEnd(4, "0");
    const { data, error } = await sb.from("lps").insert({ slug, tipo: "curadoria", nome: "Curadoria " + (lead?.nome ?? "") + " (" + cods.join(", ") + ")", status: "publicada", lead_id: lead?.id ?? null, hero, blocos, opcoes: { chat: false, tema: { fonte: "manchete", fundo: "claro" } }, expira_em: new Date(Date.now() + 60 * 864e5).toISOString(), publicada_em: new Date().toISOString() }).select("id").single();
    if (!error) lp = data; else if (!/duplicate|unique/i.test(error.message)) throw new Error("lp: " + error.message);
  }
  if (!lp) throw new Error("nao consegui criar a pagina da curadoria");
  const link = SITE + "/curadoria/" + slug;
  let lu = semTravessao(String(t.mensagem_lu ?? "")).trim();
  lu = lu.includes("{LINK}") ? lu.split("{LINK}").join(link) : (lu + "\n\n" + link);
  await log("curadoria_lp", { lead_id: lead?.id ?? null, slug, codigos: cods, proximo_passo: t.proximo_passo ?? null }, lead?.id ?? null);
  return { lu, anderson: semTravessao(String(t.mensagem_anderson ?? "")).trim(), link, slug };
}
async function textoFila2(f, modo, movidas) {
  // Resumo com destaques (o que andou) e pontos de atencao (o que travou), cada um com link direto para o negocio.
  const ln = (id) => id ? " " + SITE + "/admin/?aba=pipeline&lead=" + id : "";
  const quem = (x) => x.lead?.nome ?? "cliente";
  const desde = new Date(Date.now() - (modo === "manha" ? 24 : 12) * 36e5).toISOString();
  const l = [];
  if (modo === "manha") l.push("Bom dia, Anderson! Seu dia tem " + f.total + (f.total === 1 ? " item" : " itens") + " para zerar.");
  else l.push(f.total ? "Fechamento do dia: ficaram " + f.total + (f.total === 1 ? " item." : " itens.") : "Fechamento do dia: tudo zerado. Excelente!");
  if (movidas) l.push("Passei " + movidas + " tarefa(s) atrasada(s) para amanha as 8h.");
  const destaques = [];
  try {
    const { data: abertas } = await sb.from("lp_eventos").select("lp_id, tipo, dados, lps(lead_id, leads(nome))").gte("criado_em", desde).in("tipo", ["abriu", "reagiu"]).limit(200);
    const vistos = new Map();
    for (const e of abertas ?? []) { const lid = e.lps?.lead_id; if (!lid) continue; const v = vistos.get(lid) ?? { nome: e.lps?.leads?.nome ?? "cliente", abriu: 0, visitar: [] }; if (e.tipo === "abriu") v.abriu++; if (e.tipo === "reagiu" && e.dados?.reacao === "visitar") v.visitar.push(e.dados?.codigo); vistos.set(lid, v); }
    for (const [lid, v] of vistos) destaques.push("- " + v.nome + (v.visitar.length ? " quer visitar " + v.visitar.filter(Boolean).join(", ") : " abriu a curadoria " + v.abriu + "x") + ln(lid));
    const { data: novos } = await sb.from("leads").select("id, nome, termometro").gte("criado_em", desde).order("termometro", { ascending: false, nullsFirst: false }).limit(5);
    if ((novos ?? []).length) destaques.push("- " + (novos ?? []).length + " lead(s) novo(s), o mais quente: " + (novos[0].nome ?? "sem nome") + ln(novos[0].id));
    const { data: vis } = await sb.from("visitas").select("lead_id, inicio, imovel_codigo, leads(nome)").gte("criado_em", desde).limit(5);
    for (const v of vis ?? []) destaques.push("- Visita marcada: " + (v.leads?.nome ?? "cliente") + (v.imovel_codigo ? " no " + v.imovel_codigo : "") + ln(v.lead_id));
  } catch (e) { console.error("destaques", e); }
  if (destaques.length) { l.push("", "Destaques:"); l.push(...destaques.slice(0, 8)); }
  const atencao = [];
  for (const x of f.agora.filter((y) => y.atrasada).slice(0, 5)) atencao.push("- Atrasada: " + x.titulo + ln(x.lead?.id));
  for (const c of f.conversas.filter((c) => c.esperando).slice(0, 4)) atencao.push("- " + quem(c) + " esperando resposta " + haQuanto(Date.parse(c.ultima)) + ln(c.lead?.id));
  for (const x of f.esfriando.slice(0, 3)) atencao.push("- Esfriando: " + quem(x) + ln(x.lead?.id ?? x.id));
  try { const { count } = await sb.from("envios_pendentes").select("id", { count: "exact", head: true }).is("enviado_em", null).lt("tentativas", 60); if (count) atencao.push("- " + count + " mensagem(ns) suas esperando a Meta: " + SITE + "/admin/?aba=dia"); } catch (e) {}
  if (atencao.length) { l.push("", "Pontos de atencao:"); l.push(...atencao.slice(0, 10)); }
  if (f.agora.length) { l.push("", modo === "manha" ? "Primeiro:" : "Pendentes:"); for (const x of f.agora.filter((y) => !y.atrasada).slice(0, 6)) l.push("- " + (hora(x.quando)) + " " + x.titulo + ln(x.lead?.id)); }
  if (f.curadorias?.length) { l.push("", "Curadorias para validar:"); for (const c of f.curadorias.slice(0, 5)) l.push("- " + (c.lead?.nome ?? "cliente") + ": " + c.imoveis.map((i) => i.codigo).join(", ") + ln(c.lead?.id)); }
  l.push("", "Tudo com botoes no painel: " + SITE + "/admin/?aba=dia");
  return semTravessao(l.join("\n"));
}
Deno.serve(async (req) => {`;
const REAQ_ACAO = String.raw`    if (body.acao === "reaquecer_gerar") return jsonC(await reaquecerGerar(Math.min(12, Math.max(1, Number(body.limite) || 8))));
    if (body.acao === "responder") {
`;
const REAQ_MANHA = String.raw`    } catch (e) { console.error("kit marketplace", e); }
    try { out.reaquecer = await reaquecerGerar(8); } catch (e) { console.error("reaquecer manha", e); }
`;
const AJUSTES = [
  ['m >= 7 * 60 + 30 && m < 10 * 60', 'm >= 9 * 60 && m < 11 * 60', 1],
  ['.not("origem", "like", "pente_fino%").not("origem", "like", "lu-pedido-%").limit(20);', '.not("origem", "like", "pente_fino%").not("origem", "like", "lu-pedido-%").eq("origem", "__sem_lembrete_de_tarefa__").limit(20);', 1],
  ['is("concluida_em", null).gte("vence_em", new Date(agora).toISOString()).limit(40);', 'is("concluida_em", null).or("origem.eq.manual,origem.like.lu-ligacao-*").gte("vence_em", new Date(agora).toISOString()).limit(40);', 1],
  ['tool_choice: { type: "tool", name: "textos" },\n      system: "', 'tool_choice: { type: "auto" },\n      system: "Responda somente chamando a ferramenta textos. ', 1],
  ['tool_choice: { type: "tool", name: "resposta" },\n      system: "', 'tool_choice: { type: "auto" },\n      system: "Responda somente chamando a ferramenta resposta. ', 1],
  ['j.content?.find((b) => b.type === "tool_use")?.input ?? {}', 'globalThis.__saida(j)', 2],
  ['"id, lead_id, atualizado_em, resumo, leads(id, nome, whatsapp, etapa)").eq("status", "anderson")', '"id, lead_id, atualizado_em, resumo, canal, leads(id, nome, whatsapp, etapa)").eq("status", "anderson")', 1],
  ['  for (const c of cs ?? []) {\n', '  const waC = new Map(((await sb.from("wa_contatos").select("conversa_id, nome, telefone, status, lu_pode").in("conversa_id", (cs ?? []).map((x) => x.id))).data ?? []).map((w) => [w.conversa_id, w]));\n  for (const c of (cs ?? []).filter((x) => waC.get(x.id)?.status !== "conhecido")) {\n', 1],
  ['    conversas.push({ tipo: "conversa", id: c.id, lead: lead(c.leads),', '    const w = waC.get(c.id);\n    conversas.push({ tipo: "conversa", id: c.id, canal: c.canal, lu_pode: c.canal !== "whatsapp-anderson" || !!w?.lu_pode, lead: lead(c.leads) ?? (w ? { id: null, nome: w.nome ?? null, whatsapp: w.telefone ?? null } : null),', 1],
  ['    if (body.acao === "responder") {\n', SUGERIR + ENVIAR + '    if (body.acao === "responder") {\n', 1],
  ['    out.manha = f.total;\n', KIT, 1],
  ['Deno.serve(async (req) => {', REAQ, 1],
  ['    if (body.acao === "responder") {\n', REAQ_ACAO, 1],
  ['    } catch (e) { console.error("kit marketplace", e); }\n', REAQ_MANHA, 1],
  ['    if (await tokenOk(body.token)) {\n', '    if (await tokenOk(body.token)) {\n      if (body.acao === "enviar_pendentes") return json(await enviarPendentes());\n', 1],
  ['  const tx = await textosCuradoria(lead, ordem, hist);', '  const tx = await curadoriaLp(lead, ordem, hist);', 1],
  ['mensagem_anderson: tx.anderson, aprovada_em: agora } };', 'mensagem_anderson: tx.anderson, lp: tx.slug ?? null, aprovada_em: agora } };', 1],
  ['const texto = textoFila(f, "manha");', 'const texto = await textoFila2(f, "manha", 0);', 1],
  ['const texto = textoFila(f, "fim", ids.length);', 'const texto = await textoFila2(f, "fim", ids.length);', 1],
  ['...linhasLead(lead, conversa), "", ', '...linhasLead(lead, conversa), ...(t.negocio_id ? ["Abrir o negócio: " + SITE + "/admin/?aba=pipeline&lead=" + t.negocio_id] : []), "", ', 1],
  ['"lu_lembrete", `${hora(t.vence_em)}, ${t.titulo}`, tt.n === 0);', '"lu_lembrete", `${hora(t.vence_em)}, ${t.titulo}${t.negocio_id ? " · " + SITE + "/admin/?aba=pipeline&lead=" + t.negocio_id : ""}`, tt.n === 0);', 1],
  ['descricao: tx.anderson, tipo: "whatsapp"', 'descricao: enviado ? tx.anderson : [tx.anderson, tx.lu].filter(Boolean).join("\\n\\n"), tipo: "whatsapp"', 1],
];
for (const [de, para, n] of AJUSTES) {
  const achou = bin.split(de).length - 1;
  if (achou !== n) throw new Error("ajuste nao encaixou: " + de.slice(0, 40) + " (" + achou + ")");
  bin = bin.split(de).join(para);
}
// O pacote e ASCII; os ajustes podem ter acentos: codifica em UTF-8 antes do base64.
const __u8 = new TextEncoder().encode(bin);
let __b = "";
for (let i = 0; i < __u8.length; i += 0x8000) __b += String.fromCharCode(...__u8.subarray(i, i + 0x8000));
await import("data:application/javascript;base64," + btoa(__b));
