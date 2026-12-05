// Sincronização dos imóveis da Domus (parceria do Anderson) a partir do site público deles.
// Lê o sitemap e os dados de cada imóvel, cria os novos no CRM (como rascunho, até ganharem as fotos limpas do Drive)
// e mantém preço e disponibilidade em dia. Imóvel que sai do site da Domus vira "vendido" e o Anderson é avisado.
// Nunca mexe nos textos, fotos e status que o Anderson editou. Credencial: token do relógio (config.cron) ou admin.
// Dez/2026: guarda o agenciador e a ficha completa da Domus (só no admin) e publica sozinho o imóvel novo
// depois que a IA escreve os textos e as fotos ficam prontas (do Drive, sem marca; ou seladas, se o Drive não trouxer em 24 h).
import { createClient } from "npm:@supabase/supabase-js@2";
import { decode, Image } from "https://deno.land/x/imagescript@1.3.0/mod.ts";
import { realcar, tirarMarca } from "./limpar.ts";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const BASE = "https://domuscorretores.com.br";
const PREFIXO = "DM-";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const slugify = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const numero = (s: unknown) => {
  if (s === null || s === undefined || s === "") return null;
  if (typeof s === "number") return s;
  // "1.234,56" (vírgula decimal), "1.234.567" (só milhar) ou "170.61" (ponto decimal, como a Domus manda as áreas)
  let t = String(s).replace(/[^\d,.-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const limparHtml = (h: string) => String(h || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();

function tipoDe(d: any): string {
  const t = d.subtype?.type?.id ?? "", s = (d.subtype?.title ?? "").toLowerCase();
  if (t === "apartamento") return "apartamento";
  if (t === "terreno" || t === "loteamento") return "terreno";
  if (t === "chacara") return "chacara";
  if (s.startsWith("geminad")) return "casa-geminada";
  if (t === "sobrado" || s === "sobrado") return "sobrado";
  return "casa";
}
const NOME_TIPO: Record<string, string> = { casa: "Casa", "casa-geminada": "Geminado", apartamento: "Apartamento", sobrado: "Sobrado", terreno: "Terreno", chacara: "Chácara" };

/** Converte os dados públicos de um imóvel da Domus para a tabela imoveis. */
function mapear(d: any) {
  const tipo = tipoDe(d);
  const areas = d.areas ?? {}, rooms = d.rooms ?? {};
  const v = (k: string) => numero(areas[k]?.value);
  const area = tipo === "apartamento" ? (v("private_area") ?? v("primary_area") ?? v("built_area"))
    : tipo === "terreno" ? (v("total_area") ?? v("primary_area"))
    : (v("built_area") ?? v("primary_area") ?? v("private_area"));
  const terreno = tipo === "apartamento" ? null : (v("total_area") ?? (areas.primary_area?.name === "ground_total_area" ? v("primary_area") : null));
  const r = (k: string) => Number(rooms[k]?.value ?? 0) || 0;
  const quartos = r("bedroom"), suites = r("suite") || r("suites_total"), banheiros = r("bathroom"), vagas = r("garage") + r("parking");
  const bairro = d.neighborhood?.name ?? "", cidade = d.neighborhood?.city?.name ?? "Jaraguá do Sul";
  const ref = String(d.reference);
  const nome = NOME_TIPO[tipo] ?? "Imóvel";
  const partes = [quartos ? `${quartos} ${quartos > 1 ? "quartos" : "quarto"}` : "", suites ? `${suites} ${suites > 1 ? "suítes" : "suíte"}` : ""].filter(Boolean).join(", ");
  const titulo = `${nome}${partes ? ` com ${partes}` : ""} no ${bairro}`.trim();
  const ficha = [area ? `${Math.round(area)} m²` : "", partes, vagas ? `${vagas} ${vagas > 1 ? "vagas" : "vaga"}` : ""].filter(Boolean).join(" · ");
  const caracteristicas = [...(d.characteristics ?? []), ...(d.condo_characteristics ?? [])].map((c: any) => String(c.title ?? "").trim()).filter(Boolean);
  const destaques = [...new Set(caracteristicas.map((c) => c.charAt(0).toUpperCase() + c.slice(1)))].slice(0, 8);
  const fotosDomus = (d.images_extra ?? []).map((i: any) => i.file_url?.large).filter(Boolean);
  // Quem agenciou na Domus: fica só no admin (a coluna campos não é pública) para combinar visita e tirar dúvida
  const u = d.user ?? {};
  const nomeProprio = (t: string) => String(t || "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).trim();
  const agenciador = u.name ? { nome: nomeProprio(u.name), creci: u.creci ?? null, whatsapp: String(u.cellphone || u.phone || "").replace(/\D/g, "") || null, email: u.email ?? null } : null;
  const areasDomus = Object.fromEntries(Object.entries(areas).map(([k, a]: [string, any]) => [a?.name ?? k, numero(a?.value)]).filter(([, x]) => x));
  return {
    codigo: PREFIXO + ref,
    codigo_parceiro: ref,
    origem: "domus",
    slug: `${slugify(nome)}-${slugify(bairro)}-${slugify(cidade)}-dm${ref}`,
    titulo,
    resumo: `${nome} no ${bairro}, ${cidade}. ${ficha}.`.replace(/\. \./, "."),
    tipo, cidade, bairro,
    preco: numero(d.price),
    area, terreno, quartos, suites, banheiros, vagas,
    condominio: numero(d.condominium_price),
    iptu: numero(d.territorial_tax_price),
    // A Domus só marca quando aceita; ausência é "não informado" (null), nunca "não aceita"
    aceita_permuta: d.is_exchangeable ? true : null,
    aceita_financiamento: d.is_financeable ? true : null,
    destaques,
    visita_exige_proprietario: true, // imóvel de parceiro: a visita sempre é combinada antes
    campos: {
      parceria: "Domus", split_pct: 15, ref_domus: ref, link_domus: `${BASE}/imovel/${d.url}`,
      situacao: d.situation ?? null, sol: d.solar_position ?? null, descricao_domus: limparHtml(d.description).slice(0, 6000),
      fotos_domus: fotosDomus, mobiliado: d.furniture ?? null, atualizado_domus: d.updated_at_timestamp ?? null,
      agenciador, areas_domus: areasDomus, ja_financiado: d.has_finance === true, mcmv: d.is_financeable_mcmv === true,
      escriturado: d.is_deeded ?? null, esquina: d.is_corner ?? null, taxas: numero(d.taxes_price),
    },
  };
}

async function lerImovel(url: string) {
  const h = await (await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (sincronizacao parceria)" } })).text();
  const m = h.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  return JSON.parse(m[1])?.props?.initialState?.property?.data ?? null;
}

async function sincronizar(opcoes: { limite?: number } = {}) {
  const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]).filter((x) => x.includes("/imovel/"));
  if (urls.length < 20) throw new Error(`Sitemap da Domus veio com só ${urls.length} imóveis; sincronização interrompida por segurança.`);
  const lista = opcoes.limite ? urls.slice(0, opcoes.limite) : urls;
  const lidos: any[] = [];
  for (let i = 0; i < lista.length; i += 15) {
    const lote = await Promise.all(lista.slice(i, i + 15).map((u) => lerImovel(u).catch(() => null)));
    lidos.push(...lote.filter(Boolean));
  }
  const ativos = lidos.filter((d) => d.transaction === "VENDA" && d.status === "Disponível" && d.is_published !== false);
  const { data: atuais } = await sb.from("imoveis").select("id,codigo,status,preco,campos,area,terreno,banheiros,condominio,iptu").eq("origem", "domus");
  const porCodigo = new Map((atuais ?? []).map((x: any) => [x.codigo, x]));
  const res = { lidos: lidos.length, novos: 0, preco_mudou: 0, saiu: 0, voltou: 0, erros: [] as string[] };
  const avisos: string[] = [];

  for (const d of ativos) {
    const novo = mapear(d);
    const atual: any = porCodigo.get(novo.codigo);
    if (!atual) {
      // entra como rascunho e vai ao ar sozinho quando textos e fotos ficarem prontos (publicarProntos)
      const { error } = await sb.from("imoveis").insert({ ...novo, status: "rascunho", campos: { ...novo.campos, auto_publicar: true } });
      if (error) res.erros.push(`${novo.codigo}: ${error.message}`); else res.novos++;
      continue;
    }
    porCodigo.delete(novo.codigo);
    const upd: Record<string, unknown> = { campos: { ...(atual.campos ?? {}), ...novo.campos }, atualizado_em: new Date().toISOString() };
    // completa só o que está vazio na ficha; o que o Anderson preencheu fica como está
    for (const k of ["area", "terreno", "banheiros", "condominio", "iptu"] as const) if (atual[k] == null && (novo as any)[k] != null) upd[k] = (novo as any)[k];
    if (novo.preco && Number(atual.preco) !== novo.preco) {
      upd.preco = novo.preco; res.preco_mudou++;
      avisos.push(`${novo.codigo}: preço de ${Number(atual.preco).toLocaleString("pt-BR")} para ${novo.preco.toLocaleString("pt-BR")}`);
    }
    if (atual.status === "vendido" && atual.campos?.saiu_domus) { upd.status = atual.campos.status_antes ?? "rascunho"; res.voltou++; (upd.campos as any).saiu_domus = null; }
    const { error } = await sb.from("imoveis").update(upd).eq("id", atual.id);
    if (error) res.erros.push(`${novo.codigo}: ${error.message}`);
  }
  // O que sumiu do site da Domus (ou deixou de estar disponível) sai do ar aqui também
  if (!opcoes.limite) {
    for (const x of porCodigo.values() as Iterable<any>) {
      if (x.status === "vendido") continue;
      await sb.from("imoveis").update({ status: "vendido", campos: { ...(x.campos ?? {}), saiu_domus: new Date().toISOString(), status_antes: x.status }, atualizado_em: new Date().toISOString() }).eq("id", x.id);
      res.saiu++; avisos.push(`${x.codigo} saiu do site da Domus e foi tirado do ar`);
    }
  }
  if (avisos.length) {
    await sb.from("notificacoes").insert({ titulo: "Domus: mudanças nos imóveis parceiros", corpo: avisos.slice(0, 4).join(" · ") + (avisos.length > 4 ? ` e mais ${avisos.length - 4}` : ""), url: "/admin/?aba=imoveis", chave: `domus-${new Date().toISOString().slice(0, 10)}` }).then(() => {}, () => {});
  }
  await sb.from("config").upsert({ chave: "domus", valor: { ultima: new Date().toISOString(), ...res, avisos: avisos.slice(0, 30) } });
  if (!opcoes.limite) Object.assign(res, { publicacao: await publicarProntos() });
  return res;
}


// ------------------------------------------------------------------ textos com IA (mesmas regras do botão "Escrever com IA")
const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
let MODELO = Deno.env.get("CLAUDE_MODEL") ?? "";
async function modelo() {
  if (MODELO) return MODELO;
  const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01" } });
  const ids: string[] = ((await r.json()).data ?? []).map((m: { id: string }) => m.id);
  MODELO = ids.find((i) => i.includes("sonnet")) ?? ids[0];
  return MODELO;
}
const REGRAS = `Você é a copywriter de Anderson Costa, corretor de imóveis em Jaraguá do Sul (CRECI SC 68594). Escreve os textos da página de um imóvel no site dele. O jeito dele de trabalhar se chama Método Compra Segura: fatos, honestidade sobre os pontos de atenção e foco na vida de quem vai morar.

Regras inegociáveis:
- Use somente os fatos enviados (ficha e texto de referência do parceiro). Nunca invente metragem, distância, material, vista, sol, ano, reforma, marca, escola ou vizinhança.
- Nunca cite rua, número, nome de condomínio ou edifício, nome de proprietário, de corretor ou de imobiliária. Não mencione a parceria.
- Nunca use travessão (o traço longo). Use vírgula, ponto, dois-pontos ou parênteses.
- Sem clichês: imperdível, oportunidade única, no coração de, sofisticação e conforto, mais que uma casa, um estilo de vida, sonho, maravilhoso, espetacular, Imagine. Sem exclamação. Sem emoji.
- Fatos vencem adjetivos. Português do Brasil, frases curtas, tom sereno de quem conhece o imóvel.

Campos:
- titulo: tipo + diferencial concreto + bairro, até 70 caracteres. Sem preço, sem código.
- resumo: uma frase de até 110 caracteres dizendo o que o imóvel tem de mais útil para quem vai morar.
- descricao: 2 ou 3 parágrafos curtos separados por linha em branco. Não repita preço.
- destaques: 3 a 5 itens de até 6 palavras cada, cada um um fato.
- atencao: pontos de atenção honestos que decorrem dos fatos (geminado divide parede; apartamento sem elevador; vaga descoberta). Se não houver, lista vazia. Nunca invente defeito.
- perfil_ideal: uma frase sobre para quem o imóvel faz sentido.`;
const FERRAMENTA = {
  name: "textos_imovel", description: "Devolve os textos da página do imóvel.",
  input_schema: { type: "object", required: ["titulo", "resumo", "descricao", "destaques", "atencao", "perfil_ideal"], properties: {
    titulo: { type: "string" }, resumo: { type: "string" }, descricao: { type: "string" },
    destaques: { type: "array", items: { type: "string" } }, atencao: { type: "array", items: { type: "string" } }, perfil_ideal: { type: "string" } } },
};
const limpar = (s: unknown) => String(s ?? "").replace(/[ \t]*[—–][ \t]*/g, ", ").replace(/!/g, ".").trim();
/** Escreve os textos dos imóveis da Domus que ainda não têm texto próprio (preço mínimo opcional). */
async function redigir(qtd = 6, minimo = 0, codigos: string[] = []) {
  let q = sb.from("imoveis").select("id,codigo,tipo,bairro,cidade,preco,area,terreno,quartos,suites,banheiros,vagas,condominio,aceita_financiamento,aceita_permuta,destaques,campos")
    .eq("origem", "domus").neq("status", "vendido").order("preco", { ascending: false }).limit(400);
  if (minimo) q = q.gte("preco", minimo);
  if (codigos.length) q = q.in("codigo", codigos);
  const { data: todos, error: erroLista } = await q;
  if (erroLista) throw new Error(erroLista.message);
  const lista = (todos ?? []).filter((x: any) => !x.campos?.textos_ia).slice(0, qtd);
  const feitos: string[] = [], falhas: string[] = [];
  await Promise.all((lista ?? []).map(async (im: any) => {
    const ficha = { tipo: im.tipo, bairro: im.bairro, cidade: im.cidade, area_m2: im.area, terreno_m2: im.terreno, quartos: im.quartos, suites: im.suites, banheiros: im.banheiros, vagas: im.vagas,
      condominio: im.condominio, financiamento: im.aceita_financiamento ? "aceita" : "não informado no anúncio (não diga que não aceita)", permuta: im.aceita_permuta ? "aceita" : "não informado no anúncio (não diga que não aceita)", caracteristicas: (im.destaques ?? []).join("; "), situacao: im.campos?.situacao, sol: im.campos?.sol,
      mobilia: im.campos?.mobiliado ?? undefined, escriturado: im.campos?.escriturado ?? undefined, aceita_mcmv: im.campos?.mcmv ? "sim" : undefined };
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: await modelo(), max_tokens: 1500, system: REGRAS + "\n\nResponda somente chamando a ferramenta textos_imovel.", tools: [FERRAMENTA], tool_choice: { type: "auto" },
        messages: [{ role: "user", content: `Ficha:\n${JSON.stringify(ficha)}\n\nTexto de referência do parceiro (fonte dos fatos, não copie):\n${String(im.campos?.descricao_domus ?? "").slice(0, 3500)}` }] }),
    });
    const j = await r.json().catch(() => ({}));
    const t = j.content?.find((b: any) => b.type === "tool_use")?.input;
    if (!t) { falhas.push(`${im.codigo}: ${JSON.stringify(j).slice(0, 200)}`); return; }
    const { error: e2 } = await sb.from("imoveis").update({
      titulo: limpar(t.titulo).slice(0, 90), resumo: limpar(t.resumo), descricao: limpar(t.descricao),
      destaques: (t.destaques ?? []).map(limpar).filter(Boolean).slice(0, 6), atencao: (t.atencao ?? []).map(limpar).filter(Boolean),
      perfil_ideal: limpar(t.perfil_ideal), campos: { ...(im.campos ?? {}), textos_ia: new Date().toISOString() }, embedding: null, atualizado_em: new Date().toISOString(),
    }).eq("id", im.id);
    if (e2) falhas.push(`${im.codigo}: ${e2.message}`); else feitos.push(im.codigo);
  }));
  return { candidatos: lista.length, redigidos: feitos, falhas };
}

// ------------------------------------------------------------------ tratamento das fotos da Domus
// Imóvel sem fotos limpas do Drive usa as fotos da Domus. Com autorização da Domus e de quem agenciou, a marca
// d'água deles é removida (limpar.ts) e cada foto recebe o tratamento de luz e cor. Grava em imoveis/domus/<ref>/sNN.jpg.
// v3 (dez/2026): sem selo por cima; marca removida e foto tratada (antes: selo Anderson Costa cobrindo a marca).
const SELO_V = 3;
const ehDomus = (u: string) => /imagens\.tecimob\.com\.br/.test(String(u));
async function selarFoto(url: string, destino: string) {
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!r.ok) throw new Error(`foto ${r.status}`);
  let img = (await decode(new Uint8Array(await r.arrayBuffer()))) as Image;
  // lado maior até 1280 px antes de tratar (mais rápido e a marca fica com a mesma suavidade do molde)
  if (img.width >= img.height && img.width > 1280) img = img.resize(1280, Image.RESIZE_AUTO);
  else if (img.height > img.width && img.height > 1280) img = img.resize(Image.RESIZE_AUTO, 1280);
  await tirarMarca(img);
  realcar(img);
  const W = img.width, H = img.height;
  const mini = img.clone().resize(W >= H ? 720 : Image.RESIZE_AUTO, W >= H ? Image.RESIZE_AUTO : 720);
  const a = await sb.storage.from("imoveis").upload(`${destino}.jpg`, await img.encodeJPEG(80), { contentType: "image/jpeg", upsert: true, cacheControl: "604800" });
  const b = await sb.storage.from("imoveis").upload(`${destino}-p.jpg`, await mini.encodeJPEG(76), { contentType: "image/jpeg", upsert: true, cacheControl: "604800" });
  if (a.error || b.error) throw new Error((a.error ?? b.error)!.message);
  return `${URL_SB}/storage/v1/object/public/imoveis/${destino}.jpg?v=${SELO_V}`;
}
// Imóvel precisa de selo: ainda tem foto da Domus, ou foi selado numa versão antiga do selo
const precisaSelo = (x: any) => {
  if (x.campos?.selo_erro) return false;
  const f = (x.fotos ?? []) as string[];
  if (!f.length) return (x.campos?.fotos_domus ?? []).length > 0;
  if (f.some(ehDomus)) return true;
  return f.some((u) => u.includes("/imoveis/domus/")) && (x.campos?.fotos_domus ?? []).length > 0 && (x.campos?.selo_v ?? 1) < SELO_V;
};
async function selar(codigo?: string, maxFotos = 30) {
  let q = sb.from("imoveis").select("id,codigo,fotos,campos").eq("origem", "domus").neq("status", "vendido");
  q = codigo ? q.eq("codigo", codigo) : q.order("preco", { ascending: false });
  const { data } = await q.limit(codigo ? 1 : 400);
  const alvo = (data ?? []).find((x: any) => (codigo ? (x.campos?.fotos_domus ?? []).length > 0 || (x.fotos ?? []).some(ehDomus) : precisaSelo(x)));
  if (!alvo) return { pendentes: 0 };
  const atuais = (alvo.fotos ?? []) as string[];
  // Reselo só vale para imóvel que já tem fotos seladas; imóvel novo (sem fotos) usa as fotos da Domus
  const resselar = atuais.length > 0 && !atuais.some(ehDomus) && (alvo.campos?.fotos_domus ?? []).length > 0;
  const ref = alvo.campos?.ref_domus ?? alvo.codigo.replace(PREFIXO, "");
  const fd = (alvo.campos?.fotos_domus ?? []) as string[];
  // No reselo mantém a lista e a ordem que o Anderson deixou: cada sNN.jpg volta para a foto original NN da Domus
  const destinos: string[] = [];
  const origem: string[] = resselar
    ? atuais.map((u, i) => { const n = u.match(/\/imoveis\/domus\/[^/]+\/s(\d+)\.jpg/); destinos[i] = n ? `s${n[1]}` : ""; return n && fd[+n[1] - 1] ? fd[+n[1] - 1] : u; })
    : ((!atuais.length ? fd : atuais) as string[]);
  const prog: string[] = alvo.campos?.selo_feitas ?? [];
  const saida = origem.map((u, i) => (ehDomus(u) ? (prog[i] ?? null) : u));
  let feitas = 0, falhas = 0;
  for (let i = 0; i < origem.length && feitas < maxFotos; i++) {
    if (saida[i]) continue;
    try { saida[i] = await selarFoto(origem[i], `domus/${ref}/${destinos[i] || "s" + String(i + 1).padStart(2, "0")}`); feitas++; }
    catch (e) { console.error(alvo.codigo, i, e); falhas++; saida[i] = null; }
  }
  const completo = saida.every(Boolean);
  const campos = { ...(alvo.campos ?? {}) };
  if (completo) { delete campos.selo_feitas; campos.fotos_seladas = new Date().toISOString(); campos.fotos_marca_domus = false; campos.selo_v = SELO_V; }
  else { campos.selo_feitas = saida; if (falhas && !feitas) campos.selo_erro = new Date().toISOString(); }
  const upd: Record<string, unknown> = { campos, atualizado_em: new Date().toISOString() };
  // durante o reselo o site continua com as fotos antigas (mesmo endereço); a troca acontece no fim, com ?v=2
  if (completo) upd.fotos = saida;
  await sb.from("imoveis").update(upd).eq("id", alvo.id);
  return { codigo: alvo.codigo, feitas, falhas, completo, total: origem.length };
}


// ---- Conferência ao vivo antes de postar -----------------------------------------------------
// Antes de uma peça ir ao ar, confirma na página da própria Domus que o imóvel continua disponível.
// Resultado fica em criativos.dados.disponibilidade; o banco só deixa publicar com confirmação recente.
async function conferirUm(url: string): Promise<{ ok: boolean | null; motivo: string; vendido?: boolean }> {
  let r: Response;
  try { r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (sincronizacao parceria)" } }); }
  catch { return { ok: null, motivo: "Não consegui abrir o site da Domus para conferir." }; }
  if (r.status === 404 || r.status === 410) return { ok: false, vendido: true, motivo: "O anúncio saiu do site da Domus." };
  if (!r.ok) return { ok: null, motivo: `O site da Domus respondeu ${r.status}; não deu para conferir.` };
  const h = await r.text();
  const m = h.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  let d: any = null;
  try { d = m ? JSON.parse(m[1])?.props?.initialState?.property?.data ?? null : null; } catch { /* página fora do padrão */ }
  if (!d) return { ok: null, motivo: "Não consegui ler a página da Domus; confira o imóvel antes de postar." };
  if (d.transaction !== "VENDA" || d.status !== "Disponível" || d.is_published === false) return { ok: false, vendido: true, motivo: `A Domus mostra o imóvel como "${d.status ?? "indisponível"}".` };
  return { ok: true, motivo: "Disponível na Domus." };
}

async function conferirAgendados(body: Record<string, any>) {
  const agora = Date.now();
  let q = sb.from("criativos").select("id,imovel_codigo,dados,status,agendado_para").in("status", ["agendado", "rascunho", "erro"]);
  if (body.criativo_id) q = q.eq("id", String(body.criativo_id));
  else q = q.lte("agendado_para", new Date(agora + Number(body.horas ?? 4) * 3600_000).toISOString()).gte("agendado_para", new Date(agora - 86400_000).toISOString());
  const { data: pecas } = await q.limit(40);
  const porImovel = new Map<string, any[]>();
  for (const c of pecas ?? []) {
    const cods = new Set<string>([c.imovel_codigo, ...((Array.isArray(c.dados?.imoveis) ? c.dados.imoveis : []).map((x: any) => typeof x === "string" ? x : x?.codigo ?? x?.imovel_codigo))]);
    for (const k of cods) if (typeof k === "string" && k.startsWith(PREFIXO)) porImovel.set(k, [...(porImovel.get(k) ?? []), c]);
  }
  if (body.ads) {
    // anúncios ativos: confere também os imóveis anunciados (código no nome do anúncio)
    const { data: ads } = await sb.from("ads_entidades").select("nome").eq("nivel", "anuncio").eq("status_efetivo", "ACTIVE");
    for (const a of ads ?? []) { const k = String(a.nome ?? "").match(/DM-\d+/)?.[0]; if (k && !porImovel.has(k)) porImovel.set(k, []); }
  }
  const res: Record<string, string> = {};
  for (const [codigo, lista] of porImovel) {
    const { data: im } = await sb.from("imoveis").select("id,status,campos").eq("codigo", codigo).maybeSingle();
    const link = im?.campos?.link_domus;
    const r = link ? await conferirUm(link) : { ok: null, motivo: "Imóvel sem link da Domus para conferir." };
    if (r.vendido && im && im.status !== "vendido") {
      await sb.from("imoveis").update({ status: "vendido", campos: { ...(im.campos ?? {}), saiu_domus: new Date().toISOString(), status_antes: im.status }, atualizado_em: new Date().toISOString() }).eq("id", im.id);
    }
    for (const c of lista) {
      const ant = c.dados?.disponibilidade;
      const recente = ant && Date.now() - new Date(ant.conferida_em).getTime() < 60_000;
      const pior = recente && (ant.ok === false || (ant.ok === null && r.ok === true));
      const nova = pior ? ant : { conferida_em: new Date().toISOString(), ok: r.ok, motivo: `${codigo}: ${r.motivo}` };
      c.dados = { ...(c.dados ?? {}), disponibilidade: nova };
      await sb.from("criativos").update({ dados: c.dados }).eq("id", c.id);
    }
    res[codigo] = r.ok === true ? "ok" : r.ok === false ? "indisponível" : "não confirmado";
  }
  await sb.rpc("guardar_publicacoes");
  return { conferidos: porImovel.size, resultado: res };
}

// ------------------------------------------------------------------ publicação automática dos imóveis novos
// Vai ao ar quando: a IA já escreveu os textos, não sobrou foto com a marca da Domus e
// (as fotos limpas do Drive chegaram, ou passaram 24 h sem pasta no Drive e as fotos estão seladas com a marca do Anderson).
// Quando o Drive trouxer as fotos depois, a função drive troca a galeria sozinha.
const ESPERA_DRIVE_H = 24;
// Mesmo imóvel no ar com outro código: quartos iguais, preço até 3% de diferença e área até 2% (ou bairro igual quando falta área)
async function duplicadoDe(id: string): Promise<string | null> {
  const { data: x } = await sb.from("imoveis").select("id,codigo,quartos,area,preco,bairro").eq("id", id).single();
  if (!x?.preco) return null;
  const { data: outros } = await sb.from("imoveis").select("codigo,quartos,area,preco,bairro")
    .in("status", ["disponivel", "reservado"]).neq("id", id).gte("preco", x.preco * 0.97).lte("preco", x.preco * 1.03);
  const norm = (b: string) => String(b || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  for (const o of outros ?? []) {
    if ((o.quartos ?? 0) !== (x.quartos ?? 0)) continue;
    const mesmaArea = x.area && o.area ? Math.abs(Number(o.area) - Number(x.area)) <= Number(x.area) * 0.02 : norm(o.bairro) === norm(x.bairro);
    if (mesmaArea) return o.codigo;
  }
  return null;
}
async function publicarProntos() {
  const { data } = await sb.from("imoveis").select("id,codigo,titulo,fotos,campos,criado_em").eq("origem", "domus").eq("status", "rascunho").limit(60);
  const fila = (data ?? []).filter((x: any) => x.campos?.auto_publicar);
  const semTexto = fila.filter((x: any) => !x.campos?.textos_ia).map((x: any) => x.codigo);
  let redigidos: string[] = [];
  if (semTexto.length) redigidos = (await redigir(6, 0, semTexto.slice(0, 6))).redigidos;
  const { data: atual } = fila.length ? await sb.from("imoveis").select("id,codigo,titulo,fotos,campos,criado_em,status").in("id", fila.map((x: any) => x.id)) : { data: [] };
  const publicados: string[] = [], esperando: string[] = [], duplicados: string[] = [];
  for (const x of (atual ?? []) as any[]) {
    const fotos = (x.fotos ?? []) as string[];
    const fotosProntas = fotos.length > 0 && !fotos.some(ehDomus);
    const doDrive = !!x.campos?.fotos_drive;
    const passou = Date.now() - Date.parse(x.criado_em) > ESPERA_DRIVE_H * 3600_000;
    if (x.status !== "rascunho" || !x.campos?.textos_ia || !fotosProntas || !(doDrive || passou)) { esperando.push(x.codigo); continue; }
    // nunca publica duplicado: mesmo imóvel já no ar (inclusive captação do Rafael Sartori ou do Anderson com outro código)
    const dup = await duplicadoDe(x.id);
    if (dup) {
      await sb.from("imoveis").update({ campos: { ...x.campos, auto_publicar: false, possivel_duplicado: dup }, atualizado_em: new Date().toISOString() }).eq("id", x.id);
      duplicados.push(`${x.codigo} parece o ${dup}`); continue;
    }
    const campos = { ...x.campos, auto_publicar: false, publicado_auto: new Date().toISOString(), fotos_origem: doDrive ? "drive" : "seladas" };
    const { error } = await sb.from("imoveis").update({ status: "disponivel", campos, atualizado_em: new Date().toISOString() }).eq("id", x.id).eq("status", "rascunho");
    if (!error) publicados.push(`${x.codigo}${doDrive ? "" : " (fotos com selo, sem pasta no Drive)"}`);
  }
  if (publicados.length) {
    await sb.from("notificacoes").insert({ titulo: `Domus: ${publicados.length} imóve${publicados.length > 1 ? "is" : "l"} novo${publicados.length > 1 ? "s" : ""} no site`, corpo: publicados.slice(0, 5).join(" · ") + (publicados.length > 5 ? ` e mais ${publicados.length - 5}` : "") + ". Textos escritos pela IA; revise e oculte se quiser.", url: "/admin/?aba=imoveis", chave: `domus-pub-${publicados.join(",").slice(0, 60)}` }).then(() => {}, () => {});
  }
  if (duplicados.length) {
    await sb.from("notificacoes").insert({ titulo: "Domus: imóvel novo parece duplicado", corpo: duplicados.slice(0, 5).join(" · ") + ". Ficou em rascunho; confira e publique se não for o mesmo.", url: "/admin/?aba=imoveis", chave: `domus-dup-${duplicados.join(",").slice(0, 60)}` }).then(() => {}, () => {});
  }
  return { publicados, esperando, redigidos, duplicados };
}

async function autorizado(req: Request, body: Record<string, any>) {
  const { data } = await sb.from("config").select("valor").eq("chave", "cron").maybeSingle();
  if (data?.valor?.token && body.token === data.valor.token) return true;
  const auth = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!auth) return false;
  const u = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${auth}` } }, auth: { persistSession: false } });
  const { data: ok } = await u.rpc("eh_admin");
  return ok === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: { "Access-Control-Allow-Origin": "https://andersoncostaimoveis.com.br", "Access-Control-Allow-Headers": "content-type, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" } });
  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { /* vazio */ }
  if (!(await autorizado(req, body))) return json({ erro: "acesso negado" }, 403);
  try {
    if (body.acao === "selar") return json(await selar(body.codigo, Number(body.max ?? 30)));
    if (body.acao === "conferir") return json(await conferirAgendados(body));
    if (body.acao === "redigir") return json(await redigir(Number(body.qtd ?? 6), Number(body.minimo ?? 0), Array.isArray(body.codigos) ? body.codigos.map(String) : []));
    if (body.acao === "publicar") return json(await publicarProntos());
    return json(await sincronizar({ limite: body.limite }));
  }
  catch (e) { console.error(e); return json({ erro: (e as Error).message }, 200); }
});
