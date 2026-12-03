// API financeira do Crédito Expresso PRO: indicadores do Banco Central, taxas por instituição e regras habitacionais.
// Independente da API de imóveis. Leitura pública (GET); sincronização e validação só com token do cron ou login de admin.
// Nunca substitui um dado válido por vazio, inválido ou não confirmado. Documentação: docs/API-FINANCEIRA-CREDITO-EXPRESSO.md
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const srv = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const VERSAO = "1.0.0";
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
const numerosDe = (t: string) => new Set(t.match(/R\$\s?[\d.]+(?:,\d{2})?(?:\s?(?:mil|milh(?:ão|ões)))?|\d{1,2},\d{2}\s?%/g) ?? []);
// Valores vigentes que precisam continuar aparecendo na página oficial
const CONFERIR = ["R$ 13.000,00", "R$ 9.600,00", "R$ 5.000,00", "R$ 3.200,00", "7,66%", "8,16%", "10,00%", "8,66%", "R$ 400 mil", "R$ 600 mil", "R$ 2,25 milhões", "R$ 65.000,00", "R$ 55.000,00", "35 anos"];

async function syncNormas() {
  const det: any[] = [];
  try {
    const html = await baixar(MCID_MCMV, { timeout: 30000, aceitar: "text/html" });
    const texto = textoPrincipal(html);
    if (!texto || texto.length < 500) throw new Error("conteúdo principal não encontrado; possível mudança de layout");
    const hash = await sha256(texto);
    const ausentes = CONFERIR.filter((v) => !texto.includes(v));
    const { data: mon } = await srv.from("fin_monitor").select("*").eq("fonte_id", "mcid_mcmv_fgts").maybeSingle();
    const agora = new Date().toISOString();
    if (!mon?.hash) {
      await srv.from("fin_monitor").upsert({ fonte_id: "mcid_mcmv_fgts", hash, conteudo: texto.slice(0, 20000), verificado_em: agora, alterado_em: agora });
      det.push({ item: "mcid_mcmv_fgts", ok: true, msg: "linha de base registrada", ausentes });
    } else if (mon.hash !== hash) {
      const antes = numerosDe(mon.conteudo ?? ""), depois = numerosDe(texto);
      const removidos = [...antes].filter((x) => !depois.has(x)), incluidos = [...depois].filter((x) => !antes.has(x));
      await srv.from("fin_alteracoes_pendentes").insert({
        fonte_id: "mcid_mcmv_fgts", tipo: "normativa", referencia: hash.slice(0, 16),
        resumo: `A página oficial do MCMV-FGTS mudou. Valores removidos: ${removidos.join(", ") || "nenhum"}. Valores incluídos: ${incluidos.join(", ") || "nenhum"}. As regras vigentes continuam até validação.`,
        antes: { hash: mon.hash, verificado_em: mon.verificado_em, trecho: String(mon.conteudo ?? "").slice(0, 6000) },
        depois: { hash, trecho: texto.slice(0, 6000), valores_removidos: removidos, valores_incluidos: incluidos, vigentes_ausentes: ausentes, url: MCID_MCMV },
      });
      await srv.from("fin_monitor").update({ hash, conteudo: texto.slice(0, 20000), verificado_em: agora, alterado_em: agora }).eq("fonte_id", "mcid_mcmv_fgts");
      det.push({ item: "mcid_mcmv_fgts", ok: true, msg: "alteração detectada e enviada para validação", removidos, incluidos });
    } else {
      await srv.from("fin_monitor").update({ verificado_em: agora }).eq("fonte_id", "mcid_mcmv_fgts");
      det.push({ item: "mcid_mcmv_fgts", ok: true, msg: "sem alteração", ausentes });
    }
    await srv.from("fin_regras").update({ ultima_consulta: agora }).eq("fonte_id", "mcid_mcmv_fgts").eq("situacao", "vigente");
    await marcarFonte("mcid_mcmv_fgts", true);
  } catch (e) {
    det.push({ item: "mcid_mcmv_fgts", ok: false, msg: String((e as Error).message ?? e).slice(0, 200) });
    await marcarFonte("mcid_mcmv_fgts", false, String((e as Error).message ?? e));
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
const PROGRAMAS = ["mcmv", "mcmv_classe_media", "pro_cotista"];
const SITUACOES = ["vigente", "pendente_validacao", "substituida", "rejeitada"];

async function bancos(todas: boolean) {
  return emCache(`bancos:${todas}`, async () => {
    const { data, error } = await srv.from("fin_taxas_bancos").select("instituicao,instituicao_nome,cnpj8,fonte_id,natureza,modalidade,tipo_taxa,indexador,periodo_referencia,taxa_aa,taxa_am,taxa_min,taxa_max,unidade,posicao_ranking,detalhes,url_oficial,situacao,ultima_consulta").order("periodo_referencia", { ascending: false }).limit(3000);
    if (error) throw error;
    const linhas = data ?? [];
    const ultimoBCB = linhas.filter((l) => l.fonte_id === "bcb_taxajuros").map((l) => l.periodo_referencia).sort().pop() ?? null;
    const ultimoOF = linhas.filter((l) => l.fonte_id === "open_finance").map((l) => l.periodo_referencia).sort().pop() ?? null;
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
        oferta_comercial_vigente: null,
      };
    });
    const ranking = todas ? linhas.filter((l) => l.fonte_id === "bcb_taxajuros" && l.periodo_referencia === ultimoBCB)
      .map((l) => ({ instituicao: l.instituicao_nome, cnpj8: l.cnpj8, modalidade: l.modalidade, taxa_aa: Number(l.taxa_aa), taxa_am: Number(l.taxa_am), posicao: l.posicao_ranking })) : undefined;
    return { aviso: AVISO_BANCOS, periodo_bcb: ultimoBCB, periodo_open_finance: ultimoOF, instituicoes, ...(ranking ? { ranking_bcb: ranking } : {}) };
  });
}

function vigentes(rs: any[]) {
  const m: Record<string, any> = {};
  for (const r of rs) if (r.situacao === "vigente") m[`${r.programa}.${r.chave}`] = r;
  return m;
}
async function configuracao() {
  return emCache("configuracao", async () => {
    const [inds, rs, bs] = await Promise.all([indicadores(), regras({ programas: PROGRAMAS }), bancos(false)]);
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
      },
      mcmv_classe_media: { renda: val("mcmv_classe_media.renda_faixa_4"), taxa_nominal_aa: val("mcmv_classe_media.taxa_nominal"), teto_imovel: val("mcmv_classe_media.teto_imovel") },
      pro_cotista: { taxa_nominal_aa: val("pro_cotista.taxa_nominal"), renda: val("pro_cotista.renda"), teto_imovel: val("pro_cotista.teto_imovel"), elegibilidade: val("pro_cotista.elegibilidade") },
      sistemas_amortizacao: ["SAC", "PRICE"],
      pendencias_validacao: pendentes,
      avisos: [
        "Só entram aqui regras vigentes e indicadores validados. Itens pendentes não devem ser usados como regra no cálculo.",
        "Taxas do MCMV e do Pró-Cotista são nominais ao ano; a fonte oficial não informa a taxa efetiva nem o CET.",
        "O teto das Faixas 1 e 2 depende do município (R$ 210 mil a R$ 275 mil); a tabela da Caixa não é acessível automaticamente.",
      ],
      fontes_principais: [MCID_MCMV, "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados", OLINDA],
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
