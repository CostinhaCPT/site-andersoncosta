// API financeira do Crédito Expresso PRO: indicadores do Banco Central, taxas por instituição e regras habitacionais.
// Independente da API de imóveis. Leitura pública (GET); sincronização e validação só com token do cron ou login de admin.
// Nunca substitui um dado válido por vazio, inválido ou não confirmado. Documentação: docs/API-FINANCEIRA-CREDITO-EXPRESSO.md
import { createClient } from "npm:@supabase/supabase-js@2";
import { avaliar, type CondicaoBanco, type Entrada, type Municipio, type Regra } from "./motor.ts";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const srv = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const VERSAO = "1.1.0";
const LIMITE_MIN = Number(Deno.env.get("FIN_API_LIMITE_MIN") ?? 60);
const ORIGENS = new Set(
  (Deno.env.get("FIN_API_ORIGENS") ?? "https://mute-snow-ee4b.andercst.workers.dev,https://magenta-meerkat-614e09.netlify.app,https://andersoncostaimoveis.com.br")
    .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean),
);
const CACHE_S = 300;
const UA = "CreditoExpressoPRO-APIFinanceira/1.0 (+https://andersoncostaimoveis.com.br)";

// Instituições acompanhadas (CNPJ base usado pelo Banco Central e CNPJ do participante no Open Finance)
const BANCOS: Record<string, { nome: string; cnpj8: string; cnpjOF: string; ofEndpoint: string }> = {
  caixa: { nome: "Caixa Econômica Federal", cnpj8: "00360305", cnpjOF: "00360305000104", ofEndpoint: "https://api.openbanking.caixa.gov.br/open-banking/opendata-financings/v1/personal-financings" },
  bb: { nome: "Banco do Brasil", cnpj8: "00000000", cnpjOF: "00000000000191", ofEndpoint: "https://opendata.api.bb.com.br/open-banking/opendata-financings/v1/personal-financings" },
  sicredi: { nome: "Sicredi", cnpj8: "01181521", cnpjOF: "03795072000160", ofEndpoint: "https://api.sicredi.com.br/open-banking/opendata-financings/v1/personal-financings" },
  sicoob: { nome: "Sicoob", cnpj8: "02038232", cnpjOF: "04891850000188", ofEndpoint: "https://openfinance.sicoob.com.br/open-banking/opendata-financings/v1/personal-financings" },
  bradesco: { nome: "Bradesco", cnpj8: "60746948", cnpjOF: "60746948000112", ofEndpoint: "https://api.bradesco.com/bradesco/open-banking/opendata-financings/v1/personal-financings" },
  itau: { nome: "Itaú Unibanco", cnpj8: "60701190", cnpjOF: "60701190000104", ofEndpoint: "https://api.itau/open-banking/opendata-financings/v1/personal-financings" },
  santander: { nome: "Santander", cnpj8: "90400888", cnpjOF: "90400888000142", ofEndpoint: "https://openbanking.api.santander.com.br/open-banking/opendata-financings/v1/personal-financings" },
};
const POR_CNPJ8 = Object.fromEntries(Object.entries(BANCOS).map(([k, v]) => [v.cnpj8, k]));

// Modalidades do Banco Central (serviço taxaJuros), conferidas em ParametrosConsulta
const MODALIDADES_BCB = [
  { codigo: "903101", nome: "Financiamento imobiliário com taxas de mercado - Prefixado", tipo: "mercado", indexador: "prefixado" },
  { codigo: "903201", nome: "Financiamento imobiliário com taxas de mercado - Pós-fixado referenciado em TR", tipo: "mercado", indexador: "tr" },
  { codigo: "903203", nome: "Financiamento imobiliário com taxas de mercado - Pós-fixado referenciado em IPCA", tipo: "mercado", indexador: "ipca" },
  { codigo: "905101", nome: "Financiamento imobiliário com taxas reguladas - Prefixado", tipo: "regulada", indexador: "prefixado" },
  { codigo: "905201", nome: "Financiamento imobiliário com taxas reguladas - Pós-fixado referenciado em TR", tipo: "regulada", indexador: "tr" },
  { codigo: "905203", nome: "Financiamento imobiliário com taxas reguladas - Pós-fixado referenciado em IPCA", tipo: "regulada", indexador: "ipca" },
];
const OLINDA = "https://olinda.bcb.gov.br/olinda/servico/taxaJuros/versao/v2/odata/TaxasJurosMensalPorMes";
const MCID_MCMV = "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts";
const MCID_CLASSE_MEDIA = "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1";

const AVISO_BANCOS = "Médias do Banco Central são taxas médias já praticadas pela instituição em operações contratadas no mês de referência. Faixas do Open Finance são publicadas pelo próprio banco sobre operações realizadas. Nenhum dos dois é oferta comercial vigente nem proposta personalizada; a taxa do cliente depende de análise de crédito.";

// ---------- respostas ----------
function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin");
  const h: Record<string, string> = { Vary: "Origin" };
  if (o && ORIGENS.has(o)) {
    h["Access-Control-Allow-Origin"] = o;
    h["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
    h["Access-Control-Expose-Headers"] = "Retry-After, X-Config-Versao";
  }
  return h;
}
const json = (req: Request, status: number, corpo: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": status === 200 && req.method === "GET" ? `public, max-age=${CACHE_S}` : "no-store",
      ...cors(req), ...extra,
    },
  });
const erro = (req: Request, status: number, codigo: string, mensagem: string, extra: Record<string, string> = {}) =>
  json(req, status, { erro: { codigo, mensagem } }, extra);
class Invalido extends Error {}

// ---------- utilitários ----------
const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const dataBR = (s: unknown) => {
  const m = String(s ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const numero = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
async function sha256(t: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function baixar(url: string, opc: { timeout?: number; tentativas?: number; aceitar?: string } = {}) {
  const { timeout = 20000, tentativas = 2, aceitar = "application/json" } = opc;
  let ultimo: unknown;
  for (let i = 0; i < tentativas; i++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeout);
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: aceitar }, signal: ac.signal });
      const corpo = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return corpo;
    } catch (e) {
      ultimo = e;
      if (i < tentativas - 1) await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    } finally {
      clearTimeout(t);
    }
  }
  throw new Error(String((ultimo as Error)?.message ?? ultimo).slice(0, 200));
}
async function emLotes<T, R>(itens: T[], n: number, fn: (x: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < itens.length; i += n) out.push(...(await Promise.all(itens.slice(i, i + n).map(fn))));
  return out;
}
async function marcarFonte(id: string, ok: boolean, msg?: string) {
  await srv.from("fin_fontes").update({ ultima_consulta: new Date().toISOString(), ultimo_status: ok ? "ok" : "erro", ultimo_erro: ok ? null : (msg ?? "").slice(0, 300) }).eq("id", id);
}

// ---------- sincronização: indicadores (SGS) ----------
async function syncIndicadores() {
  const det: any[] = [];
  const { data: inds, error } = await srv.from("fin_indicadores").select("*").not("serie_sgs", "is", null);
  if (error) throw error;
  const hoje = hojeBR();
  let falhas = 0;
  await emLotes(inds ?? [], 4, async (ind: any) => {
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${ind.serie_sgs}/dados/ultimos/20?formato=json`;
    try {
      const bruto = JSON.parse(await baixar(url));
      if (!Array.isArray(bruto)) throw new Error("resposta não é lista");
      // Valida cada ponto: data válida, não futura (a Meta Selic vem preenchida até a próxima reunião do Copom) e valor dentro da faixa plausível
      const pontos = bruto.map((p: any) => ({ data: dataBR(p.data), fim: dataBR(p.dataFim), valor: numero(p.valor) }))
        .filter((p) => p.data && p.valor !== null && p.data <= hoje && p.valor >= Number(ind.faixa_min) && p.valor <= Number(ind.faixa_max))
        .sort((a, b) => (a.data! < b.data! ? -1 : 1));
      if (!pontos.length) throw new Error("nenhum ponto válido na resposta");
      const novo = pontos[pontos.length - 1];
      const agora = new Date().toISOString();
      const anterior = ind.valor !== null ? Number(ind.valor) : null;
      const salto = anterior !== null && novo.data! > (ind.data_referencia ?? "") && Math.abs(novo.valor! - anterior) > Number(ind.variacao_max);
      if (salto) {
        // Variação fora do esperado: não substitui o valor vigente, abre validação
        const { data: ja } = await srv.from("fin_alteracoes_pendentes").select("id").eq("tipo", "indicador_suspeito").eq("referencia", `${ind.codigo}@${novo.data}`).eq("situacao", "pendente").maybeSingle();
        if (!ja) await srv.from("fin_alteracoes_pendentes").insert({
          fonte_id: ind.fonte_id, tipo: "indicador_suspeito", referencia: `${ind.codigo}@${novo.data}`,
          resumo: `${ind.nome}: variação de ${anterior} para ${novo.valor} (${ind.unidade}) acima do limite de ${ind.variacao_max}. Valor anterior mantido até validação.`,
          antes: { valor: anterior, data_referencia: ind.data_referencia }, depois: { valor: novo.valor, data_referencia: novo.data, data_fim: novo.fim, url },
        });
        await srv.from("fin_indicadores").update({ ultima_consulta: agora }).eq("codigo", ind.codigo);
        det.push({ item: ind.codigo, ok: false, msg: "variação suspeita, enviada para validação" });
        falhas++;
        return;
      }
      await srv.from("fin_indicadores_historico").upsert(pontos.map((p) => ({ codigo: ind.codigo, data_referencia: p.data, valor: p.valor, data_fim: p.fim })), { onConflict: "codigo,data_referencia" });
      if (!ind.data_referencia || novo.data! >= ind.data_referencia) {
        await srv.from("fin_indicadores").update({ valor: novo.valor, data_referencia: novo.data, data_fim: novo.fim, situacao: "validado", ultima_consulta: agora, atualizado_em: agora }).eq("codigo", ind.codigo);
      } else {
        await srv.from("fin_indicadores").update({ ultima_consulta: agora }).eq("codigo", ind.codigo);
      }
      det.push({ item: ind.codigo, ok: true, valor: novo.valor, data: novo.data });
    } catch (e) {
      // Fonte indisponível ou resposta inválida: mantém o último dado válido
      falhas++;
      det.push({ item: ind.codigo, ok: false, msg: String((e as Error).message ?? e).slice(0, 200) });
    }
  });
  await marcarFonte("bcb_sgs", falhas < (inds?.length ?? 0), falhas ? `${falhas} série(s) com falha` : undefined);
  return det;
}

// ---------- sincronização: taxas por instituição ----------
async function syncBancoCentral(det: any[]) {
  let ok = 0;
  for (const mod of MODALIDADES_BCB) {
    const filtro = encodeURIComponent(`Modalidade eq '${mod.nome}'`);
    const url = `${OLINDA}?$format=json&$top=120&$orderby=anoMes%20desc&$filter=${filtro}`;
    try {
      const corpo = JSON.parse(await baixar(url, { timeout: 30000 }));
      const linhas = Array.isArray(corpo?.value) ? corpo.value : null;
      if (!linhas || !linhas.length) throw new Error("sem dados");
      const ultimo = linhas.map((l: any) => String(l.anoMes ?? "")).filter((m: string) => /^\d{4}-\d{2}$/.test(m)).sort().pop();
      if (!ultimo) throw new Error("mês de referência ausente");
      const doMes = linhas.filter((l: any) => l.anoMes === ultimo);
      const registros = doMes.map((l: any) => {
        const aa = numero(l.TaxaJurosAoAno), am = numero(l.TaxaJurosAoMes);
        if (aa === null || am === null || aa < 0 || aa > 100 || am < 0 || am > 10) return null;
        const cnpj8 = String(l.cnpj8 ?? "").padStart(8, "0");
        return {
          instituicao: POR_CNPJ8[cnpj8] ?? `cnpj8:${cnpj8}`, instituicao_nome: String(l.InstituicaoFinanceira ?? "").trim(), cnpj8,
          fonte_id: "bcb_taxajuros", natureza: "media_bcb", modalidade: `${mod.codigo} ${mod.nome}`, tipo_taxa: mod.tipo, indexador: mod.indexador,
          periodo_referencia: ultimo, taxa_aa: aa, taxa_am: am, unidade: "% a.a. e % a.m. (taxa média)", posicao_ranking: Number(l.Posicao) || null,
          url_oficial: `${OLINDA}?$format=json&$filter=${filtro}`, situacao: "validado", ultima_consulta: new Date().toISOString(),
        };
      }).filter(Boolean);
      if (!registros.length) throw new Error("nenhuma linha válida");
      const { error } = await srv.from("fin_taxas_bancos").upsert(registros, { onConflict: "instituicao,fonte_id,modalidade,indexador,periodo_referencia" });
      if (error) throw error;
      ok++;
      det.push({ item: `bcb ${mod.codigo}`, ok: true, periodo: ultimo, instituicoes: registros.length });
    } catch (e) {
      det.push({ item: `bcb ${mod.codigo}`, ok: false, msg: String((e as Error).message ?? e).slice(0, 200) });
    }
  }
  await marcarFonte("bcb_taxajuros", ok > 0, ok < MODALIDADES_BCB.length ? `${MODALIDADES_BCB.length - ok} modalidade(s) com falha` : undefined);
}

async function endpointsOpenFinance() {
  // Descobre os endereços no diretório oficial; se falhar, usa os já conhecidos
  const mapa: Record<string, string> = Object.fromEntries(Object.entries(BANCOS).map(([k, v]) => [k, v.ofEndpoint]));
  try {
    const dir = JSON.parse(await baixar("https://data.directory.openbankingbrasil.org.br/participants", { timeout: 40000, tentativas: 1 }));
    for (const org of Array.isArray(dir) ? dir : []) {
      const chave = Object.entries(BANCOS).find(([, b]) => b.cnpjOF === org.RegistrationNumber)?.[0];
      if (!chave) continue;
      for (const s of org.AuthorisationServers ?? []) for (const r of s.ApiResources ?? []) {
        if (r.ApiFamilyType !== "opendata-financings_personal-financings") continue;
        const ep = r.ApiDiscoveryEndpoints?.[0]?.ApiEndpoint;
        if (typeof ep === "string" && ep.startsWith("https://")) mapa[chave] = ep;
      }
    }
  } catch { /* mantém os conhecidos */ }
  return mapa;
}

async function syncOpenFinance(det: any[]) {
  const mapa = await endpointsOpenFinance();
  const periodo = hojeBR().slice(0, 7);
  let ok = 0;
  await emLotes(Object.entries(mapa), 4, async ([chave, ep]) => {
    try {
      const itens: any[] = [];
      let url: string | null = `${ep}?page=1&page-size=25`;
      for (let pag = 0; url && pag < 15; pag++) {
        const corpo: any = JSON.parse(await baixar(url, { timeout: 25000 }));
        itens.push(...(Array.isArray(corpo?.data) ? corpo.data : []));
        const prox = corpo?.links?.next;
        const total = Number(corpo?.meta?.totalPages ?? 1);
        url = typeof prox === "string" && prox !== url && pag + 1 < total && prox.startsWith("https://") ? prox : null;
      }
      const imob = itens.filter((d) => /IMOBILIARIO|HABITACIONAL|HABITACAO/i.test(String(d?.type ?? "")));
      const registros: any[] = [];
      for (const d of imob) for (const j of d.interestRates ?? []) {
        const min = numero(j.minimumRate), max = numero(j.maximumRate);
        if (min === null || max === null || min < 0 || max > 1 || min > max) continue;
        registros.push({
          instituicao: chave, instituicao_nome: d.participant?.name ?? BANCOS[chave].nome, cnpj8: BANCOS[chave].cnpj8,
          fonte_id: "open_finance", natureza: "faixa_open_finance", modalidade: String(d.type), tipo_taxa: null,
          indexador: String(j.referentialRateIndexer ?? "nao_informado"), periodo_referencia: periodo,
          taxa_min: +(min * 100).toFixed(4), taxa_max: +(max * 100).toFixed(4),
          unidade: "% (convertido de fração decimal; a resposta não declara a periodicidade, valores compatíveis com taxa mensal)",
          detalhes: {
            distribuicao: (j.applications ?? []).map((a: any) => ({ faixa: a.interval, taxa: numero(a.indexer?.rate) !== null ? +(numero(a.indexer?.rate)! * 100).toFixed(4) : null, clientes_pct: numero(a.customers?.rate) !== null ? +(numero(a.customers?.rate)! * 100).toFixed(2) : null })),
            garantias: d.requiredWarranties ?? [], condicoes: String(d.termsConditions ?? "").slice(0, 1500), marca: d.participant?.brand ?? null,
          },
          url_oficial: ep, situacao: "informativo", ultima_consulta: new Date().toISOString(),
        });
      }
      if (registros.length) {
        const { error } = await srv.from("fin_taxas_bancos").upsert(registros, { onConflict: "instituicao,fonte_id,modalidade,indexador,periodo_referencia" });
        if (error) throw error;
      }
      ok++;
      det.push({ item: `open_finance ${chave}`, ok: true, produtos_imobiliarios: imob.length, faixas: registros.length });
    } catch (e) {
      det.push({ item: `open_finance ${chave}`, ok: false, msg: String((e as Error).message ?? e).slice(0, 200) });
    }
  });
  await marcarFonte("open_finance", ok > 0, ok < Object.keys(mapa).length ? `${Object.keys(mapa).length - ok} instituição(ões) sem resposta` : undefined);
}

async function syncBancos() {
  const det: any[] = [];
  await syncBancoCentral(det);
  await syncOpenFinance(det);
  return det;
}

// ---------- monitoramento normativo ----------
function textoPrincipal(html: string) {
  const ini = html.indexOf('id="parent-fieldname-text"');
  if (ini < 0) return null;
  let t = html.slice(ini);
  const fim = t.indexOf("Compartilhe:");
  if (fim > 0) t = t.slice(0, fim);
  t = t.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/ﬁ/g, "fi").replace(/\s+/g, " ").trim();
  return t.replace(/^id="parent-fieldname-text"[^ ]*\s*/, "");
}
const numerosDe = (t: string) => new Set(t.match(/R\$\s?[\d.]+(?:,\d{2})?(?:\s?(?:mil|milh(?:ão|ões)))?|\d{1,2}(?:,\d{1,2})?\s?%|\d{2,3}\s?meses|\d{1,2}\s?anos/g) ?? []);
// Valores vigentes que precisam continuar aparecendo na página oficial
const CONFERIR = ["R$ 13.000,00", "R$ 9.600,00", "R$ 5.000,00", "R$ 3.200,00", "7,66%", "8,16%", "10,00%", "8,66%", "R$ 400 mil", "R$ 600 mil", "R$ 2,25 milhões", "R$ 65.000,00", "R$ 55.000,00", "35 anos"];

// Fontes monitoradas. "govbr": texto principal da página gov.br; "numeros": assinatura dos valores (R$, %, meses, anos)
// da página inteira, para ignorar mudanças cosméticas; "binario": hash do arquivo. Alterações viram pendência e
// nunca mudam regra vigente sozinhas.
const MONITORES: { fonte: string; url: string; modo: "govbr" | "numeros" | "binario"; tipo: "normativa" | "comercial"; conferir?: string[] }[] = [
  { fonte: "mcid_mcmv_fgts", url: MCID_MCMV, modo: "govbr", tipo: "normativa", conferir: CONFERIR },
  { fonte: "mcid_classe_media", url: MCID_CLASSE_MEDIA, modo: "govbr", tipo: "normativa", conferir: ["R$13 mil", "R$ 600 mil", "10,00%", "420 meses", "60%", "80%", "90%"] },
  { fonte: "in_mcid_17", url: "https://www.gov.br/cidades/pt-br/acesso-a-informacao/institucional/base-juridica/instrucoes-normativas/2026/20260409_InstruoNormativan.17_Compilada.pdf", modo: "binario", tipo: "normativa" },
  { fonte: "bb_pro_cotista", url: "https://www.bb.com.br/site/pra-voce/financiamentos/financiamento-imobiliario/pro-cotista/", modo: "numeros", tipo: "comercial" },
  { fonte: "sicoob_pro_cotista", url: "https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760", modo: "numeros", tipo: "comercial" },
];
const textoPagina = (html: string) => html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/ﬁ/g, "fi").replace(/\s+/g, " ").trim();

async function baixarBinario(url: string) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 40000);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const b = new Uint8Array(await r.arrayBuffer());
    if (b.length < 1000) throw new Error("arquivo vazio ou truncado");
    return b;
  } finally { clearTimeout(t); }
}

async function monitorar(m: (typeof MONITORES)[number]) {
  let conteudo: string, hash: string;
  if (m.modo === "binario") {
    const b = await baixarBinario(m.url);
    const d = await crypto.subtle.digest("SHA-256", b);
    hash = [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
    conteudo = `bytes=${b.length}`;
  } else {
    const html = await baixar(m.url, { timeout: 30000, aceitar: "text/html" });
    const texto = m.modo === "govbr" ? textoPrincipal(html) : textoPagina(html);
    if (!texto || texto.length < 300) throw new Error("conteúdo não encontrado; possível mudança de layout ou bloqueio");
    conteudo = m.modo === "numeros" ? [...numerosDe(texto)].sort().join(" | ") : texto;
    if (m.modo === "numeros" && conteudo.length < 5) throw new Error("nenhum valor encontrado na página");
    hash = await sha256(conteudo);
  }
  const ausentes = (m.conferir ?? []).filter((v) => !conteudo.includes(v));
  const { data: mon } = await srv.from("fin_monitor").select("*").eq("fonte_id", m.fonte).maybeSingle();
  const agora = new Date().toISOString();
  if (!mon?.hash) {
    await srv.from("fin_monitor").upsert({ fonte_id: m.fonte, hash, conteudo: conteudo.slice(0, 20000), verificado_em: agora, alterado_em: agora });
    return { item: m.fonte, ok: true, msg: "linha de base registrada", ausentes };
  }
  if (mon.hash !== hash) {
    const antes = m.modo === "binario" ? new Set<string>() : numerosDe(mon.conteudo ?? ""), depois = m.modo === "binario" ? new Set<string>() : numerosDe(conteudo);
    const removidos = [...antes].filter((x) => !depois.has(x)), incluidos = [...depois].filter((x) => !antes.has(x));
    const nome = (await fontes())[m.fonte]?.nome ?? m.fonte;
    await srv.from("fin_alteracoes_pendentes").insert({
      fonte_id: m.fonte, tipo: m.tipo, referencia: hash.slice(0, 16),
      resumo: m.modo === "binario"
        ? `O arquivo "${nome}" mudou (${mon.conteudo} para ${conteudo}). Conferir a nova redação; as regras vigentes continuam até validação.`
        : `"${nome}" mudou. Valores removidos: ${removidos.join(", ") || "nenhum"}. Valores incluídos: ${incluidos.join(", ") || "nenhum"}. ${m.tipo === "comercial" ? "As condições comerciais cadastradas continuam até revisão." : "As regras vigentes continuam até validação."}`,
      antes: { hash: mon.hash, verificado_em: mon.verificado_em, trecho: String(mon.conteudo ?? "").slice(0, 6000) },
      depois: { hash, trecho: conteudo.slice(0, 6000), valores_removidos: removidos, valores_incluidos: incluidos, vigentes_ausentes: ausentes, url: m.url },
    });
    await srv.from("fin_monitor").update({ hash, conteudo: conteudo.slice(0, 20000), verificado_em: agora, alterado_em: agora }).eq("fonte_id", m.fonte);
    return { item: m.fonte, ok: true, msg: "alteração detectada e enviada para validação", removidos, incluidos };
  }
  await srv.from("fin_monitor").update({ verificado_em: agora }).eq("fonte_id", m.fonte);
  return { item: m.fonte, ok: true, msg: "sem alteração", ausentes };
}

async function syncNormas() {
  const det: any[] = [];
  await emLotes(MONITORES, 3, async (m) => {
    try {
      const r = await monitorar(m);
      if (r.ausentes?.length) {
        // Valor vigente sumiu da fonte oficial: registra divergência uma vez por valor
        const ref = `${m.fonte}:ausentes:${r.ausentes.join(",")}`;
        const { data: ja } = await srv.from("fin_alteracoes_pendentes").select("id").eq("referencia", ref).eq("situacao", "pendente").maybeSingle();
        if (!ja) await srv.from("fin_alteracoes_pendentes").insert({ fonte_id: m.fonte, tipo: "divergencia", referencia: ref, resumo: `Valores vigentes não encontrados na fonte: ${r.ausentes.join(", ")}.`, depois: { url: m.url } });
      }
      det.push(r);
      await srv.from("fin_regras").update({ ultima_consulta: new Date().toISOString() }).eq("fonte_id", m.fonte).eq("situacao", "vigente");
      await marcarFonte(m.fonte, true);
    } catch (e) {
      det.push({ item: m.fonte, ok: false, msg: String((e as Error).message ?? e).slice(0, 200) });
      await marcarFonte(m.fonte, false, String((e as Error).message ?? e));
    }
  });
  // Condições comerciais e negociadas vencidas saem do cálculo e geram registro
  const { data: exp, error } = await srv.rpc("fin_expirar_condicoes");
  det.push(error ? { item: "expiracao_condicoes", ok: false, msg: error.message } : { item: "expiracao_condicoes", ok: true, expiradas: exp });
  // Condições que vencem em até 15 dias: aviso único
  const limite = new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10);
  const { data: vencendo } = await srv.from("fin_condicoes").select("id,banco_nome,camada,validade,fonte_id").eq("status", "validada").lte("validade", limite);
  for (const c of vencendo ?? []) {
    const ref = `vence:${c.id}:${c.validade}`;
    const { data: ja } = await srv.from("fin_alteracoes_pendentes").select("id").eq("referencia", ref).maybeSingle();
    if (!ja) await srv.from("fin_alteracoes_pendentes").insert({ fonte_id: c.fonte_id, tipo: "expiracao", referencia: ref, resumo: `Condição ${c.id} (${c.banco_nome}, ${c.camada}) vence em ${c.validade}. Reconfirmar com a fonte ou deixar expirar.` });
  }
  return det;
}

async function executarSync(rotina: string, origem: string) {
  const rotinas = rotina === "tudo" ? ["indicadores", "bancos", "normas"] : [rotina];
  const saida: any[] = [];
  for (const r of rotinas) {
    const { data: log } = await srv.from("fin_sync_log").insert({ rotina: r, origem }).select("id").single();
    let det: any[] = [];
    let status = "ok";
    try {
      det = r === "indicadores" ? await syncIndicadores() : r === "bancos" ? await syncBancos() : await syncNormas();
      const erros = det.filter((d) => !d.ok).length;
      status = erros === 0 ? "ok" : erros === det.length ? "erro" : "parcial";
    } catch (e) {
      status = "erro";
      det.push({ item: r, ok: false, msg: String((e as Error).message ?? e).slice(0, 200) });
    }
    const ok = det.filter((d) => d.ok).length;
    await srv.from("fin_sync_log").update({ concluido_em: new Date().toISOString(), status, itens_ok: ok, itens_erro: det.length - ok, detalhes: det }).eq("id", log!.id);
    saida.push({ rotina: r, status, itens_ok: ok, itens_erro: det.length - ok });
  }
  cache.clear();
  return saida;
}

// ---------- leitura ----------
const cache = new Map<string, { t: number; v: unknown }>();
async function emCache<T>(chave: string, fn: () => Promise<T>, ms = 60_000): Promise<T> {
  const c = cache.get(chave);
  if (c && Date.now() - c.t < ms) return c.v as T;
  const v = await fn();
  cache.set(chave, { t: Date.now(), v });
  return v;
}

function situacaoIndicador(i: any) {
  if (i.valor === null || !i.data_referencia) return "aguardando";
  const dias = (Date.parse(hojeBR()) - Date.parse(i.data_referencia)) / 86400_000;
  const limite = i.periodicidade === "diária" ? 7 : 100;
  return dias > limite ? "desatualizado" : "validado";
}
const fontes = () => emCache("fontes", async () => {
  const { data, error } = await srv.from("fin_fontes").select("id,nome,orgao,url,tipo,periodicidade,automatizada,observacao,ultima_consulta,ultimo_status");
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((f) => [f.id, f]));
});
async function indicadores() {
  return emCache("indicadores", async () => {
    const [{ data, error }, fs] = await Promise.all([srv.from("fin_indicadores").select("*").order("codigo"), fontes()]);
    if (error) throw error;
    return (data ?? []).map((i: any) => ({
      codigo: i.codigo, nome: i.nome, valor: i.valor === null ? null : Number(i.valor), unidade: i.unidade, periodicidade: i.periodicidade,
      data_referencia: i.data_referencia, data_fim: i.data_fim, serie_sgs: i.serie_sgs,
      fonte: { id: i.fonte_id, nome: fs[i.fonte_id]?.nome ?? null, orgao: fs[i.fonte_id]?.orgao ?? null }, url_oficial: i.url_oficial,
      ultima_consulta: i.ultima_consulta, atualizado_em: i.atualizado_em, situacao: situacaoIndicador(i),
    }));
  });
}
async function regras(filtro: { programas?: string[]; situacoes?: string[] }) {
  const chave = `regras:${(filtro.programas ?? []).join(",")}:${(filtro.situacoes ?? []).join(",")}`;
  return emCache(chave, async () => {
    let q = srv.from("fin_regras").select("id,programa,chave,descricao,valor,unidade,modalidade,versao,vigencia_inicio,vigencia_fim,publicado_em,ato_normativo,fonte_id,url_oficial,situacao,ultima_consulta,validado_por,validado_em,observacao").order("programa").order("chave").order("versao", { ascending: false });
    if (filtro.programas?.length) q = q.in("programa", filtro.programas);
    if (filtro.situacoes?.length) q = q.in("situacao", filtro.situacoes);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  });
}
const PROGRAMAS = ["mcmv", "mcmv_classe_media", "pro_cotista", "mcmv_rural", "sfh"];
const SITUACOES = ["vigente", "pendente_validacao", "substituida", "rejeitada"];

async function bancos(todas: boolean) {
  return emCache(`bancos:${todas}`, async () => {
    const { data, error } = await srv.from("fin_taxas_bancos").select("instituicao,instituicao_nome,cnpj8,fonte_id,natureza,modalidade,tipo_taxa,indexador,periodo_referencia,taxa_aa,taxa_am,taxa_min,taxa_max,unidade,posicao_ranking,detalhes,url_oficial,situacao,ultima_consulta").order("periodo_referencia", { ascending: false }).limit(3000);
    if (error) throw error;
    const linhas = data ?? [];
    const ultimoBCB = linhas.filter((l) => l.fonte_id === "bcb_taxajuros").map((l) => l.periodo_referencia).sort().pop() ?? null;
    const ultimoOF = linhas.filter((l) => l.fonte_id === "open_finance").map((l) => l.periodo_referencia).sort().pop() ?? null;
    const comerciais = await condicoesPublicas();
    const instituicoes = Object.entries(BANCOS).map(([chave, b]) => {
      const bcb = linhas.filter((l) => l.instituicao === chave && l.fonte_id === "bcb_taxajuros" && l.periodo_referencia === ultimoBCB);
      const of = linhas.filter((l) => l.instituicao === chave && l.fonte_id === "open_finance" && l.periodo_referencia === ultimoOF);
      return {
        chave, nome: b.nome, cnpj8: b.cnpj8,
        medias_bcb: {
          natureza: "media_historica_bcb", periodo_referencia: ultimoBCB,
          modalidades: bcb.map((l) => ({ modalidade: l.modalidade, tipo_taxa: l.tipo_taxa, indexador: l.indexador, taxa_aa: Number(l.taxa_aa), taxa_am: Number(l.taxa_am), posicao_ranking: l.posicao_ranking, unidade: l.unidade })),
          disponivel: bcb.length > 0, url_oficial: OLINDA,
        },
        open_finance: {
          natureza: "faixa_praticada_publicada_pelo_banco", periodo_coleta: ultimoOF, disponivel: of.length > 0,
          produtos: of.map((l) => ({ modalidade: l.modalidade, indexador: l.indexador, taxa_min: Number(l.taxa_min), taxa_max: Number(l.taxa_max), unidade: l.unidade, distribuicao: l.detalhes?.distribuicao ?? [], garantias: l.detalhes?.garantias ?? [], condicoes: l.detalhes?.condicoes ?? null })),
          url_oficial: b.ofEndpoint,
        },
        // Mantido null por compatibilidade: nenhuma condição é oferta garantida. As anunciadas e negociadas ficam abaixo.
        oferta_comercial_vigente: null,
        condicoes_comerciais: comerciais.filter((c: any) => c.banco === chave),
      };
    });
    const ranking = todas ? linhas.filter((l) => l.fonte_id === "bcb_taxajuros" && l.periodo_referencia === ultimoBCB)
      .map((l) => ({ instituicao: l.instituicao_nome, cnpj8: l.cnpj8, modalidade: l.modalidade, taxa_aa: Number(l.taxa_aa), taxa_am: Number(l.taxa_am), posicao: l.posicao_ranking })) : undefined;
    return { aviso: AVISO_BANCOS, periodo_bcb: ultimoBCB, periodo_open_finance: ultimoOF, instituicoes, ...(ranking ? { ranking_bcb: ranking } : {}) };
  });
}


// ---------- municípios (tabela oficial FGTS/Caixa) ----------
async function versaoMunicipios() {
  return emCache("mun:versao", async () => {
    const { data, error } = await srv.from("fin_municipios_versoes").select("versao,arquivo,fonte_url,vigencia_inicio,total,publicado_em,publicado_por,importado_em").eq("situacao", "vigente").maybeSingle();
    if (error) throw error;
    return data;
  });
}
const COLS_MUN = "ibge,municipio,uf,regiao,sg_regiao,recorte,grupo_regional,tipo_territorio,populacao,capital,regiao_metropolitana,regic,limite_faixas_1_2,limite_faixa_seguinte_tabela,limite_classe_media_tabela,limite_anterior,versao";
function formatarMunicipio(m: any, v: any) {
  return {
    ibge: m.ibge, municipio: m.municipio, uf: m.uf, regiao: m.regiao, sigla_regiao: m.sg_regiao,
    classificacao: { recorte: m.recorte, grupo_regional: m.grupo_regional, tipo_territorio: m.tipo_territorio, hierarquia_regic: m.regic, capital: m.capital, regiao_metropolitana: m.regiao_metropolitana, populacao_estimada: m.populacao },
    limites: {
      faixas_1_2: { valor: Number(m.limite_faixas_1_2), unidade: "R$", aplicacao: "Teto do imóvel nas Faixas 1 e 2 do MCMV (renda até R$ 5.000)" },
      faixa_3: { valor: 400000, unidade: "R$", aplicacao: "Teto nacional, não depende do município" },
      classe_media: { valor: 600000, unidade: "R$", aplicacao: "Teto nacional, não depende do município" },
    },
    tabela_original_superada: { renda_acima_4700_ate_8600: m.limite_faixa_seguinte_tabela !== null ? Number(m.limite_faixa_seguinte_tabela) : null, classe_media: m.limite_classe_media_tabela !== null ? Number(m.limite_classe_media_tabela) : null, aviso: "Colunas da tabela de 01/01/2026 superadas pela Res. CCFGTS 1.148/2026. Não usar como limite." },
    fonte: { versao: m.versao, arquivo: v?.arquivo ?? null, url: v?.fonte_url ?? null, vigencia_inicio: v?.vigencia_inicio ?? null },
  };
}
async function municipioPorIbge(ibge: number) {
  const v = await versaoMunicipios();
  if (!v) return null;
  return emCache(`mun:${ibge}`, async () => {
    const { data, error } = await srv.from("fin_municipios").select(COLS_MUN).eq("versao", v.versao).eq("ibge", ibge).maybeSingle();
    if (error) throw error;
    return data ? { raw: data, v } : null;
  }, 300_000);
}

// ---------- condições bancárias (camadas 3 e 4) ----------
async function condicoesValidas(): Promise<CondicaoBanco[]> {
  return emCache("condicoes", async () => {
    const { data, error } = await srv.from("fin_condicoes").select("*").eq("status", "validada").order("banco").order("id");
    if (error) throw error;
    const hoje = hojeBR();
    // Vencida e ainda não marcada pelo cron: já não entra
    return (data ?? []).filter((c: any) => !c.validade || c.validade >= hoje) as CondicaoBanco[];
  });
}
const AVISO_COMERCIAL = "Condição anunciada pelo banco ou negociada com gerente, sujeita a análise de crédito. Não é oferta garantida nem proposta personalizada.";
async function condicoesPublicas() {
  return (await condicoesValidas()).map((c: any) => ({
    id: c.id, camada: c.camada, banco: c.banco, banco_nome: c.banco_nome, programa: c.programa, modalidade: c.modalidade, tipo_imovel: c.tipo_imovel,
    condicao_imovel: c.condicao_imovel, sistema: c.sistema, indexador: c.indexador,
    taxa: c.taxa !== null ? Number(c.taxa) : null, taxa_max: c.taxa_max !== null ? Number(c.taxa_max) : null, tipo_taxa: c.tipo_taxa, periodicidade_taxa: c.periodicidade_taxa,
    taxa_a_partir_de: c.taxa_a_partir_de, cota_max_pct: c.cota_max_pct !== null ? Number(c.cota_max_pct) : null, base_cota: c.base_cota, prazo_max_meses: c.prazo_max_meses,
    renda_min: c.renda_min !== null ? Number(c.renda_min) : null, renda_max: c.renda_max !== null ? Number(c.renda_max) : null,
    valor_imovel_max: c.valor_imovel_max !== null ? Number(c.valor_imovel_max) : null, valor_avaliacao_max: c.valor_avaliacao_max !== null ? Number(c.valor_avaliacao_max) : null,
    regioes: c.regioes, restricoes: c.restricoes ?? [], fonte: { id: c.fonte_id, url: c.url_fonte }, data_referencia: c.data_referencia, data_consulta: c.data_consulta,
    validade: c.validade, status_validacao: c.status, observacao: c.observacao,
    aviso: c.taxa_a_partir_de ? "Taxa \"a partir de\": piso de vitrine, não é oferta garantida. " + AVISO_COMERCIAL : AVISO_COMERCIAL,
  }));
}

// Visão em 4 camadas por banco
async function condicoesCamadas(f: { banco?: string; programa?: string; camadas?: string[] }) {
  const [bs, com] = await Promise.all([bancos(false), condicoesPublicas()]);
  const quer = (c: string) => !f.camadas || f.camadas.includes(c);
  const chaves = f.banco ? [f.banco] : Object.keys(BANCOS);
  return chaves.map((k) => {
    const b = bs.instituicoes.find((i: any) => i.chave === k);
    const cs = com.filter((c: any) => c.banco === k && (!f.programa || c.programa === f.programa));
    return {
      banco: k, banco_nome: BANCOS[k]?.nome ?? cs[0]?.banco_nome ?? k,
      ...(quer("media_bcb") ? { media_bcb: b ? { ...b.medias_bcb, aviso: "Taxa média de operações já contratadas; não é oferta." } : null } : {}),
      ...(quer("open_finance") ? { open_finance: b ? { ...b.open_finance, indisponivel_motivo: b.open_finance.disponivel ? null : (OF_INDISPONIVEL[k] ?? null) } : null } : {}),
      ...(quer("comercial_anunciada") ? { comercial_anunciada: cs.filter((c: any) => c.camada === "comercial_anunciada") } : {}),
      ...(quer("negociada_manual") ? { negociada_manual: cs.filter((c: any) => c.camada === "negociada_manual") } : {}),
    };
  });
}
// Investigação de 03/12/2026: os servidores abaixo apresentam certificado que nem o Chrome, nem o Deno, nem o libcurl
// validam com as cadeias públicas. A validação TLS não é desligada; esses bancos ficam com médias BCB e condições anunciadas.
const OF_INDISPONIVEL: Record<string, string> = {
  caixa: "Certificado TLS do endpoint de dados abertos não é validado por cadeias públicas (Chrome, Deno e libcurl recusam). Validação TLS mantida; usar média BCB e condições anunciadas.",
  sicoob: "Certificado TLS do endpoint de dados abertos não é validado por cadeias públicas (Chrome, Deno e libcurl recusam). Validação TLS mantida; usar média BCB e condições anunciadas.",
  bradesco: "Certificado TLS do endpoint de dados abertos não é validado por cadeias públicas (Chrome, Deno e libcurl recusam). Validação TLS mantida; usar média BCB e condições anunciadas.",
};

// ---------- motor de regras ----------
const CONDICOES = ["novo", "usado", "em_construcao", "na_planta", "pronto_para_morar", "desconhecido"];
function numParam(p: URLSearchParams, k: string, min: number, max: number) {
  const v = p.get(k);
  if (v === null || v === "") return null;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(v)) throw new Invalido(`"${k}" deve ser número com ponto decimal (ex.: 8500.50).`);
  const n = Number(v);
  if (n < min || n > max) throw new Invalido(`"${k}" fora do intervalo aceito (${min} a ${max}).`);
  return n;
}
async function avaliarRequisicao(p: URLSearchParams) {
  aceitar(p, ["programa", "renda", "renda_anual", "valor_imovel", "valor_avaliacao", "ibge", "regiao", "condicao_imovel", "sistema", "cotista", "banco", "parcela_max", "comprometimento_pct", "prazo_meses"]);
  const programa = p.get("programa");
  if (!programa || !PROGRAMAS.includes(programa)) throw new Invalido(`"programa" é obrigatório: ${PROGRAMAS.join(", ")}.`);
  const condicao = p.get("condicao_imovel") ?? "desconhecido";
  if (!CONDICOES.includes(condicao)) throw new Invalido(`"condicao_imovel" aceita: ${CONDICOES.join(", ")}.`);
  const sistema = p.get("sistema");
  if (sistema && !["SAC", "PRICE"].includes(sistema)) throw new Invalido(`"sistema" aceita SAC ou PRICE.`);
  const cotista = p.get("cotista") ?? "desconhecido";
  if (!["sim", "nao", "desconhecido"].includes(cotista)) throw new Invalido(`"cotista" aceita sim, nao ou desconhecido.`);
  const regiao = p.get("regiao");
  if (regiao && !["N", "NE", "CO", "SE", "S"].includes(regiao)) throw new Invalido(`"regiao" aceita N, NE, CO, SE ou S.`);
  const banco = p.get("banco");
  if (banco && !/^[a-z0-9_]{2,30}$/.test(banco)) throw new Invalido(`"banco" inválido (use a chave, ex.: caixa, bb, sicoob).`);
  const ibgeTxt = p.get("ibge");
  if (ibgeTxt && !/^\d{7}$/.test(ibgeTxt)) throw new Invalido(`"ibge" deve ter 7 dígitos.`);
  const renda = numParam(p, "renda", 0, 1_000_000), rendaAnual = numParam(p, "renda_anual", 0, 12_000_000);
  if (programa === "mcmv_rural" && renda !== null) throw new Invalido(`O MCMV Rural usa renda ANUAL: informe "renda_anual", não "renda".`);
  if (programa !== "mcmv_rural" && rendaAnual !== null) throw new Invalido(`"renda_anual" só se aplica ao MCMV Rural; para os demais use "renda" mensal.`);
  const prazo = numParam(p, "prazo_meses", 12, 600);
  const e: Entrada = {
    programa: programa as Entrada["programa"], renda, renda_anual: rendaAnual,
    valor_imovel: numParam(p, "valor_imovel", 1000, 100_000_000), valor_avaliacao: numParam(p, "valor_avaliacao", 1000, 100_000_000),
    ibge: ibgeTxt ? Number(ibgeTxt) : null, regiao: regiao as Entrada["regiao"], condicao_imovel: condicao as Entrada["condicao_imovel"],
    sistema: sistema as Entrada["sistema"], cotista: cotista as Entrada["cotista"], banco,
    parcela_max: numParam(p, "parcela_max", 1, 1_000_000), comprometimento_pct: numParam(p, "comprometimento_pct", 1, 100), prazo_meses: prazo !== null ? Math.round(prazo) : null,
  };
  const [rs, com] = await Promise.all([regras({ programas: PROGRAMAS, situacoes: ["vigente"] }), condicoesValidas()]);
  const mapa: Record<string, Regra> = {};
  for (const r of rs as any[]) mapa[`${r.programa}.${r.chave}`] = r;
  let municipio: Municipio | null = null;
  if (e.ibge) {
    const m = await municipioPorIbge(e.ibge);
    if (!m) throw new Invalido(`Município ${e.ibge} não encontrado na tabela vigente.`);
    municipio = { ...m.raw, limite_faixas_1_2: Number(m.raw.limite_faixas_1_2), vigencia_inicio: m.v.vigencia_inicio, fonte_url: m.v.fonte_url } as Municipio;
  }
  const res = avaliar(e, mapa, municipio, com, hojeBR());
  return { ...res, fonte_regras: "Somente regras vigentes e condições validadas não vencidas.", gerado_em: new Date().toISOString() };
}

function vigentes(rs: any[]) {
  const m: Record<string, any> = {};
  for (const r of rs) if (r.situacao === "vigente") m[`${r.programa}.${r.chave}`] = r;
  return m;
}
async function configuracao() {
  return emCache("configuracao", async () => {
    const [inds, rs, bs, vm, com, div] = await Promise.all([
      indicadores(), regras({ programas: PROGRAMAS }), bancos(false), versaoMunicipios(), condicoesPublicas(),
      srv.from("fin_alteracoes_pendentes").select("id,fonte_id,tipo,resumo,detectado_em").in("tipo", ["divergencia"]).eq("situacao", "pendente").order("id"),
    ]);
    const v = vigentes(rs);
    const ind = (c: string) => {
      const i = inds.find((x: any) => x.codigo === c);
      return i && i.situacao !== "aguardando" ? { valor: i.valor, unidade: i.unidade, data_referencia: i.data_referencia, situacao: i.situacao } : null;
    };
    const val = (k: string) => v[k]?.valor ?? null;
    const taxas = val("mcmv.taxas_nominais")?.linhas ?? [];
    const faixa = (n: number, chaveRenda: string, teto: unknown) => ({
      faixa: n, renda: val(chaveRenda), teto_imovel: teto,
      taxas_nominais_aa: taxas.filter((l: any) => l.faixa === n),
    });
    const pendentes = rs.filter((r: any) => r.situacao === "pendente_validacao").map((r: any) => ({ programa: r.programa, chave: r.chave, descricao: r.descricao, observacao: r.observacao }));
    const corpo = {
      gerado_em: new Date().toISOString(),
      indicadores: {
        selic_meta: ind("selic_meta"), selic_efetiva: ind("selic_efetiva"), tr_mensal: ind("tr_mensal"), tr_diaria: ind("tr_diaria"),
        ipca_mensal: ind("ipca_mensal"), ipca_12m: ind("ipca_12m"), incc_mensal: ind("incc_mensal"), incc_m_mensal: ind("incc_m_mensal"),
      },
      mercado: {
        taxa_media_imobiliario_mercado_aa: ind("juros_imob_mercado_aa"), taxa_media_imobiliario_regulado_aa: ind("juros_imob_regulado_aa"), taxa_media_imobiliario_total_aa: ind("juros_imob_total_aa"),
        por_instituicao: bs.instituicoes.map((b: any) => ({ chave: b.chave, nome: b.nome, periodo_referencia: b.medias_bcb.periodo_referencia, taxas_medias: b.medias_bcb.modalidades.map((m: any) => ({ tipo_taxa: m.tipo_taxa, indexador: m.indexador, taxa_aa: m.taxa_aa })) })),
        aviso: AVISO_BANCOS,
      },
      mcmv: {
        faixas: [
          faixa(1, "mcmv.renda_faixa_1", val("mcmv.teto_imovel_faixas_1_2")),
          faixa(2, "mcmv.renda_faixa_2", val("mcmv.teto_imovel_faixas_1_2")),
          faixa(3, "mcmv.renda_faixa_3", val("mcmv.teto_imovel_faixa_3")),
        ],
        subsidio_maximo: val("mcmv.subsidio_maximo"), prazo_maximo: val("mcmv.prazo_maximo"), elegibilidade: val("mcmv.elegibilidade"),
        cotas_financiamento: val("mcmv.cotas_financiamento"), teto_opcional_renda_ate_5000: val("mcmv.teto_opcional_renda_ate_5000"), reducao_taxa_cotista: val("mcmv.reducao_taxa_cotista"),
        limite_municipal: vm ? { tabela_versao: vm.versao, vigencia_inicio: vm.vigencia_inicio, municipios: vm.total, fonte: vm.fonte_url, consulta: "/v1/municipios?ibge={codigo_ibge}" } : null,
      },
      mcmv_classe_media: {
        renda: val("mcmv_classe_media.renda_faixa_4"), taxa_nominal_aa: val("mcmv_classe_media.taxa_nominal"), teto_imovel: val("mcmv_classe_media.teto_imovel"),
        prazo_maximo: val("mcmv_classe_media.prazo_maximo"), cotas_financiamento: val("mcmv_classe_media.cotas_financiamento"), elegibilidade: val("mcmv_classe_media.elegibilidade"),
        sistema_amortizacao: val("mcmv_classe_media.sistema_amortizacao"), orcamento: val("mcmv_classe_media.orcamento"),
      },
      pro_cotista: {
        taxa_nominal_aa: val("pro_cotista.taxa_nominal"), renda: val("pro_cotista.renda"), teto_imovel: val("pro_cotista.teto_imovel"), elegibilidade: val("pro_cotista.elegibilidade"),
        cotas_financiamento: val("pro_cotista.cotas_financiamento"), contrapartida_minima: val("pro_cotista.contrapartida_minima"), composicao_taxa: val("pro_cotista.composicao_taxa"), orcamento: val("pro_cotista.orcamento"),
      },
      mcmv_rural: { renda_anual_faixas: val("mcmv_rural.renda_anual_faixas"), aviso: "Renda ANUAL. Não usar junto com as faixas urbanas de renda mensal." },
      sfh: { cota_maxima: val("sfh.cota_maxima"), teto_avaliacao: val("sfh.teto_avaliacao"), cet_maximo_aa: val("sfh.cet_maximo") },
      condicoes_comerciais: com,
      motor_regras: { endpoint: "/v1/avaliar", camadas_de_limite: ["normativo", "comercial", "capacidade_pagamento", "avaliacao"], criterio: "menor limite entre os comprovadamente aplicáveis; desconhecido fica null" },
      divergencias_em_aberto: (div.data ?? []).map((d: any) => ({ fonte: d.fonte_id, resumo: d.resumo, detectado_em: d.detectado_em })),
      sistemas_amortizacao: ["SAC", "PRICE"],
      pendencias_validacao: pendentes,
      avisos: [
        "Só entram aqui regras vigentes e indicadores validados. Itens pendentes não devem ser usados como regra no cálculo.",
        "Taxas do MCMV e do Pró-Cotista são nominais ao ano; a fonte oficial não informa a taxa efetiva nem o CET.",
        "O teto das Faixas 1 e 2 depende do município (R$ 210 mil a R$ 275 mil): consulte /v1/municipios pelo código IBGE.",
        "Condições comerciais são anunciadas pelos bancos ou negociadas com gerentes; não são ofertas garantidas e saem do cálculo quando vencem.",
        "\"Pronto para morar\" não significa imóvel novo: informe novo ou usado para fechar as cotas.",
      ],
      fontes_principais: [MCID_MCMV, MCID_CLASSE_MEDIA, "https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf", "https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf", "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados", OLINDA],
    };
    const versao = (await sha256(JSON.stringify({ ...corpo, gerado_em: undefined }))).slice(0, 16);
    return { versao_config: versao, ...corpo };
  });
}

async function atualizacoes() {
  return emCache("atualizacoes", async () => {
    const [logs, pend, fs] = await Promise.all([
      srv.from("fin_sync_log").select("id,rotina,origem,iniciado_em,concluido_em,status,itens_ok,itens_erro,detalhes").order("iniciado_em", { ascending: false }).limit(30),
      srv.from("fin_alteracoes_pendentes").select("id,fonte_id,tipo,referencia,resumo,detectado_em,situacao,decidido_em").order("detectado_em", { ascending: false }).limit(50),
      fontes(),
    ]);
    if (logs.error) throw logs.error;
    if (pend.error) throw pend.error;
    return {
      sincronizacoes: logs.data,
      alteracoes: pend.data,
      pendentes: (pend.data ?? []).filter((p: any) => p.situacao === "pendente").length,
      fontes: Object.values(fs).map((f: any) => ({ id: f.id, nome: f.nome, orgao: f.orgao, url: f.url, tipo: f.tipo, periodicidade: f.periodicidade, automatizada: f.automatizada, ultima_consulta: f.ultima_consulta, ultimo_status: f.ultimo_status, observacao: f.observacao })),
    };
  }, 30_000);
}

function aceitar(p: URLSearchParams, permitidos: string[]) {
  for (const k of p.keys()) if (!permitidos.includes(k)) throw new Invalido(`Parâmetro desconhecido: "${k}".`);
}
function lista(v: string | null, validos: string[], nome: string) {
  if (!v) return undefined;
  const itens = v.split(",").map((s) => s.trim()).filter(Boolean);
  if (!itens.length || itens.some((i) => !validos.includes(i))) throw new Invalido(`"${nome}" aceita: ${validos.join(", ")}.`);
  return itens;
}

// ---------- administração ----------
async function autorizado(req: Request, corpo: any) {
  if (corpo?.token) {
    const { data } = await srv.from("config").select("valor").eq("chave", "cron").maybeSingle();
    const esperado = (data?.valor as any)?.token;
    if (esperado && corpo.token === esperado) return "cron";
  }
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const u = createClient(URL_SB, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data } = await u.rpc("eh_admin");
    if (data === true) {
      const { data: usr } = await u.auth.getUser();
      return `admin:${usr?.user?.email ?? usr?.user?.id ?? "?"}`;
    }
  }
  return null;
}

async function admin(req: Request, rota: string) {
  let corpo: any = {};
  try { corpo = await req.json(); } catch { corpo = {}; }
  const quem = await autorizado(req, corpo);
  if (!quem) return new Response(JSON.stringify({ erro: { codigo: "nao_autorizado", mensagem: "Operação administrativa." } }), { status: 401, headers: { "Content-Type": "application/json" } });
  const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

  if (rota === "/v1/admin/sync") {
    const rotina = String(corpo.rotina ?? "tudo");
    if (!["tudo", "indicadores", "bancos", "normas"].includes(rotina)) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "rotina: tudo, indicadores, bancos ou normas." } });
    return resp(200, { resultado: await executarSync(rotina, quem === "cron" ? "cron" : quem) });
  }
  let m = rota.match(/^\/v1\/admin\/alteracoes\/(\d+)$/);
  if (m) {
    const decisao = corpo.decisao;
    if (!["aprovar", "rejeitar"].includes(decisao)) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "decisao: aprovar ou rejeitar." } });
    const { data: alt } = await srv.from("fin_alteracoes_pendentes").select("*").eq("id", Number(m[1])).maybeSingle();
    if (!alt || alt.situacao !== "pendente") return resp(404, { erro: { codigo: "nao_encontrado", mensagem: "Alteração inexistente ou já decidida." } });
    if (decisao === "aprovar" && alt.tipo === "indicador_suspeito") {
      const codigo = String(alt.referencia).split("@")[0];
      const d = alt.depois ?? {};
      if (numero(d.valor) === null || !d.data_referencia) return resp(422, { erro: { codigo: "valor_invalido", mensagem: "Alteração sem valor válido." } });
      await srv.from("fin_indicadores_historico").upsert({ codigo, data_referencia: d.data_referencia, valor: d.valor, data_fim: d.data_fim ?? null }, { onConflict: "codigo,data_referencia" });
      await srv.from("fin_indicadores").update({ valor: d.valor, data_referencia: d.data_referencia, data_fim: d.data_fim ?? null, situacao: "validado", atualizado_em: new Date().toISOString() }).eq("codigo", codigo);
    }
    await srv.from("fin_alteracoes_pendentes").update({ situacao: decisao === "aprovar" ? "aprovada" : "rejeitada", decidido_por: quem, decidido_em: new Date().toISOString(), observacao: corpo.observacao ? String(corpo.observacao).slice(0, 1000) : null }).eq("id", alt.id);
    cache.clear();
    return resp(200, { ok: true, observacao: alt.tipo === "normativa" && decisao === "aprovar" ? "Alteração normativa reconhecida. Atualize as regras afetadas em /v1/admin/regras." : undefined });
  }
  m = rota.match(/^\/v1\/admin\/regras\/(\d+)\/(validar|rejeitar)$/);
  if (m) {
    const { data: r } = await srv.from("fin_regras").select("*").eq("id", Number(m[1])).maybeSingle();
    if (!r || r.situacao !== "pendente_validacao") return resp(404, { erro: { codigo: "nao_encontrado", mensagem: "Regra inexistente ou não pendente." } });
    const agora = new Date().toISOString();
    if (m[2] === "validar") {
      const { data: atual } = await srv.from("fin_regras").select("id,versao").eq("programa", r.programa).eq("chave", r.chave).eq("situacao", "vigente").maybeSingle();
      if (atual) await srv.from("fin_regras").update({ situacao: "substituida", vigencia_fim: r.vigencia_inicio ?? agora.slice(0, 10) }).eq("id", atual.id);
      await srv.from("fin_regras").update({ situacao: "vigente", versao: (atual?.versao ?? 0) + 1, validado_por: quem, validado_em: agora, observacao: corpo.observacao ? String(corpo.observacao).slice(0, 1000) : r.observacao }).eq("id", r.id);
    } else {
      await srv.from("fin_regras").update({ situacao: "rejeitada", validado_por: quem, validado_em: agora, observacao: corpo.observacao ? String(corpo.observacao).slice(0, 1000) : r.observacao }).eq("id", r.id);
    }
    cache.clear();
    return resp(200, { ok: true });
  }
  if (rota === "/v1/admin/regras") {
    const obrig = ["programa", "chave", "descricao", "valor", "fonte_id", "url_oficial"];
    for (const k of obrig) if (corpo[k] === undefined || corpo[k] === null || corpo[k] === "") return resp(400, { erro: { codigo: "parametro_invalido", mensagem: `Campo obrigatório: ${k}.` } });
    if (!/^https:\/\//.test(String(corpo.url_oficial))) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "url_oficial precisa ser HTTPS." } });
    // Toda regra nova entra pendente; a vigência só começa com /validar
    const { data, error } = await srv.from("fin_regras").insert({
      programa: String(corpo.programa), chave: String(corpo.chave), descricao: String(corpo.descricao).slice(0, 500), valor: corpo.valor,
      unidade: corpo.unidade ?? null, modalidade: corpo.modalidade ?? null, vigencia_inicio: corpo.vigencia_inicio ?? null, publicado_em: corpo.publicado_em ?? null,
      ato_normativo: corpo.ato_normativo ?? null, fonte_id: String(corpo.fonte_id), url_oficial: String(corpo.url_oficial), situacao: "pendente_validacao",
      ultima_consulta: new Date().toISOString(), observacao: corpo.observacao ?? null,
    }).select("id").single();
    if (error) return resp(400, { erro: { codigo: "invalido", mensagem: error.message } });
    cache.clear();
    return resp(201, { id: data.id, situacao: "pendente_validacao" });
  }
  // ----- municípios: importação em staging, validação e publicação -----
  if (rota === "/v1/admin/municipios/importar") {
    const versao = String(corpo.versao ?? "");
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(versao)) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "versao: 3 a 40 caracteres (letras, números, . _ -)." } });
    if (!Array.isArray(corpo.cabecalho) || !Array.isArray(corpo.linhas) || corpo.linhas.length < 1 || corpo.linhas.length > 2000) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "Envie cabecalho (lista) e linhas (1 a 2000 por chamada)." } });
    const { data: v0 } = await srv.from("fin_municipios_versoes").select("situacao").eq("versao", versao).maybeSingle();
    if (v0 && v0.situacao !== "staging") return resp(409, { erro: { codigo: "versao_fechada", mensagem: `Versão ${versao} já está ${v0.situacao}.` } });
    if (!v0) {
      if (!/^https:\/\//.test(String(corpo.fonte_url ?? "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(corpo.vigencia_inicio ?? "")) || !corpo.arquivo) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "Primeiro lote exige arquivo, fonte_url (HTTPS) e vigencia_inicio (AAAA-MM-DD)." } });
      const { error } = await srv.from("fin_municipios_versoes").insert({ versao, arquivo: String(corpo.arquivo).slice(0, 200), fonte_url: String(corpo.fonte_url), vigencia_inicio: corpo.vigencia_inicio, importado_por: quem, observacao: corpo.observacao ? String(corpo.observacao).slice(0, 500) : null });
      if (error) return resp(400, { erro: { codigo: "invalido", mensagem: error.message } });
    }
    const norm = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
    const cab = corpo.cabecalho.map(norm);
    const mapa: Record<string, string> = corpo.mapa && typeof corpo.mapa === "object" ? Object.fromEntries(Object.entries(corpo.mapa).map(([k, v]) => [k, norm(v)])) : {};
    const col = (campo: string, ...cands: string[]) => {
      if (mapa[campo]) return cab.indexOf(mapa[campo]);
      for (const c of cands) { const i = cab.findIndex((h: string) => h === c || (c.endsWith("*") && h.startsWith(c.slice(0, -1)))); if (i >= 0) return i; }
      return -1;
    };
    const idx = {
      ibge: col("ibge", "CO_IBGE", "IBGE", "CODIGO_IBGE"), municipio: col("municipio", "NO_MUNICIPIO", "MUNICIPIO"), uf: col("uf", "SG_UF", "UF"),
      regiao: col("regiao", "NO_REGIAO", "REGIAO"), sg_regiao: col("sg_regiao", "SG_REGIAO"), recorte: col("recorte", "CO_RECORTE"), grupo: col("grupo_regional", "CO_GRUPO_REGIONAL"),
      tipo: col("tipo_territorio", "NO_TIPO"), pop: col("populacao", "POPULACAO*"), capital: col("capital", "IC_CAPITAL"), rm: col("regiao_metropolitana", "IC_RM"),
      regic: col("regic", "DENOMINACAO_DA_HIERARQUIA"), lim: col("limite_faixas_1_2", "VLR_LIMITE_HAB_POPULAR_ATE*", "LIMITE_FAIXAS_1_2"),
      seg: col("limite_faixa_seguinte_tabela", "VLR_LIMITE_HAB_POPULAR_ACIMA*"), cm: col("limite_classe_media_tabela", "VR_LIMITE_OP_ESPECIAIS_CLASSE_MEDIA*"), ant: col("limite_anterior", "VR_LIMITE_HAB_POPULAR_ANTERIOR*"),
    };
    const faltando = ["ibge", "municipio", "uf", "lim"].filter((k) => (idx as any)[k] < 0);
    if (faltando.length) return resp(422, { erro: { codigo: "colunas_ausentes", mensagem: `Colunas obrigatórias não encontradas: ${faltando.join(", ")}. Use "mapa" para indicar o nome da coluna.` } });
    const SIG: Record<string, string> = { NORTE: "N", NORDESTE: "NE", CENTRO_OESTE: "CO", SUDESTE: "SE", SUL: "S" };
    const UF_REG: Record<string, string> = { AC: "N", AM: "N", AP: "N", PA: "N", RO: "N", RR: "N", TO: "N", AL: "NE", BA: "NE", CE: "NE", MA: "NE", PB: "NE", PE: "NE", PI: "NE", RN: "NE", SE: "NE", DF: "CO", GO: "CO", MS: "CO", MT: "CO", ES: "SE", MG: "SE", RJ: "SE", SP: "SE", PR: "S", RS: "S", SC: "S" };
    const num = (x: unknown) => { if (x === null || x === undefined || x === "") return null; const n = Number(String(x).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
    const numInt = (x: unknown) => { if (typeof x === "number") return x; return num(x); };
    const sim = (x: unknown) => (x === null || x === undefined || x === "" ? null : /^s/i.test(String(x)));
    const erros: string[] = [];
    const registros: any[] = [];
    corpo.linhas.forEach((l: any[], k: number) => {
      if (!Array.isArray(l)) { erros.push(`linha ${k + 1}: formato inválido`); return; }
      const ibge = numInt(l[idx.ibge]), uf = String(l[idx.uf] ?? "").trim().toUpperCase(), lim = numInt(l[idx.lim]);
      const sg = idx.sg_regiao >= 0 && l[idx.sg_regiao] ? String(l[idx.sg_regiao]).trim().toUpperCase() : idx.regiao >= 0 ? SIG[norm(l[idx.regiao])] : null;
      const problemas: string[] = [];
      if (!ibge || !Number.isInteger(ibge) || ibge < 1100000 || ibge > 5399999) problemas.push("IBGE inválido");
      if (!UF_REG[uf]) problemas.push("UF inválida");
      else if (ibge && String(ibge).slice(0, 2) !== ({ RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17", MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27", SE: "28", BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53" } as Record<string, string>)[uf]) problemas.push("IBGE não corresponde à UF");
      if (UF_REG[uf] && sg && UF_REG[uf] !== sg) problemas.push("região não corresponde à UF");
      if (lim === null || lim < 100000 || lim > 400000) problemas.push("limite das Faixas 1 e 2 ausente ou fora de R$ 100 mil a R$ 400 mil");
      if (!String(l[idx.municipio] ?? "").trim()) problemas.push("nome do município vazio");
      if (problemas.length) { if (erros.length < 50) erros.push(`linha ${k + 1} (IBGE ${l[idx.ibge] ?? "?"}): ${problemas.join("; ")}`); return; }
      const bruto: Record<string, unknown> = {};
      corpo.cabecalho.forEach((h: unknown, i: number) => { if (l[i] !== null && l[i] !== undefined && l[i] !== "") bruto[String(h).slice(0, 80)] = l[i]; });
      registros.push({
        versao, ibge, municipio: String(l[idx.municipio]).trim().slice(0, 120), uf, regiao: idx.regiao >= 0 ? String(l[idx.regiao] ?? "").trim() : UF_REG[uf], sg_regiao: UF_REG[uf],
        recorte: idx.recorte >= 0 ? (l[idx.recorte] ?? null) : null, grupo_regional: idx.grupo >= 0 ? numInt(l[idx.grupo]) : null, tipo_territorio: idx.tipo >= 0 ? (l[idx.tipo] ?? null) : null,
        populacao: idx.pop >= 0 ? numInt(l[idx.pop]) : null, capital: idx.capital >= 0 ? sim(l[idx.capital]) : null, regiao_metropolitana: idx.rm >= 0 ? sim(l[idx.rm]) : null,
        regic: idx.regic >= 0 ? (l[idx.regic] ?? null) : null, limite_faixas_1_2: lim,
        limite_faixa_seguinte_tabela: idx.seg >= 0 ? numInt(l[idx.seg]) : null, limite_classe_media_tabela: idx.cm >= 0 ? numInt(l[idx.cm]) : null, limite_anterior: idx.ant >= 0 ? numInt(l[idx.ant]) : null,
        bruto,
      });
    });
    for (let i = 0; i < registros.length; i += 500) {
      const { error } = await srv.from("fin_municipios").upsert(registros.slice(i, i + 500), { onConflict: "versao,ibge" });
      if (error) return resp(400, { erro: { codigo: "invalido", mensagem: error.message } });
    }
    const { count } = await srv.from("fin_municipios").select("ibge", { count: "exact", head: true }).eq("versao", versao);
    await srv.from("fin_municipios_versoes").update({ total: count ?? 0, validacao: {} }).eq("versao", versao);
    return resp(200, { versao, situacao: "staging", recebidas: corpo.linhas.length, gravadas: registros.length, rejeitadas: corpo.linhas.length - registros.length, erros, total_na_versao: count ?? 0 });
  }
  m = rota.match(/^\/v1\/admin\/municipios\/([A-Za-z0-9._-]{3,40})\/(validar|publicar|rejeitar)$/);
  if (m) {
    const versao = m[1];
    const { data: v } = await srv.from("fin_municipios_versoes").select("*").eq("versao", versao).maybeSingle();
    if (!v) return resp(404, { erro: { codigo: "nao_encontrado", mensagem: "Versão inexistente." } });
    if (v.situacao !== "staging") return resp(409, { erro: { codigo: "versao_fechada", mensagem: `Versão já está ${v.situacao}.` } });
    const agora = new Date().toISOString();
    if (m[2] === "rejeitar") {
      await srv.from("fin_municipios_versoes").update({ situacao: "rejeitada", publicado_por: quem, publicado_em: agora, observacao: corpo.observacao ? String(corpo.observacao).slice(0, 500) : v.observacao }).eq("versao", versao);
      return resp(200, { ok: true, situacao: "rejeitada" });
    }
    if (m[2] === "validar") {
      const linhas: any[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await srv.from("fin_municipios").select("ibge,uf,municipio,limite_faixas_1_2").eq("versao", versao).order("ibge").range(de, de + 999);
        if (error) throw error;
        linhas.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      const atual = await versaoMunicipios();
      const anteriores = new Map<number, any>();
      if (atual) for (let de = 0; ; de += 1000) {
        const { data } = await srv.from("fin_municipios").select("ibge,municipio,uf,limite_faixas_1_2").eq("versao", atual.versao).order("ibge").range(de, de + 999);
        for (const a of data ?? []) anteriores.set(a.ibge, a);
        if (!data || data.length < 1000) break;
      }
      const ufs = new Set(linhas.map((l) => l.uf));
      const sc = linhas.filter((l) => l.uf === "SC");
      const tetoRegra = Number(((await regras({ programas: ["mcmv"], situacoes: ["vigente"] })) as any[]).find((r) => r.chave === "teto_imovel_faixas_1_2")?.valor?.max ?? 0);
      const acimaRegra = linhas.filter((l) => Number(l.limite_faixas_1_2) > tetoRegra).length;
      const novos = linhas.filter((l) => !anteriores.has(l.ibge)).length;
      const removidos = atual ? [...anteriores.keys()].filter((k) => !linhas.some((l) => l.ibge === k)).length : 0;
      const alterados = linhas.filter((l) => anteriores.has(l.ibge) && Number(anteriores.get(l.ibge).limite_faixas_1_2) !== Number(l.limite_faixas_1_2));
      const errosV: string[] = [], alertas: string[] = [];
      if (linhas.length < 5500 || linhas.length > 5700) errosV.push(`Total de ${linhas.length} municípios; esperado entre 5.500 e 5.700.`);
      if (ufs.size !== 27) errosV.push(`${ufs.size} UFs; esperado 27.`);
      if (sc.length < 290) errosV.push(`${sc.length} municípios de SC; esperado ao menos 290.`);
      if (acimaRegra) alertas.push(`${acimaRegra} município(s) com limite acima do teto vigente da regra (${tetoRegra}). Atualize a regra se a tabela nova elevou o teto.`);
      if (alterados.length) alertas.push(`${alterados.length} município(s) com limite alterado em relação à versão vigente.`);
      const validacao = {
        ok: errosV.length === 0, validado_em: agora, validado_por: quem, total: linhas.length, ufs: ufs.size, sc: sc.length, novos, removidos, alterados: alterados.length,
        amostra_sc_alterados: alterados.filter((l) => l.uf === "SC").slice(0, 20).map((l) => ({ ibge: l.ibge, municipio: l.municipio, antes: Number(anteriores.get(l.ibge).limite_faixas_1_2), depois: Number(l.limite_faixas_1_2) })),
        erros: errosV, alertas, comparado_com: atual?.versao ?? null,
      };
      await srv.from("fin_municipios_versoes").update({ validacao, total: linhas.length }).eq("versao", versao);
      await srv.from("fin_alteracoes_pendentes").insert({ fonte_id: "caixa_tabela_municipios", tipo: "municipios", referencia: `municipios:${versao}`, resumo: `Tabela de municípios ${versao} importada: ${linhas.length} municípios, ${alterados.length} limite(s) alterado(s). ${validacao.ok ? "Pronta para publicar." : "Com erros: " + errosV.join(" ")}`, depois: validacao });
      return resp(200, { versao, validacao });
    }
    // publicar
    if (!v.validacao?.ok) return resp(422, { erro: { codigo: "nao_validada", mensagem: "Valide a versão sem erros antes de publicar." } });
    const { count } = await srv.from("fin_municipios").select("ibge", { count: "exact", head: true }).eq("versao", versao);
    if (count !== v.validacao.total) return resp(422, { erro: { codigo: "alterada_apos_validacao", mensagem: "A versão mudou depois da validação. Valide de novo." } });
    await srv.from("fin_municipios_versoes").update({ situacao: "substituida" }).eq("situacao", "vigente");
    await srv.from("fin_municipios_versoes").update({ situacao: "vigente", publicado_por: quem, publicado_em: agora }).eq("versao", versao);
    await srv.from("fin_alteracoes_pendentes").update({ situacao: "aprovada", decidido_por: quem, decidido_em: agora }).eq("referencia", `municipios:${versao}`).eq("situacao", "pendente");
    cache.clear();
    return resp(200, { ok: true, versao, situacao: "vigente" });
  }

  // ----- condições comerciais e negociadas -----
  const CAMPOS_COND = ["camada", "banco", "banco_nome", "programa", "modalidade", "tipo_imovel", "condicao_imovel", "sistema", "indexador", "taxa", "taxa_max", "tipo_taxa", "taxa_a_partir_de", "periodicidade_taxa", "cota_max_pct", "base_cota", "prazo_max_meses", "renda_min", "renda_max", "valor_imovel_max", "valor_avaliacao_max", "regioes", "restricoes", "fonte_id", "url_fonte", "data_referencia", "data_consulta", "validade", "observacao"];
  // Esta API é pública: recusa qualquer sinal de dado pessoal de cliente
  const dadoPessoal = (o: Record<string, unknown>) => {
    const extras = Object.keys(o).filter((k) => !CAMPOS_COND.includes(k) && k !== "token");
    if (extras.length) return `Campos não permitidos: ${extras.join(", ")}.`;
    const txt = JSON.stringify(o);
    if (/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(txt.replace(/"(taxa|taxa_max|cota_max_pct|renda_min|renda_max|valor_imovel_max|valor_avaliacao_max|prazo_max_meses)":[\d.]+/g, ""))) return "Parece conter CPF. Não registre dados de clientes.";
    if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(txt)) return "Parece conter e-mail. Não registre dados de clientes.";
    if (/\(?\d{2}\)?\s?9\d{4}-?\d{4}/.test(txt)) return "Parece conter telefone. Não registre dados de clientes.";
    return null;
  };
  const historico = (id: number, acao: string, antes: unknown, depois: unknown) => srv.from("fin_condicoes_historico").insert({ condicao_id: id, acao, antes, depois, por: quem });
  if (rota === "/v1/admin/condicoes") {
    const pii = dadoPessoal(corpo);
    if (pii) return resp(422, { erro: { codigo: "dado_pessoal", mensagem: pii } });
    if (!["comercial_anunciada", "negociada_manual"].includes(corpo.camada)) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "camada: comercial_anunciada ou negociada_manual (as médias BCB e o Open Finance são coletados automaticamente)." } });
    for (const k of ["banco", "banco_nome", "modalidade", "fonte_id", "url_fonte"]) if (!corpo[k]) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: `Campo obrigatório: ${k}.` } });
    if (!/^https:\/\//.test(String(corpo.url_fonte))) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "url_fonte precisa ser HTTPS." } });
    if (corpo.camada === "negociada_manual" && !corpo.validade) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "Condição negociada exige validade." } });
    if (corpo.taxa !== undefined && corpo.taxa !== null && !corpo.tipo_taxa) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "Informe tipo_taxa (nominal, efetiva ou nao_informado)." } });
    const reg: Record<string, unknown> = {};
    for (const k of CAMPOS_COND) if (corpo[k] !== undefined) reg[k] = corpo[k];
    const { data, error } = await srv.from("fin_condicoes").insert({ ...reg, status: "pendente_validacao", criado_por: quem }).select("*").single();
    if (error) return resp(400, { erro: { codigo: "invalido", mensagem: error.message } });
    await historico(data.id, "cadastrar", null, data);
    return resp(201, { id: data.id, status: "pendente_validacao" });
  }
  if (rota === "/v1/admin/condicoes/listar") {
    await srv.rpc("fin_expirar_condicoes");
    let q = srv.from("fin_condicoes").select("*").order("id", { ascending: false }).limit(500);
    if (corpo.status) q = q.eq("status", String(corpo.status));
    if (corpo.banco) q = q.eq("banco", String(corpo.banco));
    const { data, error } = await q;
    if (error) throw error;
    return resp(200, { dados: data });
  }
  m = rota.match(/^\/v1\/admin\/condicoes\/(\d+)\/(editar|validar|expirar|rejeitar)$/);
  if (m) {
    const { data: c } = await srv.from("fin_condicoes").select("*").eq("id", Number(m[1])).maybeSingle();
    if (!c) return resp(404, { erro: { codigo: "nao_encontrado", mensagem: "Condição inexistente." } });
    const agora = new Date().toISOString();
    const acao = m[2];
    if (acao === "editar") {
      const campos = corpo.campos && typeof corpo.campos === "object" ? corpo.campos : null;
      if (!campos || !Object.keys(campos).length) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "Envie campos a alterar em \"campos\"." } });
      const pii = dadoPessoal(campos);
      if (pii) return resp(422, { erro: { codigo: "dado_pessoal", mensagem: pii } });
      if (campos.camada && !["comercial_anunciada", "negociada_manual"].includes(campos.camada)) return resp(400, { erro: { codigo: "parametro_invalido", mensagem: "camada inválida." } });
      if (["rejeitada"].includes(c.status)) return resp(409, { erro: { codigo: "fechada", mensagem: "Condição rejeitada não pode ser editada; cadastre outra." } });
      // Toda edição volta para validação
      const { data: d, error } = await srv.from("fin_condicoes").update({ ...campos, status: "pendente_validacao", validado_por: null, validado_em: null, atualizado_em: agora }).eq("id", c.id).select("*").single();
      if (error) return resp(400, { erro: { codigo: "invalido", mensagem: error.message } });
      await historico(c.id, "editar", c, d);
      cache.clear();
      return resp(200, { ok: true, status: "pendente_validacao" });
    }
    const transicoes: Record<string, { de: string[]; para: string }> = {
      validar: { de: ["pendente_validacao"], para: "validada" }, expirar: { de: ["pendente_validacao", "validada"], para: "expirada" }, rejeitar: { de: ["pendente_validacao"], para: "rejeitada" },
    };
    const t = transicoes[acao];
    if (!t.de.includes(c.status)) return resp(409, { erro: { codigo: "transicao_invalida", mensagem: `Não é possível ${acao} uma condição ${c.status}.` } });
    if (acao === "validar" && c.validade && c.validade < hojeBR()) return resp(422, { erro: { codigo: "vencida", mensagem: "Validade já passou; edite a validade antes de validar." } });
    const upd: Record<string, unknown> = { status: t.para, atualizado_em: agora };
    if (acao === "validar") { upd.validado_por = quem; upd.validado_em = agora; }
    if (corpo.observacao) upd.observacao = String(corpo.observacao).slice(0, 1000);
    await srv.from("fin_condicoes").update(upd).eq("id", c.id);
    await historico(c.id, acao, { status: c.status }, upd);
    cache.clear();
    return resp(200, { ok: true, status: t.para });
  }
  return resp(404, { erro: { codigo: "rota_inexistente", mensagem: "Rota administrativa não encontrada." } });
}

async function hashIp(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "sem-ip";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("api-financeira|" + ip));
  return "ip:" + [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const rota = u.pathname.replace(/^.*?\/api-financeira/, "").replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (rota.startsWith("/v1/admin/")) {
    if (req.method !== "POST") return erro(req, 405, "metodo_nao_permitido", "Use POST.", { Allow: "POST" });
    try { return await admin(req, rota); } catch (e) {
      console.error("api-financeira admin", rota, (e as Error)?.message ?? e);
      return erro(req, 500, "erro_interno", "Falha na operação administrativa.");
    }
  }
  if (req.method !== "GET" && req.method !== "HEAD") return erro(req, 405, "metodo_nao_permitido", "A API pública é somente leitura (GET).", { Allow: "GET, OPTIONS" });

  try {
    if (rota === "/v1/health") {
      aceitar(u.searchParams, []);
      const { data } = await srv.from("fin_sync_log").select("rotina,status,concluido_em").order("iniciado_em", { ascending: false }).limit(15);
      const ultima: Record<string, unknown> = {};
      for (const l of data ?? []) if (!ultima[l.rotina]) ultima[l.rotina] = { status: l.status, concluido_em: l.concluido_em };
      return json(req, 200, { status: "ok", versao: VERSAO, ultima_sincronizacao: ultima }, { "Cache-Control": "no-store" });
    }

    const { data: liberado, error: eLim } = await srv.rpc("fin_api_contar", { p_chave: await hashIp(req), p_limite: LIMITE_MIN });
    if (eLim) console.error("api-financeira limite", eLim.message);
    else if (liberado === false) return erro(req, 429, "limite_excedido", `Limite de ${LIMITE_MIN} requisições por minuto. Tente de novo em instantes.`, { "Retry-After": "60" });

    if (rota === "/v1/indicadores") {
      aceitar(u.searchParams, ["codigo", "historico"]);
      const lst = await indicadores();
      const codigo = u.searchParams.get("codigo");
      const hist = u.searchParams.get("historico");
      if (codigo && !lst.some((i: any) => i.codigo === codigo)) throw new Invalido(`"codigo" aceita: ${lst.map((i: any) => i.codigo).join(", ")}.`);
      if (hist && (!/^\d{1,3}$/.test(hist) || Number(hist) < 1 || Number(hist) > 120)) throw new Invalido(`"historico" aceita de 1 a 120.`);
      if (hist && !codigo) throw new Invalido(`"historico" exige "codigo".`);
      let dados: any = codigo ? lst.filter((i: any) => i.codigo === codigo) : lst;
      if (codigo && hist) {
        const { data } = await srv.from("fin_indicadores_historico").select("data_referencia,valor,data_fim").eq("codigo", codigo).order("data_referencia", { ascending: false }).limit(Number(hist));
        dados = dados.map((d: any) => ({ ...d, historico: (data ?? []).map((h) => ({ data_referencia: h.data_referencia, valor: Number(h.valor), data_fim: h.data_fim })) }));
      }
      return json(req, 200, { dados });
    }
    if (rota === "/v1/bancos") {
      aceitar(u.searchParams, ["todas"]);
      const t = u.searchParams.get("todas");
      if (t && !["0", "1"].includes(t)) throw new Invalido(`"todas" aceita 0 ou 1.`);
      return json(req, 200, { dados: await bancos(t === "1") });
    }
    if (rota === "/v1/mcmv" || rota === "/v1/pro-cotista") {
      aceitar(u.searchParams, ["incluir_pendentes"]);
      const inc = u.searchParams.get("incluir_pendentes");
      if (inc && !["0", "1"].includes(inc)) throw new Invalido(`"incluir_pendentes" aceita 0 ou 1.`);
      const programas = rota === "/v1/mcmv" ? ["mcmv", "mcmv_classe_media"] : ["pro_cotista"];
      const rs = await regras({ programas, situacoes: inc === "1" ? ["vigente", "pendente_validacao"] : ["vigente"] });
      return json(req, 200, { dados: { vigentes: rs.filter((r: any) => r.situacao === "vigente"), ...(inc === "1" ? { pendentes_validacao: rs.filter((r: any) => r.situacao === "pendente_validacao") } : {}) } });
    }
    if (rota === "/v1/regras") {
      aceitar(u.searchParams, ["programa", "situacao"]);
      const programas = lista(u.searchParams.get("programa"), PROGRAMAS, "programa");
      const situacoes = lista(u.searchParams.get("situacao"), SITUACOES, "situacao");
      return json(req, 200, { dados: await regras({ programas, situacoes }) });
    }
    if (rota === "/v1/atualizacoes") {
      aceitar(u.searchParams, []);
      return json(req, 200, { dados: await atualizacoes() }, { "Cache-Control": "public, max-age=30" });
    }
    if (rota === "/v1/municipios") {
      aceitar(u.searchParams, ["ibge", "uf", "busca"]);
      const ibge = u.searchParams.get("ibge"), uf = u.searchParams.get("uf"), busca = u.searchParams.get("busca");
      if (ibge && !/^\d{7}$/.test(ibge)) throw new Invalido(`"ibge" deve ter 7 dígitos.`);
      if (uf && !/^[A-Z]{2}$/.test(uf)) throw new Invalido(`"uf" deve ter 2 letras maiúsculas.`);
      if (busca && (busca.length < 3 || busca.length > 60 || /[%_\\]/.test(busca))) throw new Invalido(`"busca" aceita de 3 a 60 caracteres, sem % ou _.`);
      if (!ibge && !uf && !busca) throw new Invalido(`Informe "ibge", "uf" ou "busca".`);
      const v = await versaoMunicipios();
      if (!v) return erro(req, 503, "sem_tabela", "Nenhuma tabela de municípios publicada.");
      if (ibge) {
        const m = await municipioPorIbge(Number(ibge));
        if (!m) return erro(req, 404, "nao_encontrado", "Município não encontrado na tabela vigente.");
        return json(req, 200, { dados: formatarMunicipio(m.raw, v) });
      }
      const dados = await emCache(`mun:l:${uf}:${busca}`, async () => {
        let q = srv.from("fin_municipios").select(COLS_MUN).eq("versao", v.versao).order("municipio").limit(1000);
        if (uf) q = q.eq("uf", uf);
        if (busca) q = q.ilike("municipio", `%${busca}%`);
        const { data, error } = await q;
        if (error) throw error;
        return (data ?? []).map((m: any) => formatarMunicipio(m, v));
      }, 300_000);
      return json(req, 200, { dados, tabela: { versao: v.versao, arquivo: v.arquivo, url: v.fonte_url, vigencia_inicio: v.vigencia_inicio, total: v.total } });
    }
    if (rota === "/v1/condicoes") {
      aceitar(u.searchParams, ["banco", "programa", "camada"]);
      const banco = u.searchParams.get("banco");
      if (banco && !Object.keys(BANCOS).includes(banco)) throw new Invalido(`"banco" aceita: ${Object.keys(BANCOS).join(", ")}.`);
      const programa = u.searchParams.get("programa");
      if (programa && !PROGRAMAS.includes(programa)) throw new Invalido(`"programa" aceita: ${PROGRAMAS.join(", ")}.`);
      const camadas = lista(u.searchParams.get("camada"), ["media_bcb", "open_finance", "comercial_anunciada", "negociada_manual"], "camada");
      return json(req, 200, { dados: await condicoesCamadas({ banco: banco ?? undefined, programa: programa ?? undefined, camadas }), aviso: "Camadas: (1) média BCB de operações já contratadas; (2) faixa publicada pelo banco no Open Finance; (3) condição comercial anunciada; (4) condição negociada com gerente. Nenhuma é oferta garantida." });
    }
    if (rota === "/v1/avaliar") {
      return json(req, 200, { dados: await avaliarRequisicao(u.searchParams) }, { "Cache-Control": "no-store" });
    }
    if (rota === "/v1/configuracao") {
      aceitar(u.searchParams, []);
      const c: any = await configuracao();
      return json(req, 200, { dados: c }, { "X-Config-Versao": c.versao_config });
    }
    return erro(req, 404, "rota_inexistente", "Rota não encontrada. Veja a documentação da API.");
  } catch (e) {
    if (e instanceof Invalido) return erro(req, 400, "parametro_invalido", e.message);
    console.error("api-financeira", rota, (e as Error)?.message ?? e);
    return erro(req, 500, "erro_interno", "Não foi possível concluir a consulta. Tente novamente.");
  }
});
