// Busca inteligente do site: o lead descreve o que procura com as próprias palavras e recebe 2 ou 3 imóveis.
// Ações (públicas, do site):
//   buscar { texto, origem }            -> a IA lê a frase, o servidor pontua a carteira e devolve até 3 imóveis com o porquê
//   pedir  { id, chave, nome, whatsapp, renda_faixa?, entrada_faixa?, aceite } -> cria o lead e a curadoria (rascunho);
//                                          ela sai sozinha em 30 minutos se o Anderson não aprovar antes
// Ação do relógio (token do cron): publicar -> põe no ar as curadorias vencidas (ou já aprovadas) e manda o link pelo WhatsApp.
// Só pontos positivos e só fatos da ficha. Sem PII em logs.
import { createClient } from "npm:@supabase/supabase-js@2";
import { parsePhoneNumberFromString } from "npm:libphonenumber-js@1.13.16/max";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const WA_TOKEN = Deno.env.get("WHATSAPP_TOKEN") ?? "", WA_PHONE = Deno.env.get("WHATSAPP_PHONE_ID") ?? "";
const GRAPH = `https://graph.facebook.com/${Deno.env.get("WHATSAPP_GRAPH_VERSION") ?? "v23.0"}`;
const SITE = "https://andersoncostaimoveis.com.br";
const LU = "5547996109545";
const ESPERA_MIN = 30;
const ORIGENS = new Set([SITE, "https://www.andersoncostaimoveis.com.br"]);
const ACEITE = "v1-2026-12: Quero receber a curadoria e falar sobre ela pelo WhatsApp. Uso dos dados só para este atendimento, conforme a política de privacidade.";

const cors = (o: string | null) => ({ "Access-Control-Allow-Origin": o && ORIGENS.has(o) ? o : SITE, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400", Vary: "Origin" });
const json = (c: unknown, s: number, o: string | null) => new Response(JSON.stringify(c), { status: s, headers: { ...cors(o), "Content-Type": "application/json", "Cache-Control": "no-store" } });
async function sha(t: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
function segredo() { const b = crypto.getRandomValues(new Uint8Array(24)); return btoa(String.fromCharCode(...b)).replace(/[+/=]/g, ""); }
function aleatorio(n: number) { const a = "abcdefghjkmnpqrstuvwxyz23456789"; return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => a[x % a.length]).join(""); }
const brl = (n: number) => "R$ " + Math.round(n).toLocaleString("pt-BR");
const limpar = (s: unknown) => String(s ?? "").replace(/\s*[—–]\s*/g, ", ").replace(/!/g, ".").trim();
// "R$ 700 mil" / "R$ 1,2 milhão" -> "R$ 700.000" / "R$ 1.200.000" (preço sempre completo)
const valorCheio = (t: string) => String(t ?? "").replace(/R\$\s?(\d+(?:[.,]\d+)?)\s?(mil|milh[aã]o|milh[oõ]es)\b/gi, (_m, n, u) => {
  const v = Number(String(n).replace(",", ".")) * (/^mil$/i.test(u) ? 1e3 : 1e6);
  return "R$ " + Math.round(v).toLocaleString("pt-BR");
});
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const UUID = /^[0-9a-f-]{36}$/i;

async function limitar(req: Request, acao: string, max: number, janelaMin: number) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "desconhecido";
  const h = await sha(`busca:${ip}:${URL_SB}`);
  const desde = new Date(Date.now() - janelaMin * 60_000).toISOString();
  const { count } = await sb.from("simulador_tentativas").select("id", { count: "exact", head: true }).eq("ip_hash", h).eq("acao", acao).gte("criado_em", desde);
  if ((count ?? 0) >= max) return null;
  await sb.from("simulador_tentativas").insert({ ip_hash: h, acao });
  return h;
}

// ---------------------------------------------------------------- IA
let MODELO = "";
async function modelo() {
  if (MODELO) return MODELO;
  try {
    const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01" } });
    const ids: string[] = ((await r.json()).data ?? []).map((m: { id: string }) => m.id);
    MODELO = ids.find((i) => i.includes("haiku")) ?? ids.find((i) => i.includes("sonnet")) ?? ids[0] ?? "claude-haiku-4-5";
  } catch { MODELO = "claude-haiku-4-5"; }
  return MODELO;
}
async function ia(system: string, conteudo: string, ferramenta: any, max = 900) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: await modelo(), max_tokens: max, system: system + `\n\nResponda somente chamando a ferramenta ${ferramenta.name}.`, tools: [ferramenta], tool_choice: { type: "auto" }, messages: [{ role: "user", content: conteudo }] }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("ia");
  return j.content?.find((b: any) => b.type === "tool_use")?.input ?? {};
}

const COMODIDADES = ["piscina", "espaco_piscina", "elevador", "mobiliado", "semimobiliado", "area_gourmet", "sacada", "academia", "salao_festas", "playground", "espaco_pet", "portaria", "condominio_fechado", "quintal", "energia_solar", "ar_condicionado", "vista", "lareira"];
const TIPOS = ["casa", "casa-geminada", "sobrado", "apartamento", "cobertura", "terreno", "chacara"];
const LER = {
  name: "criterios",
  description: "Critérios de busca de imóvel lidos da frase do cliente.",
  input_schema: {
    type: "object",
    properties: {
      tipos: { type: "array", items: { type: "string", enum: TIPOS }, description: "Tipos aceitos. 'casa' aceita também casa-geminada e sobrado se o cliente não excluir." },
      cidade: { type: "string" },
      bairros: { type: "array", items: { type: "string" } },
      quartos_min: { type: "integer" },
      suites_min: { type: "integer" },
      vagas_min: { type: "integer" },
      preco_max: { type: "integer", description: "Em reais. 'até 700 mil' = 700000." },
      preco_min: { type: "integer" },
      exige: { type: "array", items: { type: "string", enum: COMODIDADES }, description: "O que o cliente disse que precisa." },
      prefere: { type: "array", items: { type: "string", enum: COMODIDADES }, description: "O que é desejável, mas não obrigatório ('de preferência', 'se tiver')." },
      alternativas: { type: "array", items: { type: "array", items: { type: "string", enum: COMODIDADES } }, description: "Grupos em que qualquer um serve, ex.: [['piscina','espaco_piscina']] para 'piscina ou espaço para construir uma'." },
      palavras: { type: "array", items: { type: "string" }, description: "Detalhes livres para procurar no texto do anúncio, em minúsculas: 'closet', 'suíte master', 'térrea', 'escritório'." },
      pet: { type: "boolean", description: "Tem animal de estimação." },
      resumo: { type: "string", description: "Uma frase curta, em segunda pessoa, repetindo o que a pessoa procura, sem inventar. Ex.: 'Casa ampla com 3 quartos, suíte com closet, quintal para o cachorro e piscina ou espaço para uma.' Valores sempre completos: 'até R$ 700.000', nunca 'R$ 700 mil'." },
      fora_do_escopo: { type: "boolean", description: "A frase não é sobre comprar imóvel (aluguel, venda do próprio imóvel, assunto alheio)." },
    },
    required: ["tipos", "exige", "prefere", "alternativas", "palavras", "resumo", "fora_do_escopo"],
  },
};
const REGRA_LER = `Você lê o pedido de quem quer COMPRAR um imóvel em Jaraguá do Sul e região (SC) e transforma em critérios.
Regras: só use o que a pessoa disse; não invente bairro, preço nem quantidade. "Ampla" não vira metragem. "Quintal para o cachorro" exige quintal e marca pet.
"Se não tiver piscina, espaço para construir uma" vira alternativas [["piscina","espaco_piscina"]]. "De preferência" vai em prefere. Valores em reais inteiros.
No resumo, escreva valores completos (R$ 700.000), nunca "700 mil".
Se pedir só "casa", aceite casa, casa-geminada e sobrado, a não ser que exclua geminado. "Apartamento" aceita cobertura.`;

const ESCREVER = {
  name: "porques",
  description: "Uma frase para cada imóvel dizendo por que combina com o pedido.",
  input_schema: { type: "object", properties: { itens: { type: "array", items: { type: "object", properties: { codigo: { type: "string" }, porque: { type: "string" } }, required: ["codigo", "porque"] } }, titulo: { type: "string", description: "Título da página, ex.: '{nome}, separei estes imóveis para você'" }, subtitulo: { type: "string" } }, required: ["itens", "titulo", "subtitulo"] },
};
const REGRA_ESCREVER = `Você é a copywriter de Anderson Costa, corretor em Jaraguá do Sul (CRECI SC 68594). Escreve em primeira pessoa, na voz dele.
Para cada imóvel, 1 ou 2 frases (até 40 palavras) ligando os fatos do imóvel ao que o cliente pediu. Só pontos positivos e só fatos da ficha.
Nada de defeito, ressalva ou "ponto de atenção". Sem travessão, sem exclamação, sem clichê ("imperdível", "oportunidade única", "no coração de").
Preço, se citar, completo (R$ 750.000). Use {nome} no título para o primeiro nome do cliente.`;

// ---------------------------------------------------------------- pontuação
const CAMPOS = "id,codigo,slug,titulo,resumo,descricao,destaques,tipo,cidade,bairro,preco,preco_visivel,area,terreno,quartos,suites,vagas,fotos,comodidades,status";
const NOME_COM: Record<string, string> = { piscina: "piscina", espaco_piscina: "espaço para piscina", elevador: "elevador", mobiliado: "mobiliado", semimobiliado: "semimobiliado", area_gourmet: "área gourmet", sacada: "sacada", academia: "academia", salao_festas: "salão de festas", playground: "playground", espaco_pet: "espaço pet", portaria: "portaria", condominio_fechado: "condomínio fechado", quintal: "quintal", energia_solar: "energia solar", ar_condicionado: "ar-condicionado", vista: "vista", lareira: "lareira" };

function tiposAceitos(c: any): Set<string> {
  const t = new Set<string>(c.tipos ?? []);
  if (t.has("casa")) { t.add("casa-geminada"); t.add("sobrado"); }
  if (t.has("apartamento")) t.add("cobertura");
  return t;
}
function pontuar(i: any, c: any) {
  const tem = new Set<string>(i.comodidades ?? []);
  const texto = semAcento([i.titulo, i.resumo, i.descricao, (i.destaques ?? []).join(" ")].join(" "));
  const motivos: string[] = [];
  let p = 0, falta = 0;
  if (c.quartos_min) { if ((i.quartos ?? 0) >= c.quartos_min) { p += 3; motivos.push(`${i.quartos} quartos`); } else falta += 2; }
  if (c.suites_min) { if ((i.suites ?? 0) >= c.suites_min) { p += 3; motivos.push(i.suites > 1 ? `${i.suites} suítes` : "suíte"); } else falta += 1; }
  if (c.vagas_min) { if ((i.vagas ?? 0) >= c.vagas_min) p += 1; else falta += 1; }
  for (const k of c.exige ?? []) { if (tem.has(k)) { p += 4; motivos.push(NOME_COM[k] ?? k); } else falta += 2; }
  for (const g of c.alternativas ?? []) { const ok = (g as string[]).find((k) => tem.has(k)); if (ok) { p += 4; motivos.push(NOME_COM[ok] ?? ok); } else falta += 1; }
  for (const k of c.prefere ?? []) if (tem.has(k)) { p += 2; motivos.push(NOME_COM[k] ?? k); }
  for (const w of c.palavras ?? []) if (w && texto.includes(semAcento(String(w)))) { p += 2; motivos.push(String(w)); }
  if (c.pet && (tem.has("quintal") || tem.has("espaco_pet"))) p += 1;
  // bairro pedido pesa: fora dele o imóvel só aparece se não houver opção melhor
  if ((c.bairros ?? []).length) { const b = semAcento(i.bairro ?? ""); if ((c.bairros as string[]).some((x) => b.includes(semAcento(x)) || semAcento(x).includes(b))) { p += 6; motivos.unshift(`no ${i.bairro}`); } else falta += 2; }
  if (c.preco_max && i.preco) { const r = Number(i.preco) / c.preco_max; if (r <= 1) p += 2; else if (r <= 1.08) p += 0; else return null; }
  if (c.preco_min && i.preco && Number(i.preco) < c.preco_min * 0.85) return null;
  return { p: p - falta * 1.5, motivos: [...new Set(motivos)].slice(0, 4) };
}

async function buscar(req: Request, body: any, o: string | null) {
  const texto = String(body.texto ?? "").replace(/\s+/g, " ").trim();
  if (texto.length < 12) return json({ erro: "Conte um pouco mais: tipo de imóvel, quartos, bairro ou o que não pode faltar." }, 400, o);
  if (texto.length > 900) return json({ erro: "Resuma em até 900 caracteres." }, 400, o);
  const ip = await limitar(req, "busca", 10, 15);
  if (!ip) return json({ erro: "Muitas buscas seguidas. Tente de novo em alguns minutos ou fale comigo no WhatsApp." }, 429, o);

  let c: any;
  try { c = await ia(REGRA_LER, texto, LER, 700); } catch { return json({ erro: "A busca inteligente não respondeu agora. Use os filtros abaixo ou fale comigo no WhatsApp." }, 503, o); }
  if (c.fora_do_escopo) return json({ fora: true, resumo: "", imoveis: [], mensagem: "Por aqui eu ajudo quem quer comprar. Para alugar ou vender o seu imóvel, me chame no WhatsApp." }, 200, o);

  let q = sb.from("imoveis").select(CAMPOS).in("status", ["disponivel", "reservado"]);
  const tipos = [...tiposAceitos(c)];
  if (tipos.length) q = q.in("tipo", tipos);
  const { data: ims } = await q.limit(800);
  const cid = c.cidade ? semAcento(c.cidade) : "";
  const pontuados = (ims ?? [])
    .filter((i: any) => (i.fotos ?? []).length && i.slug && (!cid || semAcento(i.cidade ?? "").includes(cid)))
    .map((i: any) => ({ i, r: pontuar(i, c) })).filter((x: any) => x.r)
    .sort((a: any, b: any) => b.r.p - a.r.p || (Number(a.i.preco) || 9e12) - (Number(b.i.preco) || 9e12));
  const top = pontuados.slice(0, 3);
  const resultados = pontuados.slice(0, 6).map((x: any) => ({ codigo: x.i.codigo, p: x.r.p, motivos: x.r.motivos }));
  const chave = segredo();
  const { data: b, error } = await sb.from("buscas").insert({ texto, criterios: c, resultados, chave_hash: await sha(chave), ip_hash: ip, origem: origemOk(body.origem) }).select("id").single();
  if (error) throw error;
  return json({
    id: b.id, chave, resumo: valorCheio(limpar(c.resumo)), total: pontuados.length,
    imoveis: top.map((x: any) => ({ codigo: x.i.codigo, slug: x.i.slug, titulo: x.i.titulo, bairro: x.i.bairro, cidade: x.i.cidade, tipo: x.i.tipo, preco: x.i.preco_visivel === false ? null : Number(x.i.preco) || null, quartos: x.i.quartos, suites: x.i.suites, vagas: x.i.vagas, area: x.i.area, foto: x.i.fotos[0], motivos: x.r.motivos })),
  }, 200, o);
}
function origemOk(o: any) {
  const ok: Record<string, string> = {};
  if (o && typeof o === "object") for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "landing", "pagina"]) if (typeof o[k] === "string" && o[k]) ok[k] = o[k].slice(0, 120);
  return ok;
}

// ---------------------------------------------------------------- pedido de curadoria
const FAIXAS_RENDA = new Set(["ate_5k", "5k_10k", "10k_20k", "20k_mais", "prefiro_nao"]);
const FAIXAS_ENTRADA = new Set(["sem_entrada", "ate_50k", "50k_150k", "150k_300k", "300k_mais", "a_vista", "prefiro_nao"]);
const ROTULO: Record<string, string> = { ate_5k: "até R$ 5.000", "5k_10k": "R$ 5.000 a R$ 10.000", "10k_20k": "R$ 10.000 a R$ 20.000", "20k_mais": "acima de R$ 20.000", sem_entrada: "sem entrada", ate_50k: "até R$ 50.000", "50k_150k": "R$ 50.000 a R$ 150.000", "150k_300k": "R$ 150.000 a R$ 300.000", "300k_mais": "acima de R$ 300.000", a_vista: "compra à vista", prefiro_nao: "prefere não informar" };

async function pedir(req: Request, body: any, o: string | null) {
  const id = String(body.id ?? ""), chave = String(body.chave ?? "");
  if (!UUID.test(id) || chave.length < 20) return json({ erro: "Faça a busca de novo, por favor." }, 400, o);
  if (body.aceite !== true) return json({ erro: "Marque a autorização para eu te mandar a curadoria pelo WhatsApp." }, 400, o);
  if (!(await limitar(req, "busca_pedido", 4, 60))) return json({ erro: "Recebi vários pedidos seguidos daqui. Fale comigo no WhatsApp." }, 429, o);
  const { data: b } = await sb.from("buscas").select("*").eq("id", id).maybeSingle();
  if (!b || b.chave_hash !== (await sha(chave))) return json({ erro: "Faça a busca de novo, por favor." }, 400, o);
  if (b.lead_id) return json({ ok: true, ja: true, wa: waLink(b.id, String(body.nome ?? "")) }, 200, o);

  const nome = limpar(body.nome).replace(/[^\p{L}\s'.-]/gu, "").slice(0, 80);
  if (nome.length < 2) return json({ erro: "Me diga seu nome." }, 400, o);
  const tel = parsePhoneNumberFromString(String(body.whatsapp ?? ""), "BR");
  if (!tel || !tel.isValid() || tel.getType?.() === "FIXED_LINE") return json({ erro: "Confira o WhatsApp com DDD." }, 400, o);
  const digitos = tel.number.replace(/\D/g, "");
  const renda = FAIXAS_RENDA.has(body.renda_faixa) ? body.renda_faixa : null;
  const entrada = FAIXAS_ENTRADA.has(body.entrada_faixa) ? body.entrada_faixa : null;
  const c = b.criterios ?? {};
  const agora = new Date().toISOString();

  // CRM: reaproveita o negócio aberto pelo telefone
  const { data: leads } = await sb.from("leads").select("id, nome, etapa, funil, campos, contato_id, nao_contatar, notas").eq("whatsapp", digitos).order("atualizado_em", { ascending: false }).limit(5);
  const aberto = (leads ?? []).find((l: any) => (l.funil ?? "compra") === "compra" && !["venda", "perdido"].includes(l.etapa)) ?? null;
  const nota = `Busca no site: "${b.texto}"${renda ? ` · renda ${ROTULO[renda]}` : ""}${entrada ? ` · entrada ${ROTULO[entrada]}` : ""}`;
  const marca = { texto: b.texto, criterios: c, em: agora, renda_faixa: renda, entrada_faixa: entrada, busca_id: b.id };
  let leadId: string, contatoId: string | null;
  if (aberto) {
    await sb.from("leads").update({ ultima_atividade: agora, atualizado_em: agora, campos: { ...(aberto.campos ?? {}), busca_site: marca }, ...(aberto.nome ? {} : { nome }) }).eq("id", aberto.id);
    leadId = aberto.id; contatoId = aberto.contato_id;
  } else {
    const { data: novo, error } = await sb.from("leads").insert({
      nome, whatsapp: digitos, etapa: "novo", funil: "compra", canal: "Busca do site",
      origem: { canal: "busca_site", pagina: "/imoveis/", ...(b.origem ?? {}) },
      faixa_max: c.preco_max ?? null, regioes: (c.bairros ?? []).length ? c.bairros : null,
      campos: { busca_site: marca }, ultima_atividade: agora, ...(entrada === "a_vista" ? { credito: "a_vista" } : {}),
    }).select("id, contato_id").single();
    if (error) throw error;
    leadId = novo.id; contatoId = novo.contato_id;
  }
  if (aberto?.nao_contatar) {
    await sb.from("buscas").update({ lead_id: leadId, status: "cancelada", motivo: "nao_contatar" }).eq("id", b.id);
    return json({ ok: true, wa: waLink(b.id, nome) }, 200, o);
  }

  // Curadoria: até 3 imóveis, porquê escrito pela IA só com fatos e pontos positivos
  const codigos = (b.resultados ?? []).slice(0, 3).map((x: any) => x.codigo);
  const { data: ims } = codigos.length ? await sb.from("imoveis").select(CAMPOS).in("codigo", codigos) : { data: [] };
  const fatos = (ims ?? []).map((i: any) => `- ${i.codigo}: ${i.titulo}. ${i.tipo} no ${i.bairro}, ${i.cidade}. ${i.preco_visivel === false ? "preço sob consulta" : `Preço ${brl(Number(i.preco))}`}. ${i.area ?? "?"} m², ${i.quartos ?? 0} quartos, ${i.suites ?? 0} suítes, ${i.vagas ?? 0} vagas.${i.terreno ? ` Terreno ${i.terreno} m².` : ""} Comodidades: ${(i.comodidades ?? []).map((k: string) => NOME_COM[k] ?? k).join(", ") || "não listadas"}. Destaques: ${(i.destaques ?? []).join("; ")}. ${i.resumo ?? ""}`).join("\n");
  let escrito: any = {};
  try { escrito = await ia(REGRA_ESCREVER, `Pedido do cliente: "${b.texto}"\n\nImóveis (use só estes fatos):\n${fatos}`, ESCREVER, 900); } catch { escrito = {}; }
  const porque = new Map<string, string>((escrito.itens ?? []).map((x: any) => [String(x.codigo).toUpperCase(), limpar(x.porque)]));
  const motivos = new Map<string, string[]>((b.resultados ?? []).map((x: any) => [x.codigo, x.motivos ?? []]));
  const primeiro = nome.split(/\s+/)[0];
  const slug = `${semAcento(primeiro).replace(/[^a-z0-9]/g, "") || "cliente"}-${aleatorio(4)}`;
  const id8 = () => aleatorio(8);
  const blocos = [
    { id: id8(), tipo: "imoveis", dados: { titulo: "Os imóveis que eu separei", intro: valorCheio(limpar(c.resumo ? `Você me contou: ${c.resumo}` : "")), reacoes: true, itens: codigos.map((cod: string) => ({ codigo: cod, porque: valorCheio(porque.get(cod) || "") || (motivos.get(cod)?.length ? `Combina com o que você pediu: ${motivos.get(cod)!.join(", ")}.` : ""), atencao: "" })) } },
    ...(codigos[0] ? [{ id: id8(), tipo: "analise", dados: { codigo: codigos[0] } }] : []),
    { id: id8(), tipo: "metodo", dados: { titulo: "Método Compra Segura, do primeiro filtro até a proposta" } },
    { id: id8(), tipo: "cta", dados: { titulo: "Quer ver algum de perto?", texto: "Me diga qual chamou mais a sua atenção. Eu confirmo os detalhes com o proprietário e organizo a visita no melhor horário para você.", botao: "Falar com o Anderson no WhatsApp", mensagem: `Oi Anderson, aqui é ${primeiro}. Vi a curadoria que você montou para mim e quero conversar sobre os imóveis.` } },
  ];
  const hero = { estilo: "manchete", eyebrow: "Curadoria Método Compra Segura", titulo: limpar(escrito.titulo || "{nome}, separei estes imóveis para você"), subtitulo: valorCheio(limpar(escrito.subtitulo || "Escolhi pensando no que você me contou. Para cada um, conto por que entrou na lista.")), cta_texto: "Ver os imóveis", cta_acao: "rolar" };
  const { data: lp, error: eLp } = await sb.from("lps").insert({ slug, tipo: "curadoria", nome: `Curadoria · ${nome} (busca do site)`.slice(0, 90), status: "rascunho", lead_id: leadId, hero, blocos, opcoes: { chat: false, origem: "busca_site", busca_id: b.id }, expira_em: new Date(Date.now() + 60 * 864e5).toISOString() }).select("id").single();
  if (eLp) throw eLp;
  const publicarEm = new Date(Date.now() + ESPERA_MIN * 60_000);
  await sb.from("buscas").update({ lead_id: leadId, lp_id: lp.id, status: "aguardando", publicar_em: publicarEm.toISOString(), renda_faixa: renda, entrada_faixa: entrada }).eq("id", b.id);
  await sb.from("atividades").insert({ contato_id: contatoId, negocio_id: leadId, tipo: "nota", quando: agora, titulo: "Pediu curadoria pela busca do site", corpo: `${nota}\nAceite: ${ACEITE}`, meta: { busca_id: b.id, lp_id: lp.id, imoveis: codigos } }).then(() => {}, () => {});
  const hora = publicarEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  await sb.from("notificacoes").insert({ titulo: `Curadoria automática: ${nome}`.slice(0, 80), corpo: `Sai sozinha às ${hora} se você não aprovar antes. ${codigos.length} imóveis.`.slice(0, 160), url: `/admin/?aba=lps`, chave: `busca-${b.id}`, tipo: "atencao" }).then(() => {}, () => {});
  return json({ ok: true, minutos: ESPERA_MIN, wa: waLink(b.id, nome) }, 200, o);
}
function waLink(id: string, nome: string) {
  const p = String(nome).split(/\s+/)[0];
  return `https://wa.me/${LU}?text=${encodeURIComponent(`Oi! ${p ? `Sou ${p}, fiz` : "Fiz"} a busca no site e pedi a curadoria (código ${id.slice(0, 6).toUpperCase()}).`)}`;
}

// ---------------------------------------------------------------- publicação (relógio)
async function waEnviar(para: string, conteudo: Record<string, unknown>) {
  if (!WA_TOKEN || !WA_PHONE) return { ok: false, erro: "whatsapp_nao_configurado" };
  const r = await fetch(`${GRAPH}/${WA_PHONE}/messages`, { method: "POST", headers: { Authorization: `Bearer ${WA_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: para, ...conteudo }) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { ok: true, wamid: j.messages?.[0]?.id } : { ok: false, erro: String(j.error?.message ?? r.status).slice(0, 200) };
}
async function publicar() {
  const agora = new Date().toISOString();
  const { data: fila } = await sb.from("buscas").select("id, lead_id, lp_id, publicar_em").eq("status", "aguardando").limit(20);
  const res = { publicadas: 0, enviadas: 0, puladas: 0 };
  for (const b of fila ?? []) {
    const { data: lp } = await sb.from("lps").select("id, slug, status").eq("id", b.lp_id).maybeSingle();
    if (!lp || lp.status === "arquivada") { await sb.from("buscas").update({ status: "cancelada", motivo: "pagina arquivada" }).eq("id", b.id); continue; }
    const aprovada = lp.status === "publicada";
    if (!aprovada && b.publicar_em > agora) continue;
    if (!aprovada) { await sb.from("lps").update({ status: "publicada", publicada_em: agora, atualizado_em: agora }).eq("id", lp.id); res.publicadas++; }
    const link = `${SITE}/curadoria/${lp.slug}/`;
    const { data: lead } = await sb.from("leads").select("id, nome, whatsapp, nao_contatar").eq("id", b.lead_id).maybeSingle();
    // a conversa pode ainda não estar ligada ao lead: procura também pelo número (com e sem o 9)
    const d = String(lead?.whatsapp ?? ""), sem9 = /^55\d{2}9\d{8}$/.test(d) ? d.slice(0, 4) + d.slice(5) : d;
    const { data: c1 } = await sb.from("conversas").select("id, status, canal, atualizado_em").eq("lead_id", b.lead_id).order("atualizado_em", { ascending: false }).limit(5);
    const { data: c2 } = d ? await sb.from("conversas").select("id, status, canal, atualizado_em").in("contexto->>wa_id", [d, sem9]).order("atualizado_em", { ascending: false }).limit(5) : { data: [] };
    const convs = [...(c1 ?? []), ...(c2 ?? [])];
    // Se o Anderson já está falando com a pessoa, quem manda o link é ele
    if (!lead || lead.nao_contatar || (convs ?? []).some((c: any) => c.status === "anderson")) {
      await sb.from("buscas").update({ status: "enviada", enviado_em: agora, motivo: lead?.nao_contatar ? "nao_contatar" : "anderson_conversando" }).eq("id", b.id);
      await sb.from("notificacoes").insert({ titulo: `Curadoria no ar: ${lead?.nome ?? "lead"}`.slice(0, 80), corpo: `${lead?.nao_contatar ? "A pessoa pediu para não ser contatada" : "Você já está conversando com a pessoa"}, então eu não mandei. Link: ${link}`.slice(0, 160), url: "/admin/?aba=lps", chave: `busca-env-${b.id}` }).then(() => {}, () => {});
      res.puladas++; continue;
    }
    const conv = (convs ?? []).find((c: any) => c.canal === "whatsapp");
    let dentro = false;
    if (conv) {
      const { data: ult } = await sb.from("mensagens").select("criado_em").eq("conversa_id", conv.id).eq("papel", "usuario").order("criado_em", { ascending: false }).limit(1);
      dentro = !!ult?.[0] && Date.now() - new Date(ult[0].criado_em).getTime() < 23.5 * 3600e3;
    }
    const primeiro = String(lead.nome ?? "").split(/\s+/)[0] || "";
    const texto = `${primeiro ? primeiro + ", aqui" : "Aqui"} é a Lu, do time do Anderson. A sua curadoria está pronta, com os imóveis que combinam com o que você contou na busca:\n${link}\n\nOlhe com calma e me diga qual chamou mais a sua atenção.`;
    const r = dentro ? await waEnviar(lead.whatsapp, { type: "text", text: { body: texto, preview_url: true } })
      : await waEnviar(lead.whatsapp, { type: "template", template: { name: "opcoes_curadoria", language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: primeiro || "tudo bem" }] }] } });
    if (conv && r.ok) await sb.from("mensagens").insert({ conversa_id: conv.id, papel: "assistente", conteudo: dentro ? texto : `[modelo opcoes_curadoria] Quando a pessoa responder, mande o link da curadoria: ${link}`, meta: { busca_id: b.id, wamid_saida: (r as any).wamid } }).then(() => {}, () => {});
    await sb.from("buscas").update({ status: r.ok ? "enviada" : "falhou", enviado_em: agora, motivo: r.ok ? (dentro ? "texto" : "modelo") : (r as any).erro }).eq("id", b.id);
    await sb.from("leads").update({ etapa: "curadoria_enviada", ultima_atividade: agora }).eq("id", lead.id).in("etapa", ["novo", "em_conversa", "qualificado"]);
    if (r.ok) res.enviadas++;
  }
  return res;
}

Deno.serve(async (req) => {
  const o = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(o) });
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405, o);
  let body: any = {}; try { body = await req.json(); } catch { return json({ erro: "json inválido" }, 400, o); }
  try {
    if (body.acao === "buscar") return await buscar(req, body, o);
    if (body.acao === "pedir") return await pedir(req, body, o);
    if (body.acao === "publicar") {
      const { data } = await sb.from("config").select("valor").eq("chave", "cron").maybeSingle();
      if (!data?.valor?.token || body.token !== data.valor.token) return json({ erro: "acesso negado" }, 403, o);
      return json(await publicar(), 200, o);
    }
    return json({ erro: "ação desconhecida" }, 400, o);
  } catch (e) { console.error("busca", String((e as Error).message ?? e).slice(0, 200)); return json({ erro: "Algo falhou do meu lado. Tente de novo ou fale comigo no WhatsApp." }, 500, o); }
});
