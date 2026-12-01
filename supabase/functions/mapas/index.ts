// Tempos de carro do bairro até pontos de referência (bloco "Bairro" das LPs).
// Origem: centro do bairro (coordenada do site) ou o nome do bairro; nunca o endereço do imóvel.
// Usa a Routes API do Google (segredo GOOGLE_MAPS_KEY). Só o admin chama.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: admin } = await sb.rpc("eh_admin");
    if (admin !== true) return json({ erro: "acesso negado" }, 403);
    const chave = Deno.env.get("GOOGLE_MAPS_KEY");
    if (!chave) return json({ erro: "chave do Google Maps não configurada" }, 503);

    const b = await req.json();
    const cidade = String(b.cidade || "Jaraguá do Sul").slice(0, 60);
    const bairro = String(b.bairro || "").slice(0, 80);
    const destinos = (Array.isArray(b.destinos) ? b.destinos : []).map((x: unknown) => String(x || "").trim()).filter(Boolean).slice(0, 6);
    if (!bairro || !destinos.length) return json({ erro: "informe o bairro e ao menos um destino" }, 400);
    const lat = Number(b.lat), lng = Number(b.lng);
    const origem = Number.isFinite(lat) && Number.isFinite(lng) && lat && lng
      ? { waypoint: { location: { latLng: { latitude: lat, longitude: lng } } } }
      : { waypoint: { address: `${bairro}, ${cidade} - SC, Brasil` } };

    const r = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": chave, "X-Goog-FieldMask": "originIndex,destinationIndex,duration,distanceMeters,condition" },
      body: JSON.stringify({
        origins: [origem],
        destinations: destinos.map((d: string) => ({ waypoint: { address: /,/.test(d) ? d : `${d}, ${cidade} - SC, Brasil` } })),
        travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", languageCode: "pt-BR", regionCode: "BR",
      }),
    });
    const j = await r.json();
    if (!r.ok) return json({ erro: j?.error?.message ?? `Google respondeu ${r.status}` }, 502);
    const itens = destinos.map((lugar: string, i: number) => {
      const m = (j as any[]).find((x) => x.destinationIndex === i);
      const seg = m?.duration ? Number(String(m.duration).replace("s", "")) : null;
      return { lugar, minutos: m?.condition === "ROUTE_EXISTS" && seg != null ? Math.max(1, Math.round(seg / 60)) : null, km: m?.distanceMeters ? Math.round(m.distanceMeters / 100) / 10 : null };
    });
    return json({ itens });
  } catch (e) {
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
