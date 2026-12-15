// Cópia em cache da agenda pública do Anderson (só livre/ocupado), atualizada pelo banco a cada 10 min.
// O Google devolve 429/timeout para as funções; a Lu lê esta cópia. Só eventos dos próximos 60 dias (e recorrentes).
import { createClient } from "npm:@supabase/supabase-js@2";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

function data(ev: string, campo: string): number | null {
  const m = ev.match(new RegExp("\\n" + campo + "[^:\\n]*:(\\d{8})(T(\\d{6})Z?)?"));
  if (!m) return null;
  const d = m[1], t = m[3] ?? "000000";
  return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2), +t.slice(2, 4));
}

Deno.serve(async (req) => {
  const k = new URL(req.url).searchParams.get("k") ?? "";
  const { data: cfg } = await sb.from("config").select("valor").eq("chave", "agenda").maybeSingle();
  if (!k || k !== cfg?.valor?.cache_token) return new Response("não encontrado", { status: 404 });
  const { data: c } = await sb.from("agenda_cache").select("conteudo, atualizado_em").eq("id", 1).maybeSingle();
  const txt = String(c?.conteudo ?? "").replace(/\r\n/g, "\n");
  // Cópia velha (mais de 2 h) é tratada como indisponível, para a Lu não confirmar horário com base nela
  if (!txt || !c?.atualizado_em || Date.now() - Date.parse(c.atualizado_em) > 2 * 36e5) return new Response("agenda desatualizada", { status: 503 });
  const i = txt.indexOf("BEGIN:VEVENT");
  const cab = i > 0 ? txt.slice(0, i) : "BEGIN:VCALENDAR\nVERSION:2.0\n";
  const ini = Date.now() - 864e5, fim = Date.now() + 60 * 864e5;
  const evs = (txt.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT\n?/g) ?? []).filter((ev) => {
    if (/\nRRULE:/.test("\n" + ev)) return true;
    const a = data("\n" + ev, "DTSTART"), b = data("\n" + ev, "DTEND") ?? a;
    return a != null && b != null && b >= ini && a <= fim;
  }).map((ev) => ev.replace(/\nATTENDEE[^\n]*(\n [^\n]*)*/g, "").replace(/\nORGANIZER[^\n]*(\n [^\n]*)*/g, ""));
  const corpo = (cab + evs.join("") + "END:VCALENDAR\n").replace(/\n/g, "\r\n");
  return new Response(corpo, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store" } });
});
