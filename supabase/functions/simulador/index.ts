// Simulador de compra do site (Crédito Expresso Online): cadastro, simulação recalculada no servidor e consentimentos.
// Escreve no CRM existente (leads, contatos via gatilho, atividades, notificações) sem criar CRM paralelo.
// O navegador nunca recebe dados de outro lead: cada simulação tem um id opaco e uma chave secreta (guardada como hash).
// Sem PII em logs. Telefone validado com libphonenumber-js (metadados do libphonenumber do Google).
import { createClient } from "npm:@supabase/supabase-js@2";
import { parsePhoneNumberFromString } from "npm:libphonenumber-js@1.13.16/max";
import * as M from "../_shared/simulador-motor.js";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const FIN = `${URL_SB}/functions/v1/api-financeira`;
const IMO = `${URL_SB}/functions/v1/api-imoveis`;
const PAGINA = "/simulador-financiamento-imobiliario/";
const SITE = "https://andersoncostaimoveis.com.br";
// Link único da análise: código aleatório, sem nome nem telefone; abre o mesmo resultado por 30 dias,
// só com os 4 últimos dígitos do WhatsApp informado (5 erros bloqueiam o link) e pode ser desativado no admin
const linkDe = (t: string) => `${SITE}${PAGINA}?a=${t}`;
const DIAS_LINK = 30;
const MAX_ERROS = 5;
const WHATS = "5547996109545";
const ORIGENS = new Set(["https://andersoncostaimoveis.com.br", "https://www.andersoncostaimoveis.com.br"]);
const TEXTO_CONSENTIMENTO = {
  atendimento: "v1-2026-12: Desejo receber orientações e oportunidades relacionadas à minha simulação pelo WhatsApp.",
  publicidade: "v1-2026-12: Autorizo o uso dos meus dados de contato para publicidade personalizada, conforme a política de privacidade.",
} as const;
const PAUSA = "2100-01-01T00:00:00Z"; // lead criado pelo simulador não recebe abordagem automática sem autorização

const cors = (o: string | null) => ({
  "Access-Control-Allow-Origin": o && ORIGENS.has(o) ? o : "https://andersoncostaimoveis.com.br",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
});
const json = (c: unknown, s: number, o: string | null) => new Response(JSON.stringify(c), { status: s, headers: { ...cors(o), "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function sha(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function segredo() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : ""));
}
function codigoWa() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(4));
  return [...b].map((x) => a[x % a.length]).join("");
}
const brl = (n: number) => "R$ " + Math.round(n).toLocaleString("pt-BR");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getJson(url: string, tentativas = 2): Promise<any> {
  for (let i = 0; i <= tentativas; i++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 8000);
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" }, signal: ac.signal });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      if (i === tentativas) throw e;
      await new Promise((ok) => setTimeout(ok, 400 * 2 ** i));
    } finally { clearTimeout(t); }
  }
}

let cfgCache: { em: number; cfg: any } | null = null;
async function configuracao() {
  if (cfgCache && Date.now() - cfgCache.em < 10 * 60_000) return cfgCache.cfg;
  const d = (await getJson(`${FIN}/v1/configuracao`))?.dados;
  if (!d?.versao_config || !d?.mercado?.por_instituicao?.length || !d?.mcmv?.faixas?.length) throw new Error("configuração indisponível");
  cfgCache = { em: Date.now(), cfg: d };
  return d;
}
async function municipio(cidade: any) {
  if (Number.isInteger(cidade?.ibge) && cidade.ibge > 1000000) {
    const d = (await getJson(`${FIN}/v1/municipios?ibge=${cidade.ibge}`))?.dados;
    return M.normalizarMunicipio(Array.isArray(d) ? d[0] : d);
  }
  const nome = String(cidade?.nome ?? "").trim().slice(0, 80);
  const uf = String(cidade?.uf ?? "").trim().toUpperCase().slice(0, 2);
  if (nome.length < 2) return null;
  const d = (await getJson(`${FIN}/v1/municipios?busca=${encodeURIComponent(nome)}`))?.dados;
  const lista = (Array.isArray(d) ? d : [d]).map(M.normalizarMunicipio).filter(Boolean)
    .filter((m: any) => M.normalizar(m.nome) === M.normalizar(nome) && (!uf || m.uf === uf));
  return lista.length === 1 ? lista[0] : null; // nome ambíguo sem UF: não adivinha
}
async function imoveisAte(m: any, precoMax: number) {
  if (!m || !(precoMax > 0)) return { lista: [], consultados: 0, total: 0 };
  const filtros = (await getJson(`${IMO}/v1/imoveis/filtros`))?.dados;
  const cid = filtros?.cidades?.find((c: any) => M.normalizar(c.nome) === M.normalizar(m.nome) && (!c.estado || c.estado === m.uf));
  if (!cid) return { lista: [], consultados: 0, total: 0 };
  const lista: any[] = [];
  let total = 0;
  for (let pagina = 1; pagina <= 3; pagina++) {
    const qs = new URLSearchParams({ cidade: cid.slug, finalidade: "venda", disponibilidade: "disponivel", preco_max: String(Math.floor(precoMax)), ordenar: "preco_desc", por_pagina: "50", pagina: String(pagina) });
    const d = await getJson(`${IMO}/v1/imoveis?${qs}`);
    lista.push(...(d?.dados ?? []));
    total = d?.paginacao?.total ?? lista.length;
    if (pagina >= (d?.paginacao?.total_paginas ?? 1)) break;
  }
  return { lista, consultados: lista.length, total };
}
async function imovelPorCodigo(codigo: string) {
  if (!/^[A-Z]{2,4}-\d{1,6}$/.test(codigo)) return null;
  const d = (await getJson(`${IMO}/v1/imoveis/${encodeURIComponent(codigo)}`))?.dados;
  return d && d.status === "disponivel" && d.finalidade === "venda" ? d : null;
}

function telefone(v: unknown) {
  const s = String(v ?? "").trim().slice(0, 30);
  const p = parsePhoneNumberFromString(s, "BR");
  if (!p || !p.isValid()) return null;
  const tipo = p.getType();
  // WhatsApp: celular (no Brasil, o fixo não recebe WhatsApp na maioria dos casos). Fora do Brasil, aceita celular ou indefinido.
  if (p.country === "BR" ? tipo !== "MOBILE" : tipo && !["MOBILE", "FIXED_LINE_OR_MOBILE"].includes(tipo)) return null;
  return p.number as string; // E.164 com +
}
function email(v: unknown) {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (s.length > 254) return null;
  const i = s.lastIndexOf("@");
  if (i < 1) return null;
  const local = s.slice(0, i), dom = s.slice(i + 1).toLowerCase();
  if (local.length > 64 || !/^[^\s@"(),:;<>[\]\\]+$/.test(local) || !/^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/.test(dom)) return null;
  return `${local}@${dom}`;
}
const nomeOk = (v: unknown) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s.length >= 2 && s.length <= 40 && /^[\p{L}][\p{L}' .-]*$/u.test(s) ? s : null;
};
function origemPermitida(o: any) {
  const ok: Record<string, string> = {};
  if (o && typeof o === "object") for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) if (typeof o[k] === "string" && o[k]) ok[k] = o[k].slice(0, 120);
  return ok;
}

async function limitar(req: Request, acao: string, max: number, janelaMin: number) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "desconhecido";
  const h = await sha(`simulador:${ip}:${URL_SB}`);
  const desde = new Date(Date.now() - janelaMin * 60_000).toISOString();
  const { count } = await sb.from("simulador_tentativas").select("id", { count: "exact", head: true }).eq("ip_hash", h).eq("acao", acao).gte("criado_em", desde);
  if ((count ?? 0) >= max) return false;
  await sb.from("simulador_tentativas").insert({ ip_hash: h, acao });
  if (Math.random() < 0.05) await sb.from("simulador_tentativas").delete().lt("criado_em", new Date(Date.now() - 2 * 864e5).toISOString());
  return true;
}

async function simulacaoComChave(body: any) {
  const id = String(body.id ?? ""), chave = String(body.chave ?? "");
  if (!UUID.test(id) || chave.length < 20 || chave.length > 64) return null;
  const { data } = await sb.from("simulacoes_compra").select("*").eq("id", id).maybeSingle();
  if (!data || data.chave_hash !== (await sha(chave))) return null;
  return data;
}

function publico(r: any) {
  const { _perfil, ...resto } = r;
  return resto;
}

async function registrar(req: Request, body: any, o: string | null) {
  if (body.site) return json({ erro: "Não foi possível registrar." }, 400, o); // honeypot
  const idem = String(body.idem ?? "");
  const nome = nomeOk(body.nome);
  const fone = telefone(body.telefone);
  const mail = email(body.email);
  const renda = Number(body.renda);
  const entrada = body.entrada === null || body.entrada === undefined || body.entrada === "" ? null : Number(body.entrada);
  const erros: Record<string, string> = {};
  if (!UUID.test(idem)) erros.geral = "Recarregue a página e tente de novo.";
  if (!nome) erros.nome = "Informe seu primeiro nome.";
  if (!fone) erros.telefone = "Confira o número do WhatsApp com DDD.";
  if (mail === null) erros.email = "Confira o e-mail ou deixe em branco.";
  if (!Number.isFinite(renda) || renda <= 0 || renda >= 1e8) erros.renda = "Confira a renda informada.";
  if (entrada !== null && (!Number.isFinite(entrada) || entrada < 0 || entrada >= 1e9)) erros.entrada = "Confira o valor da entrada.";
  if (Object.keys(erros).length) return json({ erro: "Confira os dados.", campos: erros }, 400, o);

  // Mesmo envio repetido (rede caiu, clique duplo): devolve a mesma simulação, sem duplicar lead
  const { data: ja } = await sb.from("simulacoes_compra").select("id, telefone_e164, resultado, link_token, primeiro_nome, renda").eq("idem", idem).maybeSingle();
  if (ja) {
    if (ja.telefone_e164 !== fone) return json({ erro: "Recarregue a página e tente de novo." }, 409, o);
    const chave = segredo();
    const token = ja.link_token ?? segredo();
    await sb.from("simulacoes_compra").update({ chave_hash: await sha(chave), link_token: token, ...(ja.link_token ? {} : { link_gerado_em: new Date().toISOString() }) }).eq("id", ja.id);
    return json({ id: ja.id, chave, link: linkDe(token), nome: ja.primeiro_nome, renda: ja.renda, ...ja.resultado }, 200, o);
  }
  if (!(await limitar(req, "registrar", 8, 60))) return json({ erro: "Muitas simulações seguidas. Tente de novo em alguns minutos ou fale comigo pelo WhatsApp." }, 429, o);

  const cfg = await configuracao();
  const mun = await municipio(body.cidade);
  const r = M.simularPublico(cfg, { renda, entrada }, mun, { aoVivo: true });
  const busca = await imoveisAte(r.municipio, r.potencial > 0 ? M.faixaCuradoria(r.potencial).teto : 0).catch(() => ({ lista: [], consultados: 0, total: 0, falhou: true }));
  const sugeridos = M.recomendar(cfg, r, busca.lista, { aoVivo: true });
  // Filtro do resultado: curadoria separada para casas e para apartamentos (só quando os dois grupos existem)
  const porTipo: Record<string, any[]> = {};
  for (const g of ["casa", "apartamento"]) {
    const lista = busca.lista.filter((p: any) => (M.GRUPO_TIPO as any)[p.tipo] === g);
    if (lista.length) porTipo[g] = M.recomendar(cfg, r, lista, { aoVivo: true });
  }
  const filtroTipo = porTipo.casa?.length && porTipo.apartamento?.length ? porTipo : null;
  const temImovel = body.tem_imovel === "sim" ? true : body.tem_imovel === "nao" ? false : null;
  // Imóvel para a compra (vender antes ou permuta): cenário à parte, nunca no potencial principal,
  // porque depende de vender antes ou de o vendedor aceitar o imóvel e da avaliação
  const valorImovel = temImovel ? Math.max(0, Math.min(1e8, Math.round(Number(body.valor_imovel) || 0))) : 0;
  const usoImovel = ["vender", "permuta", "nao_sei"].includes(body.uso_imovel) ? String(body.uso_imovel) : null;
  let comImovel: any = null;
  if (valorImovel > 0) {
    const r2 = M.simularPublico(cfg, { renda, entrada: (entrada ?? 0) + valorImovel }, mun, { aoVivo: true });
    if (r2.potencial > r.potencial) {
      const busca2 = await imoveisAte(r2.municipio, M.faixaCuradoria(r2.potencial).teto).catch(() => ({ lista: [] as any[] }));
      comImovel = {
        valor: valorImovel, uso: usoImovel, potencial: r2.potencial, parcela: r2.parcela, financiamento: r2.financiamento,
        dinheiro: entrada ?? 0, limitante: r2.limite?.limitante ?? null, imoveis: M.recomendar(cfg, r2, busca2.lista, { aoVivo: true }),
      };
    }
  }
  const codOrigem = String(body.imovel ?? "").toUpperCase().slice(0, 12);
  const origemImovel = codOrigem ? await imovelPorCodigo(codOrigem).catch(() => null) : null;
  const cenarioOrigem = origemImovel ? M.cenarioDoImovel(cfg, r, origemImovel, { aoVivo: true }) : null;
  const resultado = {
    ...publico(r),
    cidade_informada: mun ? `${mun.nome}/${mun.uf}` : String(body.cidade?.nome ?? "").slice(0, 80) || null,
    imoveis: sugeridos,
    imoveis_por_tipo: filtroTipo,
    com_imovel: comImovel,
    imovel_origem: cenarioOrigem,
    catalogo: { consultados: busca.consultados, total_na_faixa: busca.total, indisponivel: !!(busca as any).falhou },
  };

  // CRM: reaproveita o lead pelo telefone (formato do CRM: só dígitos, com DDI)
  const digitos = fone!.replace(/\D/g, "");
  const { data: leads } = await sb.from("leads").select("id, nome, email, etapa, funil, faixa_max, regioes, credito, campos, contato_id, nao_contatar")
    .eq("whatsapp", digitos).order("atualizado_em", { ascending: false }).limit(5);
  const aberto = (leads ?? []).find((l) => (l.funil ?? "compra") === "compra" && !["venda", "perdido"].includes(l.etapa)) ?? null;
  const agora = new Date().toISOString();
  const cidadeTxt = mun?.nome ?? null;
  const marca = { ultima: agora, potencial: r.potencial, cidade: cidadeTxt, total: ((aberto?.campos as any)?.simulador?.total ?? 0) + 1, retorno: !!aberto, ...(temImovel !== null ? { tem_imovel: temImovel } : {}), ...(valorImovel ? { valor_imovel: valorImovel, uso_imovel: usoImovel } : {}) };
  let leadId: string, contatoId: string | null;
  if (aberto) {
    const upd: Record<string, unknown> = { ultima_atividade: agora, atualizado_em: agora, campos: { ...(aberto.campos ?? {}), simulador: marca } };
    if (!aberto.nome) upd.nome = nome;
    if (!aberto.email && mail) upd.email = mail;
    if (aberto.faixa_max == null && r.potencial > 0) upd.faixa_max = r.potencial;
    if (!(aberto.regioes ?? []).length && cidadeTxt) upd.regioes = [cidadeTxt];
    if (!aberto.credito) upd.credito = "vai_financiar";
    if (temImovel === true) upd.tem_imovel_para_vender = true;
    await sb.from("leads").update(upd).eq("id", aberto.id);
    leadId = aberto.id; contatoId = aberto.contato_id;
  } else {
    const { data: novo, error } = await sb.from("leads").insert({
      nome, whatsapp: digitos, email: mail || null, etapa: "novo", funil: "compra", canal: "Simulador",
      origem: { canal: "simulador", pagina: PAGINA, ...(codOrigem ? { imovel: codOrigem } : {}), ...origemPermitida(body.origem) },
      faixa_max: r.potencial > 0 ? r.potencial : null, regioes: cidadeTxt ? [cidadeTxt] : null, credito: "vai_financiar",
      campos: { simulador: marca }, automacao_pausada_ate: PAUSA, ultima_atividade: agora, ...(temImovel !== null ? { tem_imovel_para_vender: temImovel } : {}),
    }).select("id, contato_id").single();
    if (error) throw error;
    leadId = novo.id; contatoId = novo.contato_id;
  }

  const chave = segredo();
  const token = segredo();
  const { data: sim, error: eSim } = await sb.from("simulacoes_compra").insert({
    chave_hash: await sha(chave), link_token: token, link_gerado_em: new Date().toISOString(), idem, lead_id: leadId, contato_id: contatoId, lead_existia: !!aberto,
    primeiro_nome: nome, telefone_e164: fone, email: mail || null, renda, entrada,
    municipio_ibge: mun?.ibge ?? null, municipio_nome: mun?.nome ?? null, uf: mun?.uf ?? null, imovel_origem: origemImovel ? codOrigem : null,
    resultado, imoveis_sugeridos: [...new Set([...sugeridos, ...(filtroTipo?.casa ?? []), ...(filtroTipo?.apartamento ?? []), ...(comImovel?.imoveis ?? [])].map((x: any) => x.codigo))], origem: origemPermitida(body.origem),
    motor_versao: M.MOTOR_VERSAO, config_versao: cfg.versao_config,
  }).select("id").single();
  if (eSim) {
    if ((eSim as any).code === "23505") return json({ erro: "Recarregue a página e tente de novo." }, 409, o);
    throw eSim;
  }

  const resumo = [
    r.potencial > 0 ? `Potencial estimado ${brl(r.potencial)}` : "Sem cenário financiado com os dados informados",
    r.parcela ? `parcela ${brl(r.parcela)}` : null,
    entrada === null ? "entrada não definida" : entrada === 0 ? "sem entrada disponível" : `entrada declarada ${brl(entrada)}`,
    `renda ${brl(renda)}`, cidadeTxt, temImovel ? (valorImovel ? `tem imóvel de ${brl(valorImovel)} para a compra${usoImovel === "permuta" ? " (quer dar na negociação)" : usoImovel === "vender" ? " (vai vender antes)" : ""}${comImovel ? `, com ele chega a ${brl(comImovel.potencial)}` : ""}` : "tem imóvel para dar na compra") : null, origemImovel ? `veio do imóvel ${codOrigem}` : null,
  ].filter(Boolean).join(" · ");
  await sb.from("atividades").insert({
    contato_id: contatoId, negocio_id: leadId, tipo: "simulacao", quando: agora,
    titulo: aberto ? "Voltou pelo simulador do site" : "Fez simulação no site", corpo: `${resumo}\nLink da análise: ${linkDe(token)}`, meta: { simulacao_id: sim.id, imoveis: sugeridos.map((x: any) => x.codigo), link: linkDe(token) },
  });
  await sb.from("notificacoes").insert({
    titulo: `${aberto ? "Lead voltou pelo simulador" : "Nova simulação"}: ${nome}`.slice(0, 80),
    corpo: resumo.slice(0, 160), url: "/admin/?aba=pipeline", chave: `sim-${sim.id}`,
  }).then(() => {}, () => {});
  return json({ id: sim.id, chave, link: linkDe(token), nome, renda, ...resultado }, 200, o);
}

// Abre uma análise pelo link único (?a=código). Só com os 4 últimos dígitos do WhatsApp informado na simulação;
// 5 erros bloqueiam o link. Gera uma chave nova para a pessoa poder marcar interesse e pedir atendimento.
async function ver(body: any, o: string | null) {
  const t = String(body.a ?? "");
  const invalido = () => json({ erro: "Este link não está mais disponível. Faça uma nova simulação ou fale comigo pelo WhatsApp." }, 404, o);
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(t)) return invalido();
  const { data: s } = await sb.from("simulacoes_compra").select("id, resultado, primeiro_nome, renda, telefone_e164, criado_em, link_gerado_em, link_revogado_em, link_bloqueado_em, link_tentativas").eq("link_token", t).maybeSingle();
  if (!s || s.link_revogado_em || Date.now() - Date.parse(s.link_gerado_em ?? s.criado_em) > DIAS_LINK * 864e5) return invalido();
  if (s.link_bloqueado_em) return json({ erro: "Este link foi bloqueado por segurança. Fale comigo pelo WhatsApp que eu te envio um novo.", bloqueado: true }, 423, o);
  const d = String(body.d ?? "").replace(/\D/g, "");
  if (!d) return json({ confirmar: true }, 200, o);
  if (d.length !== 4 || d !== String(s.telefone_e164 ?? "").replace(/\D/g, "").slice(-4)) {
    const n = (s.link_tentativas ?? 0) + 1;
    await sb.from("simulacoes_compra").update({ link_tentativas: n, ...(n >= MAX_ERROS ? { link_bloqueado_em: new Date().toISOString() } : {}) }).eq("id", s.id);
    if (n >= MAX_ERROS) return json({ erro: "Este link foi bloqueado por segurança. Fale comigo pelo WhatsApp que eu te envio um novo.", bloqueado: true }, 423, o);
    return json({ erro: `Os dígitos não conferem. ${MAX_ERROS - n === 1 ? "Resta 1 tentativa" : `Restam ${MAX_ERROS - n} tentativas`}.`, confirmar: true }, 403, o);
  }
  const chave = segredo();
  await sb.from("simulacoes_compra").update({ chave_hash: await sha(chave), link_tentativas: 0 }).eq("id", s.id);
  return json({ id: s.id, chave, link: linkDe(t), nome: s.primeiro_nome, renda: s.renda, compartilhado: true, ...s.resultado }, 200, o);
}

async function consentimento(body: any, o: string | null) {
  const s = await simulacaoComChave(body);
  if (!s) return json({ erro: "Simulação não encontrada." }, 404, o);
  const finalidade = body.finalidade as "atendimento" | "publicidade";
  const status = String(body.status);
  if (!["atendimento", "publicidade"].includes(finalidade) || !["concedido", "recusado", "revogado"].includes(status)) return json({ erro: "parâmetros" }, 400, o);
  const { error } = await sb.from("simulacoes_consentimentos").insert({ simulacao_id: s.id, lead_id: s.lead_id, finalidade, status, texto_versao: TEXTO_CONSENTIMENTO[finalidade] });
  if (error) throw error;
  if (s.lead_id) {
    if (finalidade === "atendimento") {
      // Lead criado pelo simulador só entra na automação com autorização; revogação pausa qualquer lead
      if (status === "concedido" && !s.lead_existia) await sb.from("leads").update({ automacao_pausada_ate: null }).eq("id", s.lead_id);
      if (status === "revogado" || (status === "recusado" && !s.lead_existia)) await sb.from("leads").update({ automacao_pausada_ate: PAUSA }).eq("id", s.lead_id);
    } else {
      const v = status === "concedido";
      await sb.from("leads").update({ consentimento_marketing: v }).eq("id", s.lead_id);
      if (s.contato_id) await sb.from("contatos").update({ consentimento_marketing: v }).eq("id", s.contato_id);
    }
  }
  return json({ ok: true, finalidade, status }, 200, o);
}

async function interesse(body: any, o: string | null) {
  const s = await simulacaoComChave(body);
  if (!s) return json({ erro: "Simulação não encontrada." }, 404, o);
  const cod = String(body.codigo ?? "").toUpperCase();
  if (![...(s.imoveis_sugeridos ?? []), s.imovel_origem].includes(cod)) return json({ erro: "Imóvel não faz parte desta simulação." }, 400, o);
  if (!(s.interesses ?? []).includes(cod)) {
    await sb.from("simulacoes_compra").update({ interesses: [...(s.interesses ?? []), cod], atualizado_em: new Date().toISOString() }).eq("id", s.id);
    if (s.lead_id) {
      const { data: l } = await sb.from("leads").select("imoveis_interesse").eq("id", s.lead_id).maybeSingle();
      const lista = [...new Set([...(l?.imoveis_interesse ?? []), cod])];
      await sb.from("leads").update({ imoveis_interesse: lista, ultima_atividade: new Date().toISOString() }).eq("id", s.lead_id);
      await sb.from("atividades").insert({ contato_id: s.contato_id, negocio_id: s.lead_id, tipo: "simulacao", titulo: `Gostou do imóvel ${cod} no simulador`, quando: new Date().toISOString(), meta: { simulacao_id: s.id } });
    }
  }
  return json({ ok: true }, 200, o);
}

async function atendimento(body: any, o: string | null) {
  const s = await simulacaoComChave(body);
  if (!s) return json({ erro: "Simulação não encontrada." }, 404, o);
  const codigo = s.wa_codigo ?? codigoWa();
  const imovel = s.imovel_origem ?? s.interesses?.[0] ?? null;
  if (!s.wa_codigo) {
    // Liga a conversa que a pessoa vai abrir à simulação (mesmo mecanismo dos botões do site)
    await sb.from("automacao_log").insert({ lead_id: s.lead_id, evento: "wa_clique", detalhe: { codigo, pagina: PAGINA, imovel, simulacao: s.id } });
    await sb.from("simulacoes_compra").update({ wa_codigo: codigo, atendimento_solicitado_em: new Date().toISOString() }).eq("id", s.id);
    if (s.lead_id) {
      // Atendimento direto com o Anderson: a conversa fica com ele e o robô não responde
      const { data: convs } = await sb.from("conversas").select("id, status, contexto").eq("canal", "whatsapp").eq("lead_id", s.lead_id).neq("status", "encerrada").order("atualizado_em", { ascending: false }).limit(1);
      const ctxSim = { simulacao: s.id, pagina: PAGINA, ...(imovel ? { imovel } : {}) };
      if (convs?.[0]) await sb.from("conversas").update({ status: "anderson", contexto: { ...(convs[0].contexto ?? {}), ...ctxSim } }).eq("id", convs[0].id);
      else await sb.from("conversas").insert({ canal: "whatsapp", lead_id: s.lead_id, status: "anderson", contexto: { wa_id: s.telefone_e164.replace(/\D/g, ""), ...ctxSim } });
      await sb.from("atividades").insert({ contato_id: s.contato_id, negocio_id: s.lead_id, tipo: "simulacao", titulo: "Pediu para falar com você pelo simulador", quando: new Date().toISOString(), meta: { simulacao_id: s.id } });
    }
    await sb.from("notificacoes").insert({ titulo: `${s.primeiro_nome} quer falar com você`.slice(0, 80), corpo: "Pediu atendimento pelo simulador do site. A conversa fica com você, sem o robô.", url: "/admin/?aba=whats", chave: `sim-wa-${s.id}` }).then(() => {}, () => {});
  }
  return json({ codigo, whatsapp: WHATS }, 200, o);
}

Deno.serve(async (req) => {
  const o = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(o) });
  if (req.method !== "POST") return json({ erro: "use POST" }, 405, o);
  if (o && !ORIGENS.has(o)) return json({ erro: "origem não permitida" }, 403, o);
  const tam = Number(req.headers.get("content-length") ?? 0);
  if (tam > 8000) return json({ erro: "corpo grande demais" }, 413, o);
  let body: any;
  try { body = await req.json(); } catch { return json({ erro: "json inválido" }, 400, o); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ erro: "json inválido" }, 400, o);
  try {
    if (body.acao === "registrar") return await registrar(req, body, o);
    if (!(await limitar(req, "outras", 60, 60))) return json({ erro: "Muitas tentativas. Tente de novo em alguns minutos." }, 429, o);
    if (body.acao === "consentimento") return await consentimento(body, o);
    if (body.acao === "interesse") return await interesse(body, o);
    if (body.acao === "atendimento") return await atendimento(body, o);
    if (body.acao === "ver") return await ver(body, o);
    return json({ erro: "ação desconhecida" }, 400, o);
  } catch (e) {
    console.error("simulador", (e as Error).message); // só a mensagem técnica, nunca o corpo da requisição
    return json({ erro: "Não foi possível concluir agora. Tente de novo em instantes." }, 503, o);
  }
});
