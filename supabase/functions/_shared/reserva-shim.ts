// Reserva de IA (29/12): se a Anthropic recusar por limite de gasto, falta de credito, sobrecarga ou queda,
// a mesma chamada vai para a funcao ia-reserva (OpenAI, mesmo formato de resposta). Depois de um limite de gasto,
// pula a Anthropic por 10 min nesta instancia.
{
  const g = globalThis as any; const real = g.fetch.bind(g); let pular = 0;
  const reserva = (b: any) => real(`${Deno.env.get("SUPABASE_URL")}/functions/v1/ia-reserva`, { method: "POST", headers: { "Content-Type": "application/json", "x-reserva": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "" }, body: JSON.stringify(b) });
  g.fetch = async (url: any, init?: any) => {
    if (!String(url).startsWith("https://api.anthropic.com/v1/messages") || !init?.body) return real(url, init);
    let b: any; try { b = JSON.parse(init.body); } catch { return real(url, init); }
    if (b?.stream) return real(url, init);
    if (Date.now() < pular) { const r = await reserva(b).catch(() => null); if (r?.ok) return r; }
    let r: Response; try { r = await real(url, init); } catch (e) { console.warn("ia-reserva: rede", String(e)); return reserva(b); }
    if (r.ok || ![400, 402, 403, 429, 500, 502, 503, 529].includes(r.status)) return r;
    const t = await r.clone().text().catch(() => "");
    const gasto = /usage limits|credit balance|regain access|billing/i.test(t);
    if (!gasto && !/overloaded|rate_limit|api_error/i.test(t) && r.status < 500) return r;
    if (gasto) pular = Date.now() + 10 * 60e3;
    console.warn("ia-reserva:", r.status, t.slice(0, 120));
    const rr = await reserva(b).catch(() => null);
    return rr?.ok ? rr : r;
  };
}
