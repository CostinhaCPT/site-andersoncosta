// API pública de imóveis, somente leitura, para o Crédito Expresso PRO e outras integrações.
// Lê só a view api_imoveis_publicos (imóveis disponíveis, lista fechada de campos públicos);
// o banco continua sendo a única fonte e nada é gravado além do contador de requisições. Documentação: docs/API-INTEGRACAO-CREDITO-EXPRESSO.md
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const srv = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const SITE = "https://andersoncostaimoveis.com.br";
const VERSAO = "1.0.0";
const LIMITE_MIN = Number(Deno.env.get("API_LIMITE_MIN") ?? 60);
const ORIGENS = new Set(
  (Deno.env.get("API_ORIGENS") ?? "https://magenta-meerkat-614e09.netlify.app,https://andersoncostaimoveis.com.br")
    .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean),
);
const POR_PAGINA_PADRAO = 20, POR_PAGINA_MAX = 50, CACHE_S = 60;

const COLS = "codigo,slug,titulo,resumo,descricao,destaques,tipo,cidade,cidade_slug,bairro,bairro_slug,preco,preco_sob_consulta,condominio,iptu,area,terreno,quartos,suites,banheiros,vagas,aceita_financiamento,aceita_permuta,situacao,mobiliado,fotos,video,atualizado_em";
const COLS_LISTA = COLS.replace("descricao,", "");

const TIPOS: Record<string, string> = { casa: "Casa", "casa-geminada": "Geminado", apartamento: "Apartamento", cobertura: "Cobertura", sobrado: "Sobrado", terreno: "Terreno", chacara: "Chácara" };
// Todas as cidades atendidas ficam em SC; o banco não grava o estado
const ESTADO: Record<string, string> = { "jaragua-do-sul": "SC", guaramirim: "SC", corupa: "SC", schroeder: "SC", "sao-bento-do-sul": "SC", "barra-velha": "SC", pomerode: "SC", joinville: "SC", "massaranduba": "SC", itapema: "SC", "porto-belo": "SC", "balneario-camboriu": "SC", "balneario-picarras": "SC", penha: "SC" };
// Condição padronizada a partir do campo "situação" do cadastro
const CONDICAO: Record<string, string[]> = {
  na_planta: ["Na planta", "Lançamento"],
  em_construcao: ["Em construção"],
  novo: ["Novo"],
  pronto_para_morar: ["Pronto para morar"],
  usado: ["Usado", "Seminovo", "Reformado"],
  terreno_pronto_para_construir: ["Pronto para construir"],
};
const condicaoDe = (s: string | null) => (s ? Object.entries(CONDICAO).find(([, v]) => v.includes(s))?.[0] ?? null : null);
const ORDENS: Record<string, [string, boolean]> = {
  preco_asc: ["preco", true], preco_desc: ["preco", false],
  atualizado_desc: ["atualizado_em", false], atualizado_asc: ["atualizado_em", true],
};

// ---------- respostas ----------
function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin");
  const h: Record<string, string> = { Vary: "Origin" };
  if (o && ORIGENS.has(o)) {
    h["Access-Control-Allow-Origin"] = o;
    h["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
    h["Access-Control-Expose-Headers"] = "X-Total-Count, Retry-After";
  }
  return h;
}
const json = (req: Request, status: number, corpo: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": status === 200 ? `public, max-age=${CACHE_S}` : "no-store",
      ...cors(req), ...extra,
    },
  });
const erro = (req: Request, status: number, codigo: string, mensagem: string, extra: Record<string, string> = {}) =>
  json(req, status, { erro: { codigo, mensagem } }, extra);

// ---------- normalização ----------
const MIN = new Set(["de", "do", "da", "dos", "das", "e"]);
const nomeBairro = (s: string | null) => {
  const t = String(s ?? "").trim();
  if (!t || t !== t.toUpperCase() || (/\d/.test(t) && t.length < 4)) return t || null;
  return t.toLowerCase().split(/\s+/).map((w, k) => (k && MIN.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
};
const absoluta = (u: unknown) => {
  const s = String(u ?? "").trim();
  if (!s) return null;
  if (s.startsWith("https://")) return s;
  if (s.startsWith("http://")) return "https://" + s.slice(7);
  if (s.startsWith("/")) return SITE + s;
  return null;
};
// Versão leve (mesma usada nos cards do site): sufixo -p antes da extensão
const leve = (u: string) => u.replace(/\.(webp|jpe?g)(\?[^#]*)?$/i, "-p.$1$2");
const imagem = (u: string, ordem: number) => ({ ordem, url: u, url_leve: leve(u), formato: /\.webp(\?|$)/i.test(u) ? "webp" : "jpeg" });
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

function montar(m: any, completo: boolean) {
  const fotos = (Array.isArray(m.fotos) ? m.fotos : []).map(absoluta).filter(Boolean) as string[];
  const imgs = fotos.map((u, k) => imagem(u, k + 1));
  const base: Record<string, unknown> = {
    id: m.codigo,
    codigo: m.codigo,
    slug: m.slug,
    titulo: m.titulo,
    resumo: m.resumo || null,
    ...(completo ? { descricao: m.descricao || null } : {}),
    url: `${SITE}/imovel/${m.slug}/`,
    tipo: m.tipo,
    tipo_nome: TIPOS[m.tipo] ?? m.tipo,
    finalidade: "venda",
    condicao: condicaoDe(m.situacao),
    situacao: m.situacao ?? null,
    mobiliado: m.mobiliado ?? null,
    status: "disponivel",
    cidade: m.cidade,
    cidade_slug: m.cidade_slug,
    bairro: nomeBairro(m.bairro),
    bairro_slug: m.bairro_slug,
    estado: ESTADO[m.cidade_slug] ?? null,
    valores: {
      moeda: "BRL",
      venda: num(m.preco),
      sob_consulta: !!m.preco_sob_consulta,
      locacao: null,
      condominio: num(m.condominio),
      iptu: num(m.iptu),
    },
    areas: { unidade: "m2", privativa: num(m.area), terreno: num(m.terreno), total: null },
    dormitorios: m.quartos ?? null,
    suites: m.suites ?? null,
    banheiros: m.banheiros ?? null,
    vagas: m.vagas ?? null,
    imagem_principal: imgs[0] ?? null,
    total_imagens: imgs.length,
    caracteristicas: Array.isArray(m.destaques) ? m.destaques : [],
    condicoes_comerciais: { aceita_financiamento: m.aceita_financiamento ?? null, aceita_permuta: m.aceita_permuta ?? null },
    empreendimento: null,
    previsao_entrega: null,
    atualizado_em: m.atualizado_em,
  };
  if (completo) {
    base.imagens = imgs;
    base.video = m.video || null;
  }
  return base;
}

// ---------- validação ----------
class Invalido extends Error {}
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CODIGO = /^([a-z]{2,4})-?(\d{1,6})$/i;
function inteiro(v: string | null, nome: string, min: number, max: number) {
  if (v === null || v === "") return null;
  if (!/^\d{1,9}$/.test(v)) throw new Invalido(`"${nome}" precisa ser um número inteiro.`);
  const n = Number(v);
  if (n < min || n > max) throw new Invalido(`"${nome}" fora do intervalo ${min} a ${max}.`);
  return n;
}
function listaSlugs(v: string | null, nome: string) {
  if (!v) return null;
  const itens = v.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!itens.length || itens.length > 20 || itens.some((s) => s.length > 60 || !SLUG.test(s))) throw new Invalido(`"${nome}" aceita até 20 slugs separados por vírgula (ex.: jaragua-do-sul).`);
  return itens;
}
const PARAMS_LISTA = new Set(["cidade", "bairro", "tipo", "condicao", "finalidade", "disponibilidade", "preco_min", "preco_max", "dormitorios_min", "vagas_min", "area_min", "q", "ordenar", "pagina", "por_pagina"]);

async function listar(req: Request, p: URLSearchParams) {
  for (const k of p.keys()) if (!PARAMS_LISTA.has(k)) throw new Invalido(`Parâmetro desconhecido: "${k}".`);
  const fin = p.get("finalidade");
  if (fin && fin !== "venda") return json(req, 200, { dados: [], paginacao: { pagina: 1, por_pagina: 0, total: 0, total_paginas: 0 }, aviso: "Só há imóveis à venda no cadastro." });
  const disp = p.get("disponibilidade");
  if (disp && disp !== "disponivel") throw new Invalido(`"disponibilidade" só aceita "disponivel".`);
  const pagina = inteiro(p.get("pagina"), "pagina", 1, 1000) ?? 1;
  const porPagina = inteiro(p.get("por_pagina"), "por_pagina", 1, POR_PAGINA_MAX) ?? POR_PAGINA_PADRAO;
  const ordenar = p.get("ordenar") ?? "preco_asc";
  if (!ORDENS[ordenar]) throw new Invalido(`"ordenar" aceita: ${Object.keys(ORDENS).join(", ")}.`);
  const precoMin = inteiro(p.get("preco_min"), "preco_min", 0, 100_000_000);
  const precoMax = inteiro(p.get("preco_max"), "preco_max", 0, 100_000_000);
  if (precoMin !== null && precoMax !== null && precoMin > precoMax) throw new Invalido(`"preco_min" maior que "preco_max".`);
  const cidades = listaSlugs(p.get("cidade"), "cidade");
  const bairros = listaSlugs(p.get("bairro"), "bairro");
  const tipos = listaSlugs(p.get("tipo"), "tipo");
  if (tipos?.some((t) => !TIPOS[t])) throw new Invalido(`"tipo" aceita: ${Object.keys(TIPOS).join(", ")}.`);
  const conds = listaSlugs(p.get("condicao")?.replace(/_/g, "-") ?? null, "condicao")?.map((c) => c.replace(/-/g, "_"));
  if (conds?.some((c) => !CONDICAO[c])) throw new Invalido(`"condicao" aceita: ${Object.keys(CONDICAO).join(", ")}.`);
  const qBruto = (p.get("q") ?? "").trim();
  if (qBruto.length > 60) throw new Invalido(`"q" aceita até 60 caracteres.`);
  // Só letras, números, espaço e hífen: evita injeção na sintaxe de filtro do PostgREST
  const q = qBruto.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();

  let c = srv.from("api_imoveis_publicos").select(COLS_LISTA, { count: "exact" });
  if (cidades) c = c.in("cidade_slug", cidades);
  if (bairros) c = c.in("bairro_slug", bairros);
  if (tipos) c = c.in("tipo", tipos);
  if (conds) c = c.in("situacao", conds.flatMap((k) => CONDICAO[k]));
  if (precoMin !== null) c = c.gte("preco", precoMin);
  if (precoMax !== null) c = c.lte("preco", precoMax);
  const dorm = inteiro(p.get("dormitorios_min"), "dormitorios_min", 0, 20);
  const vagas = inteiro(p.get("vagas_min"), "vagas_min", 0, 20);
  const area = inteiro(p.get("area_min"), "area_min", 0, 100_000);
  if (dorm !== null) c = c.gte("quartos", dorm);
  if (vagas !== null) c = c.gte("vagas", vagas);
  if (area !== null) c = c.gte("area", area);
  if (q) {
    const cod = q.replace(/\s/g, "").match(CODIGO);
    const termo = `*${q}*`;
    c = c.or(cod ? `codigo.eq.${cod[1].toUpperCase()}-${cod[2]},titulo.ilike.${termo}` : `titulo.ilike.${termo},bairro.ilike.${termo},codigo.ilike.${termo}`);
  }
  const [col, asc] = ORDENS[ordenar];
  c = c.order(col, { ascending: asc, nullsFirst: false }).order("codigo", { ascending: true });
  const de = (pagina - 1) * porPagina;
  const { data, error, count } = await c.range(de, de + porPagina - 1);
  if (error) {
    if (error.code === "PGRST103") return json(req, 200, { dados: [], paginacao: { pagina, por_pagina: porPagina, total: count ?? 0, total_paginas: Math.ceil((count ?? 0) / porPagina) } });
    throw error;
  }
  const total = count ?? 0;
  return json(req, 200, {
    dados: (data ?? []).map((m) => montar(m, false)),
    paginacao: { pagina, por_pagina: porPagina, total, total_paginas: Math.ceil(total / porPagina) },
  }, { "X-Total-Count": String(total) });
}

async function buscarUm(chave: string) {
  const k = chave.trim().toLowerCase();
  const cod = k.match(CODIGO);
  if (cod) {
    const { data, error } = await srv.from("api_imoveis_publicos").select(COLS).eq("codigo", `${cod[1].toUpperCase()}-${cod[2]}`).maybeSingle();
    if (error) throw error;
    if (data) return data;
  }
  if (k.length > 160 || !SLUG.test(k)) throw new Invalido("Informe um código (ex.: DM-330) ou um slug válido.");
  const { data, error } = await srv.from("api_imoveis_publicos").select(COLS).eq("slug", k).maybeSingle();
  if (error) throw error;
  return data;
}

async function detalhe(req: Request, chave: string) {
  const m = await buscarUm(decodeURIComponent(chave));
  if (!m) return erro(req, 404, "nao_encontrado", "Imóvel não encontrado ou não está disponível.");
  return json(req, 200, { dados: montar(m, true) });
}

// Só aceita endereços do próprio site; nenhuma requisição é feita para a URL recebida
async function resolver(req: Request, p: URLSearchParams) {
  const bruto = p.get("url") ?? "";
  if (!bruto || bruto.length > 500) throw new Invalido(`Informe "url" com o endereço do anúncio (até 500 caracteres).`);
  let u: URL;
  try { u = new URL(bruto.trim()); } catch { throw new Invalido("URL inválida."); }
  if (!["https:", "http:"].includes(u.protocol) || !["andersoncostaimoveis.com.br", "www.andersoncostaimoveis.com.br"].includes(u.hostname) || u.port || u.username || u.password) {
    return erro(req, 422, "dominio_nao_permitido", "Só são aceitos endereços de andersoncostaimoveis.com.br.");
  }
  const m = u.pathname.match(/^\/imovel\/([a-z0-9-]{3,160})\/?$/);
  if (!m) return erro(req, 422, "url_nao_e_imovel", "O endereço não é de um imóvel (formato esperado: /imovel/{slug}/).");
  return detalhe(req, m[1]);
}

async function filtros(req: Request) {
  const { data, error } = await srv.from("api_imoveis_publicos").select("cidade,cidade_slug,bairro,bairro_slug,tipo,situacao,preco").limit(5000);
  if (error) throw error;
  const cid = new Map<string, any>(), bai = new Map<string, any>(), tip = new Map<string, number>(), con = new Map<string, number>();
  let min: number | null = null, max: number | null = null;
  for (const r of data ?? []) {
    const c = cid.get(r.cidade_slug) ?? { slug: r.cidade_slug, nome: r.cidade, estado: ESTADO[r.cidade_slug] ?? null, total: 0 };
    c.total++; cid.set(r.cidade_slug, c);
    const kb = r.cidade_slug + "|" + r.bairro_slug;
    const b = bai.get(kb) ?? { slug: r.bairro_slug, nome: nomeBairro(r.bairro), cidade_slug: r.cidade_slug, total: 0 };
    b.total++; bai.set(kb, b);
    tip.set(r.tipo, (tip.get(r.tipo) ?? 0) + 1);
    const cd = condicaoDe(r.situacao); if (cd) con.set(cd, (con.get(cd) ?? 0) + 1);
    const pr = num(r.preco);
    if (pr !== null) { min = min === null ? pr : Math.min(min, pr); max = max === null ? pr : Math.max(max, pr); }
  }
  const ord = (a: any, b: any) => b.total - a.total;
  return json(req, 200, {
    dados: {
      cidades: [...cid.values()].sort(ord),
      bairros: [...bai.values()].sort(ord),
      tipos: [...tip.entries()].map(([slug, total]) => ({ slug, nome: TIPOS[slug] ?? slug, total })).sort(ord),
      condicoes: [...con.entries()].map(([slug, total]) => ({ slug, total })).sort(ord),
      finalidades: [{ slug: "venda", total: data?.length ?? 0 }],
      preco: { moeda: "BRL", minimo: min, maximo: max },
      ordenacoes: Object.keys(ORDENS),
      total_imoveis: data?.length ?? 0,
    },
  });
}

async function hashIp(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "sem-ip";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("api-imoveis|" + ip));
  return "ip:" + [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "GET" && req.method !== "HEAD") return erro(req, 405, "metodo_nao_permitido", "A API é somente leitura (GET).", { Allow: "GET, OPTIONS" });

  const u = new URL(req.url);
  const rota = u.pathname.replace(/^.*?\/api-imoveis/, "").replace(/\/+$/, "") || "/";
  try {
    if (rota === "/v1/health") return json(req, 200, { status: "ok", versao: VERSAO }, { "Cache-Control": "no-store" });

    const { data: liberado, error: eLim } = await srv.rpc("api_contar", { p_chave: await hashIp(req), p_limite: LIMITE_MIN });
    if (eLim) console.error("api-imoveis limite", eLim.message);
    else if (liberado === false) return erro(req, 429, "limite_excedido", `Limite de ${LIMITE_MIN} requisições por minuto. Tente de novo em instantes.`, { "Retry-After": "60" });

    if (rota === "/v1/imoveis") return await listar(req, u.searchParams);
    if (rota === "/v1/imoveis/filtros") return await filtros(req);
    if (rota === "/v1/imoveis/resolve") return await resolver(req, u.searchParams);
    const m = rota.match(/^\/v1\/imoveis\/([^/]{1,170})$/);
    if (m) return await detalhe(req, m[1]);
    return erro(req, 404, "rota_inexistente", "Rota não encontrada. Veja a documentação da API.");
  } catch (e) {
    if (e instanceof Invalido) return erro(req, 400, "parametro_invalido", e.message);
    console.error("api-imoveis", rota, (e as any)?.message ?? e);
    return erro(req, 500, "erro_interno", "Não foi possível concluir a consulta. Tente novamente.");
  }
});
