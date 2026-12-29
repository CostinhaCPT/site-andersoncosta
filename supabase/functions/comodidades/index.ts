// Comodidades dos imóveis (piscina, elevador, mobiliado...) para os filtros do site e a curadoria.
// Cruza três fontes e guarda de onde veio cada uma:
//   domus   -> características do imóvel e do condomínio, cômodos e o campo de mobília da ficha pública da Domus
//   sartori -> descrição e lista de itens da ficha pública do Rafael Sartori
//   anuncio -> nossa descrição, destaques e os textos de referência dos parceiros
// Só vai para o site (coluna comodidades) o que alguma fonte afirma. Negação ("sem elevador"), condição
// ("pode ficar mobiliado") e futuro ("espaço para piscina") não contam. Fotos entram numa etapa seguinte, para conferência no admin.
// Acesso: token do relógio (config.cron) ou administrador. Ações: rodar { limite, inicio, codigos }.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const UA = "Mozilla/5.0 (parceria Anderson Costa)";
const json = (b: unknown, s = 200, o: string | null = null) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": o ?? "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" } });

const REGRAS: Record<string, RegExp> = {
  piscina: /piscina/,
  elevador: /elevador/,
  area_gourmet: /gourmet|churrasqueira|espa[cç]o de churrasco/,
  academia: /academia|fitness/,
  sacada: /sacada|varanda/,
  salao_festas: /sal[aã]o de festas?/,
  playground: /playground|brinquedoteca/,
  espaco_pet: /pet ?place|espa[cç]o pet|pet ?care/,
  portaria: /portaria|porteiro/,
  condominio_fechado: /condom[ií]nio fechado|loteamento fechado|porteira fechada/,
  energia_solar: /energia solar|placas? solar|fotovoltaic/,
  ar_condicionado: /ar[- ]condicionado|\bsplit\b/,
  lareira: /lareira/,
  vista: /vista (panor[aâ]mica|para (a |o )?(serra|cidade|morro|mata|verde)|livre|definitiva|privilegiada|aberta)/,
  quintal: /quintal/,
};
const NEGA = /(sem|n[aã]o (tem|possui|h[aá])|nenhum[a]?|exceto|falta)\s+(\S+\s+){0,2}$/;
const CONDICAO = /(pode (ficar|ser)|opcional|negoci[aá]vel|a combinar|caso queira)\s+(\S+\s+){0,2}$/;
// "espaço para piscina", "preparado para elevador": a coisa ainda não existe
const FUTURO = /(espa[cç]o|possibilidade|preparad|previs[aã]o|op[cç][aã]o|lugar|potencial|ideal para|projeto|futur|receber|instala[cç][aã]o|construir|fazer|colocar|cabe)[^.,;!?\n]{0,25}$|(^|\s)para (uma |a )?$/;

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
function achar(texto: string, re: RegExp) {
  const g = new RegExp(re.source, "g");
  for (const m of texto.matchAll(g)) {
    const antes = texto.slice(Math.max(0, (m.index ?? 0) - 40), m.index);
    if (NEGA.test(antes) || CONDICAO.test(antes) || FUTURO.test(antes)) continue;
    return true;
  }
  return false;
}
/** Alguma menção ficou de fora só por ser futura ("espaço para piscina")? */
function soFuturo(texto: string, re: RegExp) {
  const g = new RegExp(re.source, "g");
  for (const m of texto.matchAll(g)) { const antes = texto.slice(Math.max(0, (m.index ?? 0) - 40), m.index); if (FUTURO.test(antes) && !NEGA.test(antes)) return true; }
  return false;
}
function tagsDoTexto(t: string) {
  const tags = Object.entries(REGRAS).filter(([, re]) => achar(t, re)).map(([k]) => k);
  // terreno que comporta piscina é um ponto a favor para quem quer construir uma
  if (!tags.includes("piscina") && soFuturo(t, /piscina/)) tags.push("espaco_piscina");
  return tags;
}

function mobilia(campoDomus: string | null, texto: string): "mobiliado" | "semimobiliado" | null {
  const c = norm(campoDomus);
  if (c) { if (/semi/.test(c)) return "semimobiliado"; if (/sem mob|n[aã]o mob/.test(c)) return null; if (/mobiliad/.test(c)) return "mobiliado"; }
  if (achar(texto, /semi[- ]?mobiliad/)) return "semimobiliado";
  if (achar(texto, /(?<!semi[- ]?)\bmobiliad[oa]/)) return "mobiliado";
  return null;
}

async function lerDomus(url: string) {
  const r = await fetch(url, { headers: { "user-agent": UA } });
  if (!r.ok) return null;
  const h = await r.text();
  const m = h.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  const d = m ? JSON.parse(m[1])?.props?.initialState?.property?.data : null;
  if (!d) return null;
  const imovel = (d.characteristics ?? []).map((c: any) => String(c.title ?? "").trim()).filter(Boolean);
  const condominio = (d.condo_characteristics ?? []).map((c: any) => String(c.title ?? "").trim()).filter(Boolean);
  // cômodos também trazem itens (sacada, churrasqueira, piscina) em parte das fichas
  for (const r of Object.values(d.rooms ?? {}) as any[]) { const t = String(r?.title ?? "").trim(); if (t && Number(r?.value) > 0) imovel.push(t); }
  return { imovel, condominio, mobilia: d.furniture ?? null, descricao: norm(d.description) };
}

async function lerSartori(url: string) {
  const r = await fetch(url, { headers: { "user-agent": UA } });
  if (!r.ok) return null;
  const h = await r.text();
  let descricao = "", itens: string[] = [];
  for (const m of h.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    let j: any; try { j = JSON.parse(m[1]); } catch { continue; }
    if (j?.["@type"] !== "RealEstateListing") continue;
    descricao = norm(j.description);
    const am = j.mainEntity?.amenityFeature ?? j.amenityFeature ?? [];
    itens = (Array.isArray(am) ? am : [am]).map((a: any) => String(a?.name ?? a ?? "").trim()).filter(Boolean);
  }
  return { descricao, itens };
}

async function autorizado(req: Request, body: any) {
  if (body?.token) {
    const { data } = await sb.from("config").select("valor").eq("chave", "cron").maybeSingle();
    if (data?.valor?.token && body.token === data.valor.token) return true;
  }
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth) return false;
  const u = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await u.rpc("eh_admin");
  return data === true;
}

async function rodar(body: any) {
  const limite = Math.min(Number(body.limite) || 40, 80), inicio = Number(body.inicio) || 0;
  let q = sb.from("imoveis").select("id,codigo,origem,descricao,destaques,campos").in("status", ["disponivel", "reservado", "oculto", "rascunho"]).order("codigo");
  if (Array.isArray(body.codigos) && body.codigos.length) q = q.in("codigo", body.codigos.map((c: string) => String(c).toUpperCase()));
  else q = q.range(inicio, inicio + limite - 1);
  const { data: ims, error } = await q;
  if (error) throw error;
  const { data: cache } = await sb.from("config").select("valor").eq("chave", "sartori_cache").maybeSingle();
  const urlSart = new Map<string, string>((cache?.valor?.itens ?? []).map((s: any) => [String(s.codigo), String(s.url)]));
  const res = { lidos: 0, com_domus: 0, com_sartori: 0, erros: [] as string[], exemplos: [] as any[] };

  for (let i = 0; i < (ims ?? []).length; i += 8) {
    await Promise.all((ims ?? []).slice(i, i + 8).map(async (im: any) => {
      try {
        const fontes: Record<string, Set<string>> = {};
        const marcar = (k: string, f: string) => { (fontes[k] ??= new Set()).add(f); };
        const c = im.campos ?? {};
        let mob: string | null = null;
        let dom: any = null;
        if (c.link_domus) { dom = await lerDomus(c.link_domus).catch(() => null); }
        if (dom) {
          res.com_domus++;
          const t = norm([...dom.imovel, ...dom.condominio].join(" · "));
          for (const k of tagsDoTexto(t)) marcar(k, "domus");
          for (const k of tagsDoTexto(dom.descricao)) marcar(k, "domus");
          mob = mobilia(dom.mobilia ?? c.mobiliado ?? null, dom.descricao);
          if (mob) marcar(mob, "domus");
        }
        const url = c.imov ? urlSart.get(String(c.imov)) : null;
        let sar: any = null;
        if (url) sar = await lerSartori(url).catch(() => null);
        if (sar) {
          res.com_sartori++;
          const t = norm(sar.itens.join(" · ") + " · " + sar.descricao);
          for (const k of tagsDoTexto(t)) marcar(k, "sartori");
          const m2 = mobilia(null, t); if (m2) marcar(m2, "sartori");
        }
        const nosso = norm([im.descricao, (im.destaques ?? []).join(" · "), c.descricao_domus, c.descricao_sartori].join(" · "));
        for (const k of tagsDoTexto(nosso)) marcar(k, "anuncio");
        if (!mob && !dom) { const m3 = mobilia(c.mobiliado ?? null, nosso); if (m3) marcar(m3, "anuncio"); }
        if (fontes.mobiliado && fontes.semimobiliado) delete fontes.mobiliado;
        if (fontes.piscina) delete fontes.espaco_piscina;
        // a correção do Anderson no admin vale: o que ele ligou fica, o que ele desligou não volta
        for (const [k, v] of Object.entries(c.comodidades_fontes ?? {})) if ((v as string[]).includes("anderson")) marcar(k, "anderson");
        for (const k of c.comodidades_removidas ?? []) delete fontes[k];

        const lista = Object.keys(fontes).sort();
        const origemTags = Object.fromEntries(Object.entries(fontes).map(([k, v]) => [k, [...v].sort()]));
        const campos = { ...c, comodidades_fontes: origemTags, comodidades_em: new Date().toISOString(),
          ...(dom ? { caracteristicas_domus: { imovel: dom.imovel, condominio: dom.condominio } } : {}),
          ...(sar && sar.itens.length ? { caracteristicas_sartori: sar.itens } : {}) };
        const { error: e2 } = await sb.from("imoveis").update({ comodidades: lista, campos }).eq("id", im.id);
        if (e2) throw e2;
        res.lidos++;
        if (res.exemplos.length < 5) res.exemplos.push({ codigo: im.codigo, comodidades: origemTags });
      } catch (e) { res.erros.push(`${im.codigo}: ${String((e as Error).message ?? e).slice(0, 120)}`); }
    }));
  }
  return { ...res, inicio, proximo: (ims ?? []).length === limite && !body.codigos ? inicio + limite : null };
}

Deno.serve(async (req) => {
  const o = req.headers.get("origin");
  if (req.method === "OPTIONS") return json({ ok: true }, 200, o);
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405, o);
  let body: any = {}; try { body = await req.json(); } catch { /* vazio */ }
  if (!(await autorizado(req, body))) return json({ erro: "acesso negado" }, 403, o);
  try {
    if ((body.acao ?? "rodar") === "rodar") return json(await rodar(body), 200, o);
    return json({ erro: "ação desconhecida" }, 400, o);
  } catch (e) { console.error("comodidades", e); return json({ erro: String((e as Error).message ?? e) }, 500, o); }
});
