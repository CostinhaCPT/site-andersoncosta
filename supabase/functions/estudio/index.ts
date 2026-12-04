// Fila de artes do Estúdio: entrega as peças que ainda precisam de arte e recebe as imagens geradas
// pelo renderizador (scripts/estudio-render). Quando a arte fica pronta, a peça entra na agenda sozinha.
// Acesso: token do cron (config.cron) ou login de administrador do site.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const BUCKET = "imoveis";
const ORIGENS = new Set(["https://andersoncostaimoveis.com.br", "https://www.andersoncostaimoveis.com.br"]);

const cors = (o: string | null) => ({
  "Access-Control-Allow-Origin": o && ORIGENS.has(o) ? o : "https://andersoncostaimoveis.com.br",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  Vary: "Origin",
});
const json = (c: unknown, s: number, o: string | null) => new Response(JSON.stringify(c), { status: s, headers: { ...cors(o), "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function autorizado(req: Request, body: Record<string, any>) {
  if (body.token) {
    // Token do cron ou o token próprio do gerador de artes (segredo ESTUDIO_TOKEN do GitHub)
    const { data } = await sb.from("config").select("chave, valor").in("chave", ["cron", "estudio_render"]);
    for (const l of data ?? []) if (l.valor?.token && body.token === l.valor.token) return l.chave === "cron" ? "cron" : "gerador";
  }
  const auth = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!auth) return null;
  const u = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${auth}` } }, auth: { persistSession: false } });
  const { data } = await u.rpc("eh_admin");
  return data === true ? "admin" : null;
}

const CAMPOS_IMOVEL = "codigo,titulo,resumo,destaques,tipo,bairro,cidade,preco,preco_visivel,area,terreno,quartos,suites,banheiros,vagas,fotos,status";

/** Peças com dados.render e sem arte gerada, com data nos próximos 12 dias (ou sem data). */
async function fila(limite = 40) {
  const ate = new Date(Date.now() + 12 * 864e5).toISOString();
  const { data, error } = await sb.from("criativos").select("id,tipo,imovel_codigo,titulo,status,agendado_para,dados,arquivos")
    .in("status", ["rascunho", "agendado"]).not("dados->render", "is", null).or(`agendado_para.is.null,agendado_para.lte.${ate}`)
    .order("agendado_para", { ascending: true, nullsFirst: false }).limit(200);
  if (error) throw error;
  const pend = (data ?? []).filter((c) => !c.dados?.renderizado).slice(0, limite);
  const cods = [...new Set(pend.map((c) => c.dados?.render?.codigo || c.imovel_codigo).filter(Boolean))];
  const { data: ims } = cods.length ? await sb.from("imoveis").select(CAMPOS_IMOVEL).in("codigo", cods) : { data: [] };
  const porCod = Object.fromEntries((ims ?? []).map((i) => [i.codigo, i]));
  return pend.map((c) => ({ id: c.id, tipo: c.tipo, status: c.status, agendado_para: c.agendado_para, titulo: c.titulo, render: c.dados.render, imovel: porCod[c.dados?.render?.codigo || c.imovel_codigo] ?? null }));
}

function decodificar(b64: string) {
  const limpo = b64.replace(/^data:image\/\w+;base64,/, "");
  const bin = atob(limpo);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

Deno.serve(async (req) => {
  const o = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(o) });
  if (req.method !== "POST") return json({ erro: "use POST" }, 405, o);
  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { return json({ erro: "json inválido" }, 400, o); }
  const quem = await autorizado(req, body);
  if (!quem) return json({ erro: "acesso negado" }, 401, o);
  try {
    if (body.acao === "fila") return json({ fila: await fila(Number(body.limite) || 40) }, 200, o);

    // Uma imagem por chamada (o corpo fica pequeno). n começa em 1.
    if (body.acao === "imagem") {
      const id = String(body.id ?? ""), n = Number(body.n);
      if (!/^[0-9a-f-]{36}$/.test(id) || !(n >= 1 && n <= 10) || typeof body.imagem !== "string") return json({ erro: "parâmetros" }, 400, o);
      const bytes = decodificar(body.imagem);
      if (bytes.length < 5000 || bytes.length > 8_000_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json({ erro: "imagem JPEG inválida" }, 400, o);
      const caminho = `criativos/${id}/${String(n).padStart(2, "0")}.jpg`;
      const { error } = await sb.storage.from(BUCKET).upload(caminho, bytes, { contentType: "image/jpeg", upsert: true });
      if (error) throw error;
      return json({ ok: true, caminho }, 200, o);
    }

    // Fecha a peça: grava a lista de imagens e, se a data é futura, põe na agenda.
    if (body.acao === "concluir") {
      const id = String(body.id ?? ""), total = Number(body.total);
      if (!/^[0-9a-f-]{36}$/.test(id) || !(total >= 1 && total <= 10)) return json({ erro: "parâmetros" }, 400, o);
      const { data: c } = await sb.from("criativos").select("id,status,agendado_para,dados").eq("id", id).maybeSingle();
      if (!c) return json({ erro: "peça não encontrada" }, 404, o);
      const v = Date.now();
      const arquivos = Array.from({ length: total }, (_, k) => {
        const caminho = `criativos/${id}/${String(k + 1).padStart(2, "0")}.jpg`;
        return { url: `${URL_SB}/storage/v1/object/public/${BUCKET}/${caminho}?v=${v}`, caminho, tipo: "imagem" };
      });
      const futuro = c.agendado_para && Date.parse(c.agendado_para) > Date.now() + 5 * 60_000;
      const auto = c.dados?.render?.auto !== false;
      const status = c.status === "rascunho" && auto && futuro ? "agendado" : c.status;
      await sb.from("criativos").update({ arquivos, status, dados: { ...c.dados, renderizado: true, renderizado_em: new Date().toISOString(), renderizado_por: quem }, erro: null, atualizado_em: new Date().toISOString() }).eq("id", id);
      return json({ ok: true, status }, 200, o);
    }

    // Falha de arte: registra para a checagem diária e não publica
    if (body.acao === "falha") {
      const id = String(body.id ?? "");
      if (!/^[0-9a-f-]{36}$/.test(id)) return json({ erro: "parâmetros" }, 400, o);
      await sb.from("criativos").update({ erro: `Arte não gerada: ${String(body.mensagem ?? "").slice(0, 300)}` }).eq("id", id);
      return json({ ok: true }, 200, o);
    }
    return json({ erro: "ação desconhecida" }, 400, o);
  } catch (e) {
    console.error("estudio", e);
    return json({ erro: (e as Error).message }, 500, o);
  }
});
