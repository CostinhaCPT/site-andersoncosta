// Leitura automática das conversas (passo 3): depois de cada troca de mensagens com o lead, lê o histórico dos dois
// números (98913 do Anderson e 9545 do site, com os áudios já transcritos) e atualiza resumo, qualificação LPMAMA-BR,
// próximo passo e uma tarefa no Meu dia. O termômetro numérico é recalculado pelo gatilho do banco a partir desses campos.
// Regras: só preenche campo vazio (nunca apaga o que o Anderson escreveu), não muda etapa para trás, não marca perda sozinho.
// Ações: "rodar" (cron, token em config.analise), "simular" (mesmo token, não grava nada) e "lead" (admin, analisa um lead agora).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const TZ = "America/Sao_Paulo";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info", "access-control-allow-methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...CORS } });
const semTravessao = (s: unknown) => String(s ?? "").replace(/[ \t]*[—–][ \t]*/g, ", ").trim();
const agoraBr = () => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date());

const PRAZOS = ["ate_3m", "3_6m", "6_12m", "mais_12m", "pesquisando"];
const CREDITOS = ["aprovado", "a_vista", "fgts_entrada", "vai_financiar", "nao_sabe"];
const ORDEM_ETAPA = ["novo", "em_conversa", "qualificado", "curadoria_enviada", "visita_agendada", "visita_realizada", "proposta"];

const FERRAMENTA = {
  name: "analise",
  description: "Leitura da conversa de WhatsApp de um lead de imóveis.",
  input_schema: {
    type: "object",
    required: ["resumo", "temperatura", "motivo_temperatura", "lpmama", "falta", "proximo_passo"],
    properties: {
      resumo: { type: "string", description: "3 a 5 frases: quem é, o que procura, onde a conversa está e o que ficou combinado. Fatos, sem opinião." },
      temperatura: { type: "string", enum: ["quente", "morno", "frio", "gelado"], description: "Interesse real percebido na conversa agora." },
      motivo_temperatura: { type: "string", description: "Uma frase com o sinal concreto da conversa que justifica a temperatura." },
      lpmama: {
        type: "object",
        description: "Só o que a PESSOA disse na conversa. Deixe null o que ela não disse.",
        properties: {
          regioes: { type: ["array", "null"], items: { type: "string" }, description: "Bairros ou cidades que ela quer" },
          perfil: { type: ["string", "null"], description: "Tipo de imóvel e características (ex.: casa 3 quartos com pátio)" },
          faixa_max: { type: ["number", "null"], description: "Valor máximo em reais, número inteiro" },
          faixa_texto: { type: ["string", "null"], description: "Faixa como ela falou (ex.: até R$ 450.000)" },
          motivacao: { type: ["string", "null"], description: "Por que quer comprar agora" },
          motivacao_forte: { type: ["boolean", "null"], description: "true só se há motivo forte e concreto (casamento, filho, aluguel acabando, transferência)" },
          prazo_compra: { type: ["string", "null"], enum: [...PRAZOS, null] },
          credito: { type: ["string", "null"], enum: [...CREDITOS, null] },
          pagamento: { type: ["string", "null"], description: "Como vai pagar, nas palavras dela (entrada, FGTS, financiamento, carro na troca)" },
          depende_venda: { type: ["boolean", "null"], description: "true se depende de vender outro imóvel" },
          decisores: { type: ["string", "null"], description: "Quem mais decide (esposa, marido, pais)" },
          decisores_alinhados: { type: ["boolean", "null"], description: "true só se ela disse que quem decide junto já está de acordo ou vai junto na visita" },
          imoveis_interesse: { type: ["array", "null"], items: { type: "string" }, description: "Códigos DM-123 ou AC-0001 que ela demonstrou interesse" },
          outro_corretor: { type: ["string", "null"], description: "Se disse que fala com outro corretor ou imobiliária" },
        },
      },
      falta: { type: "array", items: { type: "string", enum: ["localizacao", "preco", "motivacao", "agilidade", "meio_pagamento", "autoridade"] }, description: "Itens do LPMAMA-BR que ainda não foram respondidos" },
      proximo_passo: {
        type: "object",
        required: ["acao", "tipo", "prioridade"],
        properties: {
          acao: { type: "string", description: "O que o Anderson faz agora, começando com verbo, até 90 caracteres (ex.: Ligar para a Ana e confirmar a visita de sábado no DM-241)" },
          tipo: { type: "string", enum: ["whatsapp", "ligacao", "visita", "curadoria", "aguardar"] },
          quando: { type: ["string", "null"], description: "Data e hora ISO 8601 com -03:00 se algo foi combinado ou faz sentido; null para o quanto antes" },
          prioridade: { type: "string", enum: ["alta", "normal", "baixa"] },
          esperando_anderson: { type: "boolean", description: "true se a última mensagem da pessoa ainda espera resposta" },
        },
      },
      etapa_sugerida: { type: ["string", "null"], enum: [...ORDEM_ETAPA, null], description: "Etapa do funil que a conversa mostra" },
      sinais: { type: "array", items: { type: "string" }, description: "Até 3 sinais de compra ou objeções importantes, curtos" },
      desistiu: { type: "boolean", description: "true se a pessoa disse claramente que desistiu, comprou com outro ou pediu para não receber mensagens" },
    },
  },
};

const SISTEMA = `Você lê conversas de WhatsApp de leads do corretor Anderson Costa (Jaraguá do Sul, imóveis de médio e alto padrão) e devolve uma leitura objetiva chamando a ferramenta analise.
Na conversa: "Cliente" é o lead, "Lu" é a atendente do time do Anderson e "Anderson" é o próprio corretor. Mensagens com 🎤 são áudios transcritos e podem ter pequenos erros de transcrição.
Regras:
- Use só o que está na conversa. Nada de inferir renda, crédito aprovado ou prazo que a pessoa não disse.
- O lpmama é só o que o Cliente escreveu ou falou. Preço, bairro e características do imóvel do anúncio, ou coisas ditas pela Lu ou pelo Anderson, não são preferência da pessoa: só conte se ela confirmou (ex.: "esse valor cabe", "quero nesse bairro", "vou financiar"). Na dúvida, null.
- LPMAMA-BR: Localização, Preço, Motivação, Agilidade (prazo), Meio de pagamento, Autoridade (quem decide).
- prazo_compra: ate_3m (quer mudar em até 3 meses ou "o quanto antes"), 3_6m, 6_12m, mais_12m, pesquisando (só olhando).
- credito: aprovado (disse que tem crédito aprovado), a_vista, fgts_entrada (tem entrada ou FGTS e vai financiar o resto), vai_financiar (vai financiar sem falar de entrada), nao_sabe.
- O próximo passo é sempre uma ação concreta do Anderson que leva à visita ou à decisão. Se a pessoa espera resposta, o próximo passo é responder sobre o que ela perguntou. Se algo foi combinado com data, use essa data.
- Português do Brasil, sem travessão, preço completo como R$ 450.000.`;

function hist(ms: any[]) {
  return ms.map((m) => {
    const quem = m.papel === "usuario" ? "Cliente" : m.papel === "anderson" ? "Anderson" : "Lu";
    const dt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(m.criado_em));
    return `[${dt}] ${quem}: ${String(m.conteudo ?? "").replace(/\s+/g, " ").slice(0, 700)}`;
  }).join("\n");
}

async function conversasDoLead(leadId: string) {
  const ids = new Set<string>();
  const { data: cs } = await sb.from("conversas").select("id").eq("lead_id", leadId).limit(20);
  for (const c of cs ?? []) ids.add(c.id);
  const { data: ws } = await sb.from("wa_contatos").select("conversa_id").eq("lead_id", leadId).limit(5);
  for (const w of ws ?? []) if (w.conversa_id) ids.add(w.conversa_id);
  return [...ids];
}

// Situação atual dos imóveis citados (vendido ou indisponível não pode ser oferecido)
async function situacaoImoveis(textos: string[], extras: string[]) {
  const cods = new Set<string>(extras.filter(Boolean).map((c) => String(c).toUpperCase()));
  for (const t of textos) for (const x of String(t ?? "").matchAll(/\b(DM|AC)-\d{2,5}\b/gi)) cods.add(x[0].toUpperCase());
  if (!cods.size) return "nenhum imóvel citado";
  const { data } = await sb.from("imoveis").select("codigo, titulo, bairro, preco, status, slug").in("codigo", [...cods].slice(0, 15));
  return (data ?? []).map((i: any) => `${i.codigo} | ${i.titulo} | ${i.bairro ?? ""} | R$ ${Number(i.preco ?? 0).toLocaleString("pt-BR")} | ${i.status === "disponivel" ? "disponível" : i.status === "reservado" ? "RESERVADO" : "VENDIDO OU INDISPONÍVEL, não oferecer"}${i.slug ? " | link: https://andersoncostaimoveis.com.br/imovel/" + i.slug + "/" : ""}`).join("\n") || "nenhum imóvel encontrado";
}

// Economia: a leitura das conversas (resumir e classificar) usa o modelo mais barato (Haiku); mensagens para cliente seguem no Sonnet
let MODELO_BARATO = "";
async function modeloBarato() {
  if (MODELO_BARATO) return MODELO_BARATO;
  try {
    const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01" } });
    const ids = ((await r.json())?.data ?? []).map((m: any) => m.id);
    MODELO_BARATO = ids.find((i: string) => i.includes("haiku")) ?? "claude-sonnet-4-6";
  } catch { MODELO_BARATO = "claude-sonnet-4-6"; }
  return MODELO_BARATO;
}

async function analisar(leadId: string) {
  const { data: lead } = await sb.from("leads").select("id, nome, whatsapp, etapa, regioes, perfil, faixa_max, faixa_investimento, motivacao, motivacao_forte, prazo_compra, credito, pagamento, depende_venda, decisores, decisores_alinhados, imoveis_interesse, outro_corretor, proxima_acao, proxima_acao_em, termometro, origem, imovel_codigo, notas, contato_id").eq("id", leadId).maybeSingle();
  if (!lead) throw new Error("lead não encontrado");
  const convs = await conversasDoLead(leadId);
  if (!convs.length) throw new Error("lead sem conversa");
  const { data: ms0 } = await sb.from("mensagens").select("papel, conteudo, criado_em").in("conversa_id", convs)
    .in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(70);
  const ms = (ms0 ?? []).reverse();
  if (!ms.length) throw new Error("conversa vazia");
  const ficha = Object.fromEntries(Object.entries({
    nome: lead.nome, etapa: lead.etapa, regioes: lead.regioes, perfil: lead.perfil, faixa_max: lead.faixa_max, faixa: lead.faixa_investimento,
    motivacao: lead.motivacao, prazo_compra: lead.prazo_compra, credito: lead.credito, pagamento: lead.pagamento, decisores: lead.decisores,
    imoveis_interesse: lead.imoveis_interesse, imovel_do_anuncio: lead.imovel_codigo, proxima_acao: lead.proxima_acao, notas_do_anderson: lead.notas,
  }).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && !v.length)));
  const situacao = await situacaoImoveis(ms.map((m: any) => m.conteudo), [...(lead.imoveis_interesse ?? []), lead.imovel_codigo]);
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: await modeloBarato(), max_tokens: 1800, tools: [FERRAMENTA], tool_choice: { type: "tool", name: "analise" }, system: SISTEMA,
      messages: [{ role: "user", content: `Agora: ${agoraBr()} (horário de Brasília).\n\nFicha atual do lead: ${JSON.stringify(ficha)}\n\nSituação atual dos imóveis citados (vale mais que a conversa; não sugira oferecer imóvel vendido ou indisponível):\n${situacao}\n\nConversa (mais antiga primeiro):\n${hist(ms)}` }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("IA indisponível: " + String(j?.error?.message ?? r.status));
  const s = j?.content?.find((b: any) => b.type === "tool_use")?.input;
  if (!s?.resumo) throw new Error("IA não devolveu a análise");
  return { lead, convs, ultima: ms[ms.length - 1].criado_em, s };
}

// Monta o que será gravado: só campos vazios, etapa só para frente, nunca perda automática
function planejar(lead: any, s: any) {
  const l = s.lpmama ?? {};
  const upd: Record<string, unknown> = {};
  const vazio = (v: unknown) => v == null || v === "" || (Array.isArray(v) && !v.length);
  if (vazio(lead.regioes) && Array.isArray(l.regioes) && l.regioes.length) upd.regioes = l.regioes.slice(0, 8).map((x: string) => semTravessao(x));
  if (vazio(lead.perfil) && l.perfil) upd.perfil = semTravessao(l.perfil).slice(0, 300);
  if (lead.faixa_max == null && Number(l.faixa_max) > 50000) upd.faixa_max = Math.round(Number(l.faixa_max));
  if (vazio(lead.faixa_investimento) && l.faixa_texto) upd.faixa_investimento = semTravessao(l.faixa_texto).slice(0, 120);
  if (vazio(lead.motivacao) && l.motivacao) upd.motivacao = semTravessao(l.motivacao).slice(0, 300);
  if (!lead.motivacao_forte && l.motivacao_forte === true) upd.motivacao_forte = true;
  if (vazio(lead.prazo_compra) && PRAZOS.includes(l.prazo_compra)) upd.prazo_compra = l.prazo_compra;
  if ((vazio(lead.credito) || lead.credito === "nao_sabe") && CREDITOS.includes(l.credito) && l.credito !== lead.credito) upd.credito = l.credito;
  if (vazio(lead.pagamento) && l.pagamento) upd.pagamento = semTravessao(l.pagamento).slice(0, 300);
  if (lead.depende_venda == null && typeof l.depende_venda === "boolean") upd.depende_venda = l.depende_venda;
  if (vazio(lead.decisores) && l.decisores) upd.decisores = semTravessao(l.decisores).slice(0, 200);
  if (!lead.decisores_alinhados && l.decisores_alinhados === true) upd.decisores_alinhados = true;
  if (vazio(lead.outro_corretor) && l.outro_corretor) upd.outro_corretor = semTravessao(l.outro_corretor).slice(0, 200);
  const cods = (Array.isArray(l.imoveis_interesse) ? l.imoveis_interesse : []).map((c: string) => String(c).toUpperCase().trim()).filter((c: string) => /^(DM|AC)-\d{2,5}$/.test(c));
  const novos = cods.filter((c: string) => !(lead.imoveis_interesse ?? []).includes(c));
  if (novos.length) upd.imoveis_interesse = [...(lead.imoveis_interesse ?? []), ...novos].slice(0, 20);
  const iAtual = ORDEM_ETAPA.indexOf(lead.etapa ?? "novo"), iNova = ORDEM_ETAPA.indexOf(s.etapa_sugerida ?? "");
  // Etapa automática só até "qualificado"; curadoria, visita e proposta são marcadas pelos fluxos próprios
  if (iAtual >= 0 && iNova > iAtual && iNova <= ORDEM_ETAPA.indexOf("qualificado")) upd.etapa = s.etapa_sugerida;
  const p = s.proximo_passo ?? {};
  const quando = p.quando && !isNaN(Date.parse(p.quando)) && Date.parse(p.quando) > Date.now() - 36e5 ? new Date(p.quando).toISOString() : null;
  const venceu = !lead.proxima_acao_em || Date.parse(lead.proxima_acao_em) < Date.now();
  if (p.acao && p.tipo !== "aguardar" && (venceu || vazio(lead.proxima_acao))) {
    upd.proxima_acao = semTravessao(p.acao).slice(0, 140);
    upd.proxima_acao_em = quando ?? new Date(Date.now() + (p.esperando_anderson ? 30 * 6e4 : 3 * 36e5)).toISOString();
  }
  return { upd, quando };
}

async function gravar(an: any) {
  const { lead, convs, ultima, s } = an;
  const { upd, quando } = planejar(lead, s);
  const agora = new Date().toISOString();
  if (Object.keys(upd).length) {
    const { error } = await sb.from("leads").update({ ...upd, atualizado_em: agora }).eq("id", lead.id);
    if (error) throw new Error("lead: " + error.message);
  }
  // Resumo na conversa mais recente (é o que o card e a Lu já leem)
  const { data: cv } = await sb.from("conversas").select("id, contexto").in("id", convs).order("atualizado_em", { ascending: false }).limit(1);
  if (cv?.[0]) await sb.from("conversas").update({ resumo: semTravessao(s.resumo).slice(0, 1500), contexto: { ...(cv[0].contexto ?? {}), analise: { temperatura: s.temperatura, motivo: s.motivo_temperatura, falta: s.falta, sinais: s.sinais ?? [], em: agora } } }).eq("id", cv[0].id);
  // Uma tarefa aberta por lead vinda da análise: atualiza a que existe em vez de empilhar
  let tarefa: string | null = null;
  const p = s.proximo_passo ?? {};
  if (s.desistiu) {
    p.acao = "Confirmar se " + String(lead.nome ?? "o lead").split(" ")[0] + " desistiu e marcar como perdido"; p.tipo = "whatsapp"; p.prioridade = "baixa";
  }
  if (p.acao && p.tipo !== "aguardar") {
    const tipo = p.tipo === "ligacao" ? "ligacao" : p.tipo === "visita" ? "visita" : "whatsapp";
    const vence = quando ?? new Date(Date.now() + (p.esperando_anderson ? 30 * 6e4 : 3 * 36e5)).toISOString();
    const desc = [semTravessao(s.resumo), s.falta?.length ? "Falta no LPMAMA-BR: " + s.falta.join(", ") : "", s.sinais?.length ? "Sinais: " + s.sinais.join("; ") : ""].filter(Boolean).join("\n\n");
    const { data: ab } = await sb.from("tarefas").select("id").eq("negocio_id", lead.id).like("origem", "analise%").is("concluida_em", null).limit(1);
    const base = { titulo: semTravessao(p.acao).slice(0, 140), descricao: desc.slice(0, 2000), tipo, prioridade: ["alta", "normal", "baixa"].includes(p.prioridade) ? p.prioridade : "normal", vence_em: vence };
    if (ab?.[0]) { await sb.from("tarefas").update(base).eq("id", ab[0].id); tarefa = ab[0].id; }
    else {
      const { data: t, error } = await sb.from("tarefas").insert({ ...base, negocio_id: lead.id, contato_id: lead.contato_id ?? null, origem: "analise-conversa" }).select("id").single();
      if (error) console.error("tarefa", error.message); else tarefa = t.id;
    }
  }
  await sb.from("analise_leads").upsert({ lead_id: lead.id, analisado_em: agora, ultima_msg_em: ultima, resultado: s, aplicado: { campos: upd, tarefa } });
  return { lead: lead.nome, aplicado: upd, tarefa, temperatura: s.temperatura };
}

// Follow-up do Anderson (passo 4): escreve o toque e põe no Meu dia para ele aprovar com um toque. Nada sai sozinho.
const FERR_FU = {
  name: "followup",
  description: "Decide se vale o follow-up e escreve a mensagem do Anderson.",
  input_schema: { type: "object", required: ["vale", "motivo"], properties: {
    vale: { type: "boolean", description: "false se a pessoa encerrou, desistiu, comprou, pediu para parar, se a conversa não é sobre imóvel ou se ficou combinado que ela daria retorno numa data que ainda não chegou" },
    motivo: { type: "string", description: "Uma linha: onde a conversa parou e o que este toque busca" },
    mensagem: { type: "string", description: "Mensagem de WhatsApp do Anderson em primeira pessoa, 1 a 3 frases curtas" },
  } },
};
const TOQUES: Record<number, string> = {
  1: "Toque 1 de 3 (algumas horas depois): retome exatamente o ponto em que parou, responda o que ficou pendente se a conversa trouxer a resposta, e termine com uma pergunta fácil de responder.",
  2: "Toque 2 de 3 (um dia depois do anterior): traga algo novo e útil (um detalhe positivo do imóvel, uma opção parecida disponível ou uma pergunta do LPMAMA-BR que ainda falta) e proponha o próximo passo com duas opções, de preferência a visita (ex.: sábado de manhã ou durante a semana no fim da tarde) ou uma ligação rápida.",
  3: "Toque 3 de 3 (três dias depois do anterior): mensagem leve, sem cobrança, que deixa a porta aberta e pergunta se faz sentido continuar mandando opções ou se o momento mudou.",
};
async function gerarFollowups(limite: number, simular = false) {
  const { data: cfgA } = await sb.from("config").select("valor").eq("chave", "analise").maybeSingle();
  const regrasExtras = String(cfgA?.valor?.regras_followup ?? "").slice(0, 2000);
  const { data: cands } = await sb.rpc("followup_candidatos", { limite });
  const out = [];
  for (const c of cands ?? []) {
    try {
      const { data: ms0 } = await sb.from("mensagens").select("papel, conteudo, criado_em").eq("conversa_id", c.conversa_id)
        .in("papel", ["usuario", "assistente", "anderson"]).order("criado_em", { ascending: false }).limit(30);
      const ms = (ms0 ?? []).reverse();
      const { data: lead } = await sb.from("leads").select("nome, imoveis_interesse, imovel_codigo").eq("id", c.lead_id).maybeSingle();
      const { data: an } = await sb.from("analise_leads").select("resultado").eq("lead_id", c.lead_id).maybeSingle();
      const situacao = await situacaoImoveis(ms.map((m: any) => m.conteudo), [...(lead?.imoveis_interesse ?? []), lead?.imovel_codigo]);
      const nome = String(c.nome ?? "").trim();
      const primeiro = /^[A-Za-zÀ-ÿ]{2,}/.test(nome) ? nome.split(/\s+/)[0] : "";
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-6", max_tokens: 700, tools: [FERR_FU], tool_choice: { type: "tool", name: "followup" },
          system: `Você escreve o follow-up que o corretor Anderson Costa (Jaraguá do Sul, CRECI SC 68594) manda do próprio WhatsApp para um lead que parou de responder. Escreva em primeira pessoa, como ele mesmo. Se quem falou por último foi a Lu (do time dele), continue de onde ela parou sem se apresentar de novo como robô ou assistente.
${TOQUES[c.toque] ?? TOQUES[3]}
Regras: 1 a 3 frases curtas, tom próximo e profissional, português do Brasil, sem travessão, sem emoji, sem listas. ${primeiro ? "Chame a pessoa de " + primeiro + "." : "O nome da pessoa não é conhecido: não invente nome."} Nunca repita a última mensagem enviada nem use "só passando para saber". Siga o LPMAMA-BR (Localização, Preço, Motivação, Agilidade, Meio de pagamento, Autoridade): se fizer pergunta, uma só, sobre o item mais importante que falta. Sempre leve a um próximo passo. Nunca passe endereço, nunca fale de aprovação de crédito ou valor de parcela, fale só dos pontos positivos dos imóveis, escreva preço completo como R$ 450.000 e nunca ofereça imóvel vendido ou indisponível. Use só o que está nos dados.
Nunca afirme algo que não está escrito na conversa ou nos dados: não diga que confirmou, verificou ou conversou com alguém. Se a pessoa fez uma pergunta que ainda não tem resposta nos dados, não responda por conta própria: diga que está vendo isso para ela ou que mostra na visita.
Nunca escreva o código do imóvel (DM-123 ou AC-0001): o cliente não sabe o que ele significa. Fale do imóvel pelo tipo e pelo bairro (ex.: a casa geminada no Tifa Martins) e coloque o link dele (está na situação dos imóveis) logo depois, uma vez por imóvel; o WhatsApp não aceita texto com hiperlink, então o link vai escrito por inteiro.
Se o imóvel de interesse foi vendido ou está indisponível, avise com delicadeza que ele saiu e ofereça separar opções parecidas (nesse caso vale continua true).${regrasExtras ? "\n" + regrasExtras : ""}`,
          messages: [{ role: "user", content: `Agora: ${agoraBr()}.\nCanal: ${c.canal === "whatsapp-anderson" ? "WhatsApp do Anderson" : "WhatsApp do site, o Anderson assumiu"}\nLeitura da conversa: ${JSON.stringify({ resumo: an?.resultado?.resumo, falta: an?.resultado?.falta, sinais: an?.resultado?.sinais })}\n\nSituação dos imóveis:\n${situacao}\n\nConversa:\n${hist(ms)}` }],
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error("IA indisponível: " + String(j?.error?.message ?? r.status));
      const s = j?.content?.find((b: any) => b.type === "tool_use")?.input ?? {};
      const msg = semTravessao(s.mensagem ?? "");
      const vale = s.vale !== false && !!msg;
      const item = { conversa_id: c.conversa_id, lead_id: c.lead_id, nome: c.nome, telefone: c.telefone, canal: c.canal, tipo: "followup", toque: c.toque,
        motivo: `Follow-up ${c.toque}/3 · ${semTravessao(s.motivo ?? "").slice(0, 260)}`, mensagem: vale ? msg : null, status: vale ? "sugerido" : "descartado" };
      if (!simular) await sb.from("reaquecer_fila").insert(item);
      out.push({ nome: c.nome, toque: c.toque, vale, motivo: s.motivo, mensagem: msg });
    } catch (e) { console.error("followup", c.conversa_id, e); out.push({ nome: c.nome, erro: String(e) }); }
  }
  return out;
}

async function tokenOk(tk: string) {
  const { data } = await sb.from("config").select("valor").eq("chave", "analise").maybeSingle();
  return { ok: !!tk && tk === data?.valor?.token, ativo: !!data?.valor?.ativo };
}

async function ehAdmin(req: Request) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return false;
  const u = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false } });
  const { data } = await u.rpc("eh_admin");
  return data === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.acao === "lead") {
      if (!(await ehAdmin(req))) return json({ erro: "não autorizado" }, 401);
      return json({ ok: true, ...(await gravar(await analisar(String(body.lead_id ?? "")))) });
    }
    const t = await tokenOk(String(body.token ?? ""));
    if (!t.ok) return json({ erro: "não autorizado" }, 401);
    if (body.acao === "simular") {
      const ids: string[] = body.lead_ids ?? (await sb.rpc("analise_candidatos", { limite: Math.min(Number(body.limite) || 4, 8) })).data?.map((x: any) => x.lead_id) ?? [];
      const out = [];
      for (const id of ids.slice(0, 8)) {
        try { const an = await analisar(id); out.push({ lead: an.lead.nome, id, analise: an.s, gravaria: planejar(an.lead, an.s).upd, tarefa: an.s.desistiu ? "confirmar desistência" : an.s.proximo_passo?.tipo === "aguardar" ? null : an.s.proximo_passo?.acao }); }
        catch (e) { out.push({ id, erro: String(e) }); }
      }
      return json({ ok: true, simulacao: out });
    }
    if (body.acao === "followups") {
      if (!t.ativo && !body.simular) return json({ ok: true, desligado: true });
      return json({ ok: true, followups: await gerarFollowups(Math.min(Number(body.limite) || 6, 10), !!body.simular) });
    }
    if (body.acao === "rodar") {
      if (!t.ativo) return json({ ok: true, desligado: true });
      const { data: cands } = await sb.rpc("analise_candidatos", { limite: 6 });
      const out = [];
      for (const c of cands ?? []) {
        try { out.push(await gravar(await analisar(c.lead_id))); }
        catch (e) {
          console.error("analise", c.lead_id, e);
          await sb.from("analise_leads").upsert({ lead_id: c.lead_id, analisado_em: new Date().toISOString(), ultima_msg_em: c.ultima_msg, resultado: { erro: String(e).slice(0, 300) } });
        }
      }
      return json({ ok: true, analisados: out.length, out });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ erro: String(e) }, 500);
  }
});
