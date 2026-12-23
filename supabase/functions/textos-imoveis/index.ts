// Textos públicos dos imóveis (site, LPs, Lu): só pontos positivos, na voz do Anderson.
// 2026-12-21: regra do Anderson, nada negativo no texto público (cria barreira e objeção que nem existe).
// Ressalvas ficam em "atencao", que é nota interna do admin e não aparece no site.
// - acao padrão: escreve os textos de quem ainda não tem a versão 2 (cron de hora em hora, inclui imóvel novo da Domus);
// - refazer: true reescreve mesmo quem já tem.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const VERSAO = "v2-positivo";
let MODELO = Deno.env.get("CLAUDE_MODEL") ?? "";
async function modelo() {
  if (MODELO) return MODELO;
  const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01" } });
  const ids: string[] = ((await r.json()).data ?? []).map((m: { id: string }) => m.id);
  MODELO = ids.find((i) => i.includes("sonnet")) ?? ids[0];
  return MODELO;
}

const REGRAS = `Você é a copywriter de Anderson Costa, corretor de imóveis em Jaraguá do Sul (CRECI SC 68594). Escreve os textos públicos da página de um imóvel no site dele. O jeito dele de trabalhar se chama Método Compra Segura: fatos concretos e foco na vida de quem vai morar.

Regra principal do Anderson: o texto público mostra só o que o imóvel tem de bom. Qualquer ressalva cria uma barreira e pode gerar objeção que nem existiria; ele trata esses detalhes pessoalmente na conversa com o interessado.

Regras inegociáveis:
- Use somente os fatos enviados (ficha e textos de referência). Nunca invente metragem, distância, material, vista, sol, ano, reforma, marca, escola, comércio ou vizinhança.
- Só pontos positivos em titulo, resumo, descricao e destaques. Nunca escreva o que o imóvel não tem, o que falta ou o que não foi informado. Proibido, por exemplo: "não há permuta", "não aceita", "não tem suíte", "banheiro único", "sem elevador", "sem condomínio informado", "vaga descoberta", "não informado", "não está averbado", "documentação", "escritura", "pontos de atenção", "vale conferir", "a visita ajuda a conferir", "usado". Se um fato só tem leitura negativa, deixe de fora.
- Ausência de taxa pode ser dita de forma positiva só quando é vantagem clara: "sem taxa de condomínio" em casa é permitido; nunca para apartamento.
- Não diminua o imóvel: evite "enxuto", "compacto", "pequeno", "família pequena", "simples", "básico", "modesto".
- Financiamento: cite só se a ficha diz que aceita, no máximo uma vez e de forma natural. Permuta: só se aceita. Nunca termine o texto com frase burocrática do tipo "O imóvel aceita financiamento. Não há permuta."
- Abra pelo diferencial mais concreto deste imóvel (mobiliado, esquina, terreno grande, piscina, suíte com closet, pronto para morar, perto de algo citado na referência). Nunca abra com "Localizado no bairro", "Este imóvel" ou "Se você procura".
- Nunca cite rua, número, nome de condomínio ou edifício, nome de proprietário, de corretor ou de imobiliária. Não mencione parceria nem código do imóvel.
- Nunca use travessão (o traço longo). Use vírgula, ponto, dois-pontos ou parênteses.
- Sem clichês: imperdível, oportunidade única, no coração de, sofisticação e conforto, mais que uma casa, um estilo de vida, sonho, maravilhoso, espetacular, aconchegante, Imagine. Sem exclamação. Sem emoji.
- Fatos vencem adjetivos. Português do Brasil, frases curtas, tom sereno e cordial de quem conhece o imóvel, como se o Anderson estivesse mostrando a casa.

Campos:
- titulo: tipo + diferencial concreto + bairro, até 70 caracteres. Sem preço, sem código.
- resumo: uma frase de até 110 caracteres com o que o imóvel tem de mais útil para quem vai morar.
- descricao: 2 ou 3 parágrafos curtos separados por linha em branco, só pontos positivos. Não repita o preço.
- destaques: 3 a 5 itens de até 6 palavras cada, cada um um fato positivo.
- atencao: notas internas para o Anderson (nunca vão ao site): ressalvas que decorrem dos fatos. Se não houver, lista vazia. Nunca invente defeito.
- perfil_ideal: uma frase sobre para quem o imóvel faz sentido.`;

const FERRAMENTA = {
  name: "textos_imovel", description: "Devolve os textos da página do imóvel.",
  input_schema: { type: "object", required: ["titulo", "resumo", "descricao", "destaques", "atencao", "perfil_ideal"], properties: {
    titulo: { type: "string" }, resumo: { type: "string" }, descricao: { type: "string" },
    destaques: { type: "array", items: { type: "string" } }, atencao: { type: "array", items: { type: "string" } }, perfil_ideal: { type: "string" } } },
};

// Rede de segurança: se escapar algo negativo, pede de novo (uma vez) e, se insistir, não grava
const PROIBIDO = /\bn[aã]o (h[aá]|tem|possui|aceita|est[aá] averbad|informad)|\bsem (su[ií]te|elevador|vaga|garagem|permuta)|banheiro [uú]nico|descobert|aten[cç][aã]o|vale conferir|ajuda a conferir|averba|escritura|documenta[cç][aã]o|\benxut|\bcompact|fam[ií]lia pequena|\bsimples\b|\bb[aá]sic|\busad[oa]\b|imperd[ií]vel|oportunidade [uú]nica|no cora[cç][aã]o d|aconchegante|[—–!]/i;
const limpar = (s: unknown) => String(s ?? "").replace(/[ \t]*[—–][ \t]*/g, ", ").replace(/!/g, ".").trim();
const publico = (t: any) => [t.titulo, t.resumo, t.descricao, ...(t.destaques ?? [])].join("\n");

async function pedir(conteudo: string, extra = "") {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: await modelo(), max_tokens: 1500, system: [{ type: "text", text: REGRAS + "\n\nResponda somente chamando a ferramenta textos_imovel.", cache_control: { type: "ephemeral" } }],
      tools: [FERRAMENTA], tool_choice: { type: "auto" }, messages: [{ role: "user", content: conteudo + extra }] }),
  });
  const j = await r.json().catch(() => ({}));
  return { t: j.content?.find((b: any) => b.type === "tool_use")?.input, j };
}

async function redigir(im: any) {
  const c = im.campos ?? {};
  const sim = (v: unknown) => (v ? "aceita" : undefined);
  const ficha = {
    tipo: im.tipo, bairro: im.bairro, cidade: im.cidade, area_m2: im.area, terreno_m2: im.terreno, quartos: im.quartos, suites: im.suites || undefined,
    banheiros: im.banheiros, vagas: im.vagas || undefined, condominio: im.condominio || undefined, financiamento: sim(im.aceita_financiamento), permuta: sim(im.aceita_permuta),
    situacao: c.situacao ?? undefined, sol: c.sol ?? undefined, mobilia: c.mobiliado ?? undefined, esquina: c.esquina ? "sim" : undefined, aceita_mcmv: c.mcmv ? "sim" : undefined,
    caracteristicas_do_cadastro: (im.destaques ?? []).join("; "),
  };
  const refParceiro = String(c.descricao_domus ?? "").slice(0, 3500);
  const refAtual = String(im.descricao ?? "").slice(0, 2500);
  const conteudo = `Ficha:\n${JSON.stringify(ficha)}\n\n` +
    (refParceiro ? `Texto de referência do parceiro (fonte dos fatos, não copie):\n${refParceiro}\n\n` : "") +
    (refAtual ? `Texto atual do site (fonte de fatos; reescreva do zero seguindo as regras, sem nada negativo):\n${refAtual}\n` : "");
  let { t, j } = await pedir(conteudo);
  if (t && PROIBIDO.test(publico(t))) {
    const achado = publico(t).match(PROIBIDO)?.[0];
    ({ t, j } = await pedir(conteudo, `\n\nAtenção: na tentativa anterior apareceu "${achado}", que é proibido. Reescreva tudo só com pontos positivos.`));
  }
  if (!t) return `${im.codigo}: sem resposta ${JSON.stringify(j).slice(0, 160)}`;
  const tt = { titulo: limpar(t.titulo).slice(0, 90), resumo: limpar(t.resumo), descricao: limpar(t.descricao), destaques: (t.destaques ?? []).map(limpar).filter(Boolean).slice(0, 5) };
  if (PROIBIDO.test(publico(tt))) return `${im.codigo}: insistiu em "${publico(tt).match(PROIBIDO)?.[0]}"`;
  const { error } = await sb.from("imoveis").update({
    ...tt, atencao: (t.atencao ?? []).map(limpar).filter(Boolean), perfil_ideal: limpar(t.perfil_ideal),
    campos: { ...c, textos_ia: new Date().toISOString(), textos_versao: VERSAO, ...(im.descricao ? { descricao_antes_v2: c.descricao_antes_v2 ?? im.descricao } : {}) },
    embedding: null, atualizado_em: new Date().toISOString(),
  }).eq("id", im.id);
  return error ? `${im.codigo}: ${error.message}` : null;
}

async function lote(qtd: number, codigos: string[], refazer: boolean) {
  let q = sb.from("imoveis").select("id,codigo,tipo,bairro,cidade,preco,area,terreno,quartos,suites,banheiros,vagas,condominio,aceita_financiamento,aceita_permuta,destaques,descricao,campos,origem")
    .in("status", ["disponivel", "rascunho", "oculto", "reservado"]).in("origem", ["domus", "sartori"]).order("preco", { ascending: false }).limit(500);
  if (codigos.length) q = q.in("codigo", codigos);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const lista = (data ?? []).filter((x: any) => refazer || x.campos?.textos_versao !== VERSAO).slice(0, qtd);
  const falhas = (await Promise.all(lista.map((im) => redigir(im).catch((e) => `${im.codigo}: ${e}`)))).filter(Boolean);
  const { count } = await sb.from("imoveis").select("id", { count: "exact", head: true }).in("status", ["disponivel", "rascunho", "oculto", "reservado"])
    .in("origem", ["domus", "sartori"]).or(`campos->>textos_versao.is.null,campos->>textos_versao.neq.${VERSAO}`);
  return { feitos: lista.length - falhas.length, falhas, faltam: count };
}

Deno.serve(async (req) => {
  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { /* vazio */ }
  const { data } = await sb.from("config").select("valor").eq("chave", "cron").maybeSingle();
  if (!data?.valor?.token || body.token !== data.valor.token) return Response.json({ erro: "acesso negado" }, { status: 403 });
  try {
    const qtd = Math.min(Number(body.qtd ?? 4), 10);
    return Response.json(await lote(qtd, Array.isArray(body.codigos) ? body.codigos.map(String) : [], body.refazer === true));
  } catch (e) { return Response.json({ erro: String(e) }); }
});
